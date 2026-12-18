import { AppTheme, CARD_RADIUS } from "@/constants/theme";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useIsFocused } from "@react-navigation/native";
import * as Location from "expo-location";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import {
  findMatchingDepartureInBoard,
  getLineBadgeColor,
  getStationTransitBoard,
  getTransitModeIcon,
  minsToHHMM,
  parseHHMMToMins,
  TransitBoardResult,
  TransitDepartureItem,
} from "../utils/transitBoardService";
import { TransitDepartureModal } from "./TransitDepartureModal";

export interface OptimalTransitTimingUpdate {
  startTime: string;
  endTime: string;
  durationMinutes: number;
  walkBeforeMinutes?: number;
  inVehicleMinutes?: number;
  walkAfterMinutes?: number;
  busDepartureTime?: string;
  busAlightingTime?: string;
  coincidenceAvailableFromTime?: string;
  firstAvailableDepartureTime?: string;
  /** True quando nessun mezzo urbano arriva in tempo per il treno selezionato */
  noOnTimeTransit?: boolean;
  line: string;
  directLines?: string[];
  lastUsefulDeparture?: TransitDepartureItem;
  isLiveContext?: boolean;
  originMode?: "station_or_campus" | "current_location";
}

function getDepartureTransitSpanMinutes(dep: TransitDepartureItem): number {
  if (dep.legs && dep.legs.length > 1) {
    const firstDepM = parseHHMMToMins(
      dep.legs[0]?.departureTime || dep.estimatedTime || dep.scheduledTime,
    );
    const lastArrM = parseHHMMToMins(
      dep.legs[dep.legs.length - 1]?.arrivalTime || dep.alightingTime,
    );
    if (firstDepM >= 0 && lastArrM >= 0) {
      let diff = lastArrM - firstDepM;
      if (diff < -720) diff += 1440;
      if (diff > 0 && diff < 360) return diff;
    }
  }
  return typeof dep.inVehicleMinutes === "number" && dep.inVehicleMinutes > 0
    ? dep.inVehicleMinutes
    : Math.max(1, dep.durationMinutes - (dep.walkAfterMinutes || 0));
}

function toOptimalTimingUpdate(
  board: TransitBoardResult,
  useLive: boolean,
  visibleLines?: string[],
  minDepartureTime?: string,
  visibleDepartures?: TransitDepartureItem[],
): OptimalTransitTimingUpdate | null {
  const opt =
    board.optimalDeparture ||
    board.departures.find((d) => d.isOptimal) ||
    board.departures[0];
  if (!opt) return null;
  const busDepTime = opt.estimatedTime || opt.scheduledTime;
  const walkBefore = Math.max(0, opt.walkBeforeMinutes || 0);
  const walkAfter = Math.max(0, opt.walkAfterMinutes || 0);
  const inVehicle =
    typeof opt.inVehicleMinutes === "number" && opt.inVehicleMinutes > 0
      ? opt.inVehicleMinutes
      : Math.max(1, opt.durationMinutes - walkAfter);
  const busDepMins = parseHHMMToMins(busDepTime);
  const userStartTime =
    busDepMins >= 0 && walkBefore > 0
      ? minsToHHMM(busDepMins - walkBefore)
      : busDepTime;
  const busAlightTime =
    busDepMins >= 0
      ? minsToHHMM(busDepMins + inVehicle)
      : opt.alightingTime || opt.arrivalTime;
  const totalDoorToDoor =
    typeof opt.totalDoorToDoorMinutes === "number" &&
    opt.totalDoorToDoorMinutes > 0
      ? opt.totalDoorToDoorMinutes
      : walkBefore + inVehicle + walkAfter;

  const listForFirst =
    visibleDepartures && visibleDepartures.length > 0
      ? visibleDepartures
      : board.departures;
  let earliestBusMins = busDepMins >= 0 ? busDepMins : Infinity;
  let earliestUserLeaveMins =
    busDepMins >= 0 ? Math.max(0, busDepMins - walkBefore) : Infinity;
  let firstAvailDepStr = busDepTime;

  for (const dep of listForFirst) {
    const dStr = dep.estimatedTime || dep.scheduledTime;
    const dM = parseHHMMToMins(dStr);
    if (dM < 0) continue;
    const dWalkBefore = Math.max(0, dep.walkBeforeMinutes || 0);
    const dLeaveM = Math.max(0, dM - dWalkBefore);
    if (dM < earliestBusMins) {
      earliestBusMins = dM;
      firstAvailDepStr = dStr;
    }
    if (dLeaveM < earliestUserLeaveMins) {
      earliestUserLeaveMins = dLeaveM;
    }
  }

  const minDepAnchorMins = minDepartureTime
    ? parseHHMMToMins(minDepartureTime)
    : -1;
  const windowAnchorMins =
    minDepAnchorMins >= 0
      ? Math.min(
          minDepAnchorMins,
          Number.isFinite(earliestUserLeaveMins)
            ? earliestUserLeaveMins
            : minDepAnchorMins,
        )
      : Number.isFinite(earliestUserLeaveMins)
        ? earliestUserLeaveMins
        : busDepMins;
  const coincidenceAvailableFromTime =
    windowAnchorMins >= 0 ? minsToHHMM(windowAnchorMins) : userStartTime;

  return {
    startTime: userStartTime,
    endTime: opt.arrivalTime,
    durationMinutes: totalDoorToDoor,
    walkBeforeMinutes: walkBefore,
    inVehicleMinutes: inVehicle,
    walkAfterMinutes: walkAfter,
    busDepartureTime: busDepTime,
    busAlightingTime: busAlightTime,
    coincidenceAvailableFromTime,
    firstAvailableDepartureTime: firstAvailDepStr,
    line: opt.line,
    directLines:
      visibleLines && visibleLines.length > 0
        ? visibleLines
        : board.directLines,
    lastUsefulDeparture: board.lastUsefulDeparture,
    isLiveContext: useLive,
  };
}

function getHalfHourDepartures(
  departures: TransitDepartureItem[],
): TransitDepartureItem[] {
  if (departures.length === 0) return [];
  const firstDep = departures[0];
  const baseMins = parseHHMMToMins(
    firstDep.estimatedTime || firstDep.scheduledTime,
  );
  if (baseMins < 0) return departures.slice(0, 5);

  return departures.filter((d) => {
    const dMins = parseHHMMToMins(d.estimatedTime || d.scheduledTime);
    if (dMins < 0) return true;
    let diff = dMins - baseMins;
    if (diff < -720) diff += 1440;
    return diff >= 0 && diff <= 30;
  });
}

const TRANSIT_LIVE_LOCK_STORAGE_KEY = "@studici_transit_live_lock_v1";
const LIVE_LOCK_SAFETY_TIMEOUT_MS = 25 * 60 * 1000; // +25 minuti di sicurezza oltre l'arrivo previsto

interface TransitLiveLockRecord {
  routeKey: string;
  mode: "auto_last_useful" | "manual_track";
  targetTripId: string;
  targetLine: string;
  targetScheduledTime: string;
  targetHeadsign?: string;
  expectedArrivalMs: number;
  safetyTimeoutMs: number;
  lockedAtMs: number;
  frozenDepartures: TransitDepartureItem[];
}

function computeDepartureArrivalMs(
  dep: TransitDepartureItem,
  refNowMs: number,
): number {
  const refDate = new Date(refNowMs);
  const nowMins = refDate.getHours() * 60 + refDate.getMinutes();
  const depStr = dep.estimatedTime || dep.scheduledTime;
  const depMins = parseHHMMToMins(depStr);
  const arrStr = dep.arrivalTime || dep.alightingTime;
  let arrMins = parseHHMMToMins(arrStr);
  if (arrMins < 0 && depMins >= 0) {
    const span = Math.max(
      5,
      dep.totalDoorToDoorMinutes || dep.durationMinutes || getDepartureTransitSpanMinutes(dep),
    );
    arrMins = (depMins + span) % 1440;
  }
  if (arrMins < 0) return refNowMs + 30 * 60 * 1000;
  let diffMins = arrMins - nowMins;
  if (diffMins < -720) diffMins += 1440;
  if (diffMins > 720) diffMins -= 1440;
  return refNowMs + diffMins * 60 * 1000;
}

function formatMsToHHMM(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

async function readTransitLiveLock(
  routeKey: string,
): Promise<TransitLiveLockRecord | null> {
  try {
    const raw = await AsyncStorage.getItem(TRANSIT_LIVE_LOCK_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, TransitLiveLockRecord>;
    const rec = map?.[routeKey];
    if (!rec || !Array.isArray(rec.frozenDepartures)) return null;
    return rec;
  } catch {
    return null;
  }
}

async function writeTransitLiveLock(
  record: TransitLiveLockRecord,
): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(TRANSIT_LIVE_LOCK_STORAGE_KEY);
    const map: Record<string, TransitLiveLockRecord> = raw
      ? JSON.parse(raw)
      : {};
    // Pulisce eventuali lock scaduti di altre tratte
    const nowMs = Date.now();
    for (const k of Object.keys(map)) {
      const item = map[k];
      if (!item || nowMs >= item.safetyTimeoutMs) {
        delete map[k];
      }
    }
    map[record.routeKey] = record;
    await AsyncStorage.setItem(
      TRANSIT_LIVE_LOCK_STORAGE_KEY,
      JSON.stringify(map),
    );
  } catch {
    // ignore storage errors
  }
}

async function clearTransitLiveLock(routeKey: string): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(TRANSIT_LIVE_LOCK_STORAGE_KEY);
    if (!raw) return;
    const map = JSON.parse(raw) as Record<string, TransitLiveLockRecord>;
    if (map && routeKey in map) {
      delete map[routeKey];
      await AsyncStorage.setItem(
        TRANSIT_LIVE_LOCK_STORAGE_KEY,
        JSON.stringify(map),
      );
    }
  } catch {
    // ignore storage errors
  }
}

function getEffectiveAlightingTime(dep: TransitDepartureItem): string {
  const depStr = dep.estimatedTime || dep.scheduledTime;
  const depMins = parseHHMMToMins(depStr);
  const rideMins = getDepartureTransitSpanMinutes(dep);
  if (depMins >= 0 && rideMins > 0) {
    return minsToHHMM(depMins + rideMins);
  }
  return dep.alightingTime || dep.arrivalTime || "";
}

function isTripAlreadyArrivedToday(
  dep: TransitDepartureItem,
  isToday: boolean,
  refNowMs: number,
): boolean {
  if (!isToday) return false;
  const alightStr = getEffectiveAlightingTime(dep);
  const arrMins = parseHHMMToMins(alightStr || dep.arrivalTime);
  if (arrMins < 0) return false;
  const nowDate = new Date(refNowMs);
  const curMins = nowDate.getHours() * 60 + nowDate.getMinutes();
  let diff = arrMins - curMins;
  if (diff < -720) diff += 1440;
  if (diff > 720) diff -= 1440;
  return diff <= 0;
}

function sliceDeparturesByLevel(
  departures: TransitDepartureItem[],
  halfHourList: TransitDepartureItem[],
  level: ExpansionLevel,
  direction: "to_campus" | "to_station",
  hasLineFilter: boolean,
  boardData: TransitBoardResult | null,
  hasMinDepartureConstraint: boolean,
  isLiveMode: boolean,
): TransitDepartureItem[] {
  if (departures.length <= 3) return departures;
  // Per le corse non live, l'espansione procede SOLO in avanti fino a massimo +30 minuti
  if (!isLiveMode) {
    if (level !== "collapsed") {
      return halfHourList.length > 0
        ? halfHourList
        : departures.slice(0, Math.min(departures.length, 3));
    }
  } else {
    if (level === "full") return departures;
    if (level === "half_hour") {
      const count = Math.max(3, halfHourList.length);
      return departures.slice(0, count);
    }
  }
  // In andata o nel ritorno standard (a partire dalla fine lezione):
  // mostra le prime 3 corse a partire da quel momento, aggiungendo la corsa consigliata se è oltre la 3ª.
  if (direction === "to_campus" || hasMinDepartureConstraint) {
    const top3 = departures.slice(0, 3);
    if (
      !hasLineFilter &&
      boardData?.optimalDeparture &&
      !top3.some((d) => d.id === boardData.optimalDeparture?.id)
    ) {
      const opt = departures.find(
        (d) => d.id === boardData.optimalDeparture?.id,
      );
      if (opt) return [...top3, opt];
    }
    return top3;
  }
  if (!hasLineFilter && boardData) {
    const optIdx = boardData.optimalIndex ?? 0;
    const startIdx = Math.max(0, Math.min(optIdx - 1, departures.length - 3));
    return departures.slice(startIdx, startIdx + 3);
  }
  return departures.slice(0, 3);
}

interface TransitBoardCardProps {
  stationName: string;
  stationCoords?: { lat: number; lng: number };
  targetCoords?: { lat: number; lng: number };
  targetName?: string;
  targetDate?: string;
  targetTime?: string;
  direction?: "to_campus" | "to_station";
  theme: AppTheme;
  isToday?: boolean;
  /** Etichetta del giorno attualmente selezionato nel selettore orizzontale (es. "LUN", "GIO") */
  selectedDayLabel?: string;
  /** True solo quando l'architettura delle lezioni e dei treni è in modalità live attiva */
  isLiveContext?: boolean;
  /** Vincolo orario di arrivo a destinazione (partenza treno per ritorno, inizio lezione per andata) */
  constraintTime?: string;
  /** Orario minimo di salita sul mezzo (arrivo del treno in stazione per l'andata) */
  minDepartureTime?: string;
  /** Anticipo richiesto a destinazione prima del vincolo (anticipo in aula o buffer stazione) */
  arrivalBufferMinutes?: number;
  /** In uscita anticipata durante la lezione, calibra a ritroso dal treno per perdere meno minuti possibile */
  preferLatestBeforeDeadline?: boolean;
  /** Timestamp sincronizzato con il ciclo di refresh ogni 60s della sezione treni */
  refreshTimestamp?: number;
  /** Tabellone già risolto dal commuterOptimizer per azzerare la doppia chiamata iniziale */
  prefetchedBoard?: TransitBoardResult;
  /** Callback per aggiornare dinamicamente l'orario e la durata sulla card esterna della tappa */
  onOptimalDepartureResolved?: (update: OptimalTransitTimingUpdate) => void;
  /** Modalità di partenza di default al mount (senza flash né animazioni di transizione) */
  defaultOriginMode?: "station_or_campus" | "current_location";
  /** Callback notificata al cambio di origine tra sede/stazione e posizione GPS */
  onOriginModeChange?: (mode: "station_or_campus" | "current_location") => void;
  /** Treno successivo disponibile (usato nel banner quando nessun mezzo arriva in tempo al treno corrente) */
  nextTrainOption?: {
    trainNumber: string;
    departureTime: string;
  };
  /** Numero binario di salita/discesa del treno per calcolare dinamicamente il tratto a piedi binario <-> fermata */
  trainPlatform?: string;
  /** Callback chiamata quando l'utente preme "Passa al prossimo" nel banner di mancata coincidenza */
  onSelectNextTrain?: (trainNumber: string) => void;
}

export type ExpansionLevel = "collapsed" | "half_hour" | "full";

// In-memory cache LRU con TTL per cambi istantanei (0ms) tra andata/ritorno e lezioni target
const MAX_TRANSIT_CARD_CACHE_ENTRIES = 20;
const transitBoardMemoryCache = new Map<
  string,
  { data: TransitBoardResult; ts: number }
>();

// Cache breve (60s) dell'ultimo fix GPS valido per avvio istantaneo in modalità GPS
let lastGpsFixCache: {
  coords: { lat: number; lng: number };
  city: string | null;
  address: string | null;
  ts: number;
} | null = null;

function getFreshLastGpsFix() {
  if (!lastGpsFixCache) return null;
  if (Date.now() - lastGpsFixCache.ts >= 60_000) {
    lastGpsFixCache = null;
    return null;
  }
  return lastGpsFixCache;
}

export function clearTransitCardMemoryCache(): void {
  transitBoardMemoryCache.clear();
}

function getTransitCardMemoryCache(
  key: string,
  isLive: boolean,
): TransitBoardResult | null {
  const entry = transitBoardMemoryCache.get(key);
  if (!entry) return null;
  const ttl = isLive ? 45_000 : 600_000;
  if (Date.now() - entry.ts >= ttl) {
    transitBoardMemoryCache.delete(key);
    return null;
  }
  // Aggiorna ordine LRU
  transitBoardMemoryCache.delete(key);
  transitBoardMemoryCache.set(key, entry);
  return entry.data;
}

