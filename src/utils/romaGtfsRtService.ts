/**
 * Overlay GTFS-RT diretto da Roma Servizi per la Mobilità (ATAC / Roma TPL).
 *
 * Feed ufficiale pubblico (aggiornato ~ogni 30s dall'AVM ATAC):
 * https://romamobilita.it/sites/default/files/rome_rtgtfs_trip_updates_feed.pb
 *
 * Risolve i casi in cui Transitous non aggancia i tripId dinamici ATAC o non espone
 * gli orari reali di partenza al capolinea (seq=1, es. 71 / 492 a Staz.ne Tiburtina).
 * Zero dipendenze native: decoder Protobuf minimale in puro TypeScript.
 */

const ROMA_GTFS_RT_TRIP_UPDATES_URL =
  'https://romamobilita.it/sites/default/files/rome_rtgtfs_trip_updates_feed.pb';

const CACHE_TTL_MS = 45 * 1000; // 45s in memoria
const STALE_FALLBACK_TTL_MS = 3 * 60 * 1000; // 3m fallback in caso di errore temporaneo
const FETCH_TIMEOUT_MS = 4500;

export interface RomaStopTimeUpdate {
  stopSequence?: number;
  stopId: string;
  arrivalDelaySec?: number;
  arrivalTimeSec?: number;
  departureDelaySec?: number;
  departureTimeSec?: number;
}

export interface RomaTripUpdate {
  tripId: string;
  routeId: string;
  stopUpdates: RomaStopTimeUpdate[];
  byStopId: Map<string, RomaStopTimeUpdate>;
}

export interface RomaStopDepartureCandidate {
  tripId: string;
  routeId: string;
  stopId: string;
  stopSequence?: number;
  eventTimeMs: number;
  delaySec?: number;
  tripUpdate: RomaTripUpdate;
}

export interface RomaGtfsRtFeed {
  fetchedAt: number;
  feedTimestampSec: number;
  lastModified?: string;
  byTripId: Map<string, RomaTripUpdate>;
  byRouteAndStop: Map<string, RomaStopDepartureCandidate[]>;
}

let cachedFeed: RomaGtfsRtFeed | null = null;
let inFlightFetch: Promise<RomaGtfsRtFeed | null> | null = null;

/**
 * Verifica se le coordinate ricadono nell'area metropolitana di Roma servita da ATAC / Roma Mobilità.
 */
export function isInRomeMetropolitanArea(lat: number, lng: number): boolean {
  return lat >= 41.65 && lat <= 42.15 && lng >= 12.15 && lng <= 12.85;
}

// ============================================================================
// MINI-DECODER PROTOBUF (GTFS-RT FeedMessage) IN PURO TYPESCRIPT
// ============================================================================

function decodeUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    try {
      return new TextDecoder('utf-8').decode(bytes);
    } catch {}
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function readVarint64(buf: Uint8Array, offset: number): [bigint, number] {
  let result = 0n;
  let shift = 0n;
  let pos = offset;
  const len = buf.length;
  while (pos < len) {
    const byte = BigInt(buf[pos++]);
    result |= (byte & 0x7fn) << shift;
    if ((byte & 0x80n) === 0n) {
      return [result, pos];
    }
    shift += 7n;
    if (shift > 63n) break;
  }
  return [result, pos];
}

function toSignedInt32(v: bigint): number {
  const masked = v & 0xffffffffn;
  return masked >= 0x80000000n ? Number(masked - 0x100000000n) : Number(masked);
}

interface ProtoField {
  fieldNumber: number;
  wireType: number;
  varint?: bigint;
  bytes?: Uint8Array;
}

