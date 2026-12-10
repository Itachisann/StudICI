import AsyncStorage from "@react-native-async-storage/async-storage";
import { SYNC_DB_URL } from "../config/syncConfig";
import {
  CommuterConfig,
  CommuterItinerary,
  LiveTrainInfo,
} from "../types/commuter";
import {
  CommuterRoomDoc,
  FriendEntry,
  FriendIdentity,
  FriendsSnapshot,
  IncomingFriendRequest,
  OutgoingFriendRequest,
  RoomAlternativeTrain,
  RoomCampusOverlap,
  RoomCampusWindow,
  RoomDayMatchesSummary,
  RoomLectureBlock,
  RoomMemberDayPlan,
  RoomMemberProfile,
  RoomTimeSlot,
  RoomTrainMatch,
  RoomTrainSnapshot,
} from "../types/commuterRoom";
import { getRomeStationName } from "./commuterOptimizer";
import {
  doesPreferredTrainMatchLiveTrain,
  extractCleanTrainNumber,
  getPreferredTrainsForDayDirection,
} from "./preferredTrains";
import { ClassEvent } from "./scraper";
import { minutesToTime, parseTimeToMinutes } from "./trenitaliaApi";

/**
 * Sistema Amici Pendolari.
 *
 * Architettura (Firebase RTDB REST, sotto `sync/commuter_friends/` per compatibilità con le
 * regole RTDB `sync/$code`, separato dai codici personali `STUD-XXXX` del Cloud Sync):
 *  - profiles/<CODE>            profilo pubblico + treni scelti per giorno (days/<dayIdx>)
 *  - campus/<CODE>/<FRIEND>/<d> fascia in sede/lezioni, scritta SOLO per gli amici abilitati
 *  - inbox/<TARGET>/<FROM>      richieste di amicizia in attesa di accettazione
 *  - links/<A>/<B>              amicizie accettate (record speculare su entrambi i lati)
 *
 * Le amicizie nascono solo con richiesta + accettazione esplicita. Scritture multi-path atomiche
 * (PATCH sulla radice) e polling con ETag per ridurre al minimo banda e richieste.
 */

const FRIENDS_STATE_KEY = "@studici_friends_state_v1";
const REQUEST_TIMEOUT_MS = 8000;
const MIN_REFRESH_INTERVAL_MS = 20000;
const OUTGOING_EXPIRY_MS = 14 * 24 * 60 * 60 * 1000;
const FRIENDS_BASE_URL = `${SYNC_DB_URL}/sync/commuter_friends`;

export const ROOM_AVATAR_COLORS = [
  { id: "indigo", hex: "#6366f1", label: "Indaco" },
  { id: "emerald", hex: "#10b981", label: "Smeraldo" },
  { id: "amber", hex: "#f59e0b", label: "Ambra" },
  { id: "rose", hex: "#f43f5e", label: "Corallo" },
  { id: "cyan", hex: "#06b6d4", label: "Ciano" },
  { id: "violet", hex: "#8b5cf6", label: "Viola" },
];

interface LocalFriendsState {
  identity: FriendIdentity | null;
  stations: { dep: string; arr: string };
  friends: Record<string, FriendEntry>;
  outgoing: Record<string, OutgoingFriendRequest>;
  incoming: IncomingFriendRequest[];
  profiles: Record<string, RoomMemberProfile>;
  myDays: Record<string, RoomMemberDayPlan>;
}

function emptyState(): LocalFriendsState {
  return {
    identity: null,
    stations: { dep: "Stazione", arr: "Roma" },
    friends: {},
    outgoing: {},
    incoming: [],
    profiles: {},
    myDays: {},
  };
}

let state: LocalFriendsState = emptyState();
let stateLoaded = false;
let loadPromise: Promise<void> | null = null;
let cachedSnapshot: FriendsSnapshot = buildSnapshot();
let lastRefreshAt = 0;
let refreshInFlight: Promise<FriendsSnapshot> | null = null;
const etags = new Map<string, string>();
const lastPublishedHashes = new Map<string, string>();
const listeners = new Set<(snap: FriendsSnapshot) => void>();

export function cleanTrainDigits(trainNumber?: string | null): string {
  return (trainNumber || "").replace(/\D/g, "");
}

export function computeAvatarInitials(name: string): string {
  const clean = (name || "").trim();
  if (!clean) return "ST";
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function normalizeFriendCode(raw: string): string {
  let c = (raw || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "");
  if (c && !c.startsWith("SC-")) {
    c = `SC-${c.replace(/^SC/, "").replace(/^-/, "")}`;
  }
  return c;
}

export function isValidFriendCode(raw: string): boolean {
  return /^SC-[A-Z0-9]{6}$/.test(normalizeFriendCode(raw));
}

function generateFriendCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 6; i++) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `SC-${suffix}`;
}

