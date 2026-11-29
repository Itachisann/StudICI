/**
 * Conteggio dei semafori reali (OpenStreetMap `highway=traffic_signals`) lungo un percorso.
 *
 * - Query Overpass sulla polilinea semplificata (`around:` su tracciato), con User-Agent e server alternativo.
 * - Timeout breve per server; nessun blocco del chiamante: le funzioni `getCached...` sono sincrone,
 *   restituiscono il valore in cache (o `null`) e, se manca, avviano il recupero in background.
 * - Cache persistente su disco per percorso (chiave da coordinate arrotondate, nessuna scadenza breve).
 * - In caso di errore restituisce sempre `null`: il chiamante mantiene la stima precedente.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

export interface PathPoint {
  lat: number;
  lon: number;
}

const STORAGE_KEY = "studici_traffic_signals_v1";
const STORAGE_TTL_MS = 365 * 24 * 60 * 60 * 1000; // i semafori cambiano raramente
const MAX_STORED_ENTRIES = 200;
const NEGATIVE_CACHE_MS = 15 * 60 * 1000; // dopo un errore non ritenta per 15 minuti
const REQUEST_TIMEOUT_MS = 5000;
const AROUND_RADIUS_M = 12;
const CLUSTER_RADIUS_M = 30; // unisce i nodi semaforici delle due carreggiate dello stesso incrocio
const MAX_QUERY_POINTS = 40;
const MIN_POINT_STEP_M = 250;

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];
const OSRM_ENDPOINT = "https://routing.openstreetmap.de/routed-car/route/v1/driving";
const USER_AGENT = "StudICI-Mobile/1.8 (Sapienza; iOS)";

interface StoredEntry {
  c: number;
  t: number;
}

const memoryCache = new Map<string, StoredEntry>();
const inFlight = new Map<string, Promise<number | null>>();
const failedAt = new Map<string, number>();
let storageLoaded = false;
let storageLoadPromise: Promise<void> | null = null;

function ensureStorageLoaded(): Promise<void> {
  if (storageLoaded) return Promise.resolve();
  if (!storageLoadPromise) {
    storageLoadPromise = (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Record<string, StoredEntry>;
          const now = Date.now();
          for (const [k, v] of Object.entries(parsed)) {
            if (
              v &&
              typeof v.c === "number" &&
              typeof v.t === "number" &&
              now - v.t < STORAGE_TTL_MS
            ) {
              if (!memoryCache.has(k)) memoryCache.set(k, v);
            }
          }
        }
      } catch {
        // cache illeggibile: si riparte vuoti
      } finally {
        storageLoaded = true;
      }
    })();
  }
  return storageLoadPromise;
}

async function persistStorage(): Promise<void> {
  try {
    const entries = Array.from(memoryCache.entries()).slice(-MAX_STORED_ENTRIES);
    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(Object.fromEntries(entries)),
    );
  } catch {
    // best effort
  }
}

function haversineM(a: PathPoint, b: PathPoint): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function simplifyPath(points: PathPoint[]): PathPoint[] {
  if (points.length <= 2) return points;
  const kept: PathPoint[] = [points[0]];
  let acc = 0;
  for (let i = 1; i < points.length - 1; i++) {
    acc += haversineM(points[i - 1], points[i]);
    if (acc >= MIN_POINT_STEP_M) {
      kept.push(points[i]);
      acc = 0;
    }
  }
  kept.push(points[points.length - 1]);
  if (kept.length <= MAX_QUERY_POINTS) return kept;
  const step = (kept.length - 1) / (MAX_QUERY_POINTS - 1);
  const sampled: PathPoint[] = [];
  for (let i = 0; i < MAX_QUERY_POINTS; i++) {
    sampled.push(kept[Math.round(i * step)]);
  }
  return sampled;
}

function pathLengthKm(points: PathPoint[]): number {
  let m = 0;
  for (let i = 1; i < points.length; i++) m += haversineM(points[i - 1], points[i]);
  return m / 1000;
}

function roundCoord(n: number, decimals = 3): string {
  return n.toFixed(decimals);
}

function buildPathKey(points: PathPoint[]): string {
  const first = points[0];
  const last = points[points.length - 1];
  const mid = points[Math.floor(points.length / 2)];
  const lenBucket = Math.round(pathLengthKm(points) * 2) / 2;
  return `p:${roundCoord(first.lat)},${roundCoord(first.lon)}|${roundCoord(mid.lat)},${roundCoord(mid.lon)}|${roundCoord(last.lat)},${roundCoord(last.lon)}|${lenBucket}`;
}

function clusterCount(nodes: PathPoint[]): number {
  const clusters: PathPoint[] = [];
  for (const n of nodes) {
    if (!clusters.some((c) => haversineM(c, n) <= CLUSTER_RADIUS_M)) {
      clusters.push(n);
    }
  }
  return clusters.length;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    return res.ok ? res : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function queryOverpassSignals(points: PathPoint[]): Promise<number | null> {
  const coords = points
    .map((p) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`)
    .join(",");
  const query = `[out:json][timeout:6];node(around:${AROUND_RADIUS_M},${coords})["highway"="traffic_signals"];out skel;`;
  const body = `data=${encodeURIComponent(query)}`;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    const res = await fetchWithTimeout(endpoint, {
      method: "POST",
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    });
    if (!res) continue;
    try {
      const json = await res.json();
      const elements = Array.isArray(json?.elements) ? json.elements : [];
      const nodes: PathPoint[] = elements
        .filter(
          (e: any) => typeof e?.lat === "number" && typeof e?.lon === "number",
        )
        .map((e: any) => ({ lat: e.lat, lon: e.lon }));
      return clusterCount(nodes);
    } catch {
      // risposta non valida: prova il server successivo
    }
  }
  return null;
}

async function fetchOsrmPath(
  origin: PathPoint,
  dest: PathPoint,
): Promise<PathPoint[] | null> {
  const url = `${OSRM_ENDPOINT}/${origin.lon},${origin.lat};${dest.lon},${dest.lat}?overview=simplified&geometries=geojson&steps=false`;
  const res = await fetchWithTimeout(url, { headers: { "User-Agent": USER_AGENT } });
  if (!res) return null;
  try {
    const json = await res.json();
    const coords = json?.routes?.[0]?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) return null;
    return coords
      .filter((c: any) => Array.isArray(c) && c.length >= 2)
      .map((c: number[]) => ({ lon: c[0], lat: c[1] }));
  } catch {
    return null;
  }
}

function scheduleFetch(
  key: string,
  resolvePath: () => Promise<PathPoint[] | null>,
): void {
  if (inFlight.has(key)) return;
  const failed = failedAt.get(key);
  if (failed && Date.now() - failed < NEGATIVE_CACHE_MS) return;

  const task = (async (): Promise<number | null> => {
    try {
      const rawPath = await resolvePath();
      if (!rawPath || rawPath.length < 2) {
        failedAt.set(key, Date.now());
        return null;
      }
      const count = await queryOverpassSignals(simplifyPath(rawPath));
      if (count === null) {
        failedAt.set(key, Date.now());
        return null;
      }
      memoryCache.set(key, { c: count, t: Date.now() });
      void persistStorage();
      return count;
    } catch {
      failedAt.set(key, Date.now());
      return null;
    } finally {
      inFlight.delete(key);
    }
  })();
  inFlight.set(key, task);
}

/**
 * Semafori lungo un tracciato noto (es. polilinea di una tratta bus).
 * Sincrona: `null` se non ancora in cache (il recupero parte in background).
 */