function parseProtoFields(buf: Uint8Array): ProtoField[] {
  const fields: ProtoField[] = [];
  let pos = 0;
  const len = buf.length;
  while (pos < len) {
    const [tag, nextPos] = readVarint64(buf, pos);
    pos = nextPos;
    const fieldNumber = Number(tag >> 3n);
    const wireType = Number(tag & 7n);
    if (fieldNumber <= 0) break;

    if (wireType === 0) {
      const [val, p2] = readVarint64(buf, pos);
      pos = p2;
      fields.push({ fieldNumber, wireType, varint: val });
    } else if (wireType === 2) {
      const [byteLenBig, p2] = readVarint64(buf, pos);
      const byteLen = Number(byteLenBig);
      pos = p2;
      if (byteLen < 0 || pos + byteLen > len) break;
      fields.push({
        fieldNumber,
        wireType,
        bytes: buf.subarray(pos, pos + byteLen),
      });
      pos += byteLen;
    } else if (wireType === 1) {
      pos += 8;
    } else if (wireType === 5) {
      pos += 4;
    } else {
      break;
    }
  }
  return fields;
}

function parseStopTimeEvent(bytes: Uint8Array): { delaySec?: number; timeSec?: number } {
  let delaySec: number | undefined;
  let timeSec: number | undefined;
  for (const f of parseProtoFields(bytes)) {
    if (f.fieldNumber === 1 && f.wireType === 0 && f.varint !== undefined) {
      const d = toSignedInt32(f.varint);
      if (Math.abs(d) <= 10800) delaySec = d;
    } else if (f.fieldNumber === 2 && f.wireType === 0 && f.varint !== undefined) {
      const t = Number(f.varint);
      if (t > 1_600_000_000) timeSec = t;
    }
  }
  return { delaySec, timeSec };
}

function parseRomaGtfsRtBuffer(
  buf: Uint8Array,
  lastModified?: string
): RomaGtfsRtFeed {
  let feedTimestampSec = Math.floor(Date.now() / 1000);
  const byTripId = new Map<string, RomaTripUpdate>();
  const byRouteAndStop = new Map<string, RomaStopDepartureCandidate[]>();

  for (const topField of parseProtoFields(buf)) {
    // Field 1 = FeedHeader
    if (topField.fieldNumber === 1 && topField.bytes) {
      for (const hf of parseProtoFields(topField.bytes)) {
        if (hf.fieldNumber === 3 && hf.varint !== undefined) {
          const ts = Number(hf.varint);
          if (ts > 1_600_000_000) feedTimestampSec = ts;
        }
      }
      continue;
    }

    // Field 2 = FeedEntity
    if (topField.fieldNumber !== 2 || !topField.bytes) continue;
    let tripUpdateBytes: Uint8Array | undefined;
    for (const ef of parseProtoFields(topField.bytes)) {
      if (ef.fieldNumber === 3 && ef.bytes) {
        tripUpdateBytes = ef.bytes;
        break;
      }
    }
    if (!tripUpdateBytes) continue;

    let tripId = '';
    let routeId = '';
    const stopUpdates: RomaStopTimeUpdate[] = [];
    const byStopId = new Map<string, RomaStopTimeUpdate>();

    for (const tuf of parseProtoFields(tripUpdateBytes)) {
      // Field 1 = TripDescriptor
      if (tuf.fieldNumber === 1 && tuf.bytes) {
        for (const tdf of parseProtoFields(tuf.bytes)) {
          if (tdf.fieldNumber === 1 && tdf.bytes) {
            tripId = decodeUtf8(tdf.bytes).trim();
          } else if (tdf.fieldNumber === 5 && tdf.bytes) {
            routeId = decodeUtf8(tdf.bytes).trim().toUpperCase();
          }
        }
      }
      // Field 2 = StopTimeUpdate
      else if (tuf.fieldNumber === 2 && tuf.bytes) {
        let stopSequence: number | undefined;
        let stopId = '';
        let arrivalDelaySec: number | undefined;
        let arrivalTimeSec: number | undefined;
        let departureDelaySec: number | undefined;
        let departureTimeSec: number | undefined;

        for (const sf of parseProtoFields(tuf.bytes)) {
          if (sf.fieldNumber === 1 && sf.varint !== undefined) {
            stopSequence = Number(sf.varint);
          } else if (sf.fieldNumber === 4 && sf.bytes) {
            stopId = decodeUtf8(sf.bytes).trim();
          } else if (sf.fieldNumber === 2 && sf.bytes) {
            const ev = parseStopTimeEvent(sf.bytes);
            arrivalDelaySec = ev.delaySec;
            arrivalTimeSec = ev.timeSec;
          } else if (sf.fieldNumber === 3 && sf.bytes) {
            const ev = parseStopTimeEvent(sf.bytes);
            departureDelaySec = ev.delaySec;
            departureTimeSec = ev.timeSec;
          }
        }

        if (
          stopId &&
          (departureTimeSec !== undefined ||
            arrivalTimeSec !== undefined ||
            departureDelaySec !== undefined ||
            arrivalDelaySec !== undefined)
        ) {
          const stu: RomaStopTimeUpdate = {
            stopSequence,
            stopId,
            arrivalDelaySec,
            arrivalTimeSec,
            departureDelaySec,
            departureTimeSec,
          };
          stopUpdates.push(stu);
          byStopId.set(stopId, stu);
        }
      }
    }

    if (!tripId || stopUpdates.length === 0) continue;

    const tu: RomaTripUpdate = {
      tripId,
      routeId,
      stopUpdates,
      byStopId,
    };
    byTripId.set(tripId, tu);

    if (routeId) {
      for (const stu of stopUpdates) {
        const evSec = stu.departureTimeSec ?? stu.arrivalTimeSec;
        if (!evSec) continue;
        const key = `${routeId}|${stu.stopId}`;
        const list = byRouteAndStop.get(key) || [];
        list.push({
          tripId,
          routeId,
          stopId: stu.stopId,
          stopSequence: stu.stopSequence,
          eventTimeMs: evSec * 1000,
          delaySec: stu.departureDelaySec ?? stu.arrivalDelaySec,
          tripUpdate: tu,
        });
        byRouteAndStop.set(key, list);
      }
    }
  }

  for (const list of byRouteAndStop.values()) {
    list.sort((a, b) => a.eventTimeMs - b.eventTimeMs);
  }

  return {
    fetchedAt: Date.now(),
    feedTimestampSec,
    lastModified,
    byTripId,
    byRouteAndStop,
  };
}