async function fetchWithTimeout(
  url: string,
  init?: RequestInit,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function dbUrl(path: string): string {
  return `${FRIENDS_BASE_URL}/${path}.json`;
}

/** Scrittura multi-path atomica sulla radice di `commuter_friends` (valore null = cancella il percorso). */
async function multiPathPatch(
  updates: Record<string, unknown>,
): Promise<boolean> {
  try {
    const res = await fetchWithTimeout(`${FRIENDS_BASE_URL}.json`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function getJson<T>(
  path: string,
  useEtag = false,
): Promise<{ ok: boolean; notModified: boolean; data: T | null }> {
  try {
    const url = dbUrl(path);
    const headers: Record<string, string> = {};
    if (useEtag && etags.has(url)) {
      headers["If-None-Match"] = etags.get(url) as string;
    }
    const res = await fetchWithTimeout(url, { headers });
    if (res.status === 304) return { ok: true, notModified: true, data: null };
    if (!res.ok) return { ok: false, notModified: false, data: null };
    if (useEtag) {
      const tag = res.headers.get("etag");
      if (tag) etags.set(url, tag);
    }
    return { ok: true, notModified: false, data: (await res.json()) as T };
  } catch {
    return { ok: false, notModified: false, data: null };
  }
}

function buildSnapshot(): FriendsSnapshot {
  const identity = state.identity;
  const friends = Object.values(state.friends).sort((a, b) =>
    a.displayName.localeCompare(b.displayName),
  );
  const incoming = [...state.incoming].sort(
    (a, b) => b.createdAt - a.createdAt,
  );
  const outgoing = Object.values(state.outgoing).sort(
    (a, b) => b.sentAt - a.sentAt,
  );
  if (!identity) {
    return { identity: null, friends, incoming, outgoing, room: null };
  }
  const members: Record<string, RoomMemberProfile> = {
    [identity.code]: {
      id: identity.code,
      displayName: identity.displayName,
      avatarColor: identity.avatarColor,
      avatarInitials: computeAvatarInitials(identity.displayName),
      departureStationName: state.stations.dep,
      arrivalStationName: state.stations.arr,
      shareSchedule: true,
      joinedAt: identity.joinedAt,
      updatedAt: identity.joinedAt,
      days: state.myDays,
    },
  };
  for (const f of friends) {
    const prof = state.profiles[f.code];
    members[f.code] = {
      id: f.code,
      displayName: f.displayName,
      avatarColor: f.avatarColor,
      avatarInitials: f.avatarInitials,
      departureStationName: prof?.departureStationName || "Stazione",
      arrivalStationName: prof?.arrivalStationName || "Roma",
      shareSchedule: true,
      joinedAt: f.since,
      updatedAt: prof?.updatedAt || f.since,
      days: prof?.days || {},
    };
  }
  return {
    identity,
    friends,
    incoming,
    outgoing,
    room: {
      code: identity.code,
      name: "Amici",
      createdAt: identity.joinedAt,
      updatedAt: Date.now(),
      members,
    },
  };
}

async function persistAndNotify(): Promise<void> {
  cachedSnapshot = buildSnapshot();
  for (const cb of listeners) {
    try {
      cb(cachedSnapshot);
    } catch {}
  }
  try {
    await AsyncStorage.setItem(FRIENDS_STATE_KEY, JSON.stringify(state));
  } catch {}
}

export function subscribeToFriends(
  cb: (snap: FriendsSnapshot) => void,
): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function getCachedFriendsSnapshotSync(): FriendsSnapshot {
  return cachedSnapshot;
}

export function getFriendsShareKey(snap: FriendsSnapshot): string {
  return snap.friends.map((f) => `${f.code}:${f.shareCampus ? 1 : 0}`).join(",");
}

export async function loadFriendsState(): Promise<FriendsSnapshot> {
  if (stateLoaded) return cachedSnapshot;
  if (!loadPromise) {
    loadPromise = (async () => {
      try {
        const raw = await AsyncStorage.getItem(FRIENDS_STATE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<LocalFriendsState>;
          state = { ...emptyState(), ...parsed };
        }
      } catch {
        state = emptyState();
      }
      stateLoaded = true;
      cachedSnapshot = buildSnapshot();
      for (const cb of listeners) {
        try {
          cb(cachedSnapshot);
        } catch {}
      }
    })();
  }
  await loadPromise;
  return cachedSnapshot;
}

export async function createMyFriendProfile(params: {
  displayName: string;
  avatarColor: string;
  config?: CommuterConfig | null;
}): Promise<{ success: boolean; message?: string }> {
  await loadFriendsState();
  const name = params.displayName.trim();
  if (name.length < 2) {
    return { success: false, message: "Inserisci un nome di almeno 2 caratteri." };
  }
  let code = generateFriendCode();
  for (let attempt = 0; attempt < 4; attempt++) {
    const check = await getJson<string>(`profiles/${code}/code`);
    if (!check.ok) {
      return {
        success: false,
        message: "Impossibile contattare il server. Controlla la connessione.",
      };
    }
    if (!check.data) break;
    code = generateFriendCode();
  }

  const now = Date.now();
  const dep =
    params.config?.departureStation?.shortName ||
    params.config?.departureStation?.name ||
    "Stazione";
  const arr =
    params.config?.arrivalStation?.shortName ||
    params.config?.arrivalStation?.name ||
    "Roma";
  const ok = await multiPathPatch({
    [`profiles/${code}`]: {
      code,
      displayName: name,
      avatarColor: params.avatarColor || ROOM_AVATAR_COLORS[0].hex,
      avatarInitials: computeAvatarInitials(name),
      departureStationName: dep,
      arrivalStationName: arr,
      joinedAt: now,
      updatedAt: now,
    },
  });
  if (!ok) {
    return { success: false, message: "Creazione profilo non riuscita. Riprova." };
  }
  state = {
    ...emptyState(),
    identity: {
      code,
      displayName: name,
      avatarColor: params.avatarColor || ROOM_AVATAR_COLORS[0].hex,
      joinedAt: now,
    },
    stations: { dep, arr },
  };
  lastPublishedHashes.clear();
  await persistAndNotify();
  return { success: true };
}

let ensureProfileInFlight: Promise<FriendsSnapshot> | null = null;

/**
 * Garantisce che l'utente abbia sempre un profilo creato di default (nome "Pendolare", modificabile)
 * con il colore del tema attuale sincronizzato automaticamente.
 */
export async function ensureMyFriendProfile(params: {
  avatarColor: string;
  config?: CommuterConfig | null;
  defaultName?: string;
}): Promise<FriendsSnapshot> {
  await loadFriendsState();
  if (state.identity) {
    if (
      params.avatarColor &&
      state.identity.avatarColor !== params.avatarColor
    ) {
      updateMyFriendProfile({ avatarColor: params.avatarColor }).catch(
        () => {},
      );
    }
    return cachedSnapshot;
  }
  if (ensureProfileInFlight) return ensureProfileInFlight;
  ensureProfileInFlight = (async () => {
    try {
      await createMyFriendProfile({
        displayName: params.defaultName?.trim() || "Pendolare",
        avatarColor: params.avatarColor || ROOM_AVATAR_COLORS[0].hex,
        config: params.config,
      });
    } catch {}
    return cachedSnapshot;
  })().finally(() => {
    ensureProfileInFlight = null;
  });
  return ensureProfileInFlight;
}

export async function updateMyFriendProfile(updates: {
  displayName?: string;
  avatarColor?: string;
}): Promise<boolean> {
  await loadFriendsState();
  const identity = state.identity;
  if (!identity) return false;
  const name = (updates.displayName ?? identity.displayName).trim();
  if (name.length < 2) return false;
  const color = updates.avatarColor ?? identity.avatarColor;
  if (name === identity.displayName && color === identity.avatarColor) {
    return true;
  }
  const now = Date.now();
  const ok = await multiPathPatch({
    [`profiles/${identity.code}/displayName`]: name,
    [`profiles/${identity.code}/avatarColor`]: color,
    [`profiles/${identity.code}/avatarInitials`]: computeAvatarInitials(name),
    [`profiles/${identity.code}/updatedAt`]: now,
  });
  if (!ok) return false;
  state.identity = { ...identity, displayName: name, avatarColor: color };
  await persistAndNotify();
  return true;
}

/** Elimina profilo, amicizie, richieste e dati condivisi (lato server e locale). */
export async function deleteMyFriendProfile(): Promise<void> {
  await loadFriendsState();
  const identity = state.identity;
  if (identity) {
    const updates: Record<string, unknown> = {
      [`profiles/${identity.code}`]: null,
      [`campus/${identity.code}`]: null,
      [`inbox/${identity.code}`]: null,
      [`links/${identity.code}`]: null,
    };
    for (const code of Object.keys(state.friends)) {
      updates[`links/${code}/${identity.code}`] = null;
    }
    for (const code of Object.keys(state.outgoing)) {
      updates[`inbox/${code}/${identity.code}`] = null;
    }
    await multiPathPatch(updates);
  }
  state = emptyState();
  etags.clear();
  lastPublishedHashes.clear();
  await persistAndNotify();
}

function buildMyDaysUploadPatch(
  identityCode: string,
  extraCampusFriendCodes: string[] = [],
): Record<string, unknown> {
  const now = Date.now();
  const patch: Record<string, unknown> = {};
  const dayEntries = Object.entries(state.myDays);
  if (dayEntries.length === 0) return patch;

  const campusTargets = new Set<string>(
    Object.values(state.friends)
      .filter((f) => f.shareCampus)
      .map((f) => f.code),
  );
  for (const c of extraCampusFriendCodes) {
    if (c) campusTargets.add(c);
  }

  for (const [dayKey, dayPlan] of dayEntries) {
    if (!dayPlan) continue;
    patch[`profiles/${identityCode}/days/${dayKey}`] = {
      dayIdx: dayPlan.dayIdx,
      dateIso: dayPlan.dateIso,
      outbound: dayPlan.outbound ?? null,
      return: dayPlan.return ?? null,
      updatedAt: dayPlan.updatedAt || now,
    };
    for (const targetCode of campusTargets) {
      patch[`campus/${identityCode}/${targetCode}/${dayKey}`] =
        dayPlan.campusWindow ?? null;
    }
  }
  if (state.stations?.dep) {
    patch[`profiles/${identityCode}/departureStationName`] = state.stations.dep;
  }
  if (state.stations?.arr) {
    patch[`profiles/${identityCode}/arrivalStationName`] = state.stations.arr;
  }
  patch[`profiles/${identityCode}/updatedAt`] = now;
  return patch;
}

export async function sendFriendRequest(
  rawCode: string,
): Promise<{ success: boolean; message?: string; autoAccepted?: boolean }> {
  await loadFriendsState();
  const identity = state.identity;
  if (!identity) {
    return { success: false, message: "Crea prima il tuo profilo." };
  }
  const code = normalizeFriendCode(rawCode);
  if (!isValidFriendCode(code)) {
    return { success: false, message: "Codice non valido (formato SC-XXXXXX)." };
  }
  if (code === identity.code) {
    return { success: false, message: "Questo è il tuo codice." };
  }
  if (state.friends[code]) {
    return { success: false, message: "Siete già amici." };
  }
  if (state.incoming.some((r) => r.fromCode === code)) {
    const res = await acceptFriendRequest(code);
    return { success: res, autoAccepted: res, message: res ? undefined : "Errore di rete." };
  }
  if (state.outgoing[code]) {
    return { success: false, message: "Richiesta già inviata, in attesa di risposta." };
  }

  const nameRes = await getJson<string>(`profiles/${code}/displayName`);
  if (!nameRes.ok) {
    return { success: false, message: "Impossibile contattare il server. Riprova." };
  }
  if (!nameRes.data) {
    return { success: false, message: `Nessun profilo trovato con il codice ${code}.` };
  }

  const now = Date.now();
  // Pubblica subito anche i propri treni/orari già salvati in locale così appena l'amico accetta
  // vede immediatamente le coincidenze senza dover aspettare una riapertura dell'app da parte nostra.
  const myDaysPatch = buildMyDaysUploadPatch(identity.code, [code]);
  const ok = await multiPathPatch({
    ...myDaysPatch,
    [`inbox/${code}/${identity.code}`]: {
      fromCode: identity.code,
      displayName: identity.displayName,
      avatarColor: identity.avatarColor,
      avatarInitials: computeAvatarInitials(identity.displayName),
      createdAt: now,
    },
  });
  if (!ok) {
    return { success: false, message: "Invio non riuscito. Riprova." };
  }
  state.outgoing[code] = { toCode: code, displayName: nameRes.data, sentAt: now };
  await persistAndNotify();
  return { success: true };
}

export async function cancelOutgoingFriendRequest(toCode: string): Promise<void> {
  await loadFriendsState();
  const identity = state.identity;
  if (!identity) return;
  await multiPathPatch({ [`inbox/${toCode}/${identity.code}`]: null });
  delete state.outgoing[toCode];
  await persistAndNotify();
}

export async function acceptFriendRequest(fromCode: string): Promise<boolean> {
  await loadFriendsState();
  const identity = state.identity;
  if (!identity) return false;
  const req = state.incoming.find((r) => r.fromCode === fromCode);
  const now = Date.now();
  // Carica subito anche i propri giorni salvati in locale al momento dell'accettazione
  const myDaysPatch = buildMyDaysUploadPatch(identity.code, [fromCode]);
  const ok = await multiPathPatch({
    ...myDaysPatch,
    [`links/${identity.code}/${fromCode}`]: { since: now },
    [`links/${fromCode}/${identity.code}`]: { since: now },
    [`inbox/${identity.code}/${fromCode}`]: null,
  });
  if (!ok) return false;
  state.friends[fromCode] = {
    code: fromCode,
    displayName: req?.displayName || fromCode,
    avatarColor: req?.avatarColor || ROOM_AVATAR_COLORS[0].hex,
    avatarInitials: req?.avatarInitials || computeAvatarInitials(fromCode),
    since: now,
    shareCampus: true,
  };
  state.incoming = state.incoming.filter((r) => r.fromCode !== fromCode);
  delete state.outgoing[fromCode];
  lastPublishedHashes.clear();
  await persistAndNotify();
  refreshFriends(true).catch(() => {});
  return true;
}

export async function declineFriendRequest(fromCode: string): Promise<void> {
  await loadFriendsState();
  const identity = state.identity;
  if (!identity) return;
  await multiPathPatch({ [`inbox/${identity.code}/${fromCode}`]: null });
  state.incoming = state.incoming.filter((r) => r.fromCode !== fromCode);
  await persistAndNotify();
}

export async function removeFriend(code: string): Promise<void> {
  await loadFriendsState();
  const identity = state.identity;
  if (!identity) return;
  await multiPathPatch({
    [`links/${identity.code}/${code}`]: null,
    [`links/${code}/${identity.code}`]: null,
    [`campus/${identity.code}/${code}`]: null,
  });
  delete state.friends[code];
  delete state.profiles[code];
  lastPublishedHashes.clear();
  await persistAndNotify();
}

export async function setFriendShareCampus(
  code: string,
  enabled: boolean,
): Promise<void> {
  await loadFriendsState();
  const identity = state.identity;
  const friend = state.friends[code];
  if (!identity || !friend) return;
  state.friends[code] = { ...friend, shareCampus: enabled };
  if (!enabled) {
    await multiPathPatch({
      [`campus/${identity.code}/${code}`]: null,
      [`profiles/${identity.code}/updatedAt`]: Date.now(),
    });
  }
  lastPublishedHashes.clear();
  await persistAndNotify();
}

/**
 * Polling leggero: inbox + links personali (2 richieste minuscole) e, per ogni amico,
 * `updatedAt` con ETag (304 quando invariato). Scarica profilo e fascia in sede solo se cambiati.
 */
export async function refreshFriends(force = false): Promise<FriendsSnapshot> {
  await loadFriendsState();
  const identity = state.identity;
  if (!identity) return cachedSnapshot;
  if (refreshInFlight) return refreshInFlight;
  if (!force && Date.now() - lastRefreshAt < MIN_REFRESH_INTERVAL_MS) {
    return cachedSnapshot;
  }

  refreshInFlight = (async () => {
    let changed = false;
    try {
      const me = identity.code;
      const [inboxRes, linksRes] = await Promise.all([
        getJson<Record<string, IncomingFriendRequest>>(`inbox/${me}`),
        getJson<Record<string, { since?: number }>>(`links/${me}`),
      ]);

      if (inboxRes.ok) {
        const list = Object.values(inboxRes.data || {}).filter(
          (r) => r && r.fromCode && !state.friends[r.fromCode],
        );
        if (JSON.stringify(list) !== JSON.stringify(state.incoming)) {
          state.incoming = list;
          changed = true;
        }
      }

      if (linksRes.ok) {
        const remote = linksRes.data || {};
        for (const code of Object.keys(remote)) {
          if (!state.friends[code]) {
            const prof = await getJson<RoomMemberProfile>(`profiles/${code}`);
            const p = prof.data;
            state.friends[code] = {
              code,
              displayName: p?.displayName || code,
              avatarColor: p?.avatarColor || ROOM_AVATAR_COLORS[0].hex,
              avatarInitials:
                p?.avatarInitials || computeAvatarInitials(p?.displayName || code),
              since: remote[code]?.since || Date.now(),
              shareCampus: true,
            };
            delete state.outgoing[code];
            lastPublishedHashes.clear();
            changed = true;
          }
        }
        for (const code of Object.keys(state.friends)) {
          if (!remote[code]) {
            delete state.friends[code];
            delete state.profiles[code];
            lastPublishedHashes.clear();
            changed = true;
          }
        }
      }

      const now = Date.now();
      for (const [code, req] of Object.entries(state.outgoing)) {
        if (now - req.sentAt > OUTGOING_EXPIRY_MS) {
          delete state.outgoing[code];
          changed = true;
        }
      }

      await Promise.all(
        Object.keys(state.friends).map(async (code) => {
          const stamp = await getJson<number>(`profiles/${code}/updatedAt`, true);
          if (!stamp.ok) return;
          if (stamp.notModified && !force && state.profiles[code]) return;
          if (
            !force &&
            state.profiles[code] &&
            typeof stamp.data === "number" &&
            stamp.data === state.profiles[code].updatedAt
          ) {
            return;
          }
          const [profRes, campusRes] = await Promise.all([
            getJson<RoomMemberProfile>(`profiles/${code}`),
            getJson<Record<string, RoomCampusWindow>>(`campus/${code}/${me}`),
          ]);
          if (!profRes.ok || !profRes.data) return;
          const prof = profRes.data;
          const days: Record<string, RoomMemberDayPlan> = {
            ...((prof.days as Record<string, RoomMemberDayPlan>) || {}),
          };
          for (const [dayKey, win] of Object.entries(campusRes.data || {})) {
            if (days[dayKey]) {
              days[dayKey] = { ...days[dayKey], campusWindow: win };
            } else {
              days[dayKey] = {
                dayIdx: Number(dayKey),
                dateIso: "",
                campusWindow: win,
                updatedAt: prof.updatedAt || now,
              };
            }
          }
          state.profiles[code] = { ...prof, days };
          const f = state.friends[code];
          if (f && (f.displayName !== prof.displayName || f.avatarColor !== prof.avatarColor)) {
            state.friends[code] = {
              ...f,
              displayName: prof.displayName || f.displayName,
              avatarColor: prof.avatarColor || f.avatarColor,
              avatarInitials: prof.avatarInitials || f.avatarInitials,
            };
          }
          changed = true;
        }),
      );

      lastRefreshAt = Date.now();
      if (changed) await persistAndNotify();
    } catch {
      // rete assente: mantieni la cache locale
    }
    return cachedSnapshot;
  })().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}


function buildPreferredOnlySnapshot(
  config: CommuterConfig | null | undefined,
  dayIdx: number | undefined,
  dir: "outbound" | "return",
): RoomTrainSnapshot | null {
  if (!config || dayIdx === undefined) return null;
  const prefs = getPreferredTrainsForDayDirection(
    config.trainPreferences,
    dir,
    dayIdx,
  );
  if (prefs.length === 0) return null;

  const homeSt =
    config.departureStation.shortName || config.departureStation.name || "";
  const romeSt =
    config.arrivalStation.shortName || config.arrivalStation.name || "Roma";
  const depSt = dir === "outbound" ? homeSt : romeSt;
  const arrSt = dir === "outbound" ? romeSt : homeSt;

  const first = prefs[0];
  const firstClean = extractCleanTrainNumber(first.trainNumber, first.label);
  if (!firstClean) return null;

  const alternatives: RoomAlternativeTrain[] = [];
  for (let i = 1; i < prefs.length; i++) {
    const p = prefs[i];
    const pClean = extractCleanTrainNumber(p.trainNumber, p.label);
    if (!pClean || pClean === firstClean) continue;
    alternatives.push({
      trainNumber: p.trainNumber || p.label || pClean,
      cleanNumber: pClean,
      departureTime: p.departureTime || "",
      arrivalTime: "",
      departureStation: depSt,
      arrivalStation: arrSt,
      isPreferred: true,
    });
  }

  return {
    trainNumber: first.trainNumber || first.label || firstClean,
    cleanNumber: firstClean,
    category: first.category,
    departureTime: first.departureTime || "",
    arrivalTime: "",
    departureStation: depSt,
    arrivalStation: arrSt,
    isPreferred: true,
    alternativeTrains: alternatives,
  };
}

function getTodayIsoLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Se per la giornata odierna esiste già un treno standard di giornata già partito (es. 06:00)
 * e più tardi nella stessa giornata (es. 10:00) lo snapshot live propone un treno successivo,
 * mantiene il treno standard di giornata come primario e sposta il treno successivo tra le alternative.
 * Non interviene se l'utente ha impostato treni preferenziali (che hanno priorità assoluta).
 */
function mergePreservingDepartedDailyStandard(
  existingSnap: RoomTrainSnapshot | null | undefined,
  freshSnap: RoomTrainSnapshot | null | undefined,
  dateIso?: string,
): RoomTrainSnapshot | null {
  if (!freshSnap) return existingSnap ?? null;
  if (!existingSnap) return freshSnap;
  if (freshSnap.isPreferred || existingSnap.isPreferred) return freshSnap;
  if (existingSnap.cleanNumber === freshSnap.cleanNumber) return freshSnap;

  const todayIso = getTodayIsoLocal();
  if (dateIso && dateIso !== todayIso) return freshSnap;

  const now = new Date();
  const nowM = now.getHours() * 60 + now.getMinutes();
  const existingDepM = parseTimeToMinutes(existingSnap.departureTime);
  const freshDepM = parseTimeToMinutes(freshSnap.departureTime);

  if (existingDepM >= 0 && freshDepM >= 0 && existingDepM < nowM && freshDepM > existingDepM) {
    const mergedAlts: RoomAlternativeTrain[] = [];
    const seen = new Set<string>([existingSnap.cleanNumber]);
    const pushAlt = (alt: RoomAlternativeTrain) => {
      if (!alt.cleanNumber || seen.has(alt.cleanNumber)) return;
      seen.add(alt.cleanNumber);
      mergedAlts.push(alt);
    };
    pushAlt({
      trainNumber: freshSnap.trainNumber,
      cleanNumber: freshSnap.cleanNumber,
      departureTime: freshSnap.departureTime,
      arrivalTime: freshSnap.arrivalTime,
      departureStation: freshSnap.departureStation,
      arrivalStation: freshSnap.arrivalStation,
      isPreferred: false,
    });
    for (const a of freshSnap.alternativeTrains || []) pushAlt(a);
    for (const a of existingSnap.alternativeTrains || []) pushAlt(a);

    return {
      ...existingSnap,
      alternativeTrains: mergedAlts,
    };
  }

  return freshSnap;
}

export function buildMyRoomTrainSnapshot(
  itinerary: CommuterItinerary | null | undefined,
  config: CommuterConfig | null | undefined,
  dayIdx?: number,
): RoomTrainSnapshot | null {
  if (!itinerary?.liveTrain || !config) return null;
  const lt = itinerary.liveTrain;
  const dir = itinerary.direction;
  const avail = itinerary.availableTrains || [];

  const dayPrefs =
    dayIdx !== undefined
      ? getPreferredTrainsForDayDirection(config.trainPreferences, dir, dayIdx)
      : [];

  const myHomeStation =
    config.departureStation.shortName || config.departureStation.name || "";
  const romeFallback =
    config.arrivalStation.shortName || config.arrivalStation.name || "Roma";
  const resolveDepStation = (t: LiveTrainInfo) =>
    dir === "outbound" ? myHomeStation : getRomeStationName(config, t, "return");
  const resolveArrStation = (t: LiveTrainInfo) =>
    dir === "outbound"
      ? getRomeStationName(config, t, "outbound")
      : myHomeStation;

  // Regola XOR di giornata coerente con l'orario reale della lezione/fascia:
  // `itinerary.liveTrain` (lt) è già stato scelto da commuterOptimizer tenendo conto dei preferiti
  // compatibili con la fascia oraria della lezione (filterPreferredByTargetWindow).
  // Quindi consideriamo attivi come preferiti di giornata SOLO quelli compatibili con la fascia
  // di `lt` (entro ±90 min), evitando che un vecchio preferito di un'altra fascia (es. 12:16 vs 07:00)
  // sostituisca il treno reale di giornata.
  const ltDepStr = lt.departureTimePlanned || lt.departureTimeActual || "";
  const ltDepM = parseTimeToMinutes(ltDepStr);
  const compatibleDayPrefs = dayPrefs.filter((pref) => {
    if (doesPreferredTrainMatchLiveTrain(pref, lt)) return true;
    const prefDepM = parseTimeToMinutes(pref.departureTime || "");
    if (ltDepM < 0 || prefDepM < 0) return false;
    return Math.abs(prefDepM - ltDepM) <= 90;
  });
  const isCompatiblePref = (t: LiveTrainInfo) =>
    compatibleDayPrefs.some((p) => doesPreferredTrainMatchLiveTrain(p, t));

  const primaryTrainNumber = lt.trainNumber;
  const primaryClean = cleanTrainDigits(lt.trainNumber);
  const primaryCategory: string | undefined = lt.category;
  const primaryDepTime = ltDepStr;
  const primaryArrTime = lt.arrivalTimePlanned || lt.arrivalTimeActual || "";
  const primaryDepStation = resolveDepStation(lt);
  const primaryArrStation = resolveArrStation(lt);
  const primaryIsPreferred = isCompatiblePref(lt);

  if (!primaryClean) return null;

  const selIdx =
    itinerary.selectedTrainIndex ??
    avail.findIndex((t) => cleanTrainDigits(t.trainNumber) === primaryClean);
  const anchorIdx = selIdx >= 0 ? selIdx : 0;
  const startIdx = Math.max(0, anchorIdx - 3);
  const endIdx = Math.min(avail.length, anchorIdx + 4);

  const alternativeTrains: RoomAlternativeTrain[] = [];
  const seenAlt = new Set<string>([primaryClean]);

  // Include eventuali altri treni preferiti compatibili con la stessa fascia oraria del giorno/direzione
  for (const pref of compatibleDayPrefs) {
    const pClean = extractCleanTrainNumber(pref.trainNumber, pref.label);
    if (!pClean || seenAlt.has(pClean)) continue;
    const matchedLive = avail.find((t) =>
      doesPreferredTrainMatchLiveTrain(pref, t),
    );
    seenAlt.add(pClean);
    alternativeTrains.push({
      trainNumber:
        matchedLive?.trainNumber || pref.trainNumber || pref.label || pClean,
      cleanNumber: pClean,
      departureTime:
        matchedLive?.departureTimePlanned ||
        matchedLive?.departureTimeActual ||
        pref.departureTime ||
        "",
      arrivalTime:
        matchedLive?.arrivalTimePlanned ||
        matchedLive?.arrivalTimeActual ||
        "",
      departureStation: matchedLive
        ? resolveDepStation(matchedLive)
        : dir === "outbound"
          ? myHomeStation
          : romeFallback,
      arrivalStation: matchedLive
        ? resolveArrStation(matchedLive)
        : dir === "outbound"
          ? romeFallback
          : myHomeStation,
      isPreferred: true,
    });
  }

  for (let i = startIdx; i < endIdx; i++) {
    const t = avail[i];
    if (!t) continue;
    const tClean = cleanTrainDigits(t.trainNumber);
    if (!tClean || seenAlt.has(tClean)) continue;
    seenAlt.add(tClean);
    alternativeTrains.push({
      trainNumber: t.trainNumber,
      cleanNumber: tClean,
      departureTime: t.departureTimePlanned || t.departureTimeActual || "",
      arrivalTime: t.arrivalTimePlanned || t.arrivalTimeActual || "",
      departureStation: resolveDepStation(t),
      arrivalStation: resolveArrStation(t),
      isPreferred: isCompatiblePref(t),
    });
  }

  return {
    trainNumber: primaryTrainNumber,
    cleanNumber: primaryClean,
    category: primaryCategory,
    departureTime: primaryDepTime,
    arrivalTime: primaryArrTime,
    departureStation: primaryDepStation,
    arrivalStation: primaryArrStation,
    isPreferred: primaryIsPreferred,
    alternativeTrains,
  };
}

export function buildMyRoomCampusWindow(
  activeClasses: ClassEvent[],
): RoomCampusWindow | null {
  if (!activeClasses || activeClasses.length === 0) return null;
  const sorted = [...activeClasses]
    .filter((c) => c.startTime && c.endTime)
    .sort(
      (a, b) =>
        parseTimeToMinutes(a.startTime || "08:30") -
        parseTimeToMinutes(b.startTime || "08:30"),
    );
  if (sorted.length === 0) return null;

  const lectures: RoomLectureBlock[] = sorted.map((c) => ({
    subject: c.subject,
    startTime: c.startTime || "08:30",
    endTime: c.endTime || "10:00",
    room: c.room || undefined,
    building: c.building || undefined,
  }));

  const firstStart = lectures[0].startTime;
  const lastEnd = lectures.reduce((latest, l) => {
    return parseTimeToMinutes(l.endTime) > parseTimeToMinutes(latest)
      ? l.endTime
      : latest;
  }, lectures[0].endTime);

  return {
    firstStart,
    lastEnd,
    lectures,
  };
}


/**
 * Pubblica (con deduplicazione tramite hash) il treno scelto e, solo per gli amici abilitati,
 * la fascia in sede del giorno. Una sola scrittura multi-path atomica; nessuna scrittura se non ci sono amici.
 */
export async function publishMyDayPlan(params: {
  dayIdx: number;
  dateIso: string;
  direction: "outbound" | "return";
  itinerary: CommuterItinerary | null;
  activeClasses: ClassEvent[];
  config: CommuterConfig | null;
}): Promise<void> {
  await loadFriendsState();
  const identity = state.identity;
  if (!identity || !params.config) return;

  const rawTrainSnap =
    buildMyRoomTrainSnapshot(params.itinerary, params.config, params.dayIdx) ??
    buildPreferredOnlySnapshot(params.config, params.dayIdx, params.direction);
  const campusWin = buildMyRoomCampusWindow(params.activeClasses);
  const dayKey = String(params.dayIdx);
  const existingDay = state.myDays[dayKey];
  const existingSameDir =
    existingDay?.dateIso === params.dateIso
      ? params.direction === "outbound"
        ? existingDay.outbound
        : existingDay.return
      : null;
  const trainSnap = mergePreservingDepartedDailyStandard(
    existingSameDir,
    rawTrainSnap,
    params.dateIso,
  );
  const dep =
    params.config.departureStation?.shortName ||
    params.config.departureStation?.name ||
    "Stazione";
  const arr =
    params.config.arrivalStation?.shortName ||
    params.config.arrivalStation?.name ||
    "Roma";

  const oppDir: "outbound" | "return" =
    params.direction === "outbound" ? "return" : "outbound";
  const existingOpp =
    (oppDir === "outbound" ? existingDay?.outbound : existingDay?.return) ??
    buildPreferredOnlySnapshot(params.config, params.dayIdx, oppDir);

  const nextDayPlan: RoomMemberDayPlan = {
    dayIdx: params.dayIdx,
    dateIso: params.dateIso,
    outbound: params.direction === "outbound" ? trainSnap : existingOpp,
    return: params.direction === "return" ? trainSnap : existingOpp,
    campusWindow: campusWin,
    updatedAt: Date.now(),
  };

  const campusFriends = Object.values(state.friends).filter(
    (f) => f.shareCampus,
  );
  const hashKey = dayKey;
  const hashPayload = JSON.stringify({
    d: nextDayPlan.dateIso,
    o: nextDayPlan.outbound,
    r: nextDayPlan.return,
    c: nextDayPlan.campusWindow,
    dep,
    arr,
    friends: Object.values(state.friends)
      .map((f) => `${f.code}:${f.shareCampus ? 1 : 0}`)
      .sort(),
  });
  if (lastPublishedHashes.get(hashKey) === hashPayload) return;

  state.myDays[dayKey] = nextDayPlan;
  state.stations = { dep, arr };
  lastPublishedHashes.set(hashKey, hashPayload);
  await persistAndNotify();

  // Pubblica sia con amici già confermati sia con richieste in uscita pendenti,
  // così chi accetta la richiesta trova immediatamente i treni aggiornati senza attese.
  if (
    Object.keys(state.friends).length === 0 &&
    Object.keys(state.outgoing).length === 0
  ) {
    return;
  }

  const now = Date.now();
  const updates: Record<string, unknown> = {
    [`profiles/${identity.code}/days/${dayKey}`]: {
      dayIdx: nextDayPlan.dayIdx,
      dateIso: nextDayPlan.dateIso,
      outbound: nextDayPlan.outbound ?? null,
      return: nextDayPlan.return ?? null,
      updatedAt: now,
    },
    [`profiles/${identity.code}/departureStationName`]: dep,
    [`profiles/${identity.code}/arrivalStationName`]: arr,
    [`profiles/${identity.code}/updatedAt`]: now,
  };
  for (const f of campusFriends) {
    updates[`campus/${identity.code}/${f.code}/${dayKey}`] = campusWin ?? null;
  }
  const ok = await multiPathPatch(updates);
  if (!ok) lastPublishedHashes.delete(hashKey);
}


function normalizeStationForCompare(name?: string): string {
  const cleaned = (name || "")
    .toLowerCase()
    .replace(/\b(stazione|f\.s\.)\b/g, "")
    .trim();
  const withoutRoma = cleaned.replace(/\broma\b/g, "").replace(/[^a-z0-9]/g, "").trim();
  if (withoutRoma) return withoutRoma;
  return cleaned.replace(/[^a-z0-9]/g, "").trim();
}

function computeBoardingDiffMinutes(myDep: string, memberDep: string): number {
  const m1 = parseTimeToMinutes(myDep);
  const m2 = parseTimeToMinutes(memberDep);
  if (m1 < 0 || m2 < 0) return 0;
  let diff = m2 - m1;
  if (diff < -720) diff += 1440;
  if (diff > 720) diff -= 1440;
  return diff;
}

/**
 * Calcola i buchi / finestre libere all'interno di una giornata universitaria.
 */
function getBusyIntervals(
  lectures: RoomLectureBlock[],
): { start: number; end: number }[] {
  const raw = lectures
    .map((l) => ({
      start: parseTimeToMinutes(l.startTime),
      end: parseTimeToMinutes(l.endTime),
    }))
    .filter((i) => i.start >= 0 && i.end > i.start)
    .sort((a, b) => a.start - b.start);

  const merged: { start: number; end: number }[] = [];
  for (const iv of raw) {
    const last = merged[merged.length - 1];
    if (!last || iv.start > last.end) {
      merged.push({ ...iv });
    } else {
      last.end = Math.max(last.end, iv.end);
    }
  }
  return merged;
}

function computeCampusOverlapWithMember(
  myCampus: RoomCampusWindow | null,
  member: RoomMemberProfile,
  memberCampus: RoomCampusWindow | null | undefined,
): RoomCampusOverlap | null {
  if (!myCampus || !memberCampus || !member.shareSchedule) return null;
  const myStart = parseTimeToMinutes(myCampus.firstStart);
  const myEnd = parseTimeToMinutes(myCampus.lastEnd);
  const memStart = parseTimeToMinutes(memberCampus.firstStart);
  const memEnd = parseTimeToMinutes(memberCampus.lastEnd);
  if (myStart < 0 || myEnd <= myStart || memStart < 0 || memEnd <= memStart) {
    return null;
  }

  const ovStart = Math.max(myStart, memStart);
  const ovEnd = Math.min(myEnd, memEnd);
  const ovMins = ovEnd - ovStart;
  if (ovMins < 15) return null;

  // Calcola le pause libere in comune all'interno della finestra di sovrapposizione
  const combinedBusy = getBusyIntervals([
    ...(myCampus.lectures || []),
    ...(memberCampus.lectures || []),
  ]);
  const commonFreeSlots: RoomTimeSlot[] = [];
  let cursor = ovStart;
  for (const b of combinedBusy) {
    if (b.end <= ovStart) continue;
    if (b.start >= ovEnd) break;
    const clampedStart = Math.max(ovStart, b.start);
    const clampedEnd = Math.min(ovEnd, b.end);
    if (clampedStart - cursor >= 20) {
      commonFreeSlots.push({
        startTime: minutesToTime(cursor),
        endTime: minutesToTime(clampedStart),
        durationMinutes: clampedStart - cursor,
      });
    }
    cursor = Math.max(cursor, clampedEnd);
  }
  if (ovEnd - cursor >= 20) {
    commonFreeSlots.push({
      startTime: minutesToTime(cursor),
      endTime: minutesToTime(ovEnd),
      durationMinutes: ovEnd - cursor,
    });
  }

  return {
    member,
    overlapStart: minutesToTime(ovStart),
    overlapEnd: minutesToTime(ovEnd),
    overlapMinutes: ovMins,
    memberFirstStart: memberCampus.firstStart,
    memberLastEnd: memberCampus.lastEnd,
    commonFreeSlots,
  };
}

/**
 * Motore principale di matching per un giorno specifico:
 * - Match esatto sul treno corrente (anche da stazioni diverse)
 * - Match sui treni alternativi nello slider (per scegliere un treno in comune)
 * - Sovrapposizione in sede + pause libere in comune
 */
export function computeRoomMatchesForDay(params: {
  room: CommuterRoomDoc | null;
  myMemberId: string | null;
  dayIdx: number;
  activeDirection: "outbound" | "return";
  myOutboundSnapshot?: RoomTrainSnapshot | null;
  myReturnSnapshot?: RoomTrainSnapshot | null;
  myActiveItinerary?: CommuterItinerary | null;
  myConfig?: CommuterConfig | null;
  myCampusWindow?: RoomCampusWindow | null;
}): RoomDayMatchesSummary {
  const empty: RoomDayMatchesSummary = {
    dayIdx: params.dayIdx,
    exactOutboundMatches: [],
    exactReturnMatches: [],
    alternativeOutboundMatches: [],
    alternativeReturnMatches: [],
    sliderPrimaryMatchesByTrain: {},
    sliderAltMatchesByTrain: {},
    campusOverlaps: [],
  };
  if (!params.room || !params.myMemberId) return empty;

  const dayKey = String(params.dayIdx);
  const myStoredDay = params.room.members?.[params.myMemberId]?.days?.[dayKey];

  const myLiveSnap = buildMyRoomTrainSnapshot(
    params.myActiveItinerary,
    params.myConfig,
    params.dayIdx,
  );
  const myOutLive =
    params.myOutboundSnapshot ??
    (params.activeDirection === "outbound" ? myLiveSnap : null);
  const myOut =
    mergePreservingDepartedDailyStandard(
      myStoredDay?.outbound,
      myOutLive,
      myStoredDay?.dateIso,
    ) ??
    myStoredDay?.outbound ??
    buildPreferredOnlySnapshot(params.myConfig, params.dayIdx, "outbound");
  const myRetLive =
    params.myReturnSnapshot ??
    (params.activeDirection === "return" ? myLiveSnap : null);
  const myRet =
    mergePreservingDepartedDailyStandard(
      myStoredDay?.return,
      myRetLive,
      myStoredDay?.dateIso,
    ) ??
    myStoredDay?.return ??
    buildPreferredOnlySnapshot(params.myConfig, params.dayIdx, "return");
  const myCampus = params.myCampusWindow ?? myStoredDay?.campusWindow ?? null;

  const otherMembers = Object.values(params.room.members || {}).filter(
    (m) => m && m.id && m.id !== params.myMemberId,
  );

  const buildDirectionMatches = (
    dir: "outbound" | "return",
    mySnap: RoomTrainSnapshot | null,
    exactOut: RoomTrainMatch[],
    altOut: RoomTrainMatch[],
  ) => {
    if (!mySnap) return;
    const hasAuthoritativeConfig = Boolean(params.myConfig);
    const rawMyDayPrefs = params.myConfig
      ? getPreferredTrainsForDayDirection(
          params.myConfig.trainPreferences,
          dir,
          params.dayIdx,
        )
      : [];
    // Filtra i preferiti della giornata mantenendo SOLO quelli compatibili con la fascia oraria
    // del treno reale di giornata (`mySnap.departureTime`, entro ±90 min), così un vecchio preferito
    // di un'altra fascia oraria (es. 12:16 quando il treno del giorno è alle 07:00) non diventa mai coincidenza.
    const snapDepM = parseTimeToMinutes(mySnap.departureTime || "");
    const myDayPrefs = rawMyDayPrefs.filter((p) => {
      const pClean = extractCleanTrainNumber(p.trainNumber, p.label);
      if (pClean && pClean === mySnap.cleanNumber) return true;
      const pDepM = parseTimeToMinutes(p.departureTime || "");
      if (snapDepM < 0 || pDepM < 0) return false;
      return Math.abs(pDepM - snapDepM) <= 90;
    });
    const myPrefNumbers = new Set(
      myDayPrefs
        .map((p) => extractCleanTrainNumber(p.trainNumber, p.label))
        .filter(Boolean),
    );

    const resolveIsMyPref = (cleanNum: string, snapFlag?: boolean) =>
      hasAuthoritativeConfig
        ? myPrefNumbers.has(cleanNum)
        : Boolean(snapFlag || myPrefNumbers.has(cleanNum));

    const myTrainsPool = [
      {
        trainNumber: mySnap.trainNumber,
        cleanNumber: mySnap.cleanNumber,
        departureTime: mySnap.departureTime,
        arrivalTime: mySnap.arrivalTime,
        departureStation: mySnap.departureStation,
        arrivalStation: mySnap.arrivalStation,
        isSelected: true,
        isPreferred: resolveIsMyPref(mySnap.cleanNumber, mySnap.isPreferred),
      },
      ...(mySnap.alternativeTrains || []).map((t) => ({
        ...t,
        isSelected: false,
        isPreferred: resolveIsMyPref(t.cleanNumber, t.isPreferred),
      })),
    ];

    // Assicura che tutti i preferiti correnti in myConfig siano presenti nel pool (anche se myStoredDay era datato)
    if (params.myConfig && myDayPrefs.length > 0) {
      const homeSt =
        params.myConfig.departureStation?.shortName ||
        params.myConfig.departureStation?.name ||
        "";
      const romeSt =
        params.myConfig.arrivalStation?.shortName ||
        params.myConfig.arrivalStation?.name ||
        "Roma";
      const seenMy = new Set(myTrainsPool.map((t) => t.cleanNumber));
      for (const pref of myDayPrefs) {
        const pClean = extractCleanTrainNumber(pref.trainNumber, pref.label);
        if (!pClean || seenMy.has(pClean)) continue;
        seenMy.add(pClean);
        myTrainsPool.push({
          trainNumber: pref.trainNumber || pref.label || pClean,
          cleanNumber: pClean,
          departureTime: pref.departureTime || "",
          arrivalTime: "",
          departureStation: dir === "outbound" ? homeSt : romeSt,
          arrivalStation: dir === "outbound" ? romeSt : homeSt,
          isSelected: false,
          isPreferred: true,
        });
      }
    }

    const myHasPreferred = hasAuthoritativeConfig
      ? myPrefNumbers.size > 0
      : myPrefNumbers.size > 0 || myTrainsPool.some((t) => t.isPreferred);
    const isMyCertified = (t: (typeof myTrainsPool)[number]) =>
      myHasPreferred ? t.isPreferred : t.isSelected;

    for (const member of otherMembers) {
      const memSnap = member.days?.[dayKey]?.[dir];
      if (!memSnap) continue;

      const memTrainsPool = [
        {
          trainNumber: memSnap.trainNumber,
          cleanNumber: memSnap.cleanNumber,
          departureTime: memSnap.departureTime,
          arrivalTime: memSnap.arrivalTime,
          departureStation: memSnap.departureStation,
          arrivalStation: memSnap.arrivalStation,
          isSelected: true,
          isPreferred: Boolean(memSnap.isPreferred),
        },
        ...(memSnap.alternativeTrains || []).map((t) => ({
          ...t,
          isSelected: false,
          isPreferred: Boolean(t.isPreferred),
        })),
      ];
      const memHasPreferred = memTrainsPool.some((t) => t.isPreferred);
      const isMemCertified = (t: (typeof memTrainsPool)[number]) =>
        memHasPreferred ? t.isPreferred : t.isSelected;

      // Popola mappe per lo slider treni nella direzione attiva:
      // nei primari solo i treni certificati di giornata dell'amico (preferenziali XOR standard)
      if (dir === params.activeDirection) {
        const pushSliderPrimary = (num: string) => {
          if (!num) return;
          if (!empty.sliderPrimaryMatchesByTrain[num]) {
            empty.sliderPrimaryMatchesByTrain[num] = [];
          }
          if (
            !empty.sliderPrimaryMatchesByTrain[num].some(
              (x) => x.id === member.id,
            )
          ) {
            empty.sliderPrimaryMatchesByTrain[num].push(member);
          }
        };
        const pushSliderAlt = (num: string) => {
          if (!num) return;
          if (!empty.sliderAltMatchesByTrain[num]) {
            empty.sliderAltMatchesByTrain[num] = [];
          }
          if (
            !empty.sliderAltMatchesByTrain[num].some(
              (x) => x.id === member.id,
            )
          ) {
            empty.sliderAltMatchesByTrain[num].push(member);
          }
        };
        for (const ft of memTrainsPool) {
          if (!ft.cleanNumber) continue;
          if (isMemCertified(ft)) {
            pushSliderPrimary(ft.cleanNumber);
          } else {
            pushSliderAlt(ft.cleanNumber);
          }
        }
      }

      // Confronto diretto: stesso numero treno (anche salendo/scendendo a stazioni diverse)
      const seenPair = new Set<string>();
      for (const mt of myTrainsPool) {
        for (const ft of memTrainsPool) {
          if (!mt.cleanNumber || mt.cleanNumber !== ft.cleanNumber) continue;
          const pairKey = `${member.id}_${mt.cleanNumber}`;
          if (seenPair.has(pairKey)) continue;
          seenPair.add(pairKey);

          const myDepM = parseTimeToMinutes(mt.departureTime);
          const memDepM = parseTimeToMinutes(ft.departureTime);
          const boardingDiff = computeBoardingDiffMinutes(
            mt.departureTime,
            ft.departureTime,
          );
          // Esclude falsi match tra treni con stesso numero ma in fasce orarie incompatibili (> 3 ore di scarto)
          if (myDepM >= 0 && memDepM >= 0 && Math.abs(boardingDiff) > 180) {
            continue;
          }

          const myCert = isMyCertified(mt);
          const memCert = isMemCertified(ft);
          const resolvedMemDepStation =
            ft.departureStation && ft.departureStation.toLowerCase() !== "stazione"
              ? ft.departureStation
              : dir === "outbound"
                ? member.departureStationName || ft.departureStation || ""
                : member.arrivalStationName || ft.departureStation || "";

          const match: RoomTrainMatch = {
            member,
            direction: dir,
            trainNumber: mt.trainNumber || ft.trainNumber,
            cleanNumber: mt.cleanNumber,
            myDepartureTime: mt.departureTime,
            myArrivalTime: mt.arrivalTime,
            myDepartureStation: mt.departureStation,
            myArrivalStation: mt.arrivalStation,
            memberDepartureTime: ft.departureTime,
            memberArrivalTime: ft.arrivalTime,
            memberDepartureStation: resolvedMemDepStation,
            memberArrivalStation: ft.arrivalStation,
            boardingDiffMinutes: boardingDiff,
            sameBoardingStation: (() => {
              const nMy = normalizeStationForCompare(mt.departureStation);
              const nMem = normalizeStationForCompare(resolvedMemDepStation);
              return Boolean(nMy && nMem && nMy === nMem);
            })(),
            isMySelectedTrain: mt.isSelected,
            isMemberSelectedTrain: ft.isSelected,
            isMyPreferredTrain: mt.isPreferred,
            isMemberPreferredTrain: ft.isPreferred,
            isMyCertifiedTrain: myCert,
            isMemberCertifiedTrain: memCert,
          };

          // Coincidenza certificata ("Sul tuo treno") SOLO quando il treno è certificato di giornata
          // (preferenziali XOR standard di giornata) per ENTRAMBI. Tutto il resto va in possibili coincidenze.
          if (myCert && memCert) {
            exactOut.push(match);
          } else {
            altOut.push(match);
          }
        }
      }
    }

    const prefScore = (m: RoomTrainMatch) =>
      (m.isMyPreferredTrain ? 2 : 0) + (m.isMemberPreferredTrain ? 1 : 0);

    // Precedenza ai treni preferiti anche tra le coincidenze esatte (con più amici)
    exactOut.sort((a, b) => {
      const pDiff = prefScore(b) - prefScore(a);
      if (pDiff !== 0) return pDiff;
      return a.member.displayName.localeCompare(b.member.displayName);
    });

    // Ordina gli alternativi dando precedenza ai treni che almeno un amico prende davvero, poi ai preferiti
    altOut.sort((a, b) => {
      const aMemCert = a.isMemberCertifiedTrain ? 1 : 0;
      const bMemCert = b.isMemberCertifiedTrain ? 1 : 0;
      if (aMemCert !== bMemCert) return bMemCert - aMemCert;
      const pDiff = prefScore(b) - prefScore(a);
      if (pDiff !== 0) return pDiff;
      if (a.isMemberSelectedTrain !== b.isMemberSelectedTrain) {
        return a.isMemberSelectedTrain ? -1 : 1;
      }
      if (a.isMySelectedTrain !== b.isMySelectedTrain) {
        return a.isMySelectedTrain ? -1 : 1;
      }
      return (
        parseTimeToMinutes(a.myDepartureTime) -
        parseTimeToMinutes(b.myDepartureTime)
      );
    });
  };

  buildDirectionMatches(
    "outbound",
    myOut,
    empty.exactOutboundMatches,
    empty.alternativeOutboundMatches,
  );
  buildDirectionMatches(
    "return",
    myRet,
    empty.exactReturnMatches,
    empty.alternativeReturnMatches,
  );

  // Calcola sovrapposizioni in facoltà e pause libere in comune
  for (const member of otherMembers) {
    const overlap = computeCampusOverlapWithMember(
      myCampus,
      member,
      member.days?.[dayKey]?.campusWindow,
    );
    if (overlap) {
      empty.campusOverlaps.push(overlap);
    }
  }
  empty.campusOverlaps.sort((a, b) => b.overlapMinutes - a.overlapMinutes);

  return empty;
}

export interface FriendChosenTrainMember {
  member: RoomMemberProfile;
  departureTime: string;
  arrivalTime: string;
  departureStation: string;
  arrivalStation: string;
  isPreferred: boolean;
}

export interface FriendChosenTrainGroup {
  cleanNumber: string;
  trainNumber: string;
  direction: "outbound" | "return";
  hasPreferred: boolean;
  earliestDepartureTime: string;
  members: FriendChosenTrainMember[];
}

/**
 * Restituisce i treni scelti dagli amici (preferenziali XOR standard di giornata)
 * per uno specifico giorno e direzione, raggruppando sotto lo stesso treno
 * tutti gli amici che lo prendono, indipendentemente dalle coincidenze dell'utente.
 */
export function getFriendsChosenTrainsForDay(params: {
  room: CommuterRoomDoc | null;
  myMemberId: string | null;
  dayIdx: number;
  direction: "outbound" | "return";
}): FriendChosenTrainGroup[] {
  const { room, myMemberId, dayIdx, direction } = params;
  if (!room || !myMemberId) return [];

  const dayKey = String(dayIdx);
  const otherMembers = Object.values(room.members || {}).filter(
    (m) => m && m.id && m.id !== myMemberId,
  );

  const map = new Map<string, FriendChosenTrainGroup>();

  for (const member of otherMembers) {
    const memSnap = member.days?.[dayKey]?.[direction];
    if (!memSnap) continue;

    const pool = [
      {
        trainNumber: memSnap.trainNumber,
        cleanNumber: memSnap.cleanNumber,
        departureTime: memSnap.departureTime,
        arrivalTime: memSnap.arrivalTime,
        departureStation: memSnap.departureStation,
        arrivalStation: memSnap.arrivalStation,
        isSelected: true,
        isPreferred: Boolean(memSnap.isPreferred),
      },
      ...(memSnap.alternativeTrains || []).map((t) => ({
        ...t,
        isSelected: false,
        isPreferred: Boolean(t.isPreferred),
      })),
    ];

    const hasPref = pool.some((t) => t.isPreferred);
    const chosenForMember = hasPref
      ? pool.filter((t) => t.isPreferred)
      : pool.filter((t) => t.isSelected);

    const seenForMember = new Set<string>();
    for (const t of chosenForMember) {
      if (!t.cleanNumber || seenForMember.has(t.cleanNumber)) continue;
      seenForMember.add(t.cleanNumber);

      const entry: FriendChosenTrainMember = {
        member,
        departureTime: t.departureTime || "",
        arrivalTime: t.arrivalTime || "",
        departureStation: t.departureStation || "",
        arrivalStation: t.arrivalStation || "",
        isPreferred: Boolean(t.isPreferred),
      };

      const existing = map.get(t.cleanNumber);
      if (existing) {
        if (!existing.members.some((x) => x.member.id === member.id)) {
          existing.members.push(entry);
        }
        if (entry.isPreferred) existing.hasPreferred = true;
        const curM = parseTimeToMinutes(existing.earliestDepartureTime);
        const newM = parseTimeToMinutes(entry.departureTime);
        if (newM >= 0 && (curM < 0 || newM < curM)) {
          existing.earliestDepartureTime = entry.departureTime;
        }
      } else {
        map.set(t.cleanNumber, {
          cleanNumber: t.cleanNumber,
          trainNumber: t.trainNumber || t.cleanNumber,
          direction,
          hasPreferred: entry.isPreferred,
          earliestDepartureTime: entry.departureTime,
          members: [entry],
        });
      }
    }
  }

  const groups = Array.from(map.values());
  for (const g of groups) {
    g.members.sort((a, b) => {
      const mDiff =
        parseTimeToMinutes(a.departureTime) -
        parseTimeToMinutes(b.departureTime);
      if (mDiff !== 0) return mDiff;
      return a.member.displayName.localeCompare(b.member.displayName);
    });
  }
  groups.sort((a, b) => {
    const mDiff =
      parseTimeToMinutes(a.earliestDepartureTime) -
      parseTimeToMinutes(b.earliestDepartureTime);
    if (mDiff !== 0) return mDiff;
    return b.members.length - a.members.length;
  });

  return groups;
}

export function formatBoardingRelationLabel(match: RoomTrainMatch): string {
  if (match.sameBoardingStation) {
    return `Stessa stazione (${match.memberDepartureStation}) · ${match.memberDepartureTime}`;
  }
  if (match.boardingDiffMinutes > 0) {
    return `Sale a ${match.memberDepartureStation} alle ${match.memberDepartureTime} (+${match.boardingDiffMinutes}m dopo di te)`;
  }
  if (match.boardingDiffMinutes < 0) {
    return `Già a bordo da ${match.memberDepartureStation} (${match.memberDepartureTime})`;
  }
  return `Da ${match.memberDepartureStation} alle ${match.memberDepartureTime}`;
}