export function getCachedTrafficSignals(
  path: PathPoint[] | undefined | null,
): number | null {
  if (!path || path.length < 2) return null;
  void ensureStorageLoaded();
  const simplified = simplifyPath(path);
  const key = buildPathKey(simplified);
  const hit = memoryCache.get(key);
  if (hit) return hit.c;
  if (!storageLoaded) {
    // al primo avvio attende il caricamento da disco prima di decidere se interrogare la rete
    void ensureStorageLoaded().then(() => {
      if (!memoryCache.has(key)) scheduleFetch(key, async () => path);
    });
    return null;
  }
  scheduleFetch(key, async () => path);
  return null;
}

/**
 * Semafori lungo il percorso auto origine → destinazione (traccia ricavata da OSRM solo in caso di cache mancante).
 * Sincrona: `null` se non ancora in cache (il recupero parte in background).
 */
export function getCachedTrafficSignalsForRoute(
  originLat: number,
  originLon: number,
  destLat: number,
  destLon: number,
): number | null {
  if (
    ![originLat, originLon, destLat, destLon].every(
      (n) => typeof n === "number" && Number.isFinite(n),
    )
  ) {
    return null;
  }
  void ensureStorageLoaded();
  const key = `od:${originLat.toFixed(3)},${originLon.toFixed(3)}>${destLat.toFixed(3)},${destLon.toFixed(3)}`;
  const hit = memoryCache.get(key);
  if (hit) return hit.c;
  const start = () =>
    scheduleFetch(key, () =>
      fetchOsrmPath(
        { lat: originLat, lon: originLon },
        { lat: destLat, lon: destLon },
      ),
    );
  if (!storageLoaded) {
    void ensureStorageLoaded().then(() => {
      if (!memoryCache.has(key)) start();
    });
    return null;
  }
  start();
  return null;
}