/**
 * Recupera il feed GTFS-RT live di Roma Mobilità con cache 45s e If-Modified-Since.
 */
export async function fetchRomaGtfsRtFeed(
  forceRefresh = false
): Promise<RomaGtfsRtFeed | null> {
  const now = Date.now();
  if (!forceRefresh && cachedFeed && now - cachedFeed.fetchedAt < CACHE_TTL_MS) {
    return cachedFeed;
  }
  if (inFlightFetch) {
    return inFlightFetch;
  }

  const task = (async (): Promise<RomaGtfsRtFeed | null> => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    try {
      const headers: Record<string, string> = {
        'User-Agent': 'StudICI/1.0',
      };
      if (cachedFeed?.lastModified) {
        headers['If-Modified-Since'] = cachedFeed.lastModified;
      }

      const res = await fetch(ROMA_GTFS_RT_TRIP_UPDATES_URL, {
        signal: ctrl.signal,
        headers,
      });
      clearTimeout(timer);

      if (res.status === 304 && cachedFeed) {
        cachedFeed = { ...cachedFeed, fetchedAt: Date.now() };
        return cachedFeed;
      }
      if (!res.ok) {
        return cachedFeed && Date.now() - cachedFeed.fetchedAt < STALE_FALLBACK_TTL_MS
          ? cachedFeed
          : null;
      }

      const ab = await res.arrayBuffer();
      if (!ab || ab.byteLength < 64) {
        return cachedFeed && Date.now() - cachedFeed.fetchedAt < STALE_FALLBACK_TTL_MS
          ? cachedFeed
          : null;
      }

      const lastMod = res.headers.get('last-modified') || undefined;
      const parsed = parseRomaGtfsRtBuffer(new Uint8Array(ab), lastMod);
      if (parsed.byTripId.size > 0) {
        cachedFeed = parsed;
      }
      return cachedFeed;
    } catch {
      clearTimeout(timer);
      return cachedFeed && Date.now() - cachedFeed.fetchedAt < STALE_FALLBACK_TTL_MS
        ? cachedFeed
        : null;
    }
  })().finally(() => {
    if (inFlightFetch === task) {
      inFlightFetch = null;
    }
  });

  inFlightFetch = task;
  return task;
}