function setTransitCardMemoryCache(
  key: string,
  data: TransitBoardResult,
): void {
  if (transitBoardMemoryCache.has(key)) {
    transitBoardMemoryCache.delete(key);
  }
  transitBoardMemoryCache.set(key, { data, ts: Date.now() });
  while (transitBoardMemoryCache.size > MAX_TRANSIT_CARD_CACHE_ENTRIES) {
    const oldestKey = transitBoardMemoryCache.keys().next().value;
    if (oldestKey === undefined) break;
    transitBoardMemoryCache.delete(oldestKey);
  }
}

export const TransitBoardCard: React.FC<TransitBoardCardProps> = ({
  stationName,
  stationCoords,
  targetCoords,
  targetName,
  targetDate,
  targetTime,
  direction = "to_campus",
  theme,
  isToday = true,
  selectedDayLabel,
  isLiveContext = false,
  constraintTime,
  minDepartureTime,
  arrivalBufferMinutes,
  preferLatestBeforeDeadline = false,
  refreshTimestamp,
  prefetchedBoard,
  onOptimalDepartureResolved,
  defaultOriginMode = "station_or_campus",
  onOriginModeChange,
  nextTrainOption,
  trainPlatform,
  onSelectNextTrain,
}) => {
  const isFocused = useIsFocused();
  const effectiveArrivalBuffer = Math.max(
    0,
    typeof arrivalBufferMinutes === "number"
      ? arrivalBufferMinutes
      : direction === "to_station"
        ? 5
        : 0,
  );
  const [trafficColWidth, setTrafficColWidth] = useState<number>(92);
  const [rightMinutesWidth, setRightMinutesWidth] = useState<number>(42);
  const defaultOriginContextKey = `${direction}|${targetDate || ""}`;
  const [manualOriginOverride, setManualOriginOverride] = useState<{
    contextKey: string;
    mode: "station_or_campus" | "current_location";
  } | null>(null);
  const originMode: "station_or_campus" | "current_location" =
    manualOriginOverride &&
    manualOriginOverride.contextKey === defaultOriginContextKey
      ? manualOriginOverride.mode
      : defaultOriginMode;
  const [userCoords, setUserCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(() => getFreshLastGpsFix()?.coords ?? null);
  const [detectedCity, setDetectedCity] = useState<string | null>(
    () => getFreshLastGpsFix()?.city ?? null,
  );
  const [detectedAddress, setDetectedAddress] = useState<string | null>(
    () => getFreshLastGpsFix()?.address ?? null,
  );
  const [isLocating, setIsLocating] = useState<boolean>(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  // Controllo preventivo: la logica live è attiva SOLO se il giorno selezionato nel selettore orizzontale corrisponde ad oggi
  // E se il contesto non è forzato su programmato (es. lezioni in corso o già concluse per cui si mostrano le linee programmate)
  const isSelectedDayActiveToday = Boolean(isToday);
  const canUseLive = isSelectedDayActiveToday && isLiveContext !== false;

  const isCurrentLocOrigin = originMode === "current_location";
  const gpsCoordsKey =
    isCurrentLocOrigin && userCoords
      ? `gps:${userCoords.lat.toFixed(4)},${userCoords.lng.toFixed(4)}`
      : "";
  const stableStationKey =
    isCurrentLocOrigin && direction !== "to_station"
      ? gpsCoordsKey || "gps:pending"
      : stationName;
  const stableTargetKey =
    isCurrentLocOrigin && direction === "to_station"
      ? gpsCoordsKey || "gps:pending"
      : targetName;
  const activeQueryKey = `${direction}|${stableStationKey}|${stableTargetKey}|${targetDate || ""}|${canUseLive ? "live" : targetTime || "now"}|${constraintTime || ""}|${minDepartureTime || ""}|buf:${effectiveArrivalBuffer}|${preferLatestBeforeDeadline ? "late" : "std"}`;
  const activeCacheKey = `${direction}_${stableStationKey}_${stableTargetKey}_${canUseLive ? "live" : targetTime || "now"}_${targetDate || ""}_${constraintTime || ""}_${minDepartureTime || ""}_buf${effectiveArrivalBuffer}_${preferLatestBeforeDeadline ? "late" : "std"}_${isCurrentLocOrigin ? gpsCoordsKey : "default"}`;
  const synchronousMemoryCached = getTransitCardMemoryCache(
    activeCacheKey,
    canUseLive,
  );

  const normStr = (s?: string) => (s || "").trim().toLowerCase();
  const prefetchedMatchesCurrent = Boolean(
    prefetchedBoard &&
    !isCurrentLocOrigin &&
    (prefetchedBoard.departures?.length ?? 0) > 0 &&
    normStr(prefetchedBoard.stationName) === normStr(stationName) &&
    normStr(prefetchedBoard.destinationName) === normStr(targetName) &&
    Boolean(prefetchedBoard.isLiveSource) === canUseLive &&
    (prefetchedBoard.arrivalBufferMinutes ??
      (direction === "to_station" ? 5 : 0)) === effectiveArrivalBuffer &&
    Boolean(prefetchedBoard.preferLatestBeforeDeadline) ===
      Boolean(preferLatestBeforeDeadline),
  );

  const [fetchedBoardEntry, setFetchedBoardEntry] = useState<{
    queryKey: string;
    prefetchedSource: TransitBoardResult | undefined;
    data: TransitBoardResult;
  } | null>(null);
  const [loading, setLoading] = useState<boolean>(
    () =>
      (isCurrentLocOrigin || !prefetchedMatchesCurrent) &&
      !synchronousMemoryCached,
  );

  const hasFetchedOverride = Boolean(
    fetchedBoardEntry &&
    fetchedBoardEntry.queryKey === activeQueryKey &&
    (!prefetchedMatchesCurrent ||
      fetchedBoardEntry.prefetchedSource === prefetchedBoard),
  );
  const boardData = hasFetchedOverride
    ? fetchedBoardEntry!.data
    : prefetchedMatchesCurrent
      ? prefetchedBoard!
      : synchronousMemoryCached
        ? synchronousMemoryCached
        : fetchedBoardEntry &&
            (fetchedBoardEntry.queryKey === activeQueryKey ||
              (originMode === "current_location" &&
                fetchedBoardEntry.queryKey.startsWith(`${direction}|`) &&
                fetchedBoardEntry.queryKey.includes("gps:") &&
                fetchedBoardEntry.data.departures.length > 0))
          ? fetchedBoardEntry.data
          : null;
  const [lineFilterState, setLineFilterState] = useState<{
    queryKey: string;
    line: string | null;
  }>({ queryKey: activeQueryKey, line: null });
  const selectedLineFilter =
    lineFilterState.queryKey === activeQueryKey ? lineFilterState.line : null;
  const setSelectedLineFilter = useCallback(
    (nextLine: string | null) => {
      setLineFilterState({ queryKey: activeQueryKey, line: nextLine });
    },
    [activeQueryKey],
  );

  const [expansionState, setExpansionState] = useState<{
    queryKey: string;
    level: ExpansionLevel;
  }>({ queryKey: activeQueryKey, level: "collapsed" });
  const expansionLevel: ExpansionLevel =
    expansionState.queryKey === activeQueryKey
      ? expansionState.level
      : "collapsed";
  const setExpansionLevel = useCallback(
    (nextLevel: ExpansionLevel) => {
      setExpansionState({ queryKey: activeQueryKey, level: nextLevel });
    },
    [activeQueryKey],
  );
  const [manualRefreshCount, setManualRefreshCount] = useState<number>(0);
  const [spinAnim] = useState(new Animated.Value(0));

  // Stato per il nuovo modale di dettaglio della singola corsa
  const [selectedDepartureModal, setSelectedDepartureModal] =
    useState<TransitDepartureItem | null>(null);
  const [selectedModalFromPast, setSelectedModalFromPast] =
    useState<boolean>(false);
  const [nowClockTick, setNowClockTick] = useState<number>(() => Date.now());
  const [liveLock, setLiveLock] = useState<TransitLiveLockRecord | null>(null);

  const lockRouteKey = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    return `${direction}|${(stationName || "").trim().toLowerCase()}|${(targetName || "").trim().toLowerCase()}|${targetDate || todayIso}`;
  }, [direction, stationName, targetName, targetDate]);

  // Tick ogni 30s mentre la schermata è attiva per aggiornare countdown, finestre live e auto-sblocco
  useEffect(() => {
    if (!isFocused) return;
    const timer = setInterval(() => {
      setNowClockTick(Date.now());
    }, 30000);
    return () => clearInterval(timer);
  }, [isFocused]);

  // Ripristina eventuale blocco schermata live persistito in AsyncStorage (anche dopo chiusura/riapertura app)
  useEffect(() => {
    if (!isSelectedDayActiveToday) return;
    let active = true;
    readTransitLiveLock(lockRouteKey)
      .then((rec) => {
        if (!active) return;
        if (!rec) {
          setLiveLock(null);
          return;
        }
        const nowMs = Date.now();
        if (nowMs >= rec.expectedArrivalMs || nowMs >= rec.safetyTimeoutMs) {
          setLiveLock(null);
          void clearTransitLiveLock(lockRouteKey);
        } else {
          setLiveLock(rec);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [lockRouteKey, isSelectedDayActiveToday]);

  const [pastOpenForKey, setPastOpenForKey] = useState<string | null>(null);
  const showPastDepartures = pastOpenForKey === activeQueryKey;
  const setShowPastDepartures = useCallback(
    (updater: boolean | ((prev: boolean) => boolean)) => {
      setPastOpenForKey((prevKey) => {
        const cur = prevKey === activeQueryKey;
        const next = typeof updater === "function" ? updater(cur) : updater;
        return next ? activeQueryKey : null;
      });
    },
    [activeQueryKey],
  );
  const openDepartureModal = useCallback(
    (dep: TransitDepartureItem, fromPast = false) => {
      setSelectedDepartureModal(dep);
      setSelectedModalFromPast(fromPast);
    },
    [],
  );

  const prevManualRefreshCountRef = useRef<number>(0);
  const manualForcePendingRef = useRef<boolean>(false);
  const userCoordsRef = useRef<{ lat: number; lng: number } | null>(null);
  const prevPrefetchedBoardRef = useRef<TransitBoardResult | undefined>(
    undefined,
  );
  const prevRefreshTimestampRef = useRef<number | undefined>(undefined);
  const lastPrefetchedQueryKeyRef = useRef<string | null>(null);
  const lastNotifiedSignatureRef = useRef<string>("");
  const prevNotifiedPrefetchedRef = useRef<TransitBoardResult | undefined>(
    undefined,
  );
  const prevNotifiedQueryKeyRef = useRef<string>("");
  const latestBoardParamsRef = useRef<{
    queryKey: string;
    cacheKey: string;
    stationName: string;
    stationCoords?: { lat: number; lng: number };
    targetCoords?: { lat: number; lng: number };
    targetName: string;
    targetDate?: string;
    targetTime?: string;
    direction: "to_campus" | "to_station";
    isLiveContext: boolean;
    constraintTime?: string;
    minDepartureTime?: string;
    arrivalBufferMinutes: number;
    preferLatestBeforeDeadline?: boolean;
    trainPlatform?: string;
  } | null>(null);

  const handleRefreshModalDeparture = useCallback(
    async (
      currentDep: TransitDepartureItem,
    ): Promise<TransitDepartureItem | null> => {
      const params = latestBoardParamsRef.current;
      if (!params) {
        const fallback = findMatchingDepartureInBoard(currentDep, boardData);
        return fallback;
      }
      const fresh = await getStationTransitBoard({
        stationName: params.stationName,
        stationCoords: params.stationCoords,
        targetCoords: params.targetCoords,
        targetName: params.targetName,
        targetDate: params.targetDate,
        targetTime: params.targetTime,
        direction: params.direction,
        isLiveContext: params.isLiveContext,
        constraintTime: params.constraintTime,
        minDepartureTime: params.minDepartureTime,
        arrivalBufferMinutes: params.arrivalBufferMinutes,
        preferLatestBeforeDeadline: params.preferLatestBeforeDeadline,
        trainPlatform: params.trainPlatform,
        forceRefresh: true,
      });
      if (!fresh.fetchFailed && fresh.departures.length > 0) {
        setTransitCardMemoryCache(params.cacheKey, fresh);
        setFetchedBoardEntry({
          queryKey: params.queryKey,
          prefetchedSource: prefetchedBoard,
          data: fresh,
        });
      }
      const matched = findMatchingDepartureInBoard(currentDep, fresh);
      return matched || null;
    },
    [boardData, prefetchedBoard],
  );

  useEffect(() => {
    userCoordsRef.current = userCoords;
  }, [userCoords]);

  // Risoluzione asincrona del nome della località (es. Viterbo, Orte, Terni, Latina, Roma)
  const resolveLocationName = useCallback(async (lat: number, lng: number) => {
    try {
      const geo = await Location.reverseGeocodeAsync({
        latitude: lat,
        longitude: lng,
      });
      if (geo && geo.length > 0) {
        const g = geo[0];
        const cityName =
          g.city || g.subregion || g.district || g.region || g.name;
        if (cityName) {
          setDetectedCity(cityName);
        }
        const street = g.street || g.name;
        const streetNum = g.streetNumber ? ` ${g.streetNumber}` : "";
        if (street && cityName) {
          setDetectedAddress(`${street}${streetNum} • ${cityName}`);
        } else if (street) {
          setDetectedAddress(`${street}${streetNum}`);
        } else if (cityName) {
          setDetectedAddress(cityName);
        }
      }
    } catch {
      // Reverse geocoding best-effort: ignora fallimenti di rete
    }
  }, []);

  // Acquisizione o aggiornamento manuale della posizione GPS reale con supporto interregionale
  // Ritorna true se setUserCoords ha aggiornato le coordinate (così il caller evita una doppia fetch/abort)
  const acquireOrRefreshGpsLocation = useCallback(
    async (isManualRefresh = false, silentIfCached = false): Promise<boolean> => {
      setLocationError(null);
      if (!silentIfCached || !userCoordsRef.current) {
        setIsLocating(true);
      }
      let didUpdateCoords = false;

      try {
        // 1. Verifica e richiesta autorizzazione permessi di localizzazione in primo piano
        const perm = await Location.getForegroundPermissionsAsync();
        let isGranted = perm.granted;
        if (!isGranted) {
          const req = await Location.requestForegroundPermissionsAsync();
          isGranted = req.granted;
        }

        if (!isGranted) {
          setLocationError(
            "Permesso posizione non autorizzato nelle impostazioni",
          );
          setIsLocating(false);
          setLoading(false);
          return false;
        }

        // 2. Controllo posizione recente nella cache di sistema:
        // Si accetta la posizione memorizzata SOLO se è recente (meno di 60 secondi fa)
        // evitando categoricamente di iniettare posizioni stantie di ore o giorni fa (es. Roma quando si è a 70km)
        const lastKnown = await Location.getLastKnownPositionAsync({
          maxAge: 60000,
          requiredAccuracy: 300,
        }).catch(() => null);

        const nowTs = Date.now();
        const isFreshCache =
          Boolean(lastKnown?.coords) &&
          Boolean(lastKnown?.timestamp) &&
          nowTs - (lastKnown?.timestamp || 0) < 60000;

        const commitCoordsIfMoved = (nextCoords: {
          lat: number;
          lng: number;
        }) => {
          lastGpsFixCache = {
            coords: nextCoords,
            city: lastGpsFixCache?.city ?? null,
            address: lastGpsFixCache?.address ?? null,
            ts: Date.now(),
          };
          const prev = userCoordsRef.current;
          if (
            !prev ||
            Math.abs(nextCoords.lat - prev.lat) > 0.00022 ||
            Math.abs(nextCoords.lng - prev.lng) > 0.00028
          ) {
            userCoordsRef.current = nextCoords;
            setUserCoords(nextCoords);
            didUpdateCoords = true;
            return true;
          }
          return false;
        };

        if (isFreshCache && lastKnown?.coords && !isManualRefresh) {
          const cached = {
            lat: lastKnown.coords.latitude,
            lng: lastKnown.coords.longitude,
          };
          commitCoordsIfMoved(cached);
          resolveLocationName(cached.lat, cached.lng);
          // Se il fix nella cache di sistema è recente (<60s) e preciso (<=100m), evita la doppia chiamata GPS + doppia fetch tabellone
          const cachedAcc = lastKnown.coords.accuracy ?? 999;
          if (cachedAcc <= 100) {
            return didUpdateCoords;
          }
        }

        // 3. Rilevazione live della posizione GPS attuale (Balanced per fix rapido anche al chiuso, timeout 12s)
        const locPromise = Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        const timeoutPromise = new Promise<null>((resolve) =>
          setTimeout(() => resolve(null), 12000),
        );
        const freshLoc = await Promise.race([locPromise, timeoutPromise]).catch(
          () => null,
        );

        if (freshLoc?.coords) {
          const freshCoords = {
            lat: freshLoc.coords.latitude,
            lng: freshLoc.coords.longitude,
          };
          commitCoordsIfMoved(freshCoords);
          resolveLocationName(freshCoords.lat, freshCoords.lng);
        } else if (!isFreshCache && !userCoordsRef.current) {
          const fallbackKnown = await Location.getLastKnownPositionAsync({
            maxAge: 300000,
            requiredAccuracy: 1000,
          }).catch(() => null);
          if (fallbackKnown?.coords) {
            const fbCoords = {
              lat: fallbackKnown.coords.latitude,
              lng: fallbackKnown.coords.longitude,
            };
            commitCoordsIfMoved(fbCoords);
            resolveLocationName(fbCoords.lat, fbCoords.lng);
          } else {
            setLocationError(
              "Impossibile rilevare la posizione GPS attuale. Assicurati che la localizzazione sia attiva.",
            );
            setLoading(false);
          }
        }
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : "Impossibile rilevare la posizione GPS";
        setLocationError(msg);
        setLoading(false);
      } finally {
        setIsLocating(false);
      }
      return didUpdateCoords;
    },
    [resolveLocationName],
  );

  const handleSelectOrigin = useCallback(
    (mode: "station_or_campus" | "current_location") => {
      if (mode === originMode) return;
      setExpansionLevel("collapsed");
      setSelectedLineFilter(null);
      setLocationError(null);
      setManualOriginOverride({ contextKey: defaultOriginContextKey, mode });
      if (mode === "station_or_campus") {
        setLoading(!prefetchedMatchesCurrent);
      } else {
        if (!userCoords) {
          setLoading(true);
        }
        acquireOrRefreshGpsLocation(false);
      }
    },
    [
      originMode,
      defaultOriginContextKey,
      userCoords,
      acquireOrRefreshGpsLocation,
      prefetchedMatchesCurrent,
      setExpansionLevel,
      setSelectedLineFilter,
    ],
  );

  useEffect(() => {
    onOriginModeChange?.(originMode);
  }, [originMode, onOriginModeChange]);

  // Se la scheda si apre direttamente in modalità GPS (defaultOriginMode === "current_location",
  // es. ritorno dopo l'orario di partenza dalla lezione), avvia subito l'acquisizione GPS
  // senza animazioni di switch e senza spinner visivo se esiste già un fix recente in cache.
  const autoGpsRequestedKeyRef = useRef<string>("");
  useEffect(() => {
    if (originMode !== "current_location") {
      autoGpsRequestedKeyRef.current = "";
      return;
    }
    const autoKey = `${defaultOriginContextKey}|${userCoordsRef.current ? "hasCoords" : "noCoords"}`;
    if (autoGpsRequestedKeyRef.current === autoKey) return;
    autoGpsRequestedKeyRef.current = autoKey;
    void acquireOrRefreshGpsLocation(false, true);
  }, [originMode, defaultOriginContextKey, acquireOrRefreshGpsLocation]);

  // Click sull'icona circolare di refresh del pannello "Mezzi":
  // aggiorna i transiti e, se l'origine è su GPS, verifica/aggiorna anche la posizione
  const handleManualRefresh = useCallback(async () => {
    setLoading(true);
    manualForcePendingRef.current = true;
    Animated.timing(spinAnim, {
      toValue: 1,
      duration: 650,
      useNativeDriver: true,
    }).start(() => {
      spinAnim.setValue(0);
    });

    const coordsUpdated =
      originMode === "current_location"
        ? await acquireOrRefreshGpsLocation(true)
        : false;

    if (!coordsUpdated) {
      setManualRefreshCount((k) => k + 1);
    }
  }, [spinAnim, originMode, acquireOrRefreshGpsLocation]);

  const stLat = stationCoords?.lat;
  const stLng = stationCoords?.lng;
  const tgLat = targetCoords?.lat;
  const tgLng = targetCoords?.lng;

  // Caricamento tabellone mezzi sincronizzato anche con refreshTimestamp (ciclo 60s dei treni)
  useEffect(() => {
    let isMounted = true;

    const isCurrentLoc = originMode === "current_location";
    // Se la modalità è su posizione GPS ma le coordinate non sono ancora state acquisite, attendi
    if (isCurrentLoc && !userCoords) {
      return;
    }

    let qStationCoords =
      stLat !== undefined && stLng !== undefined
        ? { lat: stLat, lng: stLng }
        : undefined;
    let qStationName = stationName;
    let qTargetCoords =
      tgLat !== undefined && tgLng !== undefined
        ? { lat: tgLat, lng: tgLng }
        : undefined;
    let qTargetName = targetName;

    if (isCurrentLoc && userCoords) {
      if (direction === "to_station") {
        qTargetCoords = userCoords;
        qTargetName = "La mia posizione";
      } else {
        qStationCoords = userCoords;
        qStationName = "La mia posizione";
      }
    }

    const countChanged =
      manualRefreshCount !== prevManualRefreshCountRef.current;
    prevManualRefreshCountRef.current = manualRefreshCount;
    const isManualForce = countChanged || manualForcePendingRef.current;
    if (manualForcePendingRef.current) {
      manualForcePendingRef.current = false;
    }

    const gpsKeyPart =
      isCurrentLoc && userCoords
        ? `gps:${userCoords.lat.toFixed(4)},${userCoords.lng.toFixed(4)}`
        : "";
    const cacheStationPart =
      isCurrentLoc && direction !== "to_station" ? gpsKeyPart : qStationName;
    const cacheTargetPart =
      isCurrentLoc && direction === "to_station" ? gpsKeyPart : qTargetName;

    const cacheKey = `${direction}_${cacheStationPart}_${cacheTargetPart}_${canUseLive ? "live" : targetTime || "now"}_${targetDate || ""}_${constraintTime || ""}_${minDepartureTime || ""}_buf${effectiveArrivalBuffer}_${preferLatestBeforeDeadline ? "late" : "std"}_${isCurrentLoc ? gpsKeyPart : "default"}`;

    const prevPrefetched = prevPrefetchedBoardRef.current;
    const refreshTickChanged =
      refreshTimestamp !== prevRefreshTimestampRef.current;
    prevRefreshTimestampRef.current = refreshTimestamp;

    // Quando la tab Viaggio non è in focus, non eseguire refetch in background su tick periodici
    if (!isFocused && !isManualForce && refreshTickChanged) {
      return;
    }

    const currentQueryKey = `${direction}|${cacheStationPart}|${cacheTargetPart}|${targetDate || ""}|${canUseLive ? "live" : targetTime || "now"}|${constraintTime || ""}|${minDepartureTime || ""}|buf:${effectiveArrivalBuffer}|${preferLatestBeforeDeadline ? "late" : "std"}`;

    const matchesArrivalBuffer = (board: TransitBoardResult) =>
      (board.arrivalBufferMinutes ?? (direction === "to_station" ? 5 : 0)) ===
        effectiveArrivalBuffer &&
      Boolean(board.preferLatestBeforeDeadline) ===
        Boolean(preferLatestBeforeDeadline);

    const canConsumePrefetched = Boolean(
      prefetchedBoard &&
      !isCurrentLoc &&
      !isManualForce &&
      (prefetchedBoard.departures?.length ?? 0) > 0 &&
      normStr(prefetchedBoard.stationName) === normStr(qStationName) &&
      normStr(prefetchedBoard.destinationName) === normStr(qTargetName) &&
      Boolean(prefetchedBoard.isLiveSource) === canUseLive &&
      matchesArrivalBuffer(prefetchedBoard),
    );

    if (canConsumePrefetched && prefetchedBoard) {
      prevPrefetchedBoardRef.current = prefetchedBoard;
      lastPrefetchedQueryKeyRef.current = currentQueryKey;
      setTransitCardMemoryCache(cacheKey, prefetchedBoard);
      queueMicrotask(() => {
        if (!isMounted) return;
        setLoading(false);
      });
      return () => {
        isMounted = false;
      };
    }

    if (prefetchedBoard && prefetchedBoard !== prevPrefetched) {
      prevPrefetchedBoardRef.current = prefetchedBoard;
    }

    const freshCached = !isManualForce
      ? getTransitCardMemoryCache(cacheKey, canUseLive)
      : null;
    if (freshCached) {
      queueMicrotask(() => {
        if (!isMounted) return;
        setFetchedBoardEntry({
          queryKey: currentQueryKey,
          prefetchedSource: prefetchedBoard,
          data: freshCached,
        });
        setLoading(false);
      });
      // Cache valida e fresca entro TTL (45s live / 10m programmato): evita la refetch ridondante
      return () => {
        isMounted = false;
      };
    }

    if (!isManualForce) {
      queueMicrotask(() => {
        if (!isMounted) return;
        setLoading(true);
      });
    }

    const effectiveGpsConstraint = (() => {
      if (!isCurrentLoc) return constraintTime;
      if (!constraintTime) return undefined;
      const cM = parseHHMMToMins(constraintTime);
      if (cM < 0) return undefined;
      const nowD = new Date();
      const nM = nowD.getHours() * 60 + nowD.getMinutes();
      const relC = cM < nM && nM - cM > 720 ? cM + 1440 : cM;
      return relC > nM ? constraintTime : undefined;
    })();

    const abortController = new AbortController();

    latestBoardParamsRef.current = {
      queryKey: currentQueryKey,
      cacheKey,
      stationName: qStationName,
      stationCoords: qStationCoords,
      targetCoords: qTargetCoords,
      targetName: qTargetName || targetName || "",
      targetDate: isCurrentLoc
        ? undefined
        : canUseLive
          ? undefined
          : targetDate,
      targetTime: isCurrentLoc ? "now" : canUseLive ? "now" : targetTime,
      direction,
      isLiveContext: canUseLive,
      constraintTime: effectiveGpsConstraint,
      minDepartureTime: isCurrentLoc ? undefined : minDepartureTime,
      arrivalBufferMinutes: effectiveArrivalBuffer,
      preferLatestBeforeDeadline: isCurrentLoc
        ? false
        : preferLatestBeforeDeadline,
    };

    getStationTransitBoard({
      stationName: qStationName,
      stationCoords: qStationCoords,
      targetCoords: qTargetCoords,
      targetName: qTargetName || targetName || "",
      targetDate: isCurrentLoc
        ? undefined
        : canUseLive
          ? undefined
          : targetDate,
      targetTime: isCurrentLoc ? "now" : canUseLive ? "now" : targetTime,
      direction,
      isLiveContext: canUseLive,
      constraintTime: effectiveGpsConstraint,
      minDepartureTime: isCurrentLoc ? undefined : minDepartureTime,
      arrivalBufferMinutes: effectiveArrivalBuffer,
      preferLatestBeforeDeadline: isCurrentLoc
        ? false
        : preferLatestBeforeDeadline,
      trainPlatform: isCurrentLoc ? undefined : trainPlatform,
      forceRefresh: isManualForce,
      signal: abortController.signal,
    })
      .then((data) => {
        if (!isMounted || abortController.signal.aborted) return;
        // Se il refresh fallisce (es. timeout o errore temporaneo) e abbiamo già corse valide in memoria/stato,
        // non cancellare le corse già visualizzate.
        if (data.fetchFailed) {
          const existing = transitBoardMemoryCache.get(cacheKey)?.data;
          if (existing && existing.departures.length > 0) {
            setLoading(false);
            return;
          }
          const prefetchedValid = Boolean(
            prefetchedBoard &&
            !isCurrentLoc &&
            (prefetchedBoard.departures?.length ?? 0) > 0 &&
            normStr(prefetchedBoard.stationName) === normStr(qStationName) &&
            normStr(prefetchedBoard.destinationName) === normStr(qTargetName) &&
            Boolean(prefetchedBoard.isLiveSource) === canUseLive &&
            matchesArrivalBuffer(prefetchedBoard),
          );
          if (prefetchedValid) {
            setLoading(false);
            return;
          }
          let keptPrevious = false;
          setFetchedBoardEntry((prev) => {
            const sameGpsDirection =
              isCurrentLoc &&
              prev &&
              prev.queryKey.startsWith(`${direction}|`) &&
              prev.queryKey.includes("gps:") &&
              prev.data.departures.length > 0;
            if (
              prev &&
              (prev.queryKey === currentQueryKey || sameGpsDirection) &&
              prev.data.departures.length > 0
            ) {
              keptPrevious = true;
              return prev;
            }
            return {
              queryKey: currentQueryKey,
              prefetchedSource: prefetchedBoard,
              data,
            };
          });
          setLoading(false);
          if (keptPrevious) return;
          return;
        }

        setTransitCardMemoryCache(cacheKey, data);
        setFetchedBoardEntry({
          queryKey: currentQueryKey,
          prefetchedSource: prefetchedBoard,
          data,
        });
        setLoading(false);
      })
      .catch(() => {
        if (isMounted && !abortController.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
      abortController.abort();
    };
  }, [
    isFocused,
    stationName,
    trainPlatform,
    stLat,
    stLng,
    tgLat,
    tgLng,
    targetName,
    targetDate,
    targetTime,
    direction,
    originMode,
    userCoords,
    canUseLive,
    constraintTime,
    minDepartureTime,
    effectiveArrivalBuffer,
    preferLatestBeforeDeadline,
    refreshTimestamp,
    prefetchedBoard,
    manualRefreshCount,
  ]);

  const spin = spinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  // Corsa singola eventualmente seguita manualmente dall'utente (tramite tasto "Segui" nel modale):
  // NON congela mai la lista principale (che continua a scorrere e sposta le corse partite in "Corse passate"),
  // ma mantiene un riquadro compatto dedicato in cima aggiornato in tempo reale fino all'arrivo.
  const activeTrackedDeparture = useMemo(() => {
    if (
      !isSelectedDayActiveToday ||
      !liveLock ||
      liveLock.routeKey !== lockRouteKey ||
      liveLock.mode !== "manual_track"
    ) {
      return null;
    }
    if (
      nowClockTick >= liveLock.expectedArrivalMs ||
      nowClockTick >= liveLock.safetyTimeoutMs
    ) {
      return null;
    }
    const baseItem = liveLock.frozenDepartures[0];
    if (!baseItem) return null;
    return findMatchingDepartureInBoard(baseItem, boardData) || baseItem;
  }, [
    isSelectedDayActiveToday,
    liveLock,
    lockRouteKey,
    nowClockTick,
    boardData,
  ]);

  const hasActiveTrackedTrip = Boolean(activeTrackedDeparture);

  // In live, separa reattivamente sul clock tick (ogni 30s) le corse già partite (depM < now)
  // spostandole subito in "Corse passate" invece di lasciarle "In arrivo" per 3 minuti oltre l'orario.
  const { baseDeparturesForList, clockExpiredToPast } = useMemo(() => {
    const raw = boardData?.departures || [];
    if (!canUseLive || !isSelectedDayActiveToday || raw.length === 0) {
      return {
        baseDeparturesForList: raw,
        clockExpiredToPast: [] as TransitDepartureItem[],
      };
    }
    const nowDate = new Date(nowClockTick);
    const curMins = nowDate.getHours() * 60 + nowDate.getMinutes();
    const upcoming: TransitDepartureItem[] = [];
    const expired: TransitDepartureItem[] = [];
    for (const d of raw) {
      const m = parseHHMMToMins(d.estimatedTime || d.scheduledTime);
      if (m < 0) {
        upcoming.push(d);
        continue;
      }
      let diff = m - curMins;
      if (diff < -720) diff += 1440;
      if (diff > 720) diff -= 1440;
      // Finestra di grazia prima di spostare in "Corse passate" sul tick locale (30s):
      // - 3 min se il mezzo è in ritardo (evita che un bus bloccato nel traffico finisca in passate prima del prossimo refresh GTFS-RT)
      // - 2 min se non ha telemetria live
      // - 1 min se è live in orario
      const isDelayedBus =
        (d.delayMinutes ?? 0) > 0 || (d.liveDelayMinutes ?? 0) > 0;
      const pastGraceMins = isDelayedBus ? 3 : !d.isLive ? 2 : 1;
      if (diff < -pastGraceMins) {
        expired.push(d);
      } else {
        upcoming.push(d);
      }
    }
    return { baseDeparturesForList: upcoming, clockExpiredToPast: expired };
  }, [boardData, canUseLive, isSelectedDayActiveToday, nowClockTick]);

  const filteredDepartures = useMemo(() => {
    if (baseDeparturesForList.length === 0) return [];
    if (!selectedLineFilter) return baseDeparturesForList;
    return baseDeparturesForList.filter(
      (d) => d.line.toLowerCase() === selectedLineFilter.toLowerCase(),
    );
  }, [baseDeparturesForList, selectedLineFilter]);

  const unfilteredHalfHourDepartures = useMemo(
    () => getHalfHourDepartures(baseDeparturesForList),
    [baseDeparturesForList],
  );

  // Corse comprese nell'intorno di mezz'ora (+30 minuti dalla prima partenza disponibile)
  const halfHourDepartures = useMemo(
    () => getHalfHourDepartures(filteredDepartures),
    [filteredDepartures],
  );

  const hasMinDepartureConstraint = Boolean(!isCurrentLocOrigin && minDepartureTime);

  const unfilteredDisplayedDepartures = useMemo(
    () =>
      sliceDeparturesByLevel(
        baseDeparturesForList,
        unfilteredHalfHourDepartures,
        expansionLevel,
        direction,
        false,
        boardData,
        hasMinDepartureConstraint,
        canUseLive,
      ),
    [
      baseDeparturesForList,
      boardData,
      unfilteredHalfHourDepartures,
      expansionLevel,
      direction,
      hasMinDepartureConstraint,
      canUseLive,
    ],
  );

  const displayedDepartures = useMemo(
    () =>
      sliceDeparturesByLevel(
        filteredDepartures,
        halfHourDepartures,
        expansionLevel,
        direction,
        Boolean(selectedLineFilter),
        boardData,
        hasMinDepartureConstraint,
        canUseLive,
      ),
    [
      filteredDepartures,
      halfHourDepartures,
      expansionLevel,
      direction,
      selectedLineFilter,
      boardData,
      hasMinDepartureConstraint,
      canUseLive,
    ],
  );

  // Stato condiviso in tempo reale per il modale di dettaglio:
  // si aggiorna automaticamente ad ogni refresh di boardData senza richiedere refresh manuale.
  const activeSelectedDeparture = useMemo(() => {
    if (!selectedDepartureModal) return null;
    if (
      activeTrackedDeparture &&
      (activeTrackedDeparture.id === selectedDepartureModal.id ||
        (activeTrackedDeparture.line.toLowerCase() ===
          selectedDepartureModal.line.toLowerCase() &&
          activeTrackedDeparture.scheduledTime ===
            selectedDepartureModal.scheduledTime))
    ) {
      return activeTrackedDeparture;
    }
    const matched = findMatchingDepartureInBoard(
      selectedDepartureModal,
      boardData,
    );
    return matched || selectedDepartureModal;
  }, [selectedDepartureModal, activeTrackedDeparture, boardData]);

  // Verifica se almeno una corsa visibile (es. tramite espansione +30 min) o aperta nel modale rientra nella fascia live attuale
  const hasAnyTripInCurrentLiveWindow = useMemo(() => {
    if (!isSelectedDayActiveToday) return false;
    const nowDate = new Date(nowClockTick);
    const curMins = nowDate.getHours() * 60 + nowDate.getMinutes();
    const checkTrip = (d: TransitDepartureItem) => {
      const m = parseHHMMToMins(d.estimatedTime || d.scheduledTime);
      if (m < 0) return false;
      let diff = m - curMins;
      if (diff < -720) diff += 1440;
      if (diff > 720) diff -= 1440;
      return diff >= -5 && diff <= 75;
    };
    if (activeSelectedDeparture && checkTrip(activeSelectedDeparture)) {
      return true;
    }
    return displayedDepartures.some(checkTrip);
  }, [
    isSelectedDayActiveToday,
    nowClockTick,
    activeSelectedDeparture,
    displayedDepartures,
  ]);

  const isSelectedModalInLiveWindow = useMemo(() => {
    if (!isSelectedDayActiveToday || !activeSelectedDeparture) return false;
    const nowDate = new Date(nowClockTick);
    const curMins = nowDate.getHours() * 60 + nowDate.getMinutes();
    const m = parseHHMMToMins(
      activeSelectedDeparture.estimatedTime ||
        activeSelectedDeparture.scheduledTime,
    );
    if (m < 0) return false;
    let diff = m - curMins;
    if (diff < -720) diff += 1440;
    if (diff > 720) diff -= 1440;
    return diff >= -5 && diff <= 75;
  }, [isSelectedDayActiveToday, activeSelectedDeparture, nowClockTick]);

  // Auto-refresh live ogni 30s condiviso tra lista e modale quando siamo in fascia live o c'è una corsa seguita
  useEffect(() => {
    if (!isFocused) return;
    const shouldPollLive =
      canUseLive || hasActiveTrackedTrip || hasAnyTripInCurrentLiveWindow;
    if (!shouldPollLive) return;
    const timer = setInterval(() => {
      const params = latestBoardParamsRef.current;
      if (!params) return;
      getStationTransitBoard({
        stationName: params.stationName,
        stationCoords: params.stationCoords,
        targetCoords: params.targetCoords,
        targetName: params.targetName,
        targetDate: params.targetDate,
        targetTime: params.targetTime,
        direction: params.direction,
        isLiveContext: params.isLiveContext || hasAnyTripInCurrentLiveWindow,
        constraintTime: params.constraintTime,
        minDepartureTime: params.minDepartureTime,
        arrivalBufferMinutes: params.arrivalBufferMinutes,
        preferLatestBeforeDeadline: params.preferLatestBeforeDeadline,
        trainPlatform: params.trainPlatform,
        forceRefresh: true,
      })
        .then((fresh) => {
          if (!fresh.fetchFailed && fresh.departures.length > 0) {
            setTransitCardMemoryCache(params.cacheKey, fresh);
            setFetchedBoardEntry({
              queryKey: params.queryKey,
              prefetchedSource: prefetchedBoard,
              data: fresh,
            });
          }
        })
        .catch(() => {});
    }, 30000);
    return () => clearInterval(timer);
  }, [
    isFocused,
    canUseLive,
    hasActiveTrackedTrip,
    hasAnyTripInCurrentLiveWindow,
    prefetchedBoard,
  ]);

  // Auto-rimozione della corsa seguita manualmente appena arriva a destinazione o scade il timeout (+25 min)
  useEffect(() => {
    if (!isSelectedDayActiveToday) return;
    if (!liveLock || liveLock.routeKey !== lockRouteKey) return;
    let active = true;
    const nowMs = nowClockTick;

    // Se era rimasto un vecchio blocco automatico salvato in AsyncStorage, lo pulisce subito
    if (liveLock.mode !== "manual_track") {
      clearTransitLiveLock(lockRouteKey)
        .then(() => {
          if (active) setLiveLock(null);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }

    const liveTarget = findMatchingDepartureInBoard(
      {
        id: liveLock.targetTripId,
        line: liveLock.targetLine,
        scheduledTime: liveLock.targetScheduledTime,
      } as TransitDepartureItem,
      boardData,
    );
    const effectiveArrMs = liveTarget
      ? computeDepartureArrivalMs(liveTarget, nowMs)
      : liveLock.expectedArrivalMs;

    if (nowMs >= effectiveArrMs || nowMs >= liveLock.safetyTimeoutMs) {
      clearTransitLiveLock(lockRouteKey)
        .then(() => {
          if (active) setLiveLock(null);
        })
        .catch(() => {});
    }

    return () => {
      active = false;
    };
  }, [isSelectedDayActiveToday, nowClockTick, liveLock, lockRouteKey, boardData]);

  const handleUnlockLiveLock = useCallback(() => {
    setLiveLock(null);
    void clearTransitLiveLock(lockRouteKey);
  }, [lockRouteKey]);

  const handleToggleTrackDeparture = useCallback(
    (dep: TransitDepartureItem) => {
      if (
        liveLock &&
        liveLock.routeKey === lockRouteKey &&
        liveLock.targetTripId === dep.id
      ) {
        handleUnlockLiveLock();
        return;
      }
      const nowMs = Date.now();
      const arrMs = computeDepartureArrivalMs(dep, nowMs);
      const nextLock: TransitLiveLockRecord = {
        routeKey: lockRouteKey,
        mode: "manual_track",
        targetTripId: dep.id,
        targetLine: dep.line,
        targetScheduledTime: dep.scheduledTime,
        targetHeadsign: dep.headsign,
        expectedArrivalMs: Math.max(arrMs, nowMs + 60 * 1000),
        safetyTimeoutMs:
          Math.max(arrMs, nowMs + 60 * 1000) + LIVE_LOCK_SAFETY_TIMEOUT_MS,
        lockedAtMs: nowMs,
        frozenDepartures: [dep],
      };
      setLiveLock(nextLock);
      void writeTransitLiveLock(nextLock);
    },
    [liveLock, lockRouteKey, handleUnlockLiveLock],
  );

  // "Linee consigliate" riflette esclusivamente le linee presenti nelle corse attualmente esposte al livello di espansione corrente
  const visibleDirectLines = useMemo(() => {
    if (!boardData || unfilteredDisplayedDepartures.length === 0) return [];
    const seen = new Set<string>();
    const directFirst: string[] = [];
    for (const dep of unfilteredDisplayedDepartures) {
      const lineKey = dep.line.trim();
      if (!lineKey) continue;
      const norm = lineKey.toLowerCase();
      if (dep.isDirect && !seen.has(norm)) {
        seen.add(norm);
        directFirst.push(lineKey);
      }
    }
    if (directFirst.length > 0) return directFirst;
    const fallback: string[] = [];
    for (const dep of unfilteredDisplayedDepartures) {
      const lineKey = dep.line.trim();
      if (!lineKey) continue;
      const norm = lineKey.toLowerCase();
      if (!seen.has(norm)) {
        seen.add(norm);
        fallback.push(lineKey);
      }
    }
    return fallback;
  }, [boardData, unfilteredDisplayedDepartures]);

  const lateRevealContextKey = `${activeQueryKey}|${constraintTime || ""}`;
  const [lateRevealState, setLateRevealState] = useState<{
    key: string;
    open: boolean;
  }>({ key: "", open: false });
  const showLateDepartures =
    lateRevealState.key === lateRevealContextKey && lateRevealState.open;

  const noOnTimeTransitInfo = useMemo(() => {
    if (
      direction !== "to_station" ||
      !constraintTime ||
      !boardData ||
      boardData.departures.length === 0
    ) {
      return { missed: false as const };
    }
    const deadlineM = parseHHMMToMins(constraintTime);
    if (deadlineM < 0) return { missed: false as const };

    let earliestArrM = Infinity;
    let earliestArrStr = "";
    let hasOnTime = false;

    for (const dep of boardData.departures) {
      const arrStr = dep.arrivalTime || "";
      const rawArrM = parseHHMMToMins(arrStr);
      if (rawArrM < 0) continue;
      let arrM = rawArrM;
      if (arrM < deadlineM - 720) arrM += 1440;
      else if (arrM > deadlineM + 720) arrM -= 1440;

      if (arrM <= deadlineM) {
        hasOnTime = true;
        break;
      }
      if (arrM < earliestArrM) {
        earliestArrM = arrM;
        earliestArrStr = arrStr;
      }
    }

    if (hasOnTime || !Number.isFinite(earliestArrM)) {
      return { missed: false as const };
    }
    return {
      missed: true as const,
      trainTime: constraintTime,
      earliestArrivalTime: earliestArrStr,
      lateByMinutes: Math.max(1, earliestArrM - deadlineM),
    };
  }, [direction, constraintTime, boardData]);

  // Sincronizza il titolo della card Viaggio e i parametri del mezzo consigliato
  // sia al caricamento che quando l'utente espande/comprime le corse visibili o si aggiorna l'itinerario
  useEffect(() => {
    if (!boardData || !onOptimalDepartureResolved) return;
    if (
      prefetchedBoard !== prevNotifiedPrefetchedRef.current ||
      activeQueryKey !== prevNotifiedQueryKeyRef.current
    ) {
      prevNotifiedPrefetchedRef.current = prefetchedBoard;
      prevNotifiedQueryKeyRef.current = activeQueryKey;
      lastNotifiedSignatureRef.current = "";
    }
    const update = toOptimalTimingUpdate(
      boardData,
      canUseLive,
      visibleDirectLines,
      minDepartureTime,
      unfilteredDisplayedDepartures,
    );
    if (!update) return;
    const sig = [
      update.startTime,
      update.endTime,
      update.durationMinutes,
      String(update.walkBeforeMinutes ?? ""),
      String(update.inVehicleMinutes ?? ""),
      String(update.walkAfterMinutes ?? ""),
      update.busDepartureTime || "",
      update.busAlightingTime || "",
      update.coincidenceAvailableFromTime || "",
      update.firstAvailableDepartureTime || "",
      update.line,
      (update.directLines || []).join(","),
      update.lastUsefulDeparture?.id || "",
      update.lastUsefulDeparture?.estimatedTime ||
        update.lastUsefulDeparture?.scheduledTime ||
        "",
      String(Boolean(update.isLiveContext)),
      String(Boolean(noOnTimeTransitInfo.missed)),
      originMode,
    ].join("|");
    if (lastNotifiedSignatureRef.current === sig) return;
    lastNotifiedSignatureRef.current = sig;
    onOptimalDepartureResolved({
      ...update,
      originMode,
      noOnTimeTransit: noOnTimeTransitInfo.missed,
    });
  }, [
    boardData,
    prefetchedBoard,
    activeQueryKey,
    canUseLive,
    visibleDirectLines,
    minDepartureTime,
    unfilteredDisplayedDepartures,
    noOnTimeTransitInfo.missed,
    onOptimalDepartureResolved,
    originMode,
  ]);

  const handleToggleExpansion = useCallback(() => {
    const resetFilterIfHiddenInCollapsed = () => {
      if (!selectedLineFilter || !boardData) return;
      const collapsedDeps = sliceDeparturesByLevel(
        boardData.departures,
        unfilteredHalfHourDepartures,
        "collapsed",
        direction,
        false,
        boardData,
        hasMinDepartureConstraint,
        canUseLive,
      );
      const stillVisible = collapsedDeps.some(
        (d) => d.line.trim().toLowerCase() === selectedLineFilter.toLowerCase(),
      );
      if (!stillVisible) {
        setSelectedLineFilter(null);
      }
    };

    // Per le corse non live espande SOLO in avanti fino a +30 minuti
    if (!canUseLive) {
      if (expansionLevel === "collapsed") {
        setExpansionLevel("half_hour");
      } else {
        resetFilterIfHiddenInCollapsed();
        setExpansionLevel("collapsed");
      }
      return;
    }

    if (expansionLevel === "collapsed") {
      // Se nell'intorno di mezz'ora ci sono più di 3 corse ed è inferiore al totale, espande alla mezz'ora
      if (
        halfHourDepartures.length > 3 &&
        halfHourDepartures.length < filteredDepartures.length
      ) {
        setExpansionLevel("half_hour");
      } else {
        // Altrimenti espande direttamente al limite completo
        setExpansionLevel("full");
      }
    } else if (expansionLevel === "half_hour") {
      if (filteredDepartures.length > displayedDepartures.length) {
        setExpansionLevel("full");
      } else {
        resetFilterIfHiddenInCollapsed();
        setExpansionLevel("collapsed");
      }
    } else {
      resetFilterIfHiddenInCollapsed();
      setExpansionLevel("collapsed");
    }
  }, [
    expansionLevel,
    halfHourDepartures.length,
    filteredDepartures.length,
    displayedDepartures.length,
    selectedLineFilter,
    boardData,
    unfilteredHalfHourDepartures,
    direction,
    hasMinDepartureConstraint,
    canUseLive,
    setExpansionLevel,
    setSelectedLineFilter,
  ]);

  const renderLineBadges = useCallback(
    (dep: TransitDepartureItem, forceCompact = false, muted = false) => {
      const mutedBg = "#334155";
      const mutedFg = "#94a3b8";
      if (dep.legs && dep.legs.length > 1) {
        return (
          <View style={styles.multiLegBadgeContainer}>
            {dep.legs.map((leg, lIdx) => {
              const lColor = muted
                ? mutedBg
                : getLineBadgeColor(leg.line, leg.mode);
              const lIcon = getTransitModeIcon(leg.mode, leg.line);
              const shortLine = leg.line.replace(/^Metro\s+/i, "M");
              return (
                <React.Fragment key={`leg-badge-${lIdx}`}>
                  {lIdx > 0 && (
                    <Ionicons
                      name="arrow-forward"
                      size={10}
                      color={muted ? "#64748b" : "#94a3b8"}
                      style={{ marginHorizontal: 2 }}
                    />
                  )}
                  <View
                    style={[
                      styles.lineBadgeBoxCompact,
                      { backgroundColor: lColor },
                    ]}
                  >
                    <Ionicons
                      name={lIcon}
                      size={10}
                      color={muted ? mutedFg : "#ffffff"}
                      style={{ marginRight: 3 }}
                    />
                    <Text
                      style={[
                        styles.lineBadgeTextCompact,
                        muted && { color: mutedFg },
                      ]}
                    >
                      {shortLine}
                    </Text>
                  </View>
                </React.Fragment>
              );
            })}
          </View>
        );
      }

      if (dep.line.includes(" + ")) {
        return (
          <View style={styles.multiLegBadgeContainer}>
            {dep.line.split(" + ").map((part, pIdx) => {
              const pTrim = part.trim();
              const pColor = muted ? mutedBg : getLineBadgeColor(pTrim);
              const pIcon = getTransitModeIcon(undefined, pTrim);
              const shortPart = pTrim.replace(/^Metro\s+/i, "M");
              return (
                <React.Fragment key={`part-badge-${pIdx}`}>
                  {pIdx > 0 && (
                    <Ionicons
                      name="arrow-forward"
                      size={10}
                      color={muted ? "#64748b" : "#94a3b8"}
                      style={{ marginHorizontal: 2 }}
                    />
                  )}
                  <View
                    style={[
                      styles.lineBadgeBoxCompact,
                      { backgroundColor: pColor },
                    ]}
                  >
                    <Ionicons
                      name={pIcon}
                      size={10}
                      color={muted ? mutedFg : "#ffffff"}
                      style={{ marginRight: 3 }}
                    />
                    <Text
                      style={[
                        styles.lineBadgeTextCompact,
                        muted && { color: mutedFg },
                      ]}
                    >
                      {shortPart}
                    </Text>
                  </View>
                </React.Fragment>
              );
            })}
          </View>
        );
      }

      const badgeBg = muted ? mutedBg : getLineBadgeColor(dep.line, dep.mode);
      const modeIcon = getTransitModeIcon(dep.mode, dep.line);
      if (forceCompact) {
        return (
          <View
            style={[styles.lineBadgeBoxCompact, { backgroundColor: badgeBg }]}
          >
            <Ionicons
              name={modeIcon}
              size={10}
              color={muted ? mutedFg : "#ffffff"}
              style={{ marginRight: 3 }}
            />
            <Text
              style={[styles.lineBadgeTextCompact, muted && { color: mutedFg }]}
            >
              {dep.line}
            </Text>
          </View>
        );
      }

      return (
        <View style={[styles.lineBadgeBox, { backgroundColor: badgeBg }]}>
          <Ionicons
            name={modeIcon}
            size={12}
            color="#ffffff"
            style={{ marginRight: 4 }}
          />
          <Text style={styles.lineBadgeText}>{dep.line}</Text>
        </View>
      );
    },
    [],
  );

  /**
   * Determina lo stato live di una specifica corsa secondo le direttive:
   * 1. Verifica giorno attivo nel selettore orizzontale (es. "GIO"): se non è oggi, live disattivato preventivamente.
   * 2. Se è oggi, rileva se l'orario del mezzo rientra nella fascia oraria in corso rispetto all'orario attuale reale.
   * 3. Attiva lo stato live ("tra", "ogni", "In arrivo", ritardo e pallino) solo per le corse che hanno effettivi dati live.
   *    Se un mezzo non ha dati live, non viene applicata alcuna informazione fittizia.
   */
  const getDepartureLiveInfo = useCallback(
    (dep: TransitDepartureItem, index: number) => {
      const effectiveDepStr = dep.estimatedTime || dep.scheduledTime;
      const delayMins =
        typeof dep.delayMinutes === "number" ? Math.max(0, dep.delayMinutes) : 0;
      const trafficMins =
        typeof dep.trafficDelayMinutes === "number"
          ? Math.max(0, dep.trafficDelayMinutes)
          : 0;
      const hasShift = Boolean(
        (dep.scheduledTime &&
          effectiveDepStr &&
          dep.scheduledTime !== effectiveDepStr) ||
          delayMins >= 1 ||
          trafficMins >= 1 ||
          dep.statusType === "delayed",
      );

      if (!isSelectedDayActiveToday) {
        return {
          isLiveActive: false,
          displayTime: effectiveDepStr,
          isDelayed: hasShift,
          isHeavyDelay: delayMins >= 5,
          dotColor: hasShift ? "#fbbf24" : undefined,
          delayText: delayMins > 0 ? `+${delayMins}m` : null,
          countdownText: null,
        };
      }

      const now = new Date();
      const currentNowMins = now.getHours() * 60 + now.getMinutes();
      const depMins = parseHHMMToMins(effectiveDepStr);

      if (depMins < 0) {
        return {
          isLiveActive: false,
          displayTime: effectiveDepStr,
          isDelayed: hasShift,
          isHeavyDelay: delayMins >= 5,
          dotColor: hasShift ? "#fbbf24" : undefined,
          delayText: delayMins > 0 ? `+${delayMins}m` : null,
          countdownText: null,
        };
      }

      let diff = depMins - currentNowMins;
      if (diff < -720) diff += 1440;
      if (diff > 720) diff -= 1440;

      const isInCurrentTimeWindow = diff >= 0 && diff <= 75;
      const isInCountdownWindow = diff >= 0 && diff <= 120;

      const hasRealtimeData = Boolean(
        dep.isLive &&
          (dep.statusType !== "scheduled" ||
            delayMins > 0 ||
            (dep.estimatedTime &&
              dep.scheduledTime &&
              dep.estimatedTime !== dep.scheduledTime) ||
            isInCurrentTimeWindow),
      );

      let countdownText: string | null = null;
      if (isInCountdownWindow) {
        if (diff <= 1) {
          countdownText = "In arrivo";
        } else {
          let headwayMins: number | null = null;
          for (let j = index + 1; j < filteredDepartures.length; j++) {
            const nextDep = filteredDepartures[j];
            if (nextDep.line.toLowerCase() === dep.line.toLowerCase()) {
              const nextMins = parseHHMMToMins(
                nextDep.estimatedTime || nextDep.scheduledTime,
              );
              if (nextMins >= 0) {
                let hDiff = nextMins - depMins;
                if (hDiff < -720) hDiff += 1440;
                if (hDiff >= 3 && hDiff <= 15) {
                  headwayMins = hDiff;
                }
              }
              break;
            }
          }

          if (dep.mode === "metro" && headwayMins && diff > 6) {
            countdownText = `ogni ${headwayMins}m`;
          } else if (diff >= 60) {
            const h = Math.floor(diff / 60);
            const m = diff % 60;
            countdownText = m > 0 ? `tra ${h}h${m}m` : `tra ${h}h`;
          } else {
            countdownText = `tra ${diff}m`;
          }
        }
      }

      const isLiveActive = isInCurrentTimeWindow && hasRealtimeData;

      if (!isLiveActive) {
        return {
          isLiveActive: false,
          displayTime: effectiveDepStr,
          isDelayed: hasShift,
          isHeavyDelay: delayMins >= 5,
          dotColor: hasShift ? "#fbbf24" : undefined,
          delayText: delayMins > 0 ? `+${delayMins}m` : null,
          countdownText,
        };
      }

      const liveDelayMins =
        typeof dep.liveDelayMinutes === "number" ? dep.liveDelayMinutes : 0;
      const isLiveDelayed = liveDelayMins >= 1;
      const isLiveEarly = liveDelayMins <= -1;
      const isHeavyLiveDelay = isLiveDelayed && liveDelayMins >= 5;
      const dotColor = isLiveDelayed
        ? isHeavyLiveDelay
          ? "#ef4444"
          : "#f59e0b"
        : isLiveEarly
          ? "#10b981"
          : undefined;
      const delayText = isLiveDelayed
        ? `+${liveDelayMins}m`
        : isLiveEarly
          ? `${liveDelayMins}m`
          : null;

      return {
        isLiveActive: true,
        displayTime: effectiveDepStr,
        isDelayed: hasShift,
        isHeavyDelay: isHeavyLiveDelay,
        dotColor,
        delayText,
        countdownText,
      };
    },
    [isSelectedDayActiveToday, filteredDepartures],
  );

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: "#13151b", borderColor: "#262a36" },
      ]}
    >
      {/* ── SEZIONE 1: Intestazione pulita con titolo "Mezzi" e pulsante circolare di refresh ── */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View
            style={[
              styles.headerIconBox,
              { backgroundColor: "rgba(59, 130, 246, 0.15)" },
            ]}
          >
            <Ionicons name="bus" size={15} color="#60a5fa" />
          </View>
          <View style={styles.headerTitleRow}>
            <Text style={styles.headerTitle}>Mezzi</Text>
            {canUseLive && (
              <View style={styles.headerLiveBadge}>
                <View style={styles.headerLiveDot} />
                <Text style={styles.headerLiveText}>LIVE</Text>
              </View>
            )}
          </View>
        </View>

        <TouchableOpacity
          activeOpacity={0.7}
          onPress={handleManualRefresh}
          disabled={loading || isLocating}
          style={styles.refreshCircleBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityLabel="Aggiorna mezzi e posizione GPS"
        >
          <Animated.View style={{ transform: [{ rotate: spin }] }}>
            <Ionicons name="refresh" size={14} color="#cbd5e1" />
          </Animated.View>
        </TouchableOpacity>
      </View>

      {/* ── Selettore di Partenza Mezzi Unificato (Design Moderno & Intuitivo) ── */}
      <View style={styles.unifiedOriginWrapper}>
        <Text style={styles.unifiedOriginSectionLabel}>PARTENZA DA</Text>
        <TouchableOpacity
          activeOpacity={0.78}
          onPress={() =>
            handleSelectOrigin(
              originMode === "current_location"
                ? "station_or_campus"
                : "current_location",
            )
          }
          style={[
            styles.unifiedOriginCard,
            originMode === "current_location" && styles.unifiedOriginCardGps,
          ]}
          accessibilityLabel={
            originMode === "current_location"
              ? direction === "to_station"
                ? "Passa a partenza da Sede"
                : "Passa a partenza da Stazione"
              : "Passa a partenza da Posizione GPS"
          }
        >
          {/* Icona indicatore dello stato di partenza attivo */}
          <View
            style={[
              styles.unifiedOriginIconBox,
              originMode === "current_location"
                ? styles.unifiedOriginIconBoxGps
                : styles.unifiedOriginIconBoxDefault,
            ]}
          >
            {originMode === "current_location" ? (
              isLocating ? (
                <ActivityIndicator size={13} color="#10b981" />
              ) : (
                <Ionicons name="locate" size={16} color="#10b981" />
              )
            ) : (
              <Ionicons
                name={direction === "to_station" ? "school" : "train"}
                size={16}
                color="#60a5fa"
              />
            )}
          </View>

          {/* Testi informativi a due righe: Luogo effettivo di partenza (Stazione o Via e Città) + Dettaglio (mai troncati) */}
          <View style={styles.unifiedOriginTextCol}>
            <Text
              style={[
                styles.unifiedOriginMainText,
                originMode === "current_location" &&
                  styles.unifiedOriginMainTextGps,
              ]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {originMode === "current_location"
                ? isLocating
                  ? "Rilevamento posizione..."
                  : "Posizione"
                : direction === "to_station"
                  ? targetName || "Sede universitaria"
                  : stationName || "Stazione ferroviaria"}
            </Text>
            <Text
              style={[
                styles.unifiedOriginSubText,
                originMode === "current_location" &&
                  styles.unifiedOriginSubTextGps,
              ]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {originMode === "current_location"
                ? isLocating
                  ? "Acquisizione GPS in corso"
                  : detectedAddress ||
                    (detectedCity
                      ? `Coordinate attive • ${detectedCity}`
                      : "Coordinate GPS attive")
                : direction === "to_station"
                  ? "Sede di partenza"
                  : "Stazione ferroviaria"}
            </Text>
          </View>

          {/* Pillola di switch compatta: rende evidente l'azione di cambio lasciando massimo spazio al testo */}
          <View
            style={[
              styles.compactSwitchPill,
              originMode === "current_location"
                ? styles.compactSwitchPillToDefault
                : styles.compactSwitchPillToGps,
            ]}
          >
            <Ionicons
              name="swap-horizontal"
              size={12}
              color={originMode === "current_location" ? "#60a5fa" : "#10b981"}
              style={{ marginRight: 4 }}
            />
            <Text
              style={[
                styles.compactSwitchPillText,
                originMode === "current_location"
                  ? styles.compactSwitchPillTextToDefault
                  : styles.compactSwitchPillTextToGps,
              ]}
            >
              {originMode === "current_location"
                ? direction === "to_station"
                  ? "Sede"
                  : "Stazione"
                : "GPS"}
            </Text>
          </View>
        </TouchableOpacity>
      </View>

      {/* Segnalazione errore localizzazione */}
      {locationError && (
        <View style={styles.errorNoticeRow}>
          <Ionicons
            name="alert-circle-outline"
            size={12}
            color="#f87171"
            style={{ marginRight: 5 }}
          />
          <Text style={styles.errorNoticeText}>{locationError}</Text>
        </View>
      )}

      {/* ── Sezione "Linee consigliate" sempre visibile anche quando si apre la tendina Corse passate ── */}
      {boardData && visibleDirectLines.length > 0 && (
        <View style={styles.chipsSection}>
          <Text style={styles.chipsLabel}>Linee consigliate</Text>
          <View style={styles.chipsContainer}>
            {visibleDirectLines.map((line) => {
              const isSelected =
                selectedLineFilter?.toLowerCase() === line.toLowerCase();
              const lineColor = getLineBadgeColor(line);
              const lineIcon = getTransitModeIcon(undefined, line);

              return (
                <TouchableOpacity
                  key={`line-chip-${line}`}
                  activeOpacity={0.75}
                  onPress={() => {
                    setSelectedLineFilter(isSelected ? null : line);
                  }}
                  style={[
                    styles.lineChip,
                    {
                      backgroundColor: isSelected
                        ? lineColor
                        : `${lineColor}20`,
                      borderColor: isSelected ? "#ffffff" : `${lineColor}75`,
                    },
                  ]}
                >
                  <Ionicons
                    name={lineIcon}
                    size={11}
                    color={isSelected ? "#ffffff" : lineColor}
                    style={{ marginRight: 4 }}
                  />
                  <Text
                    style={[
                      styles.lineChipText,
                      {
                        color: "#ffffff",
                        fontWeight: isSelected ? "800" : "700",
                      },
                    ]}
                  >
                    {line}
                  </Text>
                </TouchableOpacity>
              );
            })}
            {selectedLineFilter && (
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => {
                  setSelectedLineFilter(null);
                }}
                style={styles.resetFilterChip}
              >
                <Ionicons name="close" size={11} color="#94a3b8" />
                <Text style={styles.resetFilterText}>Tutte</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      {/* ── SEZIONE 3.5: Corse passate (solo per mezzi live; include subito anche quelle appena scadute sul clock e l'eventuale corsa seguita) ── */}
      {(() => {
        if (!canUseLive) return null;
        const basePast = boardData?.pastDepartures || [];
        const mergedPast: TransitDepartureItem[] = [...basePast];
        const hasEntry = (cand: TransitDepartureItem) =>
          mergedPast.some(
            (p) =>
              p.id === cand.id ||
              (p.line.toLowerCase() === cand.line.toLowerCase() &&
                p.scheduledTime === cand.scheduledTime),
          );
        for (const exp of clockExpiredToPast) {
          if (!hasEntry(exp)) mergedPast.push(exp);
        }
        if (
          activeTrackedDeparture &&
          !baseDeparturesForList.some((d) => d.id === activeTrackedDeparture.id) &&
          !hasEntry(activeTrackedDeparture)
        ) {
          mergedPast.push(activeTrackedDeparture);
        }
        const nowRefM =
          new Date(nowClockTick).getHours() * 60 +
          new Date(nowClockTick).getMinutes();
        const pastList = [...mergedPast].sort((a, b) => {
          const aM = parseHHMMToMins(a.estimatedTime || a.scheduledTime);
          const bM = parseHHMMToMins(b.estimatedTime || b.scheduledTime);
          let aDiff = aM - nowRefM;
          let bDiff = bM - nowRefM;
          if (aDiff > 720) aDiff -= 1440;
          if (aDiff < -720) aDiff += 1440;
          if (bDiff > 720) bDiff -= 1440;
          if (bDiff < -720) bDiff += 1440;
          return aDiff - bDiff;
        });
        if (pastList.length === 0) return null;

        return (
          <View style={{ marginBottom: 8, gap: 6 }}>
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => setShowPastDepartures((p) => !p)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingHorizontal: 10,
                paddingVertical: 7,
                borderRadius: 9,
                borderWidth: 1,
                borderColor: showPastDepartures
                  ? "rgba(148, 163, 184, 0.42)"
                  : "rgba(148, 163, 184, 0.22)",
                backgroundColor: showPastDepartures
                  ? "rgba(51, 65, 85, 0.38)"
                  : "rgba(15, 23, 42, 0.45)",
                gap: 6,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  flex: 1,
                  minWidth: 0,
                }}
              >
                <Ionicons name="time-outline" size={13} color="#94a3b8" />
                <Text
                  style={{
                    fontSize: 11.5,
                    fontWeight: "700",
                    color: "#cbd5e1",
                    flexShrink: 1,
                  }}
                  numberOfLines={1}
                >
                  Corse passate ({pastList.length})
                </Text>
              </View>
              <Ionicons
                name={showPastDepartures ? "chevron-up" : "chevron-down"}
                size={13}
                color="#94a3b8"
              />
            </TouchableOpacity>

            {/* Pannello espanso compatto Corse passate */}
            {showPastDepartures && (
              <View
                style={{
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: "rgba(148, 163, 184, 0.22)",
                  backgroundColor: "rgba(15, 23, 42, 0.45)",
                  padding: 7,
                  gap: 5,
                }}
              >
                {pastList.map((pDep, pIdx) => {
                  const pTime = pDep.estimatedTime || pDep.scheduledTime;
                  const hasPShift = Boolean(
                    pDep.scheduledTime &&
                      pTime &&
                      pDep.scheduledTime !== pTime,
                  );
                  const pSchedM = parseHHMMToMins(pDep.scheduledTime);
                  const pEstM = parseHHMMToMins(pTime);
                  let pShiftM =
                    hasPShift && pSchedM >= 0 && pEstM >= 0
                      ? pEstM - pSchedM
                      : 0;
                  if (pShiftM < -720) pShiftM += 1440;
                  if (pShiftM > 720) pShiftM -= 1440;

                  const pLiveM =
                    typeof pDep.liveDelayMinutes === "number"
                      ? pDep.liveDelayMinutes
                      : 0;
                  const pTrafficM = Math.max(
                    0,
                    pDep.trafficDelayMinutes ?? 0,
                  );
                  const pDelayFieldM = Math.max(0, pDep.delayMinutes ?? 0);
                  const pMaxPositiveDelay = Math.max(
                    pLiveM,
                    pTrafficM,
                    pDelayFieldM,
                    pShiftM,
                  );
                  const pEffectiveDelayM =
                    pMaxPositiveDelay > 0
                      ? pMaxPositiveDelay
                      : pLiveM < 0
                        ? pLiveM
                        : pShiftM < 0
                          ? pShiftM
                          : 0;
                  const isPastDelayed = pEffectiveDelayM >= 1;
                  const isPastHeavyDelay = pEffectiveDelayM >= 5;
                  const isPastEarly = pEffectiveDelayM <= -1;

                  const pAlightTime = getEffectiveAlightingTime(pDep);
                  const showPastArrival =
                    isTripAlreadyArrivedToday(
                      pDep,
                      isSelectedDayActiveToday,
                      nowClockTick,
                    ) && Boolean(pAlightTime);
                  const hasPAlightShift = Boolean(
                    showPastArrival &&
                      pDep.scheduledAlightingTime &&
                      pAlightTime &&
                      pDep.scheduledAlightingTime !== pAlightTime,
                  );

                  // Mezzi attualmente in corso (partiti ma non ancora arrivati): bordino blu.
                  // Mezzi già arrivati: verde (in orario/anticipo), arancione (ritardo 1-4m) o rosso (ritardo >= 5m).
                  const pastCardBg = !showPastArrival
                    ? "rgba(30, 58, 138, 0.22)"
                    : isPastHeavyDelay
                      ? "rgba(42, 30, 38, 0.58)"
                      : isPastDelayed
                        ? "rgba(40, 35, 32, 0.58)"
                        : "rgba(24, 42, 36, 0.56)";
                  const pastCardBorder = !showPastArrival
                    ? "rgba(59, 130, 246, 0.52)"
                    : isPastHeavyDelay
                      ? "rgba(239, 68, 68, 0.36)"
                      : isPastDelayed
                        ? "rgba(245, 158, 11, 0.34)"
                        : "rgba(16, 185, 129, 0.34)";
                  const pastDelayTextColor = isPastHeavyDelay
                    ? "#f87171"
                    : isPastDelayed
                      ? "#fbbf24"
                      : isPastEarly
                        ? "#34d399"
                        : "#cbd5e1";

                  return (
                    <TouchableOpacity
                      key={`past-${pDep.id || pIdx}`}
                      activeOpacity={0.78}
                      onPress={() => openDepartureModal(pDep, true)}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        backgroundColor: pastCardBg,
                        borderColor: pastCardBorder,
                        borderWidth: 1,
                        borderRadius: 8,
                        paddingHorizontal: 8,
                        paddingVertical: 6,
                        opacity: 0.85,
                        gap: 6,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                          flex: 1,
                          minWidth: 0,
                        }}
                      >
                        {renderLineBadges(pDep, true, true)}
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: "600",
                            color: "#94a3b8",
                            flex: 1,
                          }}
                          numberOfLines={1}
                        >
                          {pDep.headsign || pDep.fromStop}
                        </Text>
                      </View>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "flex-start",
                            gap: 3.5,
                          }}
                        >
                          <View style={{ alignItems: "flex-end" }}>
                            <Text
                              style={{
                                fontSize: 11.5,
                                fontWeight: "800",
                                color: hasPShift
                                  ? pastDelayTextColor
                                  : "#cbd5e1",
                                fontVariant: ["tabular-nums"],
                              }}
                            >
                              {pTime}
                            </Text>
                            {hasPShift && (
                              <Text
                                style={[
                                  styles.timeScheduledStrike,
                                  { fontSize: 9 },
                                ]}
                              >
                                {pDep.scheduledTime}
                              </Text>
                            )}
                          </View>
                          {showPastArrival ? (
                            <>
                              <Text
                                style={{
                                  fontSize: 10.5,
                                  fontWeight: "700",
                                  color: "#64748b",
                                  marginTop: 1,
                                }}
                              >
                                →
                              </Text>
                              <View style={{ alignItems: "flex-end" }}>
                                <Text
                                  style={{
                                    fontSize: 11.5,
                                    fontWeight: "800",
                                    color: hasPAlightShift
                                      ? pastDelayTextColor
                                      : "#cbd5e1",
                                    fontVariant: ["tabular-nums"],
                                  }}
                                >
                                  {pAlightTime}
                                </Text>
                                {hasPAlightShift && (
                                  <Text
                                    style={[
                                      styles.timeScheduledStrike,
                                      { fontSize: 9 },
                                    ]}
                                  >
                                    {pDep.scheduledAlightingTime}
                                  </Text>
                                )}
                              </View>
                            </>
                          ) : null}
                        </View>
                        <Ionicons
                          name="chevron-forward"
                          size={12}
                          color="#64748b"
                        />
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </View>
        );
      })()}

      {/* ── Card compatta corsa seguita manualmente (stile "Ultima corsa" compatta con badge colorato e orari) ── */}
      {activeTrackedDeparture && liveLock && (() => {
        const trackedDepTime =
          activeTrackedDeparture.estimatedTime ||
          activeTrackedDeparture.scheduledTime;
        const trackedAlightTime =
          getEffectiveAlightingTime(activeTrackedDeparture) ||
          formatMsToHHMM(liveLock.expectedArrivalMs);
        const trackedHasDepShift = Boolean(
          activeTrackedDeparture.scheduledTime &&
            trackedDepTime &&
            activeTrackedDeparture.scheduledTime !== trackedDepTime,
        );
        const trackedHasAlightShift = Boolean(
          activeTrackedDeparture.scheduledAlightingTime &&
            trackedAlightTime &&
            activeTrackedDeparture.scheduledAlightingTime !== trackedAlightTime,
        );
        const trackedLiveM = activeTrackedDeparture.liveDelayMinutes ?? 0;
        const trackedShiftColor =
          trackedLiveM < 0
            ? "#34d399"
            : trackedLiveM >= 5
              ? "#f87171"
              : "#fbbf24";
        return (
          <TouchableOpacity
            activeOpacity={0.82}
            onPress={() => openDepartureModal(activeTrackedDeparture, false)}
            style={{
              backgroundColor: "rgba(239, 68, 68, 0.10)",
              borderColor: "rgba(239, 68, 68, 0.42)",
              borderWidth: 1,
              borderRadius: 11,
              paddingHorizontal: 10,
              paddingVertical: 8,
              marginBottom: 8,
              gap: 6,
            }}
          >
            {/* Riga 1: Pillola SEGUITA + eventuale ritardo/anticipo a sinistra; partenza -> arrivo + tasto chiudi a destra */}
            <View style={styles.lastUsefulBarTopRow}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  flexWrap: "wrap",
                  flex: 1,
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 3.5,
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                    borderRadius: 5,
                    backgroundColor: "rgba(239, 68, 68, 0.20)",
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: "rgba(248, 113, 113, 0.55)",
                  }}
                >
                  <Ionicons name="radio" size={9.5} color="#f87171" />
                  <Text
                    style={{
                      fontSize: 9,
                      fontWeight: "800",
                      color: "#fca5a5",
                      letterSpacing: 0.4,
                    }}
                  >
                    SEGUITA
                  </Text>
                </View>

                {trackedLiveM !== 0 && (
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 3.5,
                    }}
                  >
                    <View
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: 3,
                        backgroundColor: trackedShiftColor,
                      }}
                    />
                    <Text
                      style={{
                        fontSize: 10,
                        fontWeight: "700",
                        color: trackedShiftColor,
                      }}
                    >
                      {trackedLiveM > 0 ? `+${trackedLiveM}m` : `${trackedLiveM}m`}
                    </Text>
                  </View>
                )}
              </View>

              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 7,
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "flex-start",
                    gap: 4,
                  }}
                >
                  <View style={{ alignItems: "flex-end" }}>
                    <Text
                      style={[
                        styles.lastUsefulSummaryTime,
                        trackedHasDepShift && { color: trackedShiftColor },
                      ]}
                    >
                      {trackedDepTime}
                    </Text>
                    {trackedHasDepShift && (
                      <Text style={styles.timeScheduledStrike}>
                        {activeTrackedDeparture.scheduledTime}
                      </Text>
                    )}
                  </View>
                  <Text style={styles.lastUsefulSummaryTime}>→</Text>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text
                      style={[
                        styles.lastUsefulSummaryTime,
                        trackedHasAlightShift && { color: trackedShiftColor },
                      ]}
                    >
                      {trackedAlightTime}
                    </Text>
                    {trackedHasAlightShift && (
                      <Text style={styles.timeScheduledStrike}>
                        {activeTrackedDeparture.scheduledAlightingTime}
                      </Text>
                    )}
                  </View>
                </View>
                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={handleUnlockLiveLock}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 10,
                    backgroundColor: "rgba(255,255,255,0.1)",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Ionicons name="close" size={12} color="#cbd5e1" />
                </TouchableOpacity>
              </View>
            </View>

            {/* Riga 2: Badge linea colorato + direzione + chevron */}
            <View style={styles.lastUsefulBarBottomRow}>
              <View style={styles.lastUsefulBarLineAndDest}>
                {renderLineBadges(activeTrackedDeparture, true)}
                <Text
                  style={styles.lastUsefulSummaryHeadsign}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  {activeTrackedDeparture.headsign ||
                    activeTrackedDeparture.fromStop}
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={13}
                color="#f87171"
                style={{ marginLeft: 6 }}
              />
            </View>
          </TouchableOpacity>
        );
      })()}

      {/* ── SEZIONE 4: Lista schematica dei mezzi senza alcun troncamento del testo ── */}
      {noOnTimeTransitInfo.missed && (
        <View
          style={{
            marginTop: 8,
            padding: 12,
            borderRadius: 12,
            backgroundColor: "rgba(239, 68, 68, 0.10)",
            borderWidth: 1,
            borderColor: "rgba(239, 68, 68, 0.34)",
            gap: 8,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
            <Ionicons
              name="alert-circle"
              size={16}
              color="#f87171"
              style={{ marginTop: 1 }}
            />
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  fontSize: 12.5,
                  fontWeight: "700",
                  color: "#fca5a5",
                  lineHeight: 17,
                }}
              >
                Nessun mezzo arriva in tempo per il treno delle{" "}
                {noOnTimeTransitInfo.trainTime}
              </Text>
              <Text
                style={{
                  fontSize: 11.5,
                  fontWeight: "500",
                  color: "#cbd5e1",
                  marginTop: 2,
                }}
              >
                Primo arrivo in stazione alle{" "}
                <Text style={{ fontWeight: "700", color: "#ffffff" }}>
                  {noOnTimeTransitInfo.earliestArrivalTime}
                </Text>{" "}
                (+{noOnTimeTransitInfo.lateByMinutes} min)
              </Text>
            </View>
          </View>

          {nextTrainOption && onSelectNextTrain && (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => onSelectNextTrain(nextTrainOption.trainNumber)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                paddingVertical: 8,
                paddingHorizontal: 10,
                borderRadius: 9,
                backgroundColor: "rgba(245, 158, 11, 0.16)",
                borderWidth: 1,
                borderColor: "rgba(245, 158, 11, 0.42)",
                overflow: "hidden",
              }}
            >
              <Ionicons
                name="train-outline"
                size={13}
                color="#fbbf24"
                style={{ flexShrink: 0 }}
              />
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "700",
                  color: "#fde68a",
                  flexShrink: 1,
                }}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                Passa al prossimo ({nextTrainOption.trainNumber} ·{" "}
                {nextTrainOption.departureTime})
              </Text>
              <Ionicons
                name="arrow-forward"
                size={13}
                color="#fbbf24"
                style={{ flexShrink: 0 }}
              />
            </TouchableOpacity>
          )}

          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() =>
              setLateRevealState((prev) => ({
                key: lateRevealContextKey,
                open: !(prev.key === lateRevealContextKey && prev.open),
              }))
            }
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 5,
              paddingVertical: 6,
              paddingHorizontal: 10,
              borderRadius: 8,
              backgroundColor: "rgba(255, 255, 255, 0.05)",
              borderWidth: 1,
              borderColor: "rgba(255, 255, 255, 0.10)",
              overflow: "hidden",
            }}
          >
            <Text
              style={{
                fontSize: 11.5,
                fontWeight: "600",
                color: "#cbd5e1",
                flexShrink: 1,
              }}
              numberOfLines={1}
            >
              {showLateDepartures
                ? "Nascondi prossimi mezzi"
                : "Mostra prossimi mezzi"}
            </Text>
            <Ionicons
              name={showLateDepartures ? "chevron-up" : "chevron-down"}
              size={13}
              color="#94a3b8"
              style={{ flexShrink: 0 }}
            />
          </TouchableOpacity>
        </View>
      )}

      {(loading || (isCurrentLocOrigin && !userCoords && !locationError)) &&
      !boardData ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="small" color="#60a5fa" />
          <Text style={styles.loadingText}>
            {originMode === "current_location" && isLocating && !userCoords
              ? "Rilevamento posizione GPS in corso..."
              : originMode === "current_location"
                ? "Calcolo percorso e mezzi dalla tua posizione..."
                : canUseLive
                  ? "Aggiornamento passaggi e coincidenze in tempo reale..."
                  : "Calcolo orari programmati e ultimo mezzo utile..."}
          </Text>
        </View>
      ) : noOnTimeTransitInfo.missed && !showLateDepartures ? null : displayedDepartures.length === 0 ? (
        <View style={styles.emptyBox}>
          <Ionicons
            name="information-circle-outline"
            size={18}
            color="#94a3b8"
          />
          <Text style={styles.emptyText}>
            {selectedLineFilter
              ? `Nessun passaggio trovato per la linea ${selectedLineFilter}`
              : "Nessuna corsa disponibile per questa fascia oraria"}
          </Text>
        </View>
      ) : (
        <View style={styles.departuresList}>
          {displayedDepartures.map((dep, index) => {
            const liveInfo = getDepartureLiveInfo(dep, index);
            const displayTime = liveInfo.displayTime;
            const countdown = liveInfo.countdownText;
            const dotColor = liveInfo.dotColor;
            const isLiveTrip = liveInfo.isLiveActive;

            // Verifica se questa corsa di giornata è già passata rispetto all'ora attuale
            const isPastDepToday = (() => {
              if (!isSelectedDayActiveToday) return false;
              const nowDate = new Date(nowClockTick);
              const curM = nowDate.getHours() * 60 + nowDate.getMinutes();
              const depM = parseHHMMToMins(displayTime);
              if (depM < 0) return false;
              let diff = depM - curM;
              if (diff < -720) diff += 1440;
              if (diff > 720) diff -= 1440;
              return diff < -2;
            })();

            // Per le corse passate di giornata (o se nessun mezzo arriva in tempo al treno)
            // rimuove l'evidenziazione "Consigliato" e "Ultima corsa".
            const isSuggested =
              !noOnTimeTransitInfo.missed &&
              !isPastDepToday &&
              Boolean(
                dep.isSuggested ||
                  dep.isOptimal ||
                  (boardData?.optimalDeparture &&
                    dep.id === boardData.optimalDeparture.id),
              );
            const isLastUseful =
              !noOnTimeTransitInfo.missed &&
              Boolean(
                boardData?.lastUsefulDeparture &&
                  dep.id === boardData.lastUsefulDeparture.id,
              );
            const isTrackedTrip = Boolean(
              activeTrackedDeparture && activeTrackedDeparture.id === dep.id,
            );

            return (
              <TouchableOpacity
                key={dep.id || `dep-${index}`}
                activeOpacity={0.8}
                onPress={() => openDepartureModal(dep, false)}
                style={[
                  styles.schematicCard,
                  isTrackedTrip && {
                    borderColor: `${theme.primary}aa`,
                    backgroundColor: `${theme.primary}18`,
                  },
                  !isTrackedTrip && isSuggested && styles.schematicCardSuggested,
                  !isTrackedTrip &&
                    !isSuggested &&
                    isLastUseful &&
                    styles.schematicCardLastUseful,
                ]}
              >
                {isLastUseful && (
                  <View style={styles.cardLastUsefulStrip}>
                    <View style={styles.lastUsefulRolePill}>
                      <Ionicons
                        name="timer-outline"
                        size={9}
                        color="#fbbf24"
                        style={{ marginRight: 2.5 }}
                      />
                      <Text style={styles.lastUsefulRolePillText}>
                        ULTIMA CORSA
                      </Text>
                    </View>
                  </View>
                )}

                {/* Riga 1: Badge Linea + Pallino Ufficiale Live a sinistra; Orario (giallo sopra + barrato sotto) a destra */}
                {(() => {
                  const hasDepTimeShift = Boolean(
                    dep.scheduledTime &&
                      displayTime &&
                      dep.scheduledTime !== displayTime,
                  );
                  const effAlightTime = getEffectiveAlightingTime(dep);
                  const showArrivalPair =
                    !isLiveTrip &&
                    isTripAlreadyArrivedToday(
                      dep,
                      isSelectedDayActiveToday,
                      nowClockTick,
                    ) &&
                    Boolean(effAlightTime);
                  const hasAlightTimeShift = Boolean(
                    showArrivalPair &&
                      dep.scheduledAlightingTime &&
                      effAlightTime &&
                      dep.scheduledAlightingTime !== effAlightTime,
                  );
                  const trafficMins = Math.max(0, dep.trafficDelayMinutes ?? 0);
                  const liveMins = dep.liveDelayMinutes ?? 0;
                  const depSchedM = parseHHMMToMins(dep.scheduledTime);
                  const depEstM = parseHHMMToMins(displayTime);
                  let depShiftM =
                    hasDepTimeShift && depSchedM >= 0 && depEstM >= 0
                      ? depEstM - depSchedM
                      : liveMins;
                  if (depShiftM < -720) depShiftM += 1440;
                  if (depShiftM > 720) depShiftM -= 1440;
                  const shiftColor =
                    depShiftM < 0
                      ? "#34d399"
                      : depShiftM >= 5 || trafficMins >= 5
                        ? "#f87171"
                        : "#fbbf24";
                  const trafficIsHeavy =
                    trafficMins >= 5 || dep.trafficFluency === "intenso";
                  const isMultiLeg = Boolean(
                    !dep.isDirect || dep.transfersCount > 0,
                  );
                  const liveDelayNode =
                    isLiveTrip && dotColor && liveMins !== 0 ? (
                      <View style={styles.liveStatusDotWrap}>
                        <View
                          style={[
                            styles.liveStatusDot,
                            { backgroundColor: dotColor },
                          ]}
                        />
                        <Text
                          style={[
                            styles.liveDelayText,
                            {
                              color:
                                liveMins < 0
                                  ? "#34d399"
                                  : liveMins >= 5
                                    ? "#fca5a5"
                                    : "#fbbf24",
                            },
                          ]}
                          numberOfLines={1}
                        >
                          {liveMins > 0 ? `+${liveMins}m` : `${liveMins}m`}
                        </Text>
                      </View>
                    ) : null;

                  return (
                    <>
                      {/* SEZIONE 1: Intestazione scheda corsa (diretta: 1 riga con pallino inline; con cambio: 2 righe condivise dove pallino/+Xm e orario barrato condividono la stessa identica riga orizzontale) */}
                      {isMultiLeg ? (
                        <View style={{ marginBottom: 7 }}>
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              justifyContent: "space-between",
                            }}
                          >
                            <View
                              style={{
                                flex: 1,
                                minWidth: 0,
                                marginRight: 8,
                                flexDirection: "row",
                                alignItems: "center",
                              }}
                            >
                              {renderLineBadges(dep)}
                            </View>
                            <View
                              style={{
                                flexDirection: "row",
                                alignItems: "center",
                                gap: 4,
                              }}
                            >
                              <Text
                                style={[
                                  styles.departureTimeMain,
                                  { lineHeight: 20 },
                                  hasDepTimeShift && { color: shiftColor },
                                ]}
                                numberOfLines={1}
                              >
                                {displayTime}
                              </Text>
                              {showArrivalPair && (
                                <>
                                  <Text
                                    style={{
                                      fontSize: 12,
                                      fontWeight: "700",
                                      color: "#64748b",
                                    }}
                                  >
                                    →
                                  </Text>
                                  <Text
                                    style={[
                                      styles.departureTimeMain,
                                      { lineHeight: 20 },
                                      hasAlightTimeShift && { color: shiftColor },
                                    ]}
                                    numberOfLines={1}
                                  >
                                    {effAlightTime}
                                  </Text>
                                </>
                              )}
                            </View>
                          </View>

                          {(Boolean(liveDelayNode) ||
                            hasDepTimeShift ||
                            (showArrivalPair && hasAlightTimeShift)) && (
                            <View
                              style={{
                                flexDirection: "row",
                                alignItems: "center",
                                justifyContent: "space-between",
                                height: 14,
                                marginTop: 1,
                              }}
                            >
                              <View
                                style={{
                                  flexDirection: "row",
                                  alignItems: "center",
                                  height: 14,
                                }}
                              >
                                {liveDelayNode}
                              </View>
                              <View
                                style={{
                                  flexDirection: "row",
                                  alignItems: "center",
                                  justifyContent: "flex-end",
                                  gap: 8,
                                  height: 14,
                                }}
                              >
                                {hasDepTimeShift ? (
                                  <Text
                                    style={[
                                      styles.timeScheduledStrike,
                                      { lineHeight: 13 },
                                    ]}
                                    numberOfLines={1}
                                  >
                                    {dep.scheduledTime}
                                  </Text>
                                ) : null}
                                {showArrivalPair && hasAlightTimeShift ? (
                                  <Text
                                    style={[
                                      styles.timeScheduledStrike,
                                      { lineHeight: 13 },
                                    ]}
                                    numberOfLines={1}
                                  >
                                    {dep.scheduledAlightingTime}
                                  </Text>
                                ) : null}
                              </View>
                            </View>
                          )}
                        </View>
                      ) : (
                        <View style={styles.schematicTopRow}>
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              flex: 1,
                              minWidth: 0,
                              marginRight: 8,
                              minHeight: 24,
                              gap: 8,
                            }}
                          >
                            <View
                              style={{
                                flexShrink: 0,
                                minHeight: 24,
                                justifyContent: "center",
                              }}
                            >
                              {renderLineBadges(dep)}
                            </View>
                            {liveDelayNode}
                          </View>

                          <View style={styles.schematicTopRight}>
                            <View
                              style={{
                                flexDirection: "row",
                                alignItems: "flex-start",
                                gap: 4,
                              }}
                            >
                              <View style={{ alignItems: "flex-end" }}>
                                <View
                                  style={{
                                    height: 24,
                                    justifyContent: "center",
                                    alignItems: "flex-end",
                                  }}
                                >
                                  <Text
                                    style={[
                                      styles.departureTimeMain,
                                      hasDepTimeShift && { color: shiftColor },
                                    ]}
                                    numberOfLines={1}
                                  >
                                    {displayTime}
                                  </Text>
                                </View>
                                {hasDepTimeShift && (
                                  <Text
                                    style={[
                                      styles.timeScheduledStrike,
                                      { marginTop: 1 },
                                    ]}
                                    numberOfLines={1}
                                  >
                                    {dep.scheduledTime}
                                  </Text>
                                )}
                              </View>
                              {showArrivalPair && (
                                <>
                                  <View
                                    style={{
                                      height: 24,
                                      justifyContent: "center",
                                    }}
                                  >
                                    <Text
                                      style={{
                                        fontSize: 12,
                                        fontWeight: "700",
                                        color: "#64748b",
                                      }}
                                    >
                                      →
                                    </Text>
                                  </View>
                                  <View style={{ alignItems: "flex-end" }}>
                                    <View
                                      style={{
                                        height: 24,
                                        justifyContent: "center",
                                        alignItems: "flex-end",
                                      }}
                                    >
                                      <Text
                                        style={[
                                          styles.departureTimeMain,
                                          hasAlightTimeShift && {
                                            color: shiftColor,
                                          },
                                        ]}
                                        numberOfLines={1}
                                      >
                                        {effAlightTime}
                                      </Text>
                                    </View>
                                    {hasAlightTimeShift && (
                                      <Text
                                        style={[
                                          styles.timeScheduledStrike,
                                          { marginTop: 1 },
                                        ]}
                                        numberOfLines={1}
                                      >
                                        {dep.scheduledAlightingTime}
                                      </Text>
                                    )}
                                  </View>
                                </>
                              )}
                            </View>
                          </View>
                        </View>
                      )}

                      {(!dep.isDirect || dep.transfersCount > 0) && (
                        <View style={styles.transferBadgeRow}>
                          <Ionicons
                            name="git-branch-outline"
                            size={11}
                            color="#c084fc"
                            style={{ marginRight: 4 }}
                          />
                          <Text style={styles.transferBadgeText}>
                            {dep.transfersCount && dep.transfersCount > 1
                              ? `Con ${dep.transfersCount} cambi`
                              : "Con un cambio"}
                          </Text>
                        </View>
                      )}

                      {/* SEZIONE 2: Riquadro direzione + traffico a sinistra + countdown a destra */}
                      <View style={styles.schematicBody}>
                        {(() => {
                          const trafficLabel = trafficIsHeavy
                            ? "Traffico intenso"
                            : "Traffico moderato";
                          const chevronNode = (
                            <View
                              style={{
                                flex: 1,
                                minWidth: 14,
                                alignItems: "center",
                                justifyContent: "center",
                              }}
                            >
                              <Ionicons
                                name="chevron-forward"
                                size={12}
                                color="#64748b"
                              />
                            </View>
                          );
                          return (
                            <>
                              {/* Misuratore invisibile sempre attivo per fissare la larghezza di "Traffico moderato" e della colonna minuti anche senza riga traffico */}
                              {index === 0 && (
                                <View
                                  pointerEvents="none"
                                  style={{
                                    position: "absolute",
                                    opacity: 0,
                                    left: -9999,
                                    top: -9999,
                                    flexDirection: "row",
                                  }}
                                >
                                  <Text
                                    onLayout={(e) => {
                                      const w = Math.ceil(
                                        e.nativeEvent.layout.width,
                                      );
                                      if (w > 0 && w !== trafficColWidth) {
                                        setTrafficColWidth(w);
                                      }
                                    }}
                                    style={{
                                      fontSize: 10.5,
                                      fontWeight: "600",
                                    }}
                                  >
                                    Traffico moderato
                                  </Text>
                                  <Text
                                    onLayout={(e) => {
                                      const w = Math.ceil(
                                        e.nativeEvent.layout.width,
                                      );
                                      if (w > 0 && w !== rightMinutesWidth) {
                                        setRightMinutesWidth(w);
                                      }
                                    }}
                                    style={{
                                      fontSize: 10.5,
                                      fontWeight: "700",
                                    }}
                                  >
                                    +99 min
                                  </Text>
                                </View>
                              )}

                              {/* Riga direzione + countdown */}
                              <View
                                style={{
                                  flexDirection: "row",
                                  alignItems: "center",
                                }}
                              >
                                <View
                                  style={{
                                    width: 14,
                                    alignItems: "center",
                                    justifyContent: "center",
                                    marginRight: 5,
                                    flexShrink: 0,
                                  }}
                                >
                                  <Ionicons
                                    name="arrow-forward"
                                    size={12}
                                    color="#64748b"
                                  />
                                </View>
                                <View
                                  style={
                                    countdown
                                      ? {
                                          width: trafficColWidth,
                                          flexShrink: 0,
                                        }
                                      : { flex: 1 }
                                  }
                                >
                                  <Text
                                    style={[
                                      styles.schemaFieldValue,
                                      { flex: 0, flexShrink: 1 },
                                    ]}
                                    numberOfLines={1}
                                  >
                                    {dep.headsign}
                                  </Text>
                                </View>
                                {countdown ? chevronNode : null}
                                {countdown ? (
                                  <View
                                    style={{
                                      minWidth: rightMinutesWidth,
                                      alignItems: "flex-end",
                                      flexShrink: 0,
                                    }}
                                  >
                                    <Text
                                      style={{
                                        fontSize: 10.5,
                                        fontWeight: "700",
                                        color: "#34d399",
                                        flexShrink: 0,
                                      }}
                                      numberOfLines={1}
                                    >
                                      {countdown}
                                    </Text>
                                  </View>
                                ) : null}
                              </View>

                              {/* Riga traffico: pallino sotto la freccia, etichetta completa, chevron centrata nello spazio e +X min a destra */}
                              {trafficMins > 0 && (
                                <View
                                  style={{
                                    flexDirection: "row",
                                    alignItems: "center",
                                    marginTop: 4,
                                  }}
                                >
                                  <View
                                    style={{
                                      width: 14,
                                      alignItems: "center",
                                      justifyContent: "center",
                                      marginRight: 5,
                                      flexShrink: 0,
                                    }}
                                  >
                                    <View
                                      style={{
                                        width: 7,
                                        height: 7,
                                        borderRadius: 3.5,
                                        borderWidth: 1.5,
                                        borderColor: trafficIsHeavy
                                          ? "#f87171"
                                          : "#fbbf24",
                                        backgroundColor: "transparent",
                                      }}
                                    />
                                  </View>
                                  <View
                                    style={{
                                      width: trafficColWidth,
                                      flexShrink: 0,
                                    }}
                                  >
                                    <Text
                                      style={{
                                        flexShrink: 0,
                                        fontSize: 10.5,
                                        fontWeight: "600",
                                        color: "#94a3b8",
                                      }}
                                      numberOfLines={1}
                                    >
                                      {trafficLabel}
                                    </Text>
                                  </View>
                                  {chevronNode}
                                  <View
                                    style={{
                                      minWidth: rightMinutesWidth,
                                      alignItems: "flex-end",
                                      flexShrink: 0,
                                    }}
                                  >
                                    <Text
                                      style={{
                                        fontSize: 10.5,
                                        fontWeight: "700",
                                        color: trafficIsHeavy
                                          ? "#f87171"
                                          : "#fbbf24",
                                        flexShrink: 0,
                                      }}
                                      numberOfLines={1}
                                    >
                                      +{trafficMins} min
                                    </Text>
                                  </View>
                                </View>
                              )}
                            </>
                          );
                        })()}
                      </View>
                    </>
                  );
                })()}
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {!noOnTimeTransitInfo.missed &&
        !selectedLineFilter &&
        boardData?.lastUsefulDeparture &&
        !displayedDepartures.some(
          (d) => d.id === boardData.lastUsefulDeparture!.id,
        ) &&
        (() => {
          const lastDep = boardData.lastUsefulDeparture!;
          const lastLiveInfo = getDepartureLiveInfo(lastDep, -1);
          const lastDepTime = lastLiveInfo.displayTime;
          const lastRideMins = getDepartureTransitSpanMinutes(lastDep);
          const lastDepMinsParsed = parseHHMMToMins(lastDepTime);
          const lastBusAlightingTime =
            lastDepMinsParsed >= 0
              ? minsToHHMM(lastDepMinsParsed + lastRideMins)
              : lastDep.alightingTime || lastDep.arrivalTime;
          return (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => openDepartureModal(lastDep)}
              style={styles.lastUsefulSummaryBar}
            >
              {/* Riga 1: Etichetta informativa Ultima Corsa (+ eventuali minuti di ritardo) a sinistra, Orario partenza -> discesa mezzo a destra */}
              <View style={styles.lastUsefulBarTopRow}>
                <View
                  style={[
                    styles.lastUsefulSummaryLeft,
                    { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
                  ]}
                >
                  <View style={styles.lastUsefulRolePill}>
                    <Ionicons
                      name="timer-outline"
                      size={9}
                      color="#fbbf24"
                      style={{ marginRight: 2.5 }}
                    />
                    <Text style={styles.lastUsefulRolePillText}>
                      ULTIMA CORSA
                    </Text>
                  </View>

                  {(() => {
                    const lastLiveMins = Math.max(0, lastDep.liveDelayMinutes ?? 0);
                    const lastTrafficMins = Math.max(0, lastDep.trafficDelayMinutes ?? 0);
                    return (
                      <>
                        {lastLiveInfo.isLiveActive &&
                          (lastLiveMins > 0 ? (
                            <View
                              style={{
                                flexDirection: "row",
                                alignItems: "center",
                                gap: 4,
                              }}
                            >
                              <View
                                style={{
                                  width: 6,
                                  height: 6,
                                  borderRadius: 3,
                                  backgroundColor:
                                    lastLiveMins >= 5 ? "#ef4444" : "#f59e0b",
                                }}
                              />
                              <Text
                                style={{
                                  fontSize: 9.5,
                                  fontWeight: "700",
                                  color:
                                    lastLiveMins >= 5 ? "#fca5a5" : "#fbbf24",
                                }}
                              >
                                +{lastLiveMins}m
                              </Text>
                            </View>
                          ) : (
                            <View
                              style={{
                                width: 7,
                                height: 7,
                                borderRadius: 3.5,
                                backgroundColor: "#10b981",
                              }}
                            />
                          ))}
                        {lastTrafficMins > 0 && (
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 4,
                              paddingHorizontal: 5.5,
                              paddingVertical: 2,
                              borderRadius: 5,
                              borderWidth: 1,
                              borderStyle: "dashed",
                              borderColor:
                                lastTrafficMins >= 5
                                  ? "rgba(239, 68, 68, 0.44)"
                                  : "rgba(251, 191, 36, 0.42)",
                              backgroundColor:
                                lastTrafficMins >= 5
                                  ? "rgba(239, 68, 68, 0.10)"
                                  : "rgba(251, 191, 36, 0.08)",
                            }}
                          >
                            <View
                              style={{
                                width: 6,
                                height: 6,
                                borderRadius: 3,
                                borderWidth: 1.5,
                                borderColor:
                                  lastTrafficMins >= 5 ? "#f87171" : "#fbbf24",
                              }}
                            />
                            <Text
                              style={{
                                fontSize: 9.5,
                                fontWeight: "700",
                                color:
                                  lastTrafficMins >= 5 ? "#f87171" : "#fbbf24",
                              }}
                            >
                              +{lastTrafficMins}m traffico
                            </Text>
                          </View>
                        )}
                      </>
                    );
                  })()}
                </View>

                <View style={styles.lastUsefulSummaryRight}>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "flex-start",
                      gap: 5,
                    }}
                  >
                    <View style={{ alignItems: "flex-end" }}>
                      <Text
                        style={[
                          styles.lastUsefulSummaryTime,
                          lastDep.scheduledTime &&
                            lastDep.scheduledTime !== lastDepTime && {
                              color: "#fbbf24",
                            },
                        ]}
                      >
                        {lastDepTime}
                      </Text>
                      {lastDep.scheduledTime &&
                        lastDep.scheduledTime !== lastDepTime && (
                          <Text style={styles.timeScheduledStrike}>
                            {lastDep.scheduledTime}
                          </Text>
                        )}
                    </View>
                    {lastBusAlightingTime ? (
                      <>
                        <Text style={styles.lastUsefulSummaryTime}>→</Text>
                        <View style={{ alignItems: "flex-end" }}>
                          <Text
                            style={[
                              styles.lastUsefulSummaryTime,
                              lastDep.scheduledAlightingTime &&
                                lastDep.scheduledAlightingTime !==
                                  lastBusAlightingTime && { color: "#fbbf24" },
                            ]}
                          >
                            {lastBusAlightingTime}
                          </Text>
                          {lastDep.scheduledAlightingTime &&
                            lastDep.scheduledAlightingTime !==
                              lastBusAlightingTime && (
                              <Text style={styles.timeScheduledStrike}>
                                {lastDep.scheduledAlightingTime}
                              </Text>
                            )}
                        </View>
                      </>
                    ) : null}
                  </View>
                </View>
              </View>

              {/* Riga 2: Numero/badge bus + Direzione/fermata separati dagli orari */}
              <View style={styles.lastUsefulBarBottomRow}>
                <View style={styles.lastUsefulBarLineAndDest}>
                  {renderLineBadges(lastDep, true)}
                  <Text
                    style={styles.lastUsefulSummaryHeadsign}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    {lastDep.headsign || lastDep.fromStop}
                  </Text>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={13}
                  color="#fbbf24"
                  style={{ marginLeft: 6 }}
                />
              </View>
            </TouchableOpacity>
          );
        })()}

      {/* Pulsante espansione corse (per corse non live espande solo in avanti fino a max +30 min) */}
      {(!noOnTimeTransitInfo.missed || showLateDepartures) &&
        (canUseLive
        ? filteredDepartures.length > 3
        : halfHourDepartures.length > 3 || expansionLevel !== "collapsed") && (
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={handleToggleExpansion}
          style={styles.expandButton}
        >
          <Text style={styles.expandButtonText}>
            {!canUseLive
              ? expansionLevel === "collapsed"
                ? "Mostra corse (+30 min)"
                : "Riduci corse"
              : expansionLevel === "collapsed"
                ? halfHourDepartures.length > 3 &&
                  halfHourDepartures.length < filteredDepartures.length
                  ? "Mostra corse (+30 min)"
                  : `Mostra altre corse (${filteredDepartures.length - 3})`
                : expansionLevel === "half_hour" &&
                    filteredDepartures.length > displayedDepartures.length
                  ? `Mostra tutte le altre corse (${filteredDepartures.length - displayedDepartures.length})`
                  : "Riduci corse"}
          </Text>
          <Ionicons
            name={
              !canUseLive
                ? expansionLevel !== "collapsed"
                  ? "chevron-up"
                  : "chevron-down"
                : expansionLevel === "full" ||
                    (expansionLevel === "half_hour" &&
                      filteredDepartures.length <= displayedDepartures.length)
                  ? "chevron-up"
                  : "chevron-down"
            }
            size={12}
            color="#60a5fa"
            style={{ marginLeft: 4 }}
          />
        </TouchableOpacity>
      )}

      {/* ── SEZIONE 5: Nuovo Modale di Dettaglio con Mappa Interattiva (stato live condiviso in tempo reale) ── */}
      <TransitDepartureModal
        visible={Boolean(activeSelectedDeparture)}
        departure={activeSelectedDeparture}
        allDepartures={
          unfilteredDisplayedDepartures.length > 0
            ? unfilteredDisplayedDepartures
            : boardData?.departures || []
        }
        directLines={selectedModalFromPast ? [] : visibleDirectLines}
        isLiveContext={canUseLive || isSelectedModalInLiveWindow}
        theme={theme}
        onClose={() => {
          setSelectedDepartureModal(null);
          setSelectedModalFromPast(false);
        }}
        onSelectDeparture={(newDep) =>
          openDepartureModal(newDep, selectedModalFromPast)
        }
        onRefreshDeparture={handleRefreshModalDeparture}
        lastUpdatedLabel={boardData?.lastUpdated}
        isTracked={Boolean(
          activeTrackedDeparture &&
            activeSelectedDeparture &&
            activeTrackedDeparture.id === activeSelectedDeparture.id,
        )}
        onToggleTrack={
          isSelectedDayActiveToday && !selectedModalFromPast
            ? handleToggleTrackDeparture
            : undefined
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginVertical: 10,
    borderRadius: CARD_RADIUS.card,
    borderWidth: 1,
    padding: 12,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    marginRight: 8,
  },
  headerIconBox: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 9,
  },
  headerTitle: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  refreshCircleBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#1e2230",
    borderWidth: 1,
    borderColor: "#2e3446",
    alignItems: "center",
    justifyContent: "center",
  },
  unifiedOriginWrapper: {
    marginBottom: 10,
  },
  unifiedOriginCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#0c0e14",
    paddingVertical: 7.5,
    paddingHorizontal: 9.5,
    borderRadius: CARD_RADIUS.cardInner,
    borderWidth: 1,
    borderColor: "#1e2433",
  },
  unifiedOriginCardGps: {
    borderColor: "rgba(16, 185, 129, 0.3)",
    backgroundColor: "rgba(16, 185, 129, 0.05)",
  },
  unifiedOriginIconBox: {
    width: 34,
    height: 34,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 9,
    flexShrink: 0,
  },
  unifiedOriginIconBoxDefault: {
    backgroundColor: "rgba(59, 130, 246, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(59, 130, 246, 0.28)",
  },
  unifiedOriginIconBoxGps: {
    backgroundColor: "rgba(16, 185, 129, 0.15)",
    borderWidth: 1,
    borderColor: "rgba(16, 185, 129, 0.35)",
  },
  unifiedOriginTextCol: {
    flex: 1,
    minWidth: 0,
    justifyContent: "center",
  },
  unifiedOriginSectionLabel: {
    color: "#94a3b8",
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.6,
    marginBottom: 5,
    paddingLeft: 2,
    textTransform: "uppercase",
  },
  unifiedOriginMainText: {
    color: "#f8fafc",
    fontSize: 13.5,
    fontWeight: "700",
    letterSpacing: -0.1,
  },
  unifiedOriginMainTextGps: {
    color: "#34d399",
  },
  unifiedOriginSubText: {
    color: "#94a3b8",
    fontSize: 11,
    fontWeight: "500",
    marginTop: 1,
  },
  unifiedOriginSubTextGps: {
    color: "#6ee7b7",
  },
  compactSwitchPill: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 4.5,
    paddingHorizontal: 8,
    borderRadius: 7,
    borderWidth: 1,
    marginLeft: 8,
    flexShrink: 0,
  },
  compactSwitchPillToGps: {
    backgroundColor: "rgba(16, 185, 129, 0.12)",
    borderColor: "rgba(16, 185, 129, 0.35)",
  },
  compactSwitchPillToDefault: {
    backgroundColor: "rgba(59, 130, 246, 0.12)",
    borderColor: "rgba(59, 130, 246, 0.3)",
  },
  compactSwitchPillText: {
    fontSize: 11,
    fontWeight: "700",
  },
  compactSwitchPillTextToGps: {
    color: "#10b981",
  },
  compactSwitchPillTextToDefault: {
    color: "#60a5fa",
  },
  errorNoticeRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  errorNoticeText: {
    flex: 1,
    color: "#f87171",
    fontSize: 10.5,
    fontWeight: "500",
  },
  chipsSection: {
    marginBottom: 10,
  },
  chipsLabel: {
    color: "#94a3b8",
    fontSize: 10,
    fontWeight: "700",
    marginBottom: 5,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  chipsContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    alignItems: "center",
  },
  lineChip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 8,
    borderWidth: 1,
  },
  lineChipText: {
    fontSize: 11,
  },
  resetFilterChip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 7,
    paddingVertical: 4.5,
    borderRadius: 8,
    backgroundColor: "#1e2230",
    borderWidth: 1,
    borderColor: "#32384a",
  },
  resetFilterText: {
    color: "#94a3b8",
    fontSize: 10,
    marginLeft: 2,
    fontWeight: "600",
  },
  loadingBox: {
    paddingVertical: 18,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  loadingText: {
    color: "#94a3b8",
    fontSize: 11,
    fontWeight: "500",
    textAlign: "center",
  },
  emptyBox: {
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  emptyText: {
    color: "#94a3b8",
    fontSize: 11,
    textAlign: "center",
  },
  departuresList: {
    gap: 8,
    marginTop: 2,
  },
  schematicCard: {
    backgroundColor: "#181b24",
    borderRadius: CARD_RADIUS.cardInner,
    padding: 10,
    borderWidth: 1,
    borderColor: "#252a38",
  },
  schematicCardSuggested: {
    borderColor: "rgba(96, 165, 250, 0.45)",
    borderWidth: 1.5,
    backgroundColor: "#191f2e",
  },
  schematicTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 7,
  },
  schematicTopLeft: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
    marginRight: 8,
  },
  schematicTopRight: {
    alignItems: "flex-end",
    flexShrink: 0,
  },
  schematicTimeAndDurationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  multiLegBadgeContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    flexWrap: "wrap",
  },
  lineBadgeBoxCompact: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  lineBadgeTextCompact: {
    color: "#ffffff",
    fontSize: 10.5,
    fontWeight: "800",
  },
  durationInlineBadge: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0, 0, 0, 0.32)",
    paddingHorizontal: 7,
    paddingVertical: 2,
    minHeight: 24,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  durationInlineBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#cbd5e1",
    includeFontPadding: false,
  },
  transferBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(168, 85, 247, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(168, 85, 247, 0.3)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginBottom: 7,
  },
  transferBadgeText: {
    color: "#c084fc",
    fontSize: 10.5,
    fontWeight: "700",
  },
  lineBadgeBox: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    minHeight: 24,
    borderRadius: 7,
    minWidth: 50,
    justifyContent: "center",
  },
  lineBadgeText: {
    color: "#ffffff",
    fontSize: 11.5,
    fontWeight: "800",
    includeFontPadding: false,
  },
  liveStatusDotWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexShrink: 0,
  },
  liveStatusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  liveDelayText: {
    color: "#fbbf24",
    fontSize: 10.5,
    lineHeight: 13,
    fontWeight: "700",
    includeFontPadding: false,
  },
  timeScheduledStrike: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "600",
    lineHeight: 14,
    textDecorationLine: "line-through",
    includeFontPadding: false,
  },
  departureTimeMain: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: -0.3,
    includeFontPadding: false,
  },
  countdownBadge: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(16, 185, 129, 0.15)",
    borderWidth: 1,
    borderColor: "rgba(16, 185, 129, 0.35)",
    paddingHorizontal: 7,
    paddingVertical: 3.5,
    borderRadius: 7,
    alignSelf: "flex-end",
    marginTop: 4,
  },
  countdownText: {
    color: "#34d399",
    fontSize: 11,
    fontWeight: "600",
    includeFontPadding: false,
  },
  schematicBody: {
    backgroundColor: "#11141c",
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 7,
    gap: 4,
    borderWidth: 1,
    borderColor: "#1e2330",
  },
  schemaFieldRow: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  schemaFieldLabel: {
    color: "#64748b",
    fontSize: 10.5,
    fontWeight: "700",
    width: 66,
    marginTop: 0.5,
  },
  schemaFieldValue: {
    flex: 1,
    color: "#f1f5f9",
    fontSize: 11.5,
    fontWeight: "600",
    lineHeight: 16,
  },
  depAlertBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginTop: 6,
    borderWidth: 1,
    borderColor: "rgba(245, 158, 11, 0.28)",
  },
  depAlertText: {
    flex: 1,
    color: "#fbbf24",
    fontSize: 10.5,
    fontWeight: "600",
    lineHeight: 15,
  },
  schematicFooterRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 7,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: "#222736",
  },
  footerMetaLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
  },
  footerMetaText: {
    color: "#94a3b8",
    fontSize: 10.5,
    fontWeight: "600",
  },
  footerActionRight: {
    flexDirection: "row",
    alignItems: "center",
  },
  footerActionText: {
    color: "#60a5fa",
    fontSize: 10.5,
    fontWeight: "700",
  },
  expandButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    marginTop: 6,
    borderTopWidth: 1,
    borderTopColor: "#1c202c",
  },
  expandButtonText: {
    color: "#60a5fa",
    fontSize: 11,
    fontWeight: "600",
  },
  headerTitleRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  headerLiveBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(16, 185, 129, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(16, 185, 129, 0.35)",
    borderRadius: 5,
    paddingHorizontal: 5.5,
    paddingVertical: 1.5,
    gap: 4,
  },
  headerLiveDot: {
    width: 5.5,
    height: 5.5,
    borderRadius: 3,
    backgroundColor: "#34d399",
  },
  headerLiveText: {
    color: "#34d399",
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  schematicCardLastUseful: {
    borderColor: "rgba(245, 158, 11, 0.48)",
    borderWidth: 1.25,
    backgroundColor: "#1e1a16",
  },
  cardLastUsefulStrip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 7,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(245, 158, 11, 0.2)",
  },
  lastUsefulRolePill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(245, 158, 11, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(245, 158, 11, 0.4)",
    borderRadius: 5,
    paddingHorizontal: 5.5,
    paddingVertical: 2,
  },
  lastUsefulRolePillText: {
    color: "#fbbf24",
    fontSize: 8.5,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  lastUsefulSummaryBar: {
    flexDirection: "column",
    gap: 7,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 8.5,
    borderRadius: CARD_RADIUS.cardInner,
    backgroundColor: "rgba(245, 158, 11, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(245, 158, 11, 0.34)",
  },
  lastUsefulBarTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  lastUsefulBarBottomRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  lastUsefulBarLineAndDest: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    minWidth: 0,
  },
  lastUsefulSummaryLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    flexShrink: 1,
    minWidth: 0,
  },
  lastUsefulSummaryRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexShrink: 0,
  },
  lastUsefulSummaryTime: {
    color: "#fde68a",
    fontSize: 11.5,
    fontWeight: "800",
  },
  lastUsefulSummaryCountdown: {
    color: "#34d399",
    fontSize: 10.5,
    fontWeight: "700",
  },
  lastUsefulSummaryHeadsign: {
    flex: 1,
    color: "#e2e8f0",
    fontSize: 11,
    fontWeight: "600",
    minWidth: 0,
  },
});