// ============================================================================
// OVERLAY SUGLI ITINERARI TRANSITOUS DI ROMA
// ============================================================================

function extractRomeSuffix(id?: string): string {
  if (!id || typeof id !== 'string') return '';
  const marker = 'it-Lazio-Rome_';
  const idx = id.indexOf(marker);
  if (idx >= 0) {
    return id.slice(idx + marker.length).trim();
  }
  return '';
}

function normalizeRomeRouteKey(routeShortName?: string): string {
  return String(routeShortName || '')
    .trim()
    .toUpperCase();
}

/**
 * Sovrappone gli orari live ATAC/Roma Mobilità direttamente sui leg degli itinerari Transitous.
 * - Match primario esatto su `tripId` (es. `0#4784-5` + `stopId` `82737`)
 * - Match secondario su `(routeId, fromStopId)` se Transitous ha `realTime: false`
 *   e ATAC ha una partenza live compatibile (-4m .. +25m rispetto allo scheduled).
 */
export function applyRomaGtfsRtOverlayToItineraries(
  itineraries: any[],
  feed: RomaGtfsRtFeed | null
): void {
  if (!feed || !Array.isArray(itineraries) || itineraries.length === 0) return;

  // Evita che due corse programmate diverse vengano associate allo stesso tripId nel fallback (route, stop)
  const usedFallbackKeys = new Set<string>();

  for (const it of itineraries) {
    const legs: any[] = Array.isArray(it?.legs) ? it.legs : [];
    for (const leg of legs) {
      if (!leg || !leg.mode || leg.mode === 'WALK') continue;
      const modeUpper = String(leg.mode).toUpperCase();
      if (
        modeUpper !== 'BUS' &&
        modeUpper !== 'TRAM' &&
        modeUpper !== 'SUBWAY' &&
        modeUpper !== 'METRO'
      ) {
        continue;
      }

      const rawTripId = extractRomeSuffix(leg.tripId);
      const rawFromStopId = extractRomeSuffix(leg.from?.stopId);
      const rawToStopId = extractRomeSuffix(leg.to?.stopId);
      if (!rawFromStopId) continue;

      const schedStartIso = leg.scheduledStartTime || leg.startTime;
      const schedEndIso = leg.scheduledEndTime || leg.endTime;
      const schedStartMs = schedStartIso ? new Date(schedStartIso).getTime() : NaN;
      const schedEndMs = schedEndIso ? new Date(schedEndIso).getTime() : NaN;
      if (Number.isNaN(schedStartMs)) continue;

      let matchedTrip: RomaTripUpdate | undefined;
      let fromStu: RomaStopTimeUpdate | undefined;

      // 1. Match esatto per tripId
      if (rawTripId) {
        const directTu = feed.byTripId.get(rawTripId);
        if (directTu) {
          matchedTrip = directTu;
          fromStu = directTu.byStopId.get(rawFromStopId);
        }
      }

      // 2. Fallback per (routeId, fromStopId) quando Transitous non ha realTime sulla corsa
      // (es. capolinea ATAC con tripId riassegnato rispetto allo snapshot statico di Transitous)
      if (!fromStu && leg.realTime !== true) {
        const routeKey = normalizeRomeRouteKey(leg.routeShortName);
        if (routeKey) {
          const candidates = feed.byRouteAndStop.get(`${routeKey}|${rawFromStopId}`);
          if (candidates && candidates.length > 0) {
            let bestCand: RomaStopDepartureCandidate | undefined;
            let bestScore = Infinity;
            for (const cand of candidates) {
              const fbKey = `${cand.tripId}|${rawFromStopId}`;
              if (usedFallbackKeys.has(fbKey)) continue;
              const diffMin = (cand.eventTimeMs - schedStartMs) / 60000;
              // Finestra stretta e plausibile (-3 min .. +12 min): evita che una corsa successiva
              // della stessa linea venga agganciata a una corsa precedente senza GPS generando falsi ritardi enormi
              if (diffMin < -3 || diffMin > 12) continue;
              // Verifica direzione: se rawToStopId è nel TripUpdate deve trovarsi DOPO rawFromStopId
              if (rawToStopId) {
                const toStuCheck = cand.tripUpdate.byStopId.get(rawToStopId);
                const fromStuCheck = cand.tripUpdate.byStopId.get(rawFromStopId);
                if (
                  toStuCheck &&
                  fromStuCheck &&
                  typeof toStuCheck.stopSequence === 'number' &&
                  typeof fromStuCheck.stopSequence === 'number' &&
                  toStuCheck.stopSequence <= fromStuCheck.stopSequence
                ) {
                  continue;
                }
              }
              const score = Math.abs(diffMin);
              if (score < bestScore) {
                bestScore = score;
                bestCand = cand;
              }
            }
            if (bestCand) {
              usedFallbackKeys.add(`${bestCand.tripId}|${rawFromStopId}`);
              matchedTrip = bestCand.tripUpdate;
              fromStu = bestCand.tripUpdate.byStopId.get(rawFromStopId);
            }
          }
        }
      }

      if (!matchedTrip || !fromStu) continue;

      const liveDepSec = fromStu.departureTimeSec ?? fromStu.arrivalTimeSec;
      const liveDepMs =
        liveDepSec !== undefined
          ? liveDepSec * 1000
          : typeof fromStu.departureDelaySec === 'number'
            ? schedStartMs + fromStu.departureDelaySec * 1000
            : typeof fromStu.arrivalDelaySec === 'number'
              ? schedStartMs + fromStu.arrivalDelaySec * 1000
              : NaN;

      if (Number.isNaN(liveDepMs)) continue;
      const depDeltaSec = Math.round((liveDepMs - schedStartMs) / 1000);
      // Sanity check ampio (-10 min .. +90 min)
      if (depDeltaSec < -600 || depDeltaSec > 5400) continue;

      if (!leg.scheduledStartTime) leg.scheduledStartTime = schedStartIso;
      if (!leg.scheduledEndTime && schedEndIso) leg.scheduledEndTime = schedEndIso;

      leg.startTime = new Date(liveDepMs).toISOString();
      leg.departureDelay = depDeltaSec;
      leg.realTime = true;
      leg.departureTimestampReason = 'REALTIME';

      // Aggiorna anche l'arrivo alla fermata di discesa (se presente nel TripUpdate, altrimenti propaga delta)
      const toStu = rawToStopId ? matchedTrip.byStopId.get(rawToStopId) : undefined;
      if (!Number.isNaN(schedEndMs)) {
        const liveArrSec = toStu?.arrivalTimeSec ?? toStu?.departureTimeSec;
        const liveArrMs =
          liveArrSec !== undefined
            ? liveArrSec * 1000
            : typeof toStu?.arrivalDelaySec === 'number'
              ? schedEndMs + toStu.arrivalDelaySec * 1000
              : schedEndMs + depDeltaSec * 1000;

        if (!Number.isNaN(liveArrMs) && liveArrMs > liveDepMs) {
          leg.endTime = new Date(liveArrMs).toISOString();
          leg.arrivalDelay = Math.round((liveArrMs - schedEndMs) / 1000);
          leg.arrivalTimestampReason = 'REALTIME';
        }
      }
    }
  }
}
