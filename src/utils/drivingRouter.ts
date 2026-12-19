/**
 * Modulo per il calcolo REALE e PRECISO dei tempi e distanze stradali di guida
 * per il tragitto casa ➔ stazione del pendolare.
 *
 * Utilizza:
 * 1. Coordinate ufficiali esatte dei piazzali/fabbricati viaggiatori RFI/FS
 * 2. Geocoding multi-motore (Photon Komoot OSM + Nominatim OSM) con risoluzione civico e fallback sulla via esatta
 * 3. Routing stradale reale multi-motore (Valhalla Turn-by-Turn Engine + OSRM Germany Car Router + OSRM Global)
 * 4. Calcolo del traffico reale sommato alla tempistica base (tempo base + minuti di traffico in base a fascia oraria e viabilità)
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  NativeEvaluatedRouteTraffic,
  StudICIAlarms,
} from "../../modules/studici-alarms/src";
import type { CarRouteWaypoint, SavedCarRouteOption } from "../types/commuter";
import * as Location from "expo-location";
import { Platform } from "react-native";
import { resolveStationGeoCoordinates } from "./trenitaliaApi";

export interface EvaluatedCarRouteOption extends SavedCarRouteOption {
  currentTravelTimeSeconds: number;
  currentDurationMinutes: number;
  minDurationMinutes?: number;
  maxDurationMinutes?: number;
  isLiveTraffic?: boolean;
  trafficDelayMinutes: number;
  weatherDelayMinutes?: number;
  weatherLabel?: string;
  fluencyStatus: "scorrevole" | "moderato" | "rallentamenti" | "intenso";
  isRecommendedFastest: boolean;
  usedWaypointsFallback?: boolean;
}

export interface CalculateDrivingOptions {
  direction?: "outbound" | "return";
  routeSelectionMode?: "auto" | "fixed";
  selectedRouteId?: string;
  savedRoutes?: SavedCarRouteOption[];
  forceRefreshRoutes?: boolean;
}

export interface DrivingEstimate {
  durationMinutes: number;
  minDurationMinutes?: number;
  maxDurationMinutes?: number;
  isLiveTraffic?: boolean;
  baseDurationMinutes: number;
  returnBaseDurationMinutes?: number;
  trafficDelayMinutes: number;
  weatherDelayMinutes?: number;
  weatherLabel?: string;
  distanceKm: number;
  isCalculated: boolean;
  routeSummary: string;
  trafficCondition?: string;
  isPeakHour?: boolean;
  mainRoads?: string;
  fluencyStatus?: "scorrevole" | "moderato" | "rallentamenti" | "intenso";
  trafficSource?: "apple_mapkit" | "fallback";
  activeRouteId?: string;
  activeRouteName?: string;
  activeRouteRoadsDetail?: string;
  routeSelectionMode?: "auto" | "fixed";
  availableRoutes?: EvaluatedCarRouteOption[];
  savedBaseRoutes?: SavedCarRouteOption[];
  altRouteComparisonHint?: string;
  originCoords?: { lat: number; lon: number };
  stationCoords?: { lat: number; lon: number };
}

export interface StationLocationInfo {
  lat: number;
  lon: number;
  name: string;
  navigationQuery: string;
  calendarAddress?: string;
}

export interface StationCalendarLocation {
  /** Indirizzo postale reale (<Via/Piazza>, <CAP> <Città>) compatibile con il geocoder nativo di Apple Calendario */
  address: string;
  /** Nome leggibile della stazione (es. "Stazione Roma Tiburtina") */
  title: string;
  /** Coordinate geografiche per EKStructuredLocation nativo su iOS */
  latitude?: number;
  longitude?: number;
}

// 1. Coordinate REALI verificate dei fabbricati viaggiatori / piazzali FS delle stazioni ferroviarie
const KNOWN_STATION_COORDINATES: Record<string, StationLocationInfo> = {
  // Stazione di Orte FS (Piazza Giovanni XXIII, Orte Scalo VT)
  orte: {
    lat: 42.43753,
    lon: 12.4085,
    name: "Stazione di Orte",
    navigationQuery:
      "Stazione Ferroviaria di Orte, Piazza Giovanni XXIII, 01028 Orte Scalo VT",
    calendarAddress: "Piazza Giovanni XXIII, 01028 Orte",
  },
  "stazione orte": {
    lat: 42.43753,
    lon: 12.4085,
    name: "Stazione di Orte",
    navigationQuery:
      "Stazione Ferroviaria di Orte, Piazza Giovanni XXIII, 01028 Orte Scalo VT",
    calendarAddress: "Piazza Giovanni XXIII, 01028 Orte",
  },
  "orte scalo": {
    lat: 42.43753,
    lon: 12.4085,
    name: "Stazione di Orte",
    navigationQuery:
      "Stazione Ferroviaria di Orte, Piazza Giovanni XXIII, 01028 Orte Scalo VT",
    calendarAddress: "Piazza Giovanni XXIII, 01028 Orte",
  },

  // Stazione di Narni-Amelia FS (Viale della Stazione, Narni Scalo TR - lato piazzale frontale)
  "narni-amelia": {
    lat: 42.53148,
    lon: 12.51916,
    name: "Stazione di Narni-Amelia",
    navigationQuery:
      "Stazione di Narni-Amelia, Viale della Stazione, 05035 Narni Scalo TR",
    calendarAddress: "Viale della Stazione, 05035 Narni",
  },
  "narni amelia": {
    lat: 42.53148,
    lon: 12.51916,
    name: "Stazione di Narni-Amelia",
    navigationQuery:
      "Stazione di Narni-Amelia, Viale della Stazione, 05035 Narni Scalo TR",
    calendarAddress: "Viale della Stazione, 05035 Narni",
  },
  narni: {
    lat: 42.53148,
    lon: 12.51916,
    name: "Stazione di Narni-Amelia",
    navigationQuery:
      "Stazione di Narni-Amelia, Viale della Stazione, 05035 Narni Scalo TR",
    calendarAddress: "Viale della Stazione, 05035 Narni",
  },
  "narni scalo": {
    lat: 42.53148,
    lon: 12.51916,
    name: "Stazione di Narni-Amelia",
    navigationQuery:
      "Stazione di Narni-Amelia, Viale della Stazione, 05035 Narni Scalo TR",
    calendarAddress: "Viale della Stazione, 05035 Narni",
  },

  // Stazione di Terni FS (Piazza Dante Alighieri, Terni)
  terni: {
    lat: 42.57013,
    lon: 12.65122,
    name: "Stazione di Terni",
    navigationQuery:
      "Stazione Ferroviaria di Terni, Piazza Dante Alighieri, 05100 Terni TR",
    calendarAddress: "Piazza Dante Alighieri, 05100 Terni",
  },

  // Stazione di Civita Castellana-Magliano FS (Borghetto, Civita Castellana VT)
  "civita castellana": {
    lat: 42.34658,
    lon: 12.45417,
    name: "Stazione Civita Castellana-Magliano",
    navigationQuery:
      "Stazione di Civita Castellana-Magliano, Via Flaminia, 01033 Borghetto VT",
  },
  "civita castellana-magliano": {
    lat: 42.34658,
    lon: 12.45417,
    name: "Stazione Civita Castellana-Magliano",
    navigationQuery:
      "Stazione di Civita Castellana-Magliano, Via Flaminia, 01033 Borghetto VT",
  },
  "civita castellana magliano": {
    lat: 42.34658,
    lon: 12.45417,
    name: "Stazione Civita Castellana-Magliano",
    navigationQuery:
      "Stazione di Civita Castellana-Magliano, Via Flaminia, 01033 Borghetto VT",
  },

  // Stazione di Fara Sabina-Montelibretti FS (Passo Corese RI)
  "fara sabina": {
    lat: 42.15544,
    lon: 12.6488,
    name: "Stazione Fara Sabina-Montelibretti",
    navigationQuery:
      "Stazione di Fara Sabina-Montelibretti, Piazza della Libertà, 02032 Passo Corese RI",
  },
  "fara sabina-montelibretti": {
    lat: 42.15544,
    lon: 12.6488,
    name: "Stazione Fara Sabina-Montelibretti",
    navigationQuery:
      "Stazione di Fara Sabina-Montelibretti, Piazza della Libertà, 02032 Passo Corese RI",
  },
  "fara sabina montelibretti": {
    lat: 42.15544,
    lon: 12.6488,
    name: "Stazione Fara Sabina-Montelibretti",
    navigationQuery:
      "Stazione di Fara Sabina-Montelibretti, Piazza della Libertà, 02032 Passo Corese RI",
  },

  // Stazione di Monterotondo-Mentana FS (Monterotondo Scalo RM)
  monterotondo: {
    lat: 42.06381,
    lon: 12.59621,
    name: "Stazione Monterotondo-Mentana",
    navigationQuery:
      "Stazione di Monterotondo-Mentana, Piazzale Willy Brandt, 00015 Monterotondo Scalo RM",
    calendarAddress: "Piazzale Willy Brandt, 00015 Monterotondo",
  },
  "monterotondo-mentana": {
    lat: 42.06381,
    lon: 12.59621,
    name: "Stazione Monterotondo-Mentana",
    navigationQuery:
      "Stazione di Monterotondo-Mentana, Piazzale Willy Brandt, 00015 Monterotondo Scalo RM",
    calendarAddress: "Piazzale Willy Brandt, 00015 Monterotondo",
  },
  "monterotondo mentana": {
    lat: 42.06381,
    lon: 12.59621,
    name: "Stazione Monterotondo-Mentana",
    navigationQuery:
      "Stazione di Monterotondo-Mentana, Piazzale Willy Brandt, 00015 Monterotondo Scalo RM",
    calendarAddress: "Piazzale Willy Brandt, 00015 Monterotondo",
  },

  // Stazione di Poggio Mirteto FS (Poggio Mirteto Scalo RI)
  "poggio mirteto": {
    lat: 42.24222,
    lon: 12.6336,
    name: "Stazione di Poggio Mirteto",
    navigationQuery:
      "Stazione di Poggio Mirteto, Via Leonardo da Vinci, 02047 Poggio Mirteto Scalo RI",
    calendarAddress: "Via Leonardo da Vinci, 02047 Poggio Mirteto",
  },

  // Stazione di Orvieto FS (Piazza della Pace, Orvieto Scalo TR)
  orvieto: {
    lat: 42.7238,
    lon: 12.12643,
    name: "Stazione di Orvieto",
    navigationQuery:
      "Stazione Ferroviaria di Orvieto, Piazza della Pace, 05018 Orvieto Scalo TR",
    calendarAddress: "Piazza della Pace, 05018 Orvieto",
  },

  // Stazione di Chiusi-Chianciano Terme FS (Chiusi Scalo SI)
  chiusi: {
    lat: 43.00552,
    lon: 11.96091,
    name: "Stazione Chiusi-Chianciano Terme",
    navigationQuery:
      "Stazione di Chiusi-Chianciano Terme, Piazza Dante, 53043 Chiusi Scalo SI",
    calendarAddress: "Piazza Dante, 53043 Chiusi",
  },
  "chiusi-chianciano": {
    lat: 43.00552,
    lon: 11.96091,
    name: "Stazione Chiusi-Chianciano Terme",
    navigationQuery:
      "Stazione di Chiusi-Chianciano Terme, Piazza Dante, 53043 Chiusi Scalo SI",
    calendarAddress: "Piazza Dante, 53043 Chiusi",
  },
  "chiusi-chianciano terme": {
    lat: 43.00552,
    lon: 11.96091,
    name: "Stazione Chiusi-Chianciano Terme",
    navigationQuery:
      "Stazione di Chiusi-Chianciano Terme, Piazza Dante, 53043 Chiusi Scalo SI",
    calendarAddress: "Piazza Dante, 53043 Chiusi",
  },

  // Stazione di Viterbo Porta Fiorentina
  "viterbo porta fiorentina": {
    lat: 42.42526,
    lon: 12.10612,
    name: "Stazione Viterbo Porta Fiorentina",
    navigationQuery:
      "Stazione di Viterbo Porta Fiorentina, Viale Trento, 01100 Viterbo VT",
    calendarAddress: "Viale Trento, 01100 Viterbo",
  },
  "viterbo p. fiorentina": {
    lat: 42.42526,
    lon: 12.10612,
    name: "Stazione Viterbo Porta Fiorentina",
    navigationQuery:
      "Stazione di Viterbo Porta Fiorentina, Viale Trento, 01100 Viterbo VT",
    calendarAddress: "Viale Trento, 01100 Viterbo",
  },
  "viterbo porta romana": {
    lat: 42.41201,
    lon: 12.11006,
    name: "Stazione Viterbo Porta Romana",
    navigationQuery:
      "Stazione di Viterbo Porta Romana, Piazza Antonio Gramsci, 01100 Viterbo VT",
    calendarAddress: "Piazza Antonio Gramsci, 01100 Viterbo",
  },
  "viterbo p. romana": {
    lat: 42.41201,
    lon: 12.11006,
    name: "Stazione Viterbo Porta Romana",
    navigationQuery:
      "Stazione di Viterbo Porta Romana, Piazza Antonio Gramsci, 01100 Viterbo VT",
    calendarAddress: "Piazza Antonio Gramsci, 01100 Viterbo",
  },
  viterbo: {
    lat: 42.42526,
    lon: 12.10612,
    name: "Stazione Viterbo Porta Fiorentina",
    navigationQuery:
      "Stazione di Viterbo Porta Fiorentina, Viale Trento, 01100 Viterbo VT",
    calendarAddress: "Viale Trento, 01100 Viterbo",
  },

  // Stazione di Attigliano-Bomarzo FS
  attigliano: {
    lat: 42.51778,
    lon: 12.29452,
    name: "Stazione Attigliano-Bomarzo",
    navigationQuery:
      "Stazione di Attigliano-Bomarzo, Piazza Guglielmo Marconi, 05012 Attigliano TR",
    calendarAddress: "Piazza Guglielmo Marconi, 05012 Attigliano",
  },
  "attigliano-bomarzo": {
    lat: 42.51778,
    lon: 12.29452,
    name: "Stazione Attigliano-Bomarzo",
    navigationQuery:
      "Stazione di Attigliano-Bomarzo, Piazza Guglielmo Marconi, 05012 Attigliano TR",
    calendarAddress: "Piazza Guglielmo Marconi, 05012 Attigliano",
  },
  "attigliano bomarzo": {
    lat: 42.51778,
    lon: 12.29452,
    name: "Stazione Attigliano-Bomarzo",
    navigationQuery:
      "Stazione di Attigliano-Bomarzo, Piazza Guglielmo Marconi, 05012 Attigliano TR",
    calendarAddress: "Piazza Guglielmo Marconi, 05012 Attigliano",
  },

  // Stazione di Alviano FS
  alviano: {
    lat: 42.59192,
    lon: 12.25944,
    name: "Stazione di Alviano",
    navigationQuery: "Stazione Ferroviaria di Alviano, 05020 Alviano Scalo TR",
  },

  // Stazioni Sabina / Teverina
  stimigliano: {
    lat: 42.30249,
    lon: 12.56352,
    name: "Stazione di Stimigliano",
    navigationQuery:
      "Stazione Ferroviaria di Stimigliano, 02048 Stimigliano Scalo RI",
  },
  "gavignano sabino": {
    lat: 42.27388,
    lon: 12.59,
    name: "Stazione di Gavignano Sabino",
    navigationQuery: "Stazione di Gavignano Sabino, 02044 Forano RI",
  },
  gavignano: {
    lat: 42.27388,
    lon: 12.59,
    name: "Stazione di Gavignano Sabino",
    navigationQuery: "Stazione di Gavignano Sabino, 02044 Forano RI",
  },
  "collevecchio-poggio sommavilla": {
    lat: 42.32813,
    lon: 12.5366,
    name: "Stazione di Collevecchio",
    navigationQuery:
      "Stazione Ferroviaria di Collevecchio, 02042 Collevecchio RI",
  },
  collevecchio: {
    lat: 42.32813,
    lon: 12.5366,
    name: "Stazione di Collevecchio",
    navigationQuery:
      "Stazione Ferroviaria di Collevecchio, 02042 Collevecchio RI",
  },
  "gallese in teverina": {
    lat: 42.37796,
    lon: 12.43219,
    name: "Stazione di Gallese in Teverina",
    navigationQuery:
      "Stazione di Gallese in Teverina, Via Vignarola, 01035 Gallese Scalo VT",
  },
  gallese: {
    lat: 42.37796,
    lon: 12.43219,
    name: "Stazione di Gallese in Teverina",
    navigationQuery:
      "Stazione di Gallese in Teverina, Via Vignarola, 01035 Gallese Scalo VT",
  },

  // Stazione di Rieti FS
  rieti: {
    lat: 42.40423,
    lon: 12.8624,
    name: "Stazione di Rieti",
    navigationQuery:
      "Stazione Ferroviaria di Rieti, Piazza Guglielmo Marconi, 02100 Rieti RI",
    calendarAddress: "Piazza Guglielmo Marconi, 02100 Rieti",
  },

  // Stazione di Spoleto FS
  spoleto: {
    lat: 42.74296,
    lon: 12.73507,
    name: "Stazione di Spoleto",
    navigationQuery:
      "Stazione Ferroviaria di Spoleto, Piazza Polvani, 06049 Spoleto PG",
    calendarAddress: "Piazza Polvani, 06049 Spoleto",
  },

  // Stazione di Foligno FS
  foligno: {
    lat: 42.95479,
    lon: 12.70894,
    name: "Stazione di Foligno",
    navigationQuery:
      "Stazione Ferroviaria di Foligno, Viale Cesare Battisti, 06034 Foligno PG",
    calendarAddress: "Viale Cesare Battisti, 06034 Foligno",
  },

  // Stazione di Perugia FS
  perugia: {
    lat: 43.10457,
    lon: 12.37528,
    name: "Stazione di Perugia",
    navigationQuery:
      "Stazione di Perugia Fontivegge, Piazza Vittorio Veneto, 06124 Perugia PG",
    calendarAddress: "Piazza Vittorio Veneto, 06124 Perugia",
  },
  "perugia p.s.g.": {
    lat: 43.08885,
    lon: 12.43635,
    name: "Stazione Perugia Ponte S.Giovanni",
    navigationQuery:
      "Stazione di Perugia Ponte San Giovanni, Via Nino Bixio, 06135 Perugia PG",
    calendarAddress: "Via Nino Bixio, 06135 Perugia",
  },
  "perugia ponte s.giovanni": {
    lat: 43.08885,
    lon: 12.43635,
    name: "Stazione Perugia Ponte S.Giovanni",
    navigationQuery:
      "Stazione di Perugia Ponte San Giovanni, Via Nino Bixio, 06135 Perugia PG",
    calendarAddress: "Via Nino Bixio, 06135 Perugia",
  },

  // Stazione di Assisi e Bastia
  assisi: {
    lat: 43.05921,
    lon: 12.58359,
    name: "Stazione di Assisi",
    navigationQuery:
      "Stazione Ferroviaria di Assisi, Piazza Dante Alighieri, 06081 Santa Maria degli Angeli PG",
  },
  bastia: {
    lat: 43.06944,
    lon: 12.54844,
    name: "Stazione di Bastia Umbra",
    navigationQuery:
      "Stazione Ferroviaria di Bastia Umbra, Viale Umbria, 06083 Bastia Umbra PG",
    calendarAddress: "Viale Umbria, 06083 Bastia Umbra",
  },

  // Stazioni di Roma e Lazio
  "roma tiburtina": {
    lat: 41.9105,
    lon: 12.5302,
    name: "Stazione Roma Tiburtina",
    navigationQuery:
      "Stazione di Roma Tiburtina, Piazzale della Stazione Tiburtina, 00162 Roma RM",
    calendarAddress: "Piazzale della Stazione Tiburtina, 00162 Roma",
  },
  "roma termini": {
    lat: 41.901,
    lon: 12.5018,
    name: "Stazione Roma Termini",
    navigationQuery:
      "Stazione di Roma Termini, Piazza dei Cinquecento 1, 00185 Roma RM",
    calendarAddress: "Piazza dei Cinquecento 1, 00185 Roma",
  },
  "roma ostiense": {
    lat: 41.8726,
    lon: 12.4836,
    name: "Stazione Roma Ostiense",
    navigationQuery:
      "Stazione di Roma Ostiense, Piazzale dei Partigiani, 00154 Roma RM",
    calendarAddress: "Piazzale dei Partigiani, 00154 Roma",
  },
  "roma tuscolana": {
    lat: 41.8791,
    lon: 12.5236,
    name: "Stazione Roma Tuscolana",
    navigationQuery:
      "Stazione di Roma Tuscolana, Piazzale della Stazione Tuscolana, 00182 Roma RM",
    calendarAddress: "Piazzale della Stazione Tuscolana, 00182 Roma",
  },
  "roma s. pietro": {
    lat: 41.8988,
    lon: 12.4542,
    name: "Stazione Roma S. Pietro",
    navigationQuery:
      "Stazione di Roma San Pietro, Piazza della Stazione di San Pietro, 00165 Roma RM",
    calendarAddress: "Piazza della Stazione di San Pietro, 00165 Roma",
  },
  "roma san pietro": {
    lat: 41.8988,
    lon: 12.4542,
    name: "Stazione Roma S. Pietro",
    navigationQuery:
      "Stazione di Roma San Pietro, Piazza della Stazione di San Pietro, 00165 Roma RM",
    calendarAddress: "Piazza della Stazione di San Pietro, 00165 Roma",
  },
};

function cleanStationLookupKey(stationName: string): string {
  return normalizeKey(stationName)
    .replace(/\bstazione\b/gi, "")
    .replace(/\bferroviaria\b/gi, "")
    .replace(/\bfs\b/gi, "")
    .replace(/\bdi\b/gi, "")
    .trim();
}

function findKnownStationInfo(
  stationName?: string | null,
): StationLocationInfo | null {
  if (!stationName) return null;
  const clean = cleanStationLookupKey(stationName);
  if (!clean) return null;
  if (KNOWN_STATION_COORDINATES[clean]) {
    return KNOWN_STATION_COORDINATES[clean];
  }
  const cleanSpaced = clean.replace(/[-_]/g, " ").replace(/\s+/g, " ").trim();
  if (KNOWN_STATION_COORDINATES[cleanSpaced]) {
    return KNOWN_STATION_COORDINATES[cleanSpaced];
  }
  for (const [k, info] of Object.entries(KNOWN_STATION_COORDINATES)) {
    const kSpaced = k.replace(/[-_]/g, " ").replace(/\s+/g, " ").trim();
    if (
      cleanSpaced === kSpaced ||
      cleanSpaced.includes(kSpaced) ||
      kSpaced.includes(cleanSpaced)
    ) {
      return info;
    }
  }
  return null;
}

/**
 * Restituisce la query precisa per navigare su Google Maps / Apple Maps verso la stazione scelta dall'utente
 * (mai più hardcoded su Orte!).
 */
export function getStationNavigationQuery(stationName?: string | null): string {
  if (!stationName) return "Stazione Ferroviaria";
  const known = findKnownStationInfo(stationName);
  if (known) return known.navigationQuery;
  return `Stazione Ferroviaria di ${stationName.trim()}, Italia`;
}

// 2. Coordinate dei CENTRI ABITATI E COMUNI (usate solo se l'utente inserisce unicamente il nome del comune senza via)
const KNOWN_TOWN_COORDINATES: Record<
  string,
  { lat: number; lon: number; name: string }
> = {
  amelia: { lat: 42.5538, lon: 12.4162, name: "Amelia" },
  narni: { lat: 42.5186, lon: 12.5142, name: "Narni" },
  "narni scalo": { lat: 42.5314, lon: 12.5192, name: "Narni Scalo" },
  terni: { lat: 42.5639, lon: 12.6433, name: "Terni" },
  orte: { lat: 42.459, lon: 12.385, name: "Orte" },
  "orte scalo": { lat: 42.4375, lon: 12.4085, name: "Orte Scalo" },
  giove: { lat: 42.5113, lon: 12.3325, name: "Giove" },
  attigliano: { lat: 42.5167, lon: 12.2967, name: "Attigliano" },
  alviano: { lat: 42.5898, lon: 12.2963, name: "Alviano" },
  guardea: { lat: 42.6225, lon: 12.2994, name: "Guardea" },
  "penna in teverina": {
    lat: 42.4939,
    lon: 12.3556,
    name: "Penna in Teverina",
  },
  "lugnano in teverina": {
    lat: 42.5746,
    lon: 12.3328,
    name: "Lugnano in Teverina",
  },
  montecastrilli: { lat: 42.6508, lon: 12.4862, name: "Montecastrilli" },
  "avigliano umbro": { lat: 42.6536, lon: 12.4278, name: "Avigliano Umbro" },
  "san gemini": { lat: 42.6133, lon: 12.5447, name: "San Gemini" },
  stroncone: { lat: 42.4983, lon: 12.6617, name: "Stroncone" },
  "magliano sabina": { lat: 42.3601, lon: 12.4812, name: "Magliano Sabina" },
  "civita castellana": {
    lat: 42.2965,
    lon: 12.4132,
    name: "Civita Castellana",
  },
  viterbo: { lat: 42.4174, lon: 12.1047, name: "Viterbo" },
  orvieto: { lat: 42.7183, lon: 12.1121, name: "Orvieto" },
  rieti: { lat: 42.4042, lon: 12.8624, name: "Rieti" },
};

function normalizeKey(str: string): string {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

interface RealRouteData {
  durationSec: number;
  distanceKm: number;
  steps: any[];
  mainRoadSummary?: string;
  intersectionsCount?: number;
}

const stationCoordsCache = new Map<
  string,
  { lat: number; lon: number; name: string }
>();
const stationCoordsInFlight = new Map<
  string,
  Promise<{ lat: number; lon: number; name: string } | null>
>();
const snappedStationRoadCache = new Map<string, { lat: number; lon: number }>();
const originCoordsCache = new Map<
  string,
  { lat: number; lon: number; name: string }
>();
const realRouteCache = new Map<string, RealRouteData>();
const realRouteInFlight = new Map<string, Promise<RealRouteData | null>>();
const originCoordsInFlight = new Map<
  string,
  Promise<{ lat: number; lon: number; name: string } | null>
>();
const PLACE_SEARCH_CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_PLACE_SEARCH_CACHE_ENTRIES = 50;
const placeSearchCache = new Map<
  string,
  { ts: number; results: PlaceSuggestion[] }
>();

const DRIVING_STORAGE_KEY = "studici_driving_route_cache_v2";
const DRIVING_STORAGE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 giorni
let drivingStorageLoaded = false;
let drivingStorageLoadPromise: Promise<void> | null = null;

function summarizeStepsMetadata(
  steps?: any[],
  existingSummary?: string,
): { intersectionsCount: number; mainRoadSummary?: string } {
  let intersectionsCount = 0;
  const roadNames = new Set<string>();
  if (steps && Array.isArray(steps)) {
    for (const s of steps) {
      intersectionsCount += s.intersections?.length || 1;
      const ref = (s.ref || "").trim();
      const name = (s.name || "").trim();
      if (ref && ref.length >= 2 && !/^(rotatoria|uscita|rampa)/i.test(ref)) {
        roadNames.add(ref);
      } else if (
        name &&
        name.length >= 3 &&
        !/^(rotatoria|uscita|rampa|svincolo|strada)/i.test(name)
      ) {
        roadNames.add(name);
      }
    }
  }
  const mainRoadsList = Array.from(roadNames).slice(0, 2);
  const mainRoadSummary =
    mainRoadsList.length > 0 ? mainRoadsList.join(" e ") : existingSummary;
  return { intersectionsCount, mainRoadSummary };
}

async function ensureDrivingStorageLoaded(): Promise<void> {
  if (drivingStorageLoaded) return;
  if (drivingStorageLoadPromise) return drivingStorageLoadPromise;
  drivingStorageLoadPromise = (async () => {
    try {
      const raw = await AsyncStorage.getItem(DRIVING_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const now = Date.now();
        if (
          parsed &&
          typeof parsed.savedAt === "number" &&
          now - parsed.savedAt < DRIVING_STORAGE_TTL_MS
        ) {
          if (parsed.origins && typeof parsed.origins === "object") {
            for (const [k, v] of Object.entries<any>(parsed.origins)) {
              if (v && typeof v.lat === "number" && typeof v.lon === "number" && !originCoordsCache.has(k)) {
                originCoordsCache.set(k, v);
              }
            }
          }
          if (parsed.stations && typeof parsed.stations === "object") {
            for (const [k, v] of Object.entries<any>(parsed.stations)) {
              if (v && typeof v.lat === "number" && typeof v.lon === "number" && !stationCoordsCache.has(k)) {
                stationCoordsCache.set(k, v);
              }
            }
          }
          if (parsed.routes && typeof parsed.routes === "object") {
            for (const [k, v] of Object.entries<any>(parsed.routes)) {
              if (
                v &&
                typeof v.durationSec === "number" &&
                typeof v.distanceKm === "number" &&
                !realRouteCache.has(k)
              ) {
                realRouteCache.set(k, {
                  durationSec: v.durationSec,
                  distanceKm: v.distanceKm,
                  steps: [],
                  mainRoadSummary: v.mainRoadSummary,
                  intersectionsCount: v.intersectionsCount,
                });
              }
            }
          }
        }
      }
    } catch {}
    drivingStorageLoaded = true;
    drivingStorageLoadPromise = null;
  })();
  return drivingStorageLoadPromise;
}

async function persistDrivingCache(): Promise<void> {
  try {
    await ensureDrivingStorageLoaded();
    const origins: Record<string, { lat: number; lon: number; name: string }> = {};
    for (const [k, v] of Array.from(originCoordsCache.entries()).slice(-30)) {
      origins[k] = v;
    }
    const stations: Record<string, { lat: number; lon: number; name: string }> = {};
    for (const [k, v] of Array.from(stationCoordsCache.entries()).slice(-30)) {
      stations[k] = v;
    }
    const routes: Record<string, Omit<RealRouteData, "steps">> = {};
    for (const [k, v] of Array.from(realRouteCache.entries()).slice(-40)) {
      const meta = summarizeStepsMetadata(v.steps, v.mainRoadSummary);
      routes[k] = {
        durationSec: v.durationSec,
        distanceKm: v.distanceKm,
        mainRoadSummary: meta.mainRoadSummary,
        intersectionsCount: v.intersectionsCount ?? meta.intersectionsCount,
      };
    }
    await AsyncStorage.setItem(
      DRIVING_STORAGE_KEY,
      JSON.stringify({
        savedAt: Date.now(),
        origins,
        stations,
        routes,
      }),
    );
  } catch {}
}

const STATION_CAL_LOC_STORAGE_KEY = "studici_station_cal_loc_v1";
const STATION_CAL_FALLBACK_RETRY_MS = 5 * 60 * 1000;

interface CachedStationCalEntry extends StationCalendarLocation {
  savedAt: number;
  isFallback?: boolean;
}

const stationCalLocCache = new Map<string, CachedStationCalEntry>();
const stationCalLocInFlight = new Map<
  string,
  Promise<StationCalendarLocation>
>();
let stationCalStorageLoaded = false;

async function ensureStationCalStorageLoaded(): Promise<void> {
  if (stationCalStorageLoaded) return;
  stationCalStorageLoaded = true;
  try {
    const raw = await AsyncStorage.getItem(STATION_CAL_LOC_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      for (const [k, v] of Object.entries(parsed)) {
        const entry = v as CachedStationCalEntry;
        if (entry?.address && typeof entry.savedAt === "number") {
          stationCalLocCache.set(k, entry);
        }
      }
    }
  } catch {
    // Ignora errori storage best-effort
  }
}

async function persistStationCalEntry(
  key: string,
  entry: CachedStationCalEntry,
): Promise<void> {
  stationCalLocCache.set(key, entry);
  try {
    const obj: Record<string, CachedStationCalEntry> = {};
    for (const [k, v] of stationCalLocCache.entries()) {
      obj[k] = v;
    }
    await AsyncStorage.setItem(
      STATION_CAL_LOC_STORAGE_KEY,
      JSON.stringify(obj),
    );
  } catch {
    // Non bloccare la sincronizzazione in caso di storage pieno
  }
}

function formatItalianPostalAddress(
  street?: string | null,
  streetNumber?: string | null,
  postalCode?: string | null,
  city?: string | null,
): string | null {
  const s = (street || "").trim();
  const c = (city || "").trim();
  if (!s || !c) return null;
  const num = (streetNumber || "").trim();
  const cap = (postalCode || "").trim();
  const streetPart = num ? `${s} ${num}` : s;
  const cityPart = cap ? `${cap} ${c}` : c;
  return `${streetPart}, ${cityPart}`;
}

async function fetchJsonWithTimeout(
  url: string,
  timeoutMs: number,
): Promise<any | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "StudICI-Mobile/1.9 (Sapienza; iOS)" },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function reverseGeocodeViaNative(
  latitude: number,
  longitude: number,
): Promise<{ address?: string; cityPart?: string } | null> {
  if (Platform.OS === "web") return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const results = await Promise.race([
      Location.reverseGeocodeAsync({ latitude, longitude }),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), 2500);
      }),
    ]);
    if (!Array.isArray(results) || results.length === 0) return null;
    for (const g of results) {
      const city = (g.city || g.subregion || "").trim();
      const cap = (g.postalCode || "").trim();
      const formatted = formatItalianPostalAddress(
        g.street,
        g.streetNumber,
        cap,
        city,
      );
      if (formatted) return { address: formatted };
    }
    const first = results[0];
    const city = (first.city || first.subregion || "").trim();
    const cap = (first.postalCode || "").trim();
    if (city) {
      return { cityPart: [cap, city].filter(Boolean).join(" ") };
    }
  } catch {
    // Best-effort: fallback su Nominatim
  } finally {
    if (timer) clearTimeout(timer);
  }
  return null;
}

function extractNominatimAddress(
  addr: any,
): { address?: string; cityPart?: string } | null {
  if (!addr || typeof addr !== "object") return null;
  const road = addr.road || addr.pedestrian || addr.square;
  const city = addr.city || addr.town || addr.village || addr.municipality;
  const formatted = formatItalianPostalAddress(
    road,
    addr.house_number,
    addr.postcode,
    city,
  );
  if (formatted) return { address: formatted };
  if (city) {
    return { cityPart: [addr.postcode, city].filter(Boolean).join(" ") };
  }
  return null;
}

async function resolveDynamicStationAddress(
  cleanTitleName: string,
  lat?: number,
  lng?: number,
): Promise<{
  address: string;
  latitude?: number;
  longitude?: number;
  isFallback: boolean;
}> {
  let bestCityPart: string | undefined;

  if (lat != null && lng != null) {
    const nativeGeo = await reverseGeocodeViaNative(lat, lng);
    if (nativeGeo?.address) {
      return {
        address: nativeGeo.address,
        latitude: lat,
        longitude: lng,
        isFallback: false,
      };
    }
    bestCityPart = nativeGeo?.cityPart;

    const nomRev = await fetchJsonWithTimeout(
      `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&addressdetails=1&zoom=18&accept-language=it`,
      2800,
    );
    const revParsed = extractNominatimAddress(nomRev?.address);
    if (revParsed?.address) {
      return {
        address: revParsed.address,
        latitude: lat,
        longitude: lng,
        isFallback: false,
      };
    }
    bestCityPart = bestCityPart || revParsed?.cityPart;
  }

  if (cleanTitleName) {
    const searchData = await fetchJsonWithTimeout(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
        `Stazione ${cleanTitleName}, Italia`,
      )}&format=json&addressdetails=1&countrycodes=it&limit=3&accept-language=it`,
      2800,
    );
    if (Array.isArray(searchData)) {
      for (const item of searchData) {
        const parsed = extractNominatimAddress(item?.address);
        const sLat = item?.lat ? parseFloat(item.lat) : lat;
        const sLon = item?.lon ? parseFloat(item.lon) : lng;
        const validCoords =
          typeof sLat === "number" &&
          !isNaN(sLat) &&
          typeof sLon === "number" &&
          !isNaN(sLon);
        if (parsed?.address) {
          return {
            address: parsed.address,
            latitude: validCoords ? sLat : lat,
            longitude: validCoords ? sLon : lng,
            isFallback: false,
          };
        }
        if (!bestCityPart && parsed?.cityPart) {
          bestCityPart = parsed.cityPart;
          if (validCoords && lat == null && lng == null) {
            lat = sLat;
            lng = sLon;
          }
        }
      }
    }
  }

  if (bestCityPart) {
    return {
      address: cleanTitleName
        ? `Stazione ${cleanTitleName}, ${bestCityPart}`
        : bestCityPart,
      latitude: lat,
      longitude: lng,
      isFallback: false,
    };
  }

  return {
    address: cleanTitleName
      ? `Stazione di ${cleanTitleName}, Italia`
      : "Stazione Ferroviaria, Italia",
    latitude: lat,
    longitude: lng,
    isFallback: true,
  };
}

/**
 * Risolve dinamicamente l'indirizzo postale reale e le coordinate di QUALSIASI stazione ferroviaria italiana
 * per la sincronizzazione su Apple Calendario (evitando suffissi "(Stazione Ferroviaria)" non geocodificabili).
 */
export async function resolveStationCalendarLocation(station: {
  name?: string | null;
  shortName?: string | null;
  code?: string | null;
  lat?: number;
  lng?: number;
}): Promise<StationCalendarLocation> {
  const rawName = (station.shortName || station.name || "").trim();
  const cleanTitleName = rawName
    .replace(/^stazione(\s+ferroviaria)?(\s+di)?\s+/i, "")
    .trim();
  const title = cleanTitleName
    ? `Stazione ${cleanTitleName}`
    : "Stazione Ferroviaria";

  const known =
    findKnownStationInfo(rawName) || findKnownStationInfo(station.name);
  if (known?.calendarAddress) {
    return {
      address: known.calendarAddress,
      title,
      latitude: typeof station.lat === "number" ? station.lat : known.lat,
      longitude: typeof station.lng === "number" ? station.lng : known.lon,
    };
  }

  const cacheKey = normalizeKey(
    station.code || cleanTitleName || rawName || "default",
  );

  await ensureStationCalStorageLoaded();
  const cached = stationCalLocCache.get(cacheKey);
  if (
    cached &&
    (!cached.isFallback ||
      Date.now() - cached.savedAt < STATION_CAL_FALLBACK_RETRY_MS)
  ) {
    return {
      address: cached.address,
      title: cached.title,
      latitude: cached.latitude,
      longitude: cached.longitude,
    };
  }

  const inFlight = stationCalLocInFlight.get(cacheKey);
  if (inFlight) return inFlight;

  const task = (async (): Promise<StationCalendarLocation> => {
    let lat = typeof station.lat === "number" ? station.lat : known?.lat;
    let lng = typeof station.lng === "number" ? station.lng : known?.lon;

    if ((lat == null || lng == null) && rawName) {
      const geo = await resolveStationGeoCoordinates({
        name: cleanTitleName || rawName,
        code: station.code || "",
        shortName: station.shortName || undefined,
      }).catch(() => null);
      if (geo) {
        lat = geo.lat;
        lng = geo.lng;
      } else {
        const fallbackCoords = await resolveStationCoordinates(rawName).catch(
          () => null,
        );
        if (fallbackCoords) {
          lat = fallbackCoords.lat;
          lng = fallbackCoords.lon;
        }
      }
    }

    const dynamicRes = await resolveDynamicStationAddress(
      cleanTitleName,
      lat,
      lng,
    );
    const entry: CachedStationCalEntry = {
      address: dynamicRes.address,
      title,
      latitude: dynamicRes.latitude,
      longitude: dynamicRes.longitude,
      savedAt: Date.now(),
      isFallback: dynamicRes.isFallback,
    };
    await persistStationCalEntry(cacheKey, entry);
    return {
      address: entry.address,
      title: entry.title,
      latitude: entry.latitude,
      longitude: entry.longitude,
    };
  })().finally(() => {
    stationCalLocInFlight.delete(cacheKey);
  });

  stationCalLocInFlight.set(cacheKey, task);
  return task;
}

/**
 * Risolve con precisione le coordinate della STAZIONE ferroviaria (FS / Piazzale / Parcheggio)
 */
async function resolveStationCoordinates(
  stationQuery: string,
): Promise<{ lat: number; lon: number; name: string } | null> {
  const clean = cleanStationLookupKey(stationQuery);

  await ensureDrivingStorageLoaded();
  if (stationCoordsCache.has(clean)) {
    return stationCoordsCache.get(clean)!;
  }

  const known = findKnownStationInfo(stationQuery);
  if (known) {
    stationCoordsCache.set(clean, known);
    return known;
  }

  const existingInFlight = stationCoordsInFlight.get(clean);
  if (existingInFlight) return existingInFlight;

  const task = (async (): Promise<{ lat: number; lon: number; name: string } | null> => {
    const cleanSpaced = clean.replace(/[-_]/g, " ").replace(/\s+/g, " ").trim();

    // Fallback: cerca stazione ferroviaria tramite Photon Komoot OSM
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(cleanSpaced)}&limit=8`;
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);
      if (res.ok) {
        const json = await res.json();
        const features = Array.isArray(json?.features) ? json.features : [];
        const railwayMatch =
          features.find(
            (f: any) =>
              ["station", "train_station", "halt"].includes(
                f?.properties?.osm_value,
              ) &&
              (f?.properties?.countrycode === "IT" ||
                f?.properties?.country === "Italia"),
          ) || features.find((f: any) => f?.properties?.countrycode === "IT");
        if (railwayMatch?.geometry?.coordinates) {
          const [lon, lat] = railwayMatch.geometry.coordinates;
          const resolved = {
            lat: Number(lat),
            lon: Number(lon),
            name: `Stazione di ${railwayMatch.properties?.name || stationQuery}`,
          };
          stationCoordsCache.set(clean, resolved);
          void persistDrivingCache();
          return resolved;
        }
      }
    } catch {}

    // Fallback Nominatim
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
        `Stazione Ferroviaria ${cleanSpaced}, Italia`,
      )}&format=json&limit=1`;
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { "User-Agent": "StudICI-Mobile/1.8 (Sapienza; iOS)" },
      });
      clearTimeout(timeout);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data[0]?.lat && data[0]?.lon) {
          const resolved = {
            lat: parseFloat(data[0].lat),
            lon: parseFloat(data[0].lon),
            name: `Stazione di ${stationQuery}`,
          };
          stationCoordsCache.set(clean, resolved);
          void persistDrivingCache();
          return resolved;
        }
      }
    } catch {}

    return null;
  })().finally(() => {
    stationCoordsInFlight.delete(clean);
  });

  stationCoordsInFlight.set(clean, task);
  return task;
}

async function queryPhotonGeocode(
  query: string,
  timeoutMs = 3500,
): Promise<{ lat: number; lon: number; name: string } | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&lat=42.45&lon=12.45&limit=6`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) return null;
    const json = await res.json();
    const features = Array.isArray(json?.features) ? json.features : [];
    const itFeature = features.find(
      (f: any) =>
        (f?.properties?.countrycode === "IT" ||
          f?.properties?.country === "Italia" ||
          f?.properties?.country === "Italy") &&
        Array.isArray(f?.geometry?.coordinates),
    );
    if (itFeature) {
      const [lon, lat] = itFeature.geometry.coordinates;
      const p = itFeature.properties || {};
      const label = [p.street || p.name, p.housenumber, p.city || p.locality]
        .filter(Boolean)
        .join(" ");
      return {
        lat: Number(lat),
        lon: Number(lon),
        name: label || query,
      };
    }
  } catch {}
  return null;
}

async function queryNominatimGeocode(
  query: string,
  timeoutMs = 3500,
): Promise<{ lat: number; lon: number; name: string } | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
      `${query}, Italia`,
    )}&format=json&countrycodes=it&limit=1`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "StudICI-Mobile/1.8 (Sapienza; iOS)" },
    });
    clearTimeout(timeout);
    if (!res.ok) return null;
    const data = await res.json();
    if (Array.isArray(data) && data[0]?.lat && data[0]?.lon) {
      return {
        lat: parseFloat(data[0].lat),
        lon: parseFloat(data[0].lon),
        name: data[0].display_name || query,
      };
    }
  } catch {}
  return null;
}

/**
 * Risolve con precisione le coordinate dell'INDIRIZZO DI PARTENZA scelto dall'utente.
 * Se il numero civico contiene una lettera (es. 135c), prova prima il civico numerico base (135)
 * che trova i portoni adiacenti (es. 135a/135b) prima di ripiegare sulla via.
 */
/**
 * Geocoding nativo di sistema (CLGeocoder di Apple Maps su iOS, Geocoder Google su Android):
 * garantisce la risoluzione esatta dei numeri civici (es. "Via Roma 135C, Amelia")
 * allineata 1:1 con Apple Maps, dove i database OpenStreetMap spesso mancano dei civici.
 */
async function queryNativeSystemGeocode(
  query: string,
  timeoutMs = 3000,
): Promise<{ lat: number; lon: number; name: string } | null> {
  if (Platform.OS !== "ios" && Platform.OS !== "android") return null;
  const trimmed = query.trim();
  if (trimmed.length < 3) return null;

  const normalizedQuery = /\b(italia|italy)\b/i.test(trimmed)
    ? trimmed
    : `${trimmed}, Italia`;

  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const results = await Promise.race([
      Location.geocodeAsync(normalizedQuery),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
    if (!Array.isArray(results) || results.length === 0) return null;
    for (const r of results) {
      if (
        typeof r?.latitude === "number" &&
        typeof r?.longitude === "number" &&
        r.latitude >= 35.4 &&
        r.latitude <= 47.6 &&
        r.longitude >= 6.5 &&
        r.longitude <= 19.0
      ) {
        return { lat: r.latitude, lon: r.longitude, name: trimmed };
      }
    }
  } catch {
    // Fallback silenzioso su Nominatim/Photon
  } finally {
    if (timer) clearTimeout(timer);
  }
  return null;
}

export async function resolveOriginCoordinates(
  originQuery: string,
  _referenceStationName?: string,
): Promise<{ lat: number; lon: number; name: string } | null> {
  const clean = normalizeKey(originQuery);
  if (!clean) return null;

  await ensureDrivingStorageLoaded();
  if (originCoordsCache.has(clean)) {
    return originCoordsCache.get(clean)!;
  }

  // Se l'utente ha scritto esclusivamente il nome esatto di un comune noto (senza via né civico), restituiscilo subito
  if (KNOWN_TOWN_COORDINATES[clean]) {
    const exactTown = KNOWN_TOWN_COORDINATES[clean];
    originCoordsCache.set(clean, exactTown);
    return exactTown;
  }

  const existingInFlight = originCoordsInFlight.get(clean);
  if (existingInFlight) return existingInFlight;

  const task = (async (): Promise<{ lat: number; lon: number; name: string } | null> => {
    const trimmedOrigin = originQuery.trim();
    const containsKnownTown = Object.keys(KNOWN_TOWN_COORDINATES).some((t) =>
      clean.includes(t),
    );
    // Se l'utente ha già specificato una città/virgola (es. "Via X 10, Viterbo"), prova prima la query esatta
    // senza anteporre ", Amelia" che sprecherebbe 2 round-trip di rete inutili.
    const hasExplicitLocality = trimmedOrigin.includes(",") || containsKnownTown;
    const primaryQuery = hasExplicitLocality
      ? trimmedOrigin
      : `${trimmedOrigin}, Amelia`;

    // Se il civico ha un suffisso letterale (es. "135c" -> "135"), genera la query col solo numero civico
    const numericCivicQuery = primaryQuery
      .replace(/\b(\d{1,4})\s?[a-zA-Z]\b/g, "$1")
      .replace(/\s+/g, " ")
      .trim();

    // Estrai anche la versione senza numero civico nel caso OpenStreetMap non abbia mappato il singolo portone
    const streetOnlyQuery = primaryQuery
      .replace(/\b\d{1,4}\s?[a-zA-Z]?\b/g, " ")
      .replace(/\s*,\s*,/g, ",")
      .replace(/\s+/g, " ")
      .trim();

    const candidates = Array.from(
      new Set(
        [
          primaryQuery,
          numericCivicQuery,
          trimmedOrigin,
          streetOnlyQuery,
          trimmedOrigin
            .replace(/\b\d{1,4}\s?[a-zA-Z]?\b/g, " ")
            .replace(/\s+/g, " ")
            .trim(),
        ].filter((q) => q.length >= 3),
      ),
    );

    // 1. Prova prima il geocoder nativo di Apple Maps (iOS CLGeocoder) / Google (Android):
    // risolve con precisione al portone anche i civici con lettera (es. "Via Roma 135C, Amelia")
    for (const cand of candidates.slice(0, 3)) {
      const nativeRes = await queryNativeSystemGeocode(cand, 3000);
      if (nativeRes) {
        originCoordsCache.set(clean, nativeRes);
        void persistDrivingCache();
        return nativeRes;
      }
    }

    // 2. Fallback OSM (Nominatim + Photon) se il geocoder nativo non è disponibile o non risponde
    for (const cand of candidates) {
      const [photonRes, nomRes] = await Promise.all([
        queryPhotonGeocode(cand, 3200),
        queryNominatimGeocode(cand, 3200),
      ]);
      const best = nomRes || photonRes;
      if (best) {
        originCoordsCache.set(clean, best);
        void persistDrivingCache();
        return best;
      }
    }

    for (const [k, coords] of Object.entries(KNOWN_TOWN_COORDINATES)) {
      if (clean === k || clean.includes(k)) {
        originCoordsCache.set(clean, coords);
        return coords;
      }
    }

    return null;
  })().finally(() => {
    originCoordsInFlight.delete(clean);
  });

  originCoordsInFlight.set(clean, task);
  return task;
}

/**
 * Algoritmo GENERICO valido per QUALSIASI stazione ferroviaria in Italia:
 * Poiché i nodi ferroviari (railway=station) cadono spesso al centro dei binari tra due lati opposti
 * della ferrovia (piazzale frontale vs retrostazione/zona industriale), interroga i punti stradali
 * attorno alla stazione (entro 140m) e, tramite una matrice 1-a-N su OSRM, seleziona automaticamente
 * il lato stradale del piazzale frontale che evita giri viziosi oltre i binari.
 */
async function snapStationToFrontRoad(
  stLat: number,
  stLon: number,
  origLat: number,
  origLon: number,
): Promise<{ lat: number; lon: number }> {
  const snapKey = `${stLat.toFixed(4)},${stLon.toFixed(4)}|${origLat.toFixed(3)},${origLon.toFixed(3)}`;
  const cachedSnap = snappedStationRoadCache.get(snapKey);
  if (cachedSnap) return cachedSnap;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2800);
    const nearRes = await fetch(
      `https://routing.openstreetmap.de/routed-car/nearest/v1/driving/${stLon},${stLat}?number=8`,
      { signal: controller.signal },
    );
    clearTimeout(timeout);
    if (!nearRes.ok) return { lat: stLat, lon: stLon };
    const nearJson = await nearRes.json();
    const wps = (nearJson?.waypoints || []).filter(
      (w: any) =>
        typeof w?.distance === "number" &&
        w.distance <= 150 &&
        Array.isArray(w?.location),
    );
    if (wps.length <= 1) {
      if (wps[0]?.location) {
        return {
          lat: Number(wps[0].location[1]),
          lon: Number(wps[0].location[0]),
        };
      }
      return { lat: stLat, lon: stLon };
    }

    const coordsStr = [
      `${origLon},${origLat}`,
      ...wps.map((w: any) => `${w.location[0]},${w.location[1]}`),
    ].join(";");

    const tblController = new AbortController();
    const tblTimeout = setTimeout(() => tblController.abort(), 2800);
    const tblRes = await fetch(
      `https://routing.openstreetmap.de/routed-car/table/v1/driving/${coordsStr}?sources=0&annotations=distance,duration`,
      { signal: tblController.signal },
    );
    clearTimeout(tblTimeout);
    if (!tblRes.ok) {
      return {
        lat: Number(wps[0].location[1]),
        lon: Number(wps[0].location[0]),
      };
    }

    const tblJson = await tblRes.json();
    const dists: number[] = tblJson?.distances?.[0]?.slice(1) || [];
    const validDists = dists.filter((d) => typeof d === "number" && d > 0);
    if (validDists.length === 0) {
      return {
        lat: Number(wps[0].location[1]),
        lon: Number(wps[0].location[0]),
      };
    }

    const minDist = Math.min(...validDists);
    let bestIdx = 0;
    let bestScore = Infinity;

    wps.forEach((w: any, i: number) => {
      const roadDist =
        typeof dists[i] === "number" && dists[i] > 0 ? dists[i] : Infinity;
      const name = String(w.name || "").toLowerCase();
      const detourMeters = roadDist - minDist;
      const isFrontName =
        /\b(stazione|piazza|piazzale|viale|largo|marconi|garibaldi|dante|repubblica|libert[aà]|xxv aprile|giovanni xxiii|stato)\b/i.test(
          name,
        );
      const isRearName =
        /\b(lavoro|industriale|artigianato|retrostazione|officine|scalo merci)\b/i.test(
          name,
        );
      const score =
        detourMeters +
        Number(w.distance || 0) * 2 +
        (isFrontName ? -350 : 0) +
        (isRearName ? 1800 : 0);
      if (score < bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    });

    const chosen = wps[bestIdx] || wps[0];
    const snapped = {
      lat: Number(chosen.location[1]),
      lon: Number(chosen.location[0]),
    };
    snappedStationRoadCache.set(snapKey, snapped);
    return snapped;
  } catch {
    return { lat: stLat, lon: stLon };
  }
}

/**
 * Interroga i motori di routing stradale REALI (Valhalla Turn-by-Turn + OSRM Germany Car Router)
 * confrontando il percorso principale e le alternative per ottenere la distanza stradale reale
 * e il tempo di percorrenza effettivo allineato a Google Maps e Mappe Apple.
 */
async function fetchRealRoadRoute(
  originLat: number,
  originLon: number,
  rawDestLat: number,
  rawDestLon: number,
  skipFrontSnap = false,
): Promise<RealRouteData | null> {
  await ensureDrivingStorageLoaded();
  const routeKey = `${originLat.toFixed(4)},${originLon.toFixed(4)}_${rawDestLat.toFixed(4)},${rawDestLon.toFixed(4)}`;
  if (realRouteCache.has(routeKey)) {
    return realRouteCache.get(routeKey)!;
  }

  const existingInFlight = realRouteInFlight.get(routeKey);
  if (existingInFlight) return existingInFlight;

  const task = (async (): Promise<RealRouteData | null> => {
    // Aggancia la stazione al piazzale stradale frontale evitando il lato opposto dei binari
    // (saltato se la stazione fa già parte di KNOWN_STATION_COORDINATES con piazzale verificato)
    const snappedDest = skipFrontSnap
      ? { lat: rawDestLat, lon: rawDestLon }
      : await snapStationToFrontRoad(
          rawDestLat,
          rawDestLon,
          originLat,
          originLon,
        );
    const destLat = snappedDest.lat;
    const destLon = snappedDest.lon;

    const fetchValhallaCandidates = async (): Promise<RealRouteData[]> => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch("https://valhalla1.openstreetmap.de/route", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            locations: [
              { lat: originLat, lon: originLon, radius: 150 },
              { lat: destLat, lon: destLon, radius: 90 },
            ],
            costing: "auto",
            alternates: 2,
            units: "kilometers",
            shape_format: "no_shape",
            directions_type: "maneuvers",
          }),
        });
        clearTimeout(timeout);
        if (!res.ok) return [];
        const json = await res.json();
        const trips = [
          json?.trip,
          ...(json?.alternates?.map((a: any) => a?.trip) || []),
        ].filter(Boolean);
        const maxKm = trips.reduce(
          (acc: number, t: any) => Math.max(acc, Number(t?.summary?.length || 0)),
          0,
        );
        const list: RealRouteData[] = [];

        for (const t of trips) {
          const summary = t?.summary;
          if (
            summary &&
            typeof summary.length === "number" &&
            typeof summary.time === "number"
          ) {
            const maneuvers = t?.legs?.[0]?.maneuvers || [];
            const streetSet = new Set<string>();
            for (const m of maneuvers) {
              if (Array.isArray(m.street_names)) {
                for (const sn of m.street_names) {
                  if (
                    sn &&
                    sn.length >= 3 &&
                    !/^(rotatoria|rampa|uscita)/i.test(sn)
                  ) {
                    streetSet.add(sn);
                  }
                }
              }
            }
            const km = +summary.length.toFixed(1);
            let durSec = Math.round(summary.time * 0.96);
            if (maxKm > 0 && km <= maxKm * 0.82) {
              durSec = Math.min(durSec, Math.round((km / 49) * 3600));
            }
            list.push({
              distanceKm: km,
              durationSec: durSec,
              steps: maneuvers,
              mainRoadSummary:
                Array.from(streetSet).slice(0, 2).join(" e ") || undefined,
              intersectionsCount: maneuvers.length || 1,
            });
          }
        }
        return list;
      } catch {
        clearTimeout(timeout);
      }
      return [];
    };

    const fetchOsrmCandidates = async (
      baseUrl: string,
      timeoutMs = 4500,
    ): Promise<RealRouteData[]> => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const url = `${baseUrl}/${originLon},${originLat};${destLon},${destLat}?alternatives=3&steps=true&overview=false`;
        const res = await fetch(url, {
          signal: controller.signal,
          headers: { "User-Agent": "StudICI-Mobile/1.8 (Sapienza; iOS)" },
        });
        clearTimeout(timeout);
        if (!res.ok) return [];
        const json = await res.json();
        const routes = Array.isArray(json?.routes) ? json.routes : [];
        return routes
          .filter(
            (r: any) =>
              typeof r?.distance === "number" && typeof r?.duration === "number",
          )
          .map((r: any) => {
            const steps = r.legs?.[0]?.steps || [];
            const tollStepsCount = steps.filter(
              (s: any) =>
                /casello|pedaggio|toll|barriera/i.test(s.name || "") ||
                /casello|pedaggio|toll|barriera/i.test(s.ref || ""),
            ).length;
            const tollDelaySec = tollStepsCount * 75;

            const km = +(r.distance / 1000).toFixed(1);
            const calibrationFactor = km > 60 ? 1.0 : km > 35 ? 0.96 : 0.94;
            const adjustedSec =
              Math.round(r.duration * calibrationFactor) + tollDelaySec;
            const meta = summarizeStepsMetadata(steps);

            return {
              distanceKm: km,
              durationSec: adjustedSec,
              steps,
              mainRoadSummary: meta.mainRoadSummary,
              intersectionsCount: meta.intersectionsCount,
            };
          });
      } catch {
        clearTimeout(timeout);
      }
      return [];
    };

    const [valhallaList, osrmDeList] = await Promise.all([
      fetchValhallaCandidates(),
      fetchOsrmCandidates(
        "https://routing.openstreetmap.de/routed-car/route/v1/driving",
        4500,
      ),
    ]);

    const allCandidates = [...valhallaList, ...osrmDeList];

    if (allCandidates.length > 0) {
      allCandidates.sort(
        (a, b) =>
          a.durationSec / 60 +
          a.distanceKm * 0.65 -
          (b.durationSec / 60 + b.distanceKm * 0.65),
      );
      const best = allCandidates[0];
      const matchingValhalla = valhallaList.find(
        (v) => Math.abs(v.distanceKm - best.distanceKm) <= 0.8,
      );
      const matchingOsrm = osrmDeList.find(
        (o) => Math.abs(o.distanceKm - best.distanceKm) <= 0.8,
      );
      const chosenSteps = matchingOsrm?.steps?.length ? matchingOsrm.steps : best.steps;
      const stepMeta = summarizeStepsMetadata(
        chosenSteps,
        matchingValhalla?.mainRoadSummary || best.mainRoadSummary,
      );

      const finalRoute: RealRouteData = {
        distanceKm: best.distanceKm,
        durationSec:
          matchingValhalla && matchingOsrm
            ? Math.max(matchingValhalla.durationSec, matchingOsrm.durationSec)
            : best.durationSec,
        steps: [],
        mainRoadSummary: stepMeta.mainRoadSummary,
        intersectionsCount: stepMeta.intersectionsCount,
      };

      realRouteCache.set(routeKey, finalRoute);
      void persistDrivingCache();
      return finalRoute;
    }

    // Terzo motore di backup: OSRM Global
    const osrmGlobalList = await fetchOsrmCandidates(
      "https://router.project-osrm.org/route/v1/driving",
      5500,
    );
    if (osrmGlobalList.length > 0) {
      const bestGlobal = osrmGlobalList[0];
      const compactGlobal: RealRouteData = {
        distanceKm: bestGlobal.distanceKm,
        durationSec: bestGlobal.durationSec,
        steps: [],
        mainRoadSummary: bestGlobal.mainRoadSummary,
        intersectionsCount: bestGlobal.intersectionsCount,
      };
      realRouteCache.set(routeKey, compactGlobal);
      void persistDrivingCache();
      return compactGlobal;
    }

    return null;
  })().finally(() => {
    realRouteInFlight.delete(routeKey);
  });

  realRouteInFlight.set(routeKey, task);
  return task;
}

export interface RouteFluencyResult {
  finalMinutes: number;
  baseMinutes: number;
  delayMinutes: number;
  status: "scorrevole" | "moderato" | "rallentamenti" | "intenso";
  conditionDescription: string;
  routeSummary: string;
  isPeakHour: boolean;
  mainRoads?: string;
  speedKmh: number;
}

export interface ItalianHolidayProfile {
  isHoliday: boolean;
  isSchoolVacation: boolean;
  isHolidayEve: boolean;
  isExodus: boolean;
  isBridge: boolean;
  holidayName?: string;
  commuterReductionFactor: number;
  extraDelayMinutes: number;
  description: string;
}

/**
 * Calcola in modo rigoroso festività nazionali italiane, ponti, vacanze universitarie/scolastiche
 * ed esodi/controesodi vacanzieri per stimare realisticamente il traffico su gomma.
 */
export function getItalianHolidayProfile(
  date: Date,
  totalMinutesOfDay: number,
  distanceKm: number,
): ItalianHolidayProfile {
  const y = date.getFullYear();
  const m = date.getMonth() + 1; // 1-12
  const d = date.getDate();
  const dayOfWeek = date.getDay(); // 0=dom, 1=lun, ..., 6=sab

  // Calcolo Pasqua con algoritmo di Butcher-Meeus
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const dPart = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - dPart - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const mPart = Math.floor((a + 11 * h + 22 * l) / 451);
  const easterMonth = Math.floor((h + l - 7 * mPart + 114) / 31);
  const easterDay = ((h + l - 7 * mPart + 114) % 31) + 1;

  // Pasquetta (Lunedì dell'Angelo)
  const easterMondayDate = new Date(y, easterMonth - 1, easterDay + 1);
  const isEasterSunday = m === easterMonth && d === easterDay;
  const isEasterMonday =
    m === easterMondayDate.getMonth() + 1 && d === easterMondayDate.getDate();

  // Festività fisse nazionali italiane
  let holidayName: string | undefined = undefined;
  if (m === 1 && d === 1) holidayName = "Capodanno";
  else if (m === 1 && d === 6) holidayName = "Epifania";
  else if (isEasterSunday) holidayName = "Pasqua";
  else if (isEasterMonday) holidayName = "Lunedì dell'Angelo (Pasquetta)";
  else if (m === 4 && d === 25) holidayName = "Festa della Liberazione";
  else if (m === 5 && d === 1) holidayName = "Festa del Lavoro";
  else if (m === 6 && d === 2) holidayName = "Festa della Repubblica";
  else if (m === 8 && d === 15) holidayName = "Ferragosto";
  else if (m === 11 && d === 1) holidayName = "Tutti i Santi";
  else if (m === 12 && d === 8) holidayName = "Immacolata Concezione";
  else if (m === 12 && d === 25) holidayName = "Natale";
  else if (m === 12 && d === 26) holidayName = "Santo Stefano";

  const isHoliday = Boolean(holidayName);

  // Periodi di vacanze universitarie/scolastiche
  // - Vacanze Natalizie: 23 Dicembre - 6 Gennaio
  // - Vacanze Pasquali: da Giovedì Santo a Martedì dopo Pasquetta
  // - Pausa estiva: Agosto
  const isChristmasVacation = (m === 12 && d >= 23) || (m === 1 && d <= 6);
  const easterThursday = new Date(y, easterMonth - 1, easterDay - 3);
  const easterTuesday = new Date(y, easterMonth - 1, easterDay + 2);
  const currentDateTs = new Date(y, m - 1, d).getTime();
  const isEasterVacation =
    currentDateTs >= easterThursday.getTime() &&
    currentDateTs <= easterTuesday.getTime();
  const isAugustVacation = m === 8;

  const isSchoolVacation =
    isChristmasVacation || isEasterVacation || isAugustVacation;

  // Ponti festivi (es. festa di martedì -> lunedì ponte, festa di giovedì -> venerdì ponte)
  let isBridge = false;
  if (!isHoliday) {
    if (dayOfWeek === 1) {
      // Lunedì: controlla se martedì è festa
      const tomorrow = new Date(y, m - 1, d + 1);
      const tmM = tomorrow.getMonth() + 1;
      const tmD = tomorrow.getDate();
      if (
        (tmM === 4 && tmD === 25) ||
        (tmM === 5 && tmD === 1) ||
        (tmM === 6 && tmD === 2) ||
        (tmM === 11 && tmD === 1) ||
        (tmM === 12 && tmD === 8) ||
        (tmM === 1 && tmD === 6)
      ) {
        isBridge = true;
      }
    } else if (dayOfWeek === 5) {
      // Venerdì: controlla se giovedì era festa
      const yesterday = new Date(y, m - 1, d - 1);
      const yM = yesterday.getMonth() + 1;
      const yD = yesterday.getDate();
      if (
        (yM === 4 && yD === 25) ||
        (yM === 5 && yD === 1) ||
        (yM === 6 && yD === 2) ||
        (yM === 8 && yD === 15) ||
        (yM === 11 && yD === 1) ||
        (yM === 12 && yD === 8) ||
        (yM === 1 && yD === 6)
      ) {
        isBridge = true;
      }
    }
  }

  // Esodo e traffico vacanziero intenso su autostrade e caselli
  const isExodusEve =
    (m === 12 && (d === 23 || d === 24) && totalMinutesOfDay >= 840) ||
    (m === 12 && d === 31 && totalMinutesOfDay >= 720) ||
    (m === 4 && d === 24 && totalMinutesOfDay >= 840) ||
    (m === 4 && d === 30 && totalMinutesOfDay >= 840) ||
    (isAugustVacation &&
      (dayOfWeek === 5 || dayOfWeek === 0) &&
      distanceKm > 30);

  const isReturnExodus =
    (isEasterMonday && totalMinutesOfDay >= 960) ||
    (m === 1 && d === 6 && totalMinutesOfDay >= 960) ||
    (m === 4 && d === 25 && totalMinutesOfDay >= 960) ||
    (m === 5 && d === 1 && totalMinutesOfDay >= 960);

  const isExodus = isExodusEve || isReturnExodus;

  let commuterReductionFactor = 1.0;
  let extraDelayMinutes = 0;
  let description = "";

  if (isHoliday) {
    commuterReductionFactor = 0.05;
    if (isExodus && distanceKm > 30) {
      extraDelayMinutes = Math.min(
        8,
        Math.max(3, Math.ceil(distanceKm * 0.08)),
      );
      description = `esodo festivo (${holidayName}): rallentamenti su autostrade`;
    } else {
      description = `giorno festivo (${holidayName}): viabilità scorrevole`;
    }
  } else if (isBridge) {
    commuterReductionFactor = 0.45;
    description =
      "ponte festivo: traffico pendolare ridotto e viabilità scorrevole";
  } else if (isSchoolVacation) {
    commuterReductionFactor = 0.55;
    if (isExodus && distanceKm > 30) {
      extraDelayMinutes = Math.min(
        7,
        Math.max(3, Math.ceil(distanceKm * 0.08)),
      );
      description =
        "vacanze: traffico intenso di esodo su arterie principali e caselli";
    } else {
      description =
        "periodo di vacanze: traffico pendolare ridotto e viabilità scorrevole";
    }
  } else if (isExodus && distanceKm > 30) {
    extraDelayMinutes = Math.min(6, Math.max(2, Math.ceil(distanceKm * 0.07)));
    description =
      "vigilia festiva: traffico intenso verso nodi autostradali e stazioni";
  }

  return {
    isHoliday,
    isSchoolVacation,
    isHolidayEve: isExodusEve,
    isExodus,
    isBridge,
    holidayName,
    commuterReductionFactor,
    extraDelayMinutes,
    description,
  };
}

const MAPKIT_BASE_ROUTES_STORAGE_KEY = "@studici_mapkit_base_routes_v6";
const BASE_ROUTES_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 giorni: rigenera periodicamente il tempo base delle 03:00

interface StoredBaseRoutesEntry {
  source: "apple_mapkit_03am" | "fallback";
  savedAt: number;
  routes: SavedCarRouteOption[];
}

const baseRoutesMemoryCache = new Map<string, StoredBaseRoutesEntry>();
let baseRoutesStorageHydrated = false;
let baseRoutesHydrationPromise: Promise<void> | null = null;
const baseRoutesDiscoveryInFlight = new Map<
  string,
  Promise<SavedCarRouteOption[]>
>();

async function ensureBaseRoutesHydrated(): Promise<void> {
  if (baseRoutesStorageHydrated) return;
  if (baseRoutesHydrationPromise) return baseRoutesHydrationPromise;
  baseRoutesHydrationPromise = (async () => {
    try {
      const raw = await AsyncStorage.getItem(MAPKIT_BASE_ROUTES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, StoredBaseRoutesEntry>;
        if (parsed && typeof parsed === "object") {
          for (const [k, v] of Object.entries(parsed)) {
            if (v && Array.isArray(v.routes) && v.routes.length > 0) {
              baseRoutesMemoryCache.set(k, v);
            }
          }
        }
      }
    } catch {
      // Ignora errori di lettura storage
    } finally {
      baseRoutesStorageHydrated = true;
    }
  })();
  return baseRoutesHydrationPromise;
}

async function persistBaseRoutesMap(): Promise<void> {
  try {
    const obj: Record<string, StoredBaseRoutesEntry> = {};
    for (const [k, v] of baseRoutesMemoryCache.entries()) {
      obj[k] = v;
    }
    await AsyncStorage.setItem(
      MAPKIT_BASE_ROUTES_STORAGE_KEY,
      JSON.stringify(obj),
    );
  } catch {
    // Ignora errori di scrittura storage
  }
}

function makeOriginStationRouteKey(
  originLat: number,
  originLon: number,
  stationLat: number,
  stationLon: number,
): string {
  return `${originLat.toFixed(4)},${originLon.toFixed(4)}->${stationLat.toFixed(4)},${stationLon.toFixed(4)}`;
}

/**
 * Restituisce il prossimo timestamp futuro corrispondente alle 03:00 di notte
 * di un giorno feriale (strada completamente libera per il calcolo del tempo base su MKDirections).
 */
function getNextThreeAMTimestampMs(): number {
  const now = new Date();
  const cand = new Date(now.getTime());
  cand.setHours(3, 0, 0, 0);
  if (cand.getTime() <= now.getTime() + 60 * 60 * 1000) {
    cand.setDate(cand.getDate() + 1);
  }
  while (cand.getDay() === 0 || cand.getDay() === 6) {
    cand.setDate(cand.getDate() + 1);
  }
  return cand.getTime();
}

function classifyCarDelayFluency(
  delayMinutes: number,
): "scorrevole" | "moderato" | "rallentamenti" | "intenso" {
  if (delayMinutes <= 1) return "scorrevole";
  if (delayMinutes <= 4) return "moderato";
  if (delayMinutes <= 8) return "rallentamenti";
  return "intenso";
}

function buildTrafficConditionLabel(
  fluency: "scorrevole" | "moderato" | "rallentamenti" | "intenso",
  delayMinutes: number,
  routeName?: string,
  mode?: "auto" | "fixed",
  totalRoutesCount = 1,
  weatherLabel?: string,
): string {
  const roadPart = routeName ? ` su ${routeName}` : "";
  const weatherPart = weatherLabel ? ` • ${weatherLabel}` : "";
  const modeSuffix =
    totalRoutesCount > 1
      ? mode === "fixed"
        ? " • percorso fisso"
        : " • scelta automatica"
      : "";
  if (delayMinutes <= 0) {
    return `Strada libera${roadPart}${weatherPart}${modeSuffix}`;
  }
  if (fluency === "scorrevole") {
    return `Traffico scorrevole${roadPart}${weatherPart} (+${delayMinutes} min rispetto al tempo base)`;
  }
  if (fluency === "moderato") {
    return `Traffico moderato${roadPart}${weatherPart} (+${delayMinutes} min rispetto al tempo base)`;
  }
  if (fluency === "rallentamenti") {
    return `Rallentamenti${roadPart}${weatherPart} (+${delayMinutes} min rispetto al tempo base)`;
  }
  return `Traffico intenso${roadPart}${weatherPart} (+${delayMinutes} min rispetto al tempo base)`;
}

interface RouteDrivingWeather {
  condition:
    | "sereno"
    | "pioggia_debole"
    | "pioggia_forte"
    | "temporale"
    | "nebbia"
    | "neve_ghiaccio"
    | "vento_forte";
  slowdownRatio: number;
  label: string;
}

const routeDrivingWeatherCache = new Map<
  string,
  { timestamp: number; data: RouteDrivingWeather }
>();
const routeDrivingWeatherInFlight = new Map<
  string,
  Promise<RouteDrivingWeather | null>
>();

function buildWeatherTargetDate(
  targetDate?: Date,
  targetTimeStr?: string,
): Date {
  const d = targetDate ? new Date(targetDate.getTime()) : new Date();
  if (targetTimeStr && targetTimeStr.includes(":")) {
    const [h, m] = targetTimeStr.split(":").map(Number);
    if (!Number.isNaN(h) && !Number.isNaN(m)) {
      d.setHours(h, m, 0, 0);
    }
  }
  return d;
}

function classifyRouteDrivingWeather(
  code: number,
  precipMm: number,
  windKmh: number,
  visMeters: number | null,
  isForecast: boolean,
): RouteDrivingWeather {
  const sF = isForecast ? "prevista" : "in corso";
  const sM = isForecast ? "previsto" : "in corso";

  if (
    code === 56 ||
    code === 57 ||
    code === 66 ||
    code === 67 ||
    (code >= 71 && code <= 77) ||
    code === 85 ||
    code === 86
  ) {
    return {
      condition: "neve_ghiaccio",
      slowdownRatio: 0.22,
      label: isForecast ? "neve o ghiaccio previsti" : "neve o ghiaccio",
    };
  }
  if (code >= 95 && code <= 99) {
    return {
      condition: "temporale",
      slowdownRatio: 0.16,
      label: `temporale ${sM}`,
    };
  }
  if (
    precipMm >= 4.0 ||
    code === 63 ||
    code === 65 ||
    code === 81 ||
    code === 82
  ) {
    return {
      condition: "pioggia_forte",
      slowdownRatio: 0.12,
      label: `pioggia intensa ${sF}`,
    };
  }
  if (
    code === 45 ||
    code === 48 ||
    (visMeters !== null && visMeters > 0 && visMeters < 900)
  ) {
    return {
      condition: "nebbia",
      slowdownRatio: 0.1,
      label: isForecast ? "nebbia prevista" : "nebbia",
    };
  }
  if (precipMm >= 0.2 || (code >= 51 && code <= 62) || code === 80) {
    return {
      condition: "pioggia_debole",
      slowdownRatio: 0.06,
      label: `pioggia ${sF}`,
    };
  }
  if (windKmh >= 50) {
    return {
      condition: "vento_forte",
      slowdownRatio: 0.04,
      label: isForecast ? "vento forte previsto" : "vento forte",
    };
  }
  return {
    condition: "sereno",
    slowdownRatio: 0,
    label: "",
  };
}

async function fetchRouteWeatherOverlay(
  lat: number,
  lon: number,
  targetDate?: Date,
  targetTimeStr?: string,
): Promise<RouteDrivingWeather | null> {
  const now = new Date();
  const dep = buildWeatherTargetDate(targetDate, targetTimeStr);
  const diffMs = dep.getTime() - now.getTime();
  const useLive = Math.abs(diffMs) <= 45 * 60 * 1000;

  if (!useLive && (diffMs < -45 * 60 * 1000 || diffMs > 13 * 86400 * 1000)) {
    return null;
  }

  const y = dep.getFullYear();
  const m = String(dep.getMonth() + 1).padStart(2, "0");
  const day = String(dep.getDate()).padStart(2, "0");
  const ymd = `${y}-${m}-${day}`;
  const bucket = useLive
    ? "live"
    : `${ymd}_${String(dep.getHours()).padStart(2, "0")}`;
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}|${bucket}`;
  const ttl = useLive ? 15 * 60 * 1000 : 60 * 60 * 1000;

  const cached = routeDrivingWeatherCache.get(key);
  if (cached && Date.now() - cached.timestamp < ttl) {
    return cached.data;
  }
  const inflight = routeDrivingWeatherInFlight.get(key);
  if (inflight) return inflight;

  const p = (async (): Promise<RouteDrivingWeather | null> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      if (useLive) {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&current=precipitation,rain,showers,weather_code,wind_speed_10m,visibility&timezone=auto`;
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timer);
        if (!res.ok) return null;
        const json = await res.json();
        const cur = json?.current;
        if (!cur) return null;
        const precip = Math.max(
          Number(cur.precipitation ?? 0),
          Number(cur.rain ?? 0),
          Number(cur.showers ?? 0),
        );
        const vis =
          typeof cur.visibility === "number" ? Number(cur.visibility) : null;
        const data = classifyRouteDrivingWeather(
          Number(cur.weather_code ?? 0),
          precip,
          Number(cur.wind_speed_10m ?? 0),
          vis,
          false,
        );
        routeDrivingWeatherCache.set(key, { timestamp: Date.now(), data });
        return data;
      }

      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&hourly=precipitation,weather_code,wind_speed_10m,visibility&start_date=${ymd}&end_date=${ymd}&timezone=auto`;
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) return null;
      const json = await res.json();
      const hourly = json?.hourly;
      if (!hourly || !Array.isArray(hourly.time) || hourly.time.length === 0) {
        return null;
      }
      const idx = Math.max(
        0,
        Math.min(hourly.time.length - 1, dep.getHours()),
      );
      const rawVis = hourly.visibility?.[idx];
      const data = classifyRouteDrivingWeather(
        Number(hourly.weather_code?.[idx] ?? 0),
        Number(hourly.precipitation?.[idx] ?? 0),
        Number(hourly.wind_speed_10m?.[idx] ?? 0),
        typeof rawVis === "number" ? rawVis : null,
        true,
      );
      routeDrivingWeatherCache.set(key, { timestamp: Date.now(), data });
      return data;
    } catch {
      clearTimeout(timer);
      return null;
    } finally {
      routeDrivingWeatherInFlight.delete(key);
    }
  })();

  routeDrivingWeatherInFlight.set(key, p);
  return p;
}

/**
 * Calcola l'impatto meteo Open-Meteo:
 * - Su Apple MapKit Live (`isLiveMapKit === true`): 0 extra, perché i sensori GPS di MapKit
 *   misurano già il rallentamento reale su strada in caso di pioggia/maltempo.
 * - Su Apple MapKit Non-Live (partenze future / giorni successivi): applica il rallentamento
 *   meteo previsto (i profili storici MapKit non conoscono le previsioni meteo future).
 * - Su fallback non-MapKit (OSRM/offline): applica 40% live / 100% futuro.
 */
function computeWeatherExtraSeconds(params: {
  baseSec: number;
  isLiveMapKit: boolean;
  weather: RouteDrivingWeather | null;
  isAppleMapKit?: boolean;
}): number {
  const { baseSec, isLiveMapKit, weather, isAppleMapKit = true } = params;
  if (!weather || weather.slowdownRatio <= 0) return 0;
  if (isAppleMapKit && isLiveMapKit) return 0;
  const scale = isLiveMapKit ? 0.4 : 1.0;
  return Math.round(baseSec * weather.slowdownRatio * scale);
}

/**
 * Calcola il margine pessimistico stile Google Maps (estremo superiore ~85°-90° percentile)
 * sopra il tempo restituito da Apple MapKit:
 * - LIVE: 0 extra a strada libera (< 90s di ritardo); +20% del solo ritardo attivo (cap +5 min) se c'è coda in corso.
 * - NON-LIVE (futuro / giorni successivi): combina la varianza sul ritardo storico MapKit (45%)
 *   con il rischio di fascia di punta feriale (pesato tramite getItalianHolidayProfile)
 *   e il fattore urbano ricavato dalla velocità media a strada libera, con cap a +35% di baseSec.
 *
 * Il tempo finale adottato è la media aritmetica tra la stima MapKit (+meteo se non-live)
 * e l'estremo superiore pessimistico.
 */
function computePessimisticMarginSeconds(params: {
  baseSec: number;
  rawCurrentSec: number;
  distanceMeters: number;
  isLiveMapKit: boolean;
  targetDate?: Date;
  targetTimeStr?: string;
}): number {
  const {
    baseSec,
    rawCurrentSec,
    distanceMeters,
    isLiveMapKit,
    targetDate,
    targetTimeStr,
  } = params;
  if (baseSec <= 0 || rawCurrentSec <= 0) return 0;

  const rawDelaySec = Math.max(0, rawCurrentSec - baseSec);

  if (isLiveMapKit) {
    if (rawDelaySec < 90) return 0;
    return Math.min(5 * 60, Math.round(rawDelaySec * 0.2));
  }

  const delayVarianceSec = rawDelaySec * 0.45;

  const dateObj = targetDate || new Date();
  let totalMins = dateObj.getHours() * 60 + dateObj.getMinutes();
  if (targetTimeStr && /^\d{1,2}:\d{2}$/.test(targetTimeStr.trim())) {
    const [hStr, mStr] = targetTimeStr.trim().split(":");
    const h = parseInt(hStr, 10);
    const m = parseInt(mStr, 10);
    if (!Number.isNaN(h) && !Number.isNaN(m)) {
      totalMins = h * 60 + m;
    }
  }

  const dayOfWeek = dateObj.getDay();
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  const holidayProfile = getItalianHolidayProfile(dateObj, totalMins, 3);

  let peakFactor = 0;
  if (!isWeekend && !holidayProfile.isHoliday) {
    const morningPeak = Math.exp(
      -((totalMins - 495) * (totalMins - 495)) / (2 * 55 * 55),
    );
    const eveningPeak = Math.exp(
      -((totalMins - 1095) * (totalMins - 1095)) / (2 * 60 * 60),
    );
    peakFactor =
      Math.max(morningPeak, eveningPeak) *
      holidayProfile.commuterReductionFactor;
  }

  // Fuori dalle fasce di punta (es. notte, ore morte, weekend/festivi) e senza ritardo stradale MapKit:
  // nessun margine pessimistico artificiale (1:1 con Apple Maps).
  if (rawDelaySec < 60 && peakFactor < 0.15) {
    return 0;
  }

  const freeFlowKmh =
    distanceMeters > 0 && baseSec > 0
      ? distanceMeters / 1000 / (baseSec / 3600)
      : 50;
  const urbanFactor =
    freeFlowKmh <= 35
      ? 1.25
      : freeFlowKmh >= 75
        ? 0.85
        : 1.25 - ((freeFlowKmh - 35) / 40) * 0.4;

  const contextRiskSec =
    peakFactor >= 0.15
      ? baseSec * (0.02 + 0.12 * peakFactor) * urbanFactor
      : 0;
  const combinedSec =
    Math.max(delayVarianceSec, contextRiskSec) +
    Math.min(delayVarianceSec, contextRiskSec) * 0.35;

  return Math.min(Math.round(baseSec * 0.35), Math.round(combinedSec));
}

/**
 * Fallback OSRM (con alternatives=true) usato solo quando MapKit nativo iOS non è disponibile
 * (es. Expo Go / Android / Web). Non appena l'app gira su build nativa iOS viene aggiornato a MapKit 03:00.
 */
async function discoverFallbackOsrmRoutes(
  originLat: number,
  originLon: number,
  stationLat: number,
  stationLon: number,
): Promise<SavedCarRouteOption[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const url = `https://routing.openstreetmap.de/routed-car/route/v1/driving/${originLon},${originLat};${stationLon},${stationLat}?overview=full&geometries=geojson&alternatives=true&steps=true`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const json = await res.json();
    if (!Array.isArray(json?.routes) || json.routes.length === 0) return [];

    const out: SavedCarRouteOption[] = [];
    json.routes.forEach((r: any, idx: number) => {
      const distMeters = Number(r?.distance ?? 0);
      const durSec = Number(r?.duration ?? 0);
      if (distMeters <= 0 || durSec <= 0) return;

      const summaryRaw = String(r?.legs?.[0]?.summary || "").trim();
      const parts = summaryRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const primaryName = parts[0] || `Percorso ${idx + 1}`;
      const roadsDetail = parts.slice(1).join(" • ");
      const coords: [number, number][] = Array.isArray(r?.geometry?.coordinates)
        ? r.geometry.coordinates
        : [];
      const wps: CarRouteWaypoint[] = [];
      if (coords.length >= 6) {
        const i1 = Math.floor(coords.length * 0.34);
        const i2 = Math.floor(coords.length * 0.68);
        wps.push({ latitude: coords[i1][1], longitude: coords[i1][0] });
        wps.push({ latitude: coords[i2][1], longitude: coords[i2][0] });
      } else if (coords.length >= 3) {
        const im = Math.floor(coords.length * 0.5);
        wps.push({ latitude: coords[im][1], longitude: coords[im][0] });
      }

      const distanceKm = Math.max(0.2, +(distMeters / 1000).toFixed(1));
      const baseDurationMinutes = Math.max(1, Math.round(durSec / 60));
      const polyCoords: CarRouteWaypoint[] = [];
      if (coords.length > 0) {
        const maxPts = 55;
        if (coords.length <= maxPts) {
          for (const c of coords) {
            polyCoords.push({ latitude: c[1], longitude: c[0] });
          }
        } else {
          const step = (coords.length - 1) / (maxPts - 1);
          for (let k = 0; k < maxPts; k++) {
            const c = coords[Math.min(coords.length - 1, Math.round(k * step))];
            polyCoords.push({ latitude: c[1], longitude: c[0] });
          }
        }
      }
      out.push({
        id: `osrm_${idx}_${Math.round(distMeters / 100)}`,
        name: primaryName,
        roadsDetail: roadsDetail || undefined,
        distanceKm,
        distanceMeters: distMeters,
        baseTravelTimeSeconds: durSec,
        baseDurationMinutes,
        returnBaseDurationMinutes: baseDurationMinutes,
        waypoints: wps,
        polylineCoords: polyCoords.length >= 2 ? polyCoords : undefined,
      });
    });
    return out;
  } catch {
    clearTimeout(timer);
    return [];
  }
}

/**
 * Scopre e salva in locale (AsyncStorage) i percorsi possibili tra origine e stazione
 * calcolando il tempo base senza traffico su Apple MapKit con departureDate alle 03:00 di notte
 * e salvando distanza fissa + waypoint intermedi per vincolare il percorso.
 */
export async function getOrDiscoverSavedCarRoutes(
  originLat: number,
  originLon: number,
  stationLat: number,
  stationLon: number,
  preloadedSavedRoutes?: SavedCarRouteOption[],
  forceRefresh = false,
): Promise<{
  routes: SavedCarRouteOption[];
  source: "apple_mapkit" | "fallback";
}> {
  await ensureBaseRoutesHydrated();
  const key = makeOriginStationRouteKey(
    originLat,
    originLon,
    stationLat,
    stationLon,
  );
  const canUseMapKit =
    Platform.OS === "ios" && Boolean(StudICIAlarms?.discoverBaseDrivingRoutes);

  const hasNativePolylines = (routes: SavedCarRouteOption[]) =>
    routes.every(
      (r) => Array.isArray(r.polylineCoords) && r.polylineCoords.length >= 8,
    );

  // Verifica che le polylines salvate partano realmente dalle coordinate esatte di origine (entro 120m)
  // evitando di riciclare vecchie rotte salvate quando l'utente aggiorna il civico o migliora il geocoding
  const matchesCurrentEndpoints = (routes: SavedCarRouteOption[]) =>
    routes.every((r) => {
      if (!Array.isArray(r.polylineCoords) || r.polylineCoords.length < 2) {
        return false;
      }
      const first = r.polylineCoords[0];
      const last = r.polylineCoords[r.polylineCoords.length - 1];
      const startDistM =
        haversineDistanceKm(originLat, originLon, first.latitude, first.longitude) *
        1000;
      const endDistM =
        haversineDistanceKm(stationLat, stationLon, last.latitude, last.longitude) *
        1000;
      return startDistM <= 120 && endDistM <= 250;
    });

  if (!forceRefresh) {
    const mem = baseRoutesMemoryCache.get(key);
    const isMemFresh =
      Boolean(mem) &&
      typeof mem?.savedAt === "number" &&
      Date.now() - mem.savedAt < BASE_ROUTES_TTL_MS;
    if (
      mem &&
      mem.routes.length > 0 &&
      isMemFresh &&
      matchesCurrentEndpoints(mem.routes)
    ) {
      // Se ora siamo su iOS nativo ma la cache proveniva dal fallback o da una build senza polylineCoords nativo, aggiorna a MapKit 03:00
      if (
        !canUseMapKit ||
        (mem.source === "apple_mapkit_03am" && hasNativePolylines(mem.routes))
      ) {
        return {
          routes: mem.routes,
          source:
            mem.source === "apple_mapkit_03am" ? "apple_mapkit" : "fallback",
        };
      }
    } else if (
      !mem &&
      preloadedSavedRoutes &&
      preloadedSavedRoutes.length > 0 &&
      matchesCurrentEndpoints(preloadedSavedRoutes) &&
      (!canUseMapKit ||
        (preloadedSavedRoutes.every((r) => r.id.startsWith("mk_")) &&
          hasNativePolylines(preloadedSavedRoutes)))
    ) {
      const sourceTag = preloadedSavedRoutes.every((r) =>
        r.id.startsWith("mk_"),
      )
        ? "apple_mapkit_03am"
        : "fallback";
      baseRoutesMemoryCache.set(key, {
        source: sourceTag,
        savedAt: Date.now(),
        routes: preloadedSavedRoutes,
      });
      void persistBaseRoutesMap();
      return {
        routes: preloadedSavedRoutes,
        source: sourceTag === "apple_mapkit_03am" ? "apple_mapkit" : "fallback",
      };
    }
  }

  const inflight = baseRoutesDiscoveryInFlight.get(key);
  if (inflight) {
    const r = await inflight;
    return {
      routes: r,
      source: r.some((x) => x.id.startsWith("mk_"))
        ? "apple_mapkit"
        : "fallback",
    };
  }

  const discoveryPromise = (async (): Promise<SavedCarRouteOption[]> => {
    try {
      if (canUseMapKit && StudICIAlarms?.discoverBaseDrivingRoutes) {
        const nightMs = getNextThreeAMTimestampMs();
        const nativeRoutes = await StudICIAlarms.discoverBaseDrivingRoutes(
          originLat,
          originLon,
          stationLat,
          stationLon,
          nightMs,
        );
        if (Array.isArray(nativeRoutes) && nativeRoutes.length > 0) {
          const mapped: SavedCarRouteOption[] = nativeRoutes.map((nr) => {
            const outBaseMins = Math.max(
              1,
              Math.round(nr.baseTravelTimeSeconds / 60),
            );
            const retBaseMins =
              typeof nr.returnBaseTravelTimeSeconds === "number" &&
              nr.returnBaseTravelTimeSeconds > 0
                ? Math.max(1, Math.round(nr.returnBaseTravelTimeSeconds / 60))
                : outBaseMins;
            return {
              id: nr.id,
              name: nr.name || "Percorso principale",
              roadsDetail: nr.roadsDetail || undefined,
              distanceKm: Math.max(0.2, +(nr.distanceMeters / 1000).toFixed(1)),
              distanceMeters: nr.distanceMeters,
              baseTravelTimeSeconds: nr.baseTravelTimeSeconds,
              baseDurationMinutes: outBaseMins,
              waypoints: Array.isArray(nr.waypoints) ? nr.waypoints : [],
              polylineCoords: Array.isArray(nr.polylineCoords)
                ? nr.polylineCoords
                : undefined,
              returnDistanceMeters: nr.returnDistanceMeters,
              returnBaseTravelTimeSeconds: nr.returnBaseTravelTimeSeconds,
              returnBaseDurationMinutes: retBaseMins,
              returnWaypoints: Array.isArray(nr.returnWaypoints)
                ? nr.returnWaypoints
                : undefined,
            };
          });
          baseRoutesMemoryCache.set(key, {
            source: "apple_mapkit_03am",
            savedAt: Date.now(),
            routes: mapped,
          });
          void persistBaseRoutesMap();
          return mapped;
        }
      }

      // Fallback OSRM multi-percorso (Expo Go / Android / rete MapKit temporaneamente assente)
      const fallbackRoutes = await discoverFallbackOsrmRoutes(
        originLat,
        originLon,
        stationLat,
        stationLon,
      );
      if (fallbackRoutes.length > 0) {
        baseRoutesMemoryCache.set(key, {
          source: "fallback",
          savedAt: Date.now(),
          routes: fallbackRoutes,
        });
        void persistBaseRoutesMap();
        return fallbackRoutes;
      }

      // Ultimo fallback sul router singolo esistente
      const single = await fetchRealRoadRoute(
        originLat,
        originLon,
        stationLat,
        stationLon,
        true,
      );
      if (single) {
        const one: SavedCarRouteOption = {
          id: `single_${Math.round(single.distanceKm * 10)}`,
          name: single.mainRoadSummary || "Percorso principale",
          distanceKm: single.distanceKm,
          distanceMeters: single.distanceKm * 1000,
          baseTravelTimeSeconds: single.durationSec,
          baseDurationMinutes: Math.max(1, Math.round(single.durationSec / 60)),
          waypoints: [],
        };
        baseRoutesMemoryCache.set(key, {
          source: "fallback",
          savedAt: Date.now(),
          routes: [one],
        });
        void persistBaseRoutesMap();
        return [one];
      }

      return [];
    } finally {
      baseRoutesDiscoveryInFlight.delete(key);
    }
  })();

  baseRoutesDiscoveryInFlight.set(key, discoveryPromise);
  const discovered = await discoveryPromise;
  return {
    routes: discovered,
    source: discovered.some((x) => x.id.startsWith("mk_"))
      ? "apple_mapkit"
      : "fallback",
  };
}

const routeTrafficEvalCache = new Map<
  string,
  { timestamp: number; data: Map<string, NativeEvaluatedRouteTraffic> }
>();
const routeTrafficEvalInFlight = new Map<
  string,
  Promise<Map<string, NativeEvaluatedRouteTraffic>>
>();
const TRAFFIC_EVAL_LIVE_TTL_MS = 3 * 60 * 1000; // 3 minuti per traffico attuale
const TRAFFIC_EVAL_FUTURE_TTL_MS = 20 * 60 * 1000; // 20 minuti per orari futuri

function resolveTargetDepartureMsForMapKit(
  targetDate?: Date,
  targetTimeStr?: string,
): number | null {
  if (!targetDate && !targetTimeStr) {
    return null; // Solo quando non è specificato alcun giorno/orario (es. anteprima Impostazioni) usa "adesso"
  }
  const now = new Date();
  const dep = targetDate ? new Date(targetDate.getTime()) : new Date();
  if (targetTimeStr && targetTimeStr.includes(":")) {
    const [h, m] = targetTimeStr.split(":").map(Number);
    if (!Number.isNaN(h) && !Number.isNaN(m)) {
      dep.setHours(h, m, 0, 0);
    }
  }
  const isSameCalendarDay =
    dep.getFullYear() === now.getFullYear() &&
    dep.getMonth() === now.getMonth() &&
    dep.getDate() === now.getDate();
  const diffMs = dep.getTime() - now.getTime();

  // Usa il traffico LIVE immediato (nil) se il viaggio è oggi e parte tra -30 min e +30 min da adesso
  if (
    isSameCalendarDay &&
    diffMs >= -30 * 60 * 1000 &&
    diffMs <= 30 * 60 * 1000
  ) {
    return null;
  }

  // Se la combinazione giorno+ora è nel passato (es. guardo di sera un treno del mattino di oggi),
  // proietta di +7 giorni mantenendo identici il giorno della settimana e l'ora esatta per MKDirections
  while (dep.getTime() <= now.getTime() + 60 * 1000) {
    dep.setDate(dep.getDate() + 7);
  }
  return dep.getTime();
}

async function evaluateRoutesTrafficMapKit(
  fromLat: number,
  fromLon: number,
  toLat: number,
  toLon: number,
  savedRoutes: SavedCarRouteOption[],
  direction: "outbound" | "return",
  departureDateMs: number | null,
): Promise<Map<string, NativeEvaluatedRouteTraffic>> {
  const empty = new Map<string, NativeEvaluatedRouteTraffic>();
  if (
    Platform.OS !== "ios" ||
    !StudICIAlarms?.evaluateSavedRoutesTraffic ||
    savedRoutes.length === 0
  ) {
    return empty;
  }

  const timeBucket = (() => {
    if (departureDateMs === null) return "live";
    const d = new Date(departureDateMs);
    return `d${d.getDay()}_${d.getHours()}_${Math.floor(d.getMinutes() / 10)}`;
  })();
  const idsKey = savedRoutes.map((r) => r.id).join(",");
  const cacheKey = `${direction}|${fromLat.toFixed(4)},${fromLon.toFixed(4)}->${toLat.toFixed(4)},${toLon.toFixed(4)}|${idsKey}|${timeBucket}`;
  const ttl =
    departureDateMs !== null
      ? TRAFFIC_EVAL_FUTURE_TTL_MS
      : TRAFFIC_EVAL_LIVE_TTL_MS;

  const cached = routeTrafficEvalCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < ttl) {
    return cached.data;
  }
  const inflight = routeTrafficEvalInFlight.get(cacheKey);
  if (inflight) return inflight;

  const evalPromise = (async (): Promise<
    Map<string, NativeEvaluatedRouteTraffic>
  > => {
    try {
      const inputs = savedRoutes.map((r) => {
        const isRet =
          direction === "return" &&
          typeof r.returnDistanceMeters === "number" &&
          r.returnDistanceMeters > 0;
        return {
          id: r.id,
          name: r.name,
          distanceMeters: isRet ? r.returnDistanceMeters! : r.distanceMeters,
          waypoints: isRet ? r.returnWaypoints || [] : r.waypoints || [],
        };
      });

      const raw = await StudICIAlarms.evaluateSavedRoutesTraffic!(
        fromLat,
        fromLon,
        toLat,
        toLon,
        inputs,
        departureDateMs,
      );
      const resultMap = new Map<string, NativeEvaluatedRouteTraffic>();
      if (Array.isArray(raw)) {
        for (const item of raw) {
          if (item && item.id && item.expectedTravelTimeSeconds > 0) {
            resultMap.set(item.id, item);
          }
        }
      }
      if (resultMap.size > 0) {
        routeTrafficEvalCache.set(cacheKey, {
          timestamp: Date.now(),
          data: resultMap,
        });
      }
      return resultMap;
    } catch {
      return empty;
    } finally {
      routeTrafficEvalInFlight.delete(cacheKey);
    }
  })();

  routeTrafficEvalInFlight.set(cacheKey, evalPromise);
  return evalPromise;
}

/**
 * Helper di compatibilità per eventuali chiamate legacy: usa esclusivamente tempo base e ritardo >= 0.
 */
export function analyzeRouteFluency(options: {
  distanceKm: number;
  durationSec: number;
  mainRoadSummary?: string;
  stationName?: string;
  originName?: string;
}): RouteFluencyResult {
  const baseMinutes = Math.max(1, Math.round(options.durationSec / 60));
  const speedKmh = Math.round(options.distanceKm / (baseMinutes / 60));
  const destName = options.stationName || "Stazione FS";
  const startName = options.originName || "Partenza";
  const kmFormatted = +options.distanceKm.toFixed(1);
  const roadsText = options.mainRoadSummary
    ? ` via ${options.mainRoadSummary}`
    : "";
  return {
    finalMinutes: baseMinutes,
    baseMinutes,
    delayMinutes: 0,
    status: "scorrevole",
    conditionDescription: "Strada libera",
    routeSummary: `${startName} ➔ ${destName} (${kmFormatted} km${roadsText} • ~${baseMinutes} min)`,
    isPeakHour: false,
    mainRoads: options.mainRoadSummary,
    speedKmh,
  };
}

export interface LiveUrbanWeather {
  condition:
    | "sereno"
    | "pioggia_debole"
    | "pioggia_forte"
    | "temporale"
    | "vento_freddo";
  precipitationMm: number;
  trafficFrictionMultiplier: number;
  crowdingDelta: number;
  label: string;
}

const weatherMemoryCache = new Map<
  string,
  { timestamp: number; data: LiveUrbanWeather }
>();
const weatherInFlight = new Map<string, Promise<LiveUrbanWeather | null>>();
const WEATHER_TTL_MS = 15 * 60 * 1000; // 15 minuti

/**
 * Rileva il meteo urbano REALE in corso (Open-Meteo, 0 API key, cache RAM 15m)
 * per modulare dinamicamente sia i rallentamenti stradali sia la stima dell'affollamento a bordo.
 */
export async function fetchLiveUrbanWeather(
  lat = 41.9028,
  lon = 12.4964,
): Promise<LiveUrbanWeather | null> {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const now = Date.now();
  const cached = weatherMemoryCache.get(key);
  if (cached && now - cached.timestamp < WEATHER_TTL_MS) {
    return cached.data;
  }
  const inflight = weatherInFlight.get(key);
  if (inflight) return inflight;

  const p = (async (): Promise<LiveUrbanWeather | null> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&current=precipitation,rain,showers,weather_code,wind_speed_10m,temperature_2m&forecast_days=1`;
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) return cached?.data ?? null;
      const json = await res.json();
      const cur = json?.current;
      if (!cur) return cached?.data ?? null;

      const precip = Math.max(
        0,
        Number(cur.precipitation ?? 0),
        Number(cur.rain ?? 0) + Number(cur.showers ?? 0),
      );
      const code = Number(cur.weather_code ?? 0);
      const wind = Number(cur.wind_speed_10m ?? 0);
      const temp = Number(cur.temperature_2m ?? 16);

      let result: LiveUrbanWeather = {
        condition: "sereno",
        precipitationMm: precip,
        trafficFrictionMultiplier: 1.0,
        crowdingDelta: 0,
        label: "",
      };

      if (code >= 95 || precip >= 4.0) {
        result = {
          condition: "temporale",
          precipitationMm: precip,
          trafficFrictionMultiplier: 1.65,
          crowdingDelta: 0.55,
          label: "temporale in corso",
        };
      } else if (
        precip >= 1.2 ||
        code === 63 ||
        code === 65 ||
        code === 81 ||
        code === 82
      ) {
        result = {
          condition: "pioggia_forte",
          precipitationMm: precip,
          trafficFrictionMultiplier: 1.45,
          crowdingDelta: 0.48,
          label: "pioggia intensa in corso",
        };
      } else if (
        precip > 0.1 ||
        (code >= 51 && code <= 67) ||
        code === 80 ||
        (code >= 71 && code <= 77)
      ) {
        result = {
          condition: "pioggia_debole",
          precipitationMm: precip,
          trafficFrictionMultiplier: 1.24,
          crowdingDelta: 0.28,
          label: "pioggia in corso",
        };
      } else if (wind >= 28 || (temp <= 6 && wind >= 18)) {
        result = {
          condition: "vento_freddo",
          precipitationMm: 0,
          trafficFrictionMultiplier: 1.06,
          crowdingDelta: 0.16,
          label: "",
        };
      }

      weatherMemoryCache.set(key, { timestamp: Date.now(), data: result });
      return result;
    } catch {
      clearTimeout(timer);
      return cached?.data ?? null;
    } finally {
      weatherInFlight.delete(key);
    }
  })();

  weatherInFlight.set(key, p);
  return p;
}

export interface TransitTrafficFluencyResult {
  departureTrafficDelayMinutes: number;
  rideTrafficDelayMinutes: number;
  totalTrafficDelayMinutes: number;
  status: "scorrevole" | "moderato" | "rallentamenti" | "intenso";
  conditionDescription: string;
  isPeakHour: boolean;
  distanceKm: number;
}

/**
 * Analisi DINAMICA multi-fattore (mai statica, variabile giorno per giorno e ora per ora)
 * del possibile ritardo aggiuntivo da traffico stradale per i mezzi urbani:
 * - Attiva solo nella finestra temporale ravvicinata (~1h dall'orario attuale, quando ci sono dati reali su mezzi e viabilità);
 * - Non forza ritardi quando la viabilità è regolare (ritardo = 0 min);
 * - Combina geometria reale della tratta, calendario festivo/feriale, curva oraria continua,
 *   telemetria GPS reale osservata sulle corse vicine dello stesso corridoio, eventi live di viabilità/lavori e meteo reale in corso.
 */
export function analyzeTransitRouteFluency(params: {
  mode: "bus" | "tram" | "metro" | "rail";
  distanceKm: number;
  baseRideMinutes: number;
  intersectionsCount: number;
  stopsCount: number;
  /** Semafori reali lungo la tratta (OSM), se già in cache: sostituiscono la stima tipica di 1,35 per km */
  trafficSignalsCount?: number | null;
  isOriginTerminus: boolean;
  targetTimeStr?: string;
  targetDate?: Date;
  isWithinLiveWindow?: boolean;
  observedCorridorDelayMins?: number | null;
  weather?: LiveUrbanWeather | null;
  hasActiveRoadAlert?: boolean;
  hasActiveUrbanDisruption?: boolean;
}): TransitTrafficFluencyResult {
  const {
    mode,
    distanceKm,
    baseRideMinutes,
    intersectionsCount: rawIntersectionsCount,
    stopsCount,
    trafficSignalsCount = null,
    isOriginTerminus,
    targetTimeStr,
    targetDate,
    isWithinLiveWindow = false,
    observedCorridorDelayMins = null,
    weather = null,
    hasActiveRoadAlert = false,
    hasActiveUrbanDisruption = false,
  } = params;

  const cleanKm = Math.max(0.25, +distanceKm.toFixed(1));
  // Con i semafori reali (OSM) in cache, sostituisce la quota tipica stimata (1,35 per km) con il conteggio effettivo
  const intersectionsCount =
    typeof trafficSignalsCount === "number"
      ? Math.max(
          1,
          rawIntersectionsCount - Math.round(cleanKm * 1.35) + trafficSignalsCount,
        )
      : rawIntersectionsCount;

  // Metro e ferrovie urbane viaggiano su sede propria esclusiva: zero ritardo da traffico stradale
  if (mode === "metro" || mode === "rail") {
    return {
      departureTrafficDelayMinutes: 0,
      rideTrafficDelayMinutes: 0,
      totalTrafficDelayMinutes: 0,
      status: "scorrevole",
      conditionDescription:
        "Circolazione su sede propria (esente dal traffico stradale)",
      isPeakHour: false,
      distanceKm: cleanKm,
    };
  }

  // Fuori dalla finestra ravvicinata (~1 ora dall'orario attuale di oggi) non si applicano stime speculative di traffico
  if (!isWithinLiveWindow) {
    return {
      departureTrafficDelayMinutes: 0,
      rideTrafficDelayMinutes: 0,
      totalTrafficDelayMinutes: 0,
      status: "scorrevole",
      conditionDescription: `Traffico scorrevole lungo i ${cleanKm} km della tratta`,
      isPeakHour: false,
      distanceKm: cleanKm,
    };
  }

  let totalMins = 8 * 60;
  if (targetTimeStr && /^\d{1,2}:\d{2}$/.test(targetTimeStr.trim())) {
    const [hStr, mStr] = targetTimeStr.trim().split(":");
    const h = parseInt(hStr, 10);
    const m = parseInt(mStr, 10);
    if (!isNaN(h) && !isNaN(m)) {
      totalMins = h * 60 + m;
    }
  } else {
    const now = new Date();
    totalMins = now.getHours() * 60 + now.getMinutes();
  }

  const dateObj = targetDate || new Date();
  const dayOfWeek = dateObj.getDay();
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

  const holidayProfile = getItalianHolidayProfile(dateObj, totalMins, cleanKm);

  const intersectionsPerKm = cleanKm > 0 ? intersectionsCount / cleanKm : 2;
  const stopsPerKm = cleanKm > 0 ? stopsCount / cleanKm : 2.5;
  const scheduledHours = Math.max(1, baseRideMinutes) / 60;
  const commercialSpeedKmh = cleanKm / scheduledHours;

  const geometryFriction =
    1 +
    Math.min(
      0.45,
      Math.max(
        0,
        (intersectionsPerKm - 1.3) * 0.09 +
          (stopsPerKm - 2.2) * 0.07 +
          (commercialSpeedKmh > 19 ? 0.1 : 0),
      ),
    );
  const modeFactor = mode === "tram" ? 0.52 : 1.0;
  const weatherFactor = weather?.trafficFrictionMultiplier ?? 1.0;
  const disruptionFactor =
    (hasActiveRoadAlert ? 1.25 : 1.0) * (hasActiveUrbanDisruption ? 1.22 : 1.0);

  let effectiveIntensity = 0;
  let isPeakHour = false;

  if (holidayProfile.isHoliday || isWeekend) {
    const midWeekendDiff = totalMins - 690; // 11:30
    const eveWeekendDiff = totalMins - 1095; // 18:15
    const wkIntensity = Math.max(
      0.24 * Math.exp(-(midWeekendDiff * midWeekendDiff) / (2 * 70 * 70)),
      0.34 * Math.exp(-(eveWeekendDiff * eveWeekendDiff) / (2 * 75 * 75)),
    );
    effectiveIntensity = holidayProfile.isHoliday
      ? wkIntensity * 0.65
      : wkIntensity;
    isPeakHour = false;
  } else {
    const morningDiff = totalMins - 495; // 08:15
    const morningIntensity = Math.exp(
      -(morningDiff * morningDiff) / (2 * 44 * 44),
    );

    const middayDiff = totalMins - 820; // 13:40
    const middayIntensity =
      0.62 * Math.exp(-(middayDiff * middayDiff) / (2 * 38 * 38));

    const eveningDiff = totalMins - 1080; // 18:00
    const eveningIntensity =
      0.92 * Math.exp(-(eveningDiff * eveningDiff) / (2 * 50 * 50));

    const offPeakBaseline =
      totalMins >= 450 && totalMins <= 1200 ? 0.12 : 0.03;

    let dayWeight = 1.0;
    if (dayOfWeek === 1) dayWeight = 0.94;
    else if (dayOfWeek === 5) dayWeight = 0.97;

    effectiveIntensity =
      Math.max(
        offPeakBaseline,
        morningIntensity,
        middayIntensity,
        eveningIntensity,
      ) *
      dayWeight *
      holidayProfile.commuterReductionFactor;

    isPeakHour = effectiveIntensity >= 0.5;
  }

  let liveCorridorCalibration = 1.0;
  let observedExtraBoost = 0;
  if (typeof observedCorridorDelayMins === "number") {
    if (
      observedCorridorDelayMins <= 0 &&
      weatherFactor <= 1.05 &&
      !hasActiveRoadAlert &&
      !hasActiveUrbanDisruption
    ) {
      liveCorridorCalibration = 0.42;
    } else if (observedCorridorDelayMins >= 3) {
      liveCorridorCalibration = 1.18;
      observedExtraBoost = Math.min(
        3,
        Math.floor((observedCorridorDelayMins - 1) * 0.35),
      );
    }
  }

  const combinedFactor =
    geometryFriction *
    modeFactor *
    weatherFactor *
    disruptionFactor *
    liveCorridorCalibration;

  const rawRideDelay =
    (baseRideMinutes * 0.2 + cleanKm * 0.45) *
      combinedFactor *
      effectiveIntensity +
    observedExtraBoost * 0.55 +
    (hasActiveRoadAlert && effectiveIntensity > 0.2 ? 0.7 : 0);

  const rideTrafficDelayMinutes =
    rawRideDelay >= 1.15 ? Math.min(7, Math.round(rawRideDelay)) : 0;

  const upstreamExposure = isOriginTerminus ? 0.34 : 0.82;
  const rawUpstreamDelay =
    (1.4 + Math.min(2.4, cleanKm * 0.3)) *
      combinedFactor *
      upstreamExposure *
      effectiveIntensity +
    observedExtraBoost * 0.45;
  const departureTrafficDelayMinutes =
    rawUpstreamDelay >= 1.2 ? Math.min(6, Math.round(rawUpstreamDelay)) : 0;

  const totalTrafficDelayMinutes =
    departureTrafficDelayMinutes + rideTrafficDelayMinutes;

  const weatherNote = weather?.label ? ` (${weather.label})` : "";
  let status: "scorrevole" | "moderato" | "rallentamenti" | "intenso" =
    "scorrevole";
  let conditionDescription = `Traffico scorrevole lungo i ${cleanKm} km della tratta${weatherNote}`;

  if (totalTrafficDelayMinutes <= 0) {
    status = "scorrevole";
    conditionDescription = `Traffico scorrevole lungo i ${cleanKm} km della tratta${weatherNote}`;
  } else if (totalTrafficDelayMinutes <= 2) {
    status = "moderato";
    conditionDescription = `Traffico moderato lungo i ${cleanKm} km della tratta${weatherNote}`;
  } else if (totalTrafficDelayMinutes <= 4) {
    status = "rallentamenti";
    conditionDescription = `Traffico con rallentamenti lungo i ${cleanKm} km della tratta${weatherNote}`;
  } else {
    status = "intenso";
    conditionDescription = `Traffico intenso lungo i ${cleanKm} km della tratta${weatherNote}`;
  }

  return {
    departureTrafficDelayMinutes,
    rideTrafficDelayMinutes,
    totalTrafficDelayMinutes,
    status,
    conditionDescription,
    isPeakHour,
    distanceKm: cleanKm,
  };
}

/**
 * Stima dinamica dell'affollamento a bordo ("low" | "medium" | "high") combinando:
 * fascia oraria pendolare/universitaria, calendario feriale/festivo, maltempo live (pioggia/temporali/vento freddo),
 * accumulo passeggeri per ritardi/traffico in corso (bus bunching) ed eventuali scioperi TPL attivi.
 */
export function estimateDynamicTransitCrowding(params: {
  mode: "bus" | "tram" | "metro" | "rail";
  targetTimeStr?: string;
  targetDate?: Date;
  isMajorHub?: boolean;
  weather?: LiveUrbanWeather | null;
  liveDelayMinutes?: number;
  trafficDelayMinutes?: number;
  hasActiveTplStrike?: boolean;
}): "low" | "medium" | "high" {
  const {
    mode,
    targetTimeStr,
    targetDate,
    isMajorHub = false,
    weather = null,
    liveDelayMinutes = 0,
    trafficDelayMinutes = 0,
    hasActiveTplStrike = false,
  } = params;

  let totalMins = 12 * 60;
  if (targetTimeStr && /^\d{1,2}:\d{2}$/.test(targetTimeStr.trim())) {
    const [hStr, mStr] = targetTimeStr.trim().split(":");
    const h = parseInt(hStr, 10);
    const m = parseInt(mStr, 10);
    if (!isNaN(h) && !isNaN(m)) {
      totalMins = h * 60 + m;
    }
  }

  const dateObj = targetDate || new Date();
  const dayOfWeek = dateObj.getDay();
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  const holidayProfile = getItalianHolidayProfile(dateObj, totalMins, 3);

  let demandScore = 0.15;
  if (holidayProfile.isHoliday || isWeekend) {
    const wkMid = Math.exp(-((totalMins - 720) * (totalMins - 720)) / (2 * 90 * 90));
    const wkEve = Math.exp(-((totalMins - 1080) * (totalMins - 1080)) / (2 * 85 * 85));
    demandScore = 0.12 + 0.32 * Math.max(wkMid, wkEve);
  } else {
    const wMorning = Math.exp(-((totalMins - 495) * (totalMins - 495)) / (2 * 48 * 48));
    const wMidday =
      0.72 * Math.exp(-((totalMins - 810) * (totalMins - 810)) / (2 * 44 * 44));
    const wEvening =
      0.92 * Math.exp(-((totalMins - 1065) * (totalMins - 1065)) / (2 * 56 * 56));
    const daytimeBase = totalMins >= 450 && totalMins <= 1185 ? 0.26 : 0.1;
    demandScore =
      Math.max(daytimeBase, wMorning, wMidday, wEvening) *
      holidayProfile.commuterReductionFactor;
  }

  if (mode === "metro") demandScore += 0.16;
  if (isMajorHub) demandScore += 0.08;

  if (weather) {
    demandScore += weather.crowdingDelta;
  }

  const effectiveDelay = Math.max(liveDelayMinutes, trafficDelayMinutes);
  if (effectiveDelay >= 6) demandScore += 0.26;
  else if (effectiveDelay >= 3) demandScore += 0.15;

  if (hasActiveTplStrike) {
    demandScore += 0.45;
  }

  if (demandScore >= 0.78) return "high";
  if (demandScore >= 0.44) return "medium";
  return "low";
}

/**
 * Calcola la distanza stradale fissa e il tempo di percorrenza effettivo tramite Apple MapKit:
 * - Tempo base calcolato su MKDirections alle 03:00 di notte e salvato in locale (con km fissi e waypoint intermedi).
 * - Ritardo traffico = max(0, expectedTravelTime_attuale - tempo_base_salvato) sullo stesso identico percorso.
 * - Supporto multi-percorso: modalità 'auto' (sceglie il percorso con expectedTravelTime minore) o 'fixed' (percorso scelto dall'utente).
 */
export async function calculateDrivingEstimate(
  originAddress: string,
  stationName: string,
  targetTimeStr?: string,
  originCoords?: { lat: number; lon: number },
  targetDate?: Date,
  signal?: AbortSignal,
  options?: CalculateDrivingOptions,
): Promise<DrivingEstimate> {
  const origin = originAddress.trim() || "Amelia";
  const station = stationName.trim() || "Orte";
  const direction = options?.direction || "outbound";
  const selectionMode: "auto" | "fixed" =
    options?.routeSelectionMode === "fixed" ? "fixed" : "auto";
  const requestedFixedId = options?.selectedRouteId;

  try {
    if (signal?.aborted) {
      throw new Error("Aborted");
    }
    const hasCivicNumber = /\d/.test(origin);
    const [resolvedOrigin, coordsStation] = await Promise.all([
      hasCivicNumber ||
      !originCoords ||
      typeof originCoords.lat !== "number" ||
      typeof originCoords.lon !== "number"
        ? resolveOriginCoordinates(origin, station)
        : Promise.resolve({
            lat: originCoords.lat,
            lon: originCoords.lon,
            name: origin,
          }),
      resolveStationCoordinates(station),
    ]);
    if (signal?.aborted) {
      throw new Error("Aborted");
    }

    const coordsOrigin =
      resolvedOrigin ||
      (originCoords &&
      typeof originCoords.lat === "number" &&
      typeof originCoords.lon === "number"
        ? { lat: originCoords.lat, lon: originCoords.lon, name: origin }
        : null);

    if (coordsOrigin && coordsStation) {
      const { routes: savedBaseRoutes, source } =
        await getOrDiscoverSavedCarRoutes(
          coordsOrigin.lat,
          coordsOrigin.lon,
          coordsStation.lat,
          coordsStation.lon,
          options?.savedRoutes,
          Boolean(options?.forceRefreshRoutes),
        );

      if (signal?.aborted) {
        throw new Error("Aborted");
      }

      if (savedBaseRoutes.length > 0) {
        const depMs = resolveTargetDepartureMsForMapKit(
          targetDate,
          targetTimeStr,
        );
        const fromLat =
          direction === "return" ? coordsStation.lat : coordsOrigin.lat;
        const fromLon =
          direction === "return" ? coordsStation.lon : coordsOrigin.lon;
        const toLat =
          direction === "return" ? coordsOrigin.lat : coordsStation.lat;
        const toLon =
          direction === "return" ? coordsOrigin.lon : coordsStation.lon;

        const midLat = (coordsOrigin.lat + coordsStation.lat) / 2;
        const midLon = (coordsOrigin.lon + coordsStation.lon) / 2;

        const [trafficMap, routeWeather] = await Promise.all([
          evaluateRoutesTrafficMapKit(
            fromLat,
            fromLon,
            toLat,
            toLon,
            savedBaseRoutes,
            direction,
            depMs,
          ),
          fetchRouteWeatherOverlay(midLat, midLon, targetDate, targetTimeStr),
        ]);

        // Valuta ogni percorso salvato con arrotondamento diretto sul tempo MapKit (1:1 con Apple Maps)
        // evitando il doppio arrotondamento (round(base) + round(delay)) e il blocco artificiale >= baseSec.
        const isLiveMapKit = depMs === null;
        const isAppleMapKit = source === "apple_mapkit";
        const preliminaryEvaluated: EvaluatedCarRouteOption[] =
          savedBaseRoutes.map((r) => {
            const baseSec =
              direction === "return" &&
              typeof r.returnBaseTravelTimeSeconds === "number" &&
              r.returnBaseTravelTimeSeconds > 0
                ? r.returnBaseTravelTimeSeconds
                : r.baseTravelTimeSeconds;
            const rawBaseMins = Math.max(1, Math.round(baseSec / 60));

            const routeDistanceMeters =
              direction === "return" &&
              typeof r.returnDistanceMeters === "number" &&
              r.returnDistanceMeters > 0
                ? r.returnDistanceMeters
                : r.distanceMeters;
            const liveItem = trafficMap.get(r.id);
            const rawCurrentSec = liveItem
              ? liveItem.expectedTravelTimeSeconds
              : baseSec;
            const weatherExtraSec = computeWeatherExtraSeconds({
              baseSec,
              isLiveMapKit,
              weather: routeWeather,
              isAppleMapKit,
            });
            const pessimisticUpperExtraSec = computePessimisticMarginSeconds({
              baseSec,
              rawCurrentSec,
              distanceMeters: routeDistanceMeters,
              isLiveMapKit,
              targetDate,
              targetTimeStr,
            });
            const cappedUpperExtraSec = Math.min(
              Math.round(baseSec * 0.5),
              weatherExtraSec + pessimisticUpperExtraSec,
            );
            const baseWithWeatherSec = Math.max(60, rawCurrentSec + weatherExtraSec);
            const pessimisticUpperSec = Math.max(
              baseWithWeatherSec,
              rawCurrentSec + cappedUpperExtraSec,
            );
            // Stile Google Maps "Arriva entro":
            // - LIVE (-30/+30 min): singolo valore preciso dai sensori MapKit live
            // - NON-LIVE (futuro / altri giorni): il meteo si somma direttamente alla base attesa
            //   (quindi con traffico 0 e sola pioggia mostra un solo valore: base + meteo), mentre
            //   il range [min, max] appare solo quando c'è reale variabilità/incertezza di traffico (>= 2 min).
            const minDurationMinutes = Math.max(
              1,
              Math.round(baseWithWeatherSec / 60),
            );
            const maxDurationMinutes = isLiveMapKit
              ? minDurationMinutes
              : Math.max(minDurationMinutes, Math.round(pessimisticUpperSec / 60));
            const effectiveSec = isLiveMapKit
              ? baseWithWeatherSec
              : pessimisticUpperSec;
            const currentDurationMinutes = isLiveMapKit
              ? minDurationMinutes
              : maxDurationMinutes;
            const baseMins = rawBaseMins;
            const weatherDelayMinutes = isLiveMapKit
              ? 0
              : Math.max(0, Math.round(weatherExtraSec / 60));
            const trafficDelayMinutes = Math.max(
              0,
              currentDurationMinutes - baseMins - weatherDelayMinutes,
            );
            const currentTravelTimeSeconds = effectiveSec;
            const fluencyStatus = classifyCarDelayFluency(trafficDelayMinutes);

            const outBaseMins = Math.max(
              1,
              Math.round(r.baseTravelTimeSeconds / 60),
            );
            const retBaseMins =
              typeof r.returnBaseTravelTimeSeconds === "number" &&
              r.returnBaseTravelTimeSeconds > 0
                ? Math.max(1, Math.round(r.returnBaseTravelTimeSeconds / 60))
                : r.returnBaseDurationMinutes || outBaseMins;

            return {
              ...r,
              baseDurationMinutes: baseMins,
              returnBaseDurationMinutes: retBaseMins,
              currentTravelTimeSeconds,
              currentDurationMinutes,
              minDurationMinutes,
              maxDurationMinutes,
              isLiveTraffic: isLiveMapKit,
              trafficDelayMinutes,
              weatherDelayMinutes: weatherDelayMinutes > 0 ? weatherDelayMinutes : undefined,
              weatherLabel:
                weatherDelayMinutes > 0 ? routeWeather?.label || undefined : undefined,
              fluencyStatus,
              isRecommendedFastest: false,
              usedWaypointsFallback: liveItem?.usedWaypointsFallback,
            };
          });

        // Individua il percorso più conveniente in questo momento confrontando expectedTravelTime
        let fastestRoute = preliminaryEvaluated[0];
        for (let i = 1; i < preliminaryEvaluated.length; i++) {
          const cand = preliminaryEvaluated[i];
          if (
            cand.currentTravelTimeSeconds <
              fastestRoute.currentTravelTimeSeconds - 15 ||
            (Math.abs(
              cand.currentTravelTimeSeconds -
                fastestRoute.currentTravelTimeSeconds,
            ) <= 15 &&
              cand.distanceMeters < fastestRoute.distanceMeters)
          ) {
            fastestRoute = cand;
          }
        }

        const evaluatedRoutes = preliminaryEvaluated.map((er) => ({
          ...er,
          isRecommendedFastest: er.id === fastestRoute.id,
        }));

        const fixedMatch =
          selectionMode === "fixed" && requestedFixedId
            ? evaluatedRoutes.find((er) => er.id === requestedFixedId)
            : undefined;
        const effectiveMode: "auto" | "fixed" =
          selectionMode === "fixed" ? "fixed" : "auto";
        const chosen = fixedMatch || fastestRoute;

        let altRouteComparisonHint: string | undefined = undefined;
        if (evaluatedRoutes.length > 1) {
          const others = evaluatedRoutes
            .filter((er) => er.id !== chosen.id)
            .sort(
              (a, b) =>
                a.currentTravelTimeSeconds - b.currentTravelTimeSeconds,
            );
          const bestAlt = others[0];
          const formatRouteRange = (er: EvaluatedCarRouteOption) =>
            !er.isLiveTraffic &&
            typeof er.minDurationMinutes === "number" &&
            typeof er.maxDurationMinutes === "number" &&
            er.maxDurationMinutes - er.minDurationMinutes >= 2
              ? `${er.minDurationMinutes}–${er.maxDurationMinutes} min`
              : `~${er.currentDurationMinutes} min`;
          if (bestAlt) {
            if (effectiveMode === "auto") {
              const savedMins =
                bestAlt.currentDurationMinutes - chosen.currentDurationMinutes;
              if (savedMins >= 1) {
                altRouteComparisonHint = `${savedMins} min più veloce di ${bestAlt.name} (${formatRouteRange(bestAlt)})`;
              } else {
                altRouteComparisonHint = `Alternativa: ${bestAlt.name} (${formatRouteRange(bestAlt)} • ${bestAlt.distanceKm} km)`;
              }
            } else if (fastestRoute.id !== chosen.id) {
              const fasterByMins =
                chosen.currentDurationMinutes -
                fastestRoute.currentDurationMinutes;
              if (fasterByMins >= 1) {
                altRouteComparisonHint = `${fastestRoute.name} richiede ${fasterByMins} min in meno adesso (${formatRouteRange(fastestRoute)})`;
              }
            }
          }
        }

        const trafficCondition = buildTrafficConditionLabel(
          chosen.fluencyStatus,
          chosen.trafficDelayMinutes,
          chosen.name,
          effectiveMode,
          evaluatedRoutes.length,
          routeWeather?.label || undefined,
        );

        const startLabel =
          direction === "return" ? coordsStation.name : origin;
        const destLabel =
          direction === "return" ? origin : coordsStation.name;
        const delayTag =
          chosen.trafficDelayMinutes > 0
            ? ` • +${chosen.trafficDelayMinutes}m traffico`
            : "";
        const chosenDurationLabel =
          !isLiveMapKit &&
          typeof chosen.minDurationMinutes === "number" &&
          typeof chosen.maxDurationMinutes === "number" &&
          chosen.maxDurationMinutes - chosen.minDurationMinutes >= 2
            ? `${chosen.minDurationMinutes}–${chosen.maxDurationMinutes} min`
            : `~${chosen.currentDurationMinutes} min`;
        const routeSummary = `${startLabel} ➔ ${destLabel} (${chosen.distanceKm} km via ${chosen.name} • ${chosenDurationLabel}${delayTag})`;

        return {
          durationMinutes: chosen.currentDurationMinutes,
          minDurationMinutes: chosen.minDurationMinutes,
          maxDurationMinutes: chosen.maxDurationMinutes,
          isLiveTraffic: isLiveMapKit,
          baseDurationMinutes: chosen.baseDurationMinutes,
          returnBaseDurationMinutes:
            chosen.returnBaseDurationMinutes || chosen.baseDurationMinutes,
          trafficDelayMinutes: chosen.trafficDelayMinutes,
          weatherDelayMinutes: chosen.weatherDelayMinutes,
          weatherLabel: chosen.weatherLabel,
          distanceKm: chosen.distanceKm, // SEMPRE fisso per il percorso considerato
          isCalculated: true,
          routeSummary,
          trafficCondition,
          isPeakHour: chosen.trafficDelayMinutes >= 5,
          mainRoads: chosen.name,
          fluencyStatus: chosen.fluencyStatus,
          trafficSource: source,
          activeRouteId: chosen.id,
          activeRouteName: chosen.name,
          activeRouteRoadsDetail: chosen.roadsDetail,
          routeSelectionMode: effectiveMode,
          availableRoutes: evaluatedRoutes,
          savedBaseRoutes,
          altRouteComparisonHint,
          originCoords: { lat: coordsOrigin.lat, lon: coordsOrigin.lon },
          stationCoords: { lat: coordsStation.lat, lon: coordsStation.lon },
        };
      }

      // Fallback solo in assenza totale di connessione internet e cache vuota
      const directKm = haversineDistanceKm(
        coordsOrigin.lat,
        coordsOrigin.lon,
        coordsStation.lat,
        coordsStation.lon,
      );
      const roadKm = +(directKm * 1.32).toFixed(1);
      const baseMins = Math.max(2, Math.round(((roadKm / 48) * 3600) / 60));

      return {
        durationMinutes: baseMins,
        baseDurationMinutes: baseMins,
        trafficDelayMinutes: 0,
        distanceKm: roadKm,
        isCalculated: true,
        routeSummary: `${origin} ➔ ${coordsStation.name} (${roadKm} km • ~${baseMins} min)`,
        trafficCondition: "Strada libera",
        isPeakHour: false,
        fluencyStatus: "scorrevole",
        trafficSource: "fallback",
        routeSelectionMode: selectionMode,
      };
    }
  } catch {}

  const fallbackKm = 15.0;
  const fallbackMins = 19;
  return {
    durationMinutes: fallbackMins,
    baseDurationMinutes: fallbackMins,
    trafficDelayMinutes: 0,
    distanceKm: fallbackKm,
    isCalculated: false,
    routeSummary: `${origin} ➔ ${station} (${fallbackKm} km • ~${fallbackMins} min)`,
    trafficCondition: "Strada libera",
    isPeakHour: false,
    fluencyStatus: "scorrevole",
    trafficSource: "fallback",
  };
}

export interface PlaceSuggestion {
  id: string;
  title: string;
  subtitle: string;
  label: string;
  lat: number;
  lon: number;
}

async function nominatimSearch(
  q: string,
  signal?: AbortSignal,
): Promise<any[]> {
  try {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
      q,
    )}&format=jsonv2&addressdetails=1&limit=6&countrycodes=it&accept-language=it&dedupe=1`;
    const res = await fetch(url, {
      signal,
      headers: { "User-Agent": "StudICI-Mobile/1.8 (Sapienza; iOS)" },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data.filter((d: any) => d?.lat && d?.lon) : [];
  } catch {
    return [];
  }
}

async function photonSearch(
  q: string,
  signal?: AbortSignal,
): Promise<PlaceSuggestion[]> {
  try {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(
      q,
    )}&lat=42.45&lon=12.45&limit=8`;
    const res = await fetch(url, { signal });
    if (!res.ok) return [];
    const json = await res.json();
    const features = Array.isArray(json?.features) ? json.features : [];
    const results: PlaceSuggestion[] = [];
    for (const f of features) {
      const p = f?.properties || {};
      if (p.countrycode && p.countrycode !== "IT") continue;
      const coords = f?.geometry?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) continue;
      const [lon, lat] = coords;
      const road = p.street || (p.osm_key === "highway" ? p.name : "") || "";
      const houseNum = p.housenumber || "";
      const locality = p.city || p.locality || p.town || p.village || "";
      const province = p.county || "";
      const region = p.state || "";
      const title = road
        ? `${road}${houseNum ? " " + houseNum : ""}`
        : p.name || locality;
      if (!title) continue;
      const subtitleParts = [locality, province, region].filter(
        (part, idx, arr) => part && part !== title && arr.indexOf(part) === idx,
      );
      results.push({
        id: `photon_${p.osm_id || Math.random()}`,
        title,
        subtitle: subtitleParts.join(" · "),
        label: [title, locality]
          .filter((part, idx, arr) => part && arr.indexOf(part) === idx)
          .join(", "),
        lat: Number(lat),
        lon: Number(lon),
      });
    }
    return results;
  } catch {
    return [];
  }
}

/**
 * Ricerca luoghi/indirizzi in stile Mappe (autocompletamento) combinando Photon Komoot e Nominatim OSM.
 */
export async function searchPlaces(
  query: string,
  signal?: AbortSignal,
): Promise<PlaceSuggestion[]> {
  const q = query.trim();
  if (q.length < 3) return [];

  const cacheKey = normalizeKey(q);
  const cached = placeSearchCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < PLACE_SEARCH_CACHE_TTL_MS) {
    placeSearchCache.delete(cacheKey);
    placeSearchCache.set(cacheKey, cached);
    return cached.results;
  }

  const numberMatch = q.match(/(?:^|[\s,])(\d{1,4}\s?[a-zA-Z]?)(?=$|[\s,])/);
  const houseNumber = numberMatch ? numberMatch[1].replace(/\s+/g, "") : "";
  const numericOnly = houseNumber.replace(/[a-zA-Z]+$/, "");
  const numericQuery =
    numberMatch && numericOnly && numericOnly !== houseNumber
      ? q.replace(numberMatch[1], numericOnly)
      : "";
  const baseQuery = numberMatch
    ? q
        .replace(numberMatch[0], " ")
        .replace(/\s*,\s*,/g, ",")
        .replace(/\s+/g, " ")
        .replace(/^,|,$/g, "")
        .trim()
    : q;

  const [rawNominatim, photonResults] = await Promise.all([
    nominatimSearch(q, signal),
    photonSearch(numericQuery || q, signal),
  ]);

  let raw = rawNominatim;
  let approximate = false;

  const hasExactNumber = raw.some((d) => d?.address?.house_number);
  if (houseNumber && !hasExactNumber) {
    // Se il civico aveva una lettera (es. 135c), cerca prima il civico numerico (135 -> trova 135a/135b)
    if (numericQuery) {
      const byNumeric = await nominatimSearch(numericQuery, signal);
      if (byNumeric.some((d) => d?.address?.house_number)) {
        raw = byNumeric;
        approximate = true;
      }
    }
    if (!raw.some((d) => d?.address?.house_number) && baseQuery.length >= 3) {
      const byStreet = await nominatimSearch(baseQuery, signal);
      if (byStreet.length > 0) {
        raw = byStreet;
        approximate = true;
      }
    }
  }

  const seen = new Set<string>();
  const results: PlaceSuggestion[] = [];

  for (const d of raw) {
    const a = d.address || {};
    const road = a.road || a.pedestrian || a.footway || a.path || "";
    const locality =
      a.city || a.town || a.village || a.municipality || a.hamlet || "";
    const province = a.county || a.state_district || "";
    const region = a.state || "";

    let title: string;
    if (approximate && road) {
      title = `${road} ${houseNumber}`;
    } else if (road) {
      title = `${road}${a.house_number ? " " + a.house_number : ""}`;
    } else {
      title = d.name || locality || String(d.display_name).split(",")[0];
    }
    if (d.name && d.name !== road && !approximate && d.category !== "highway") {
      title = d.name;
    }

    const key = `${title}|${locality}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const subtitleParts = [locality, province, region].filter(
      (p, i, arr) => p && p !== title && arr.indexOf(p) === i,
    );
    if (approximate) subtitleParts.unshift("Via esatta");

    results.push({
      id: String(d.place_id),
      title,
      subtitle: subtitleParts.join(" · "),
      label: [title, locality]
        .filter((p, i, arr) => p && arr.indexOf(p) === i)
        .join(", "),
      lat: parseFloat(d.lat),
      lon: parseFloat(d.lon),
    });
    if (results.length >= 6) break;
  }

  for (const pr of photonResults) {
    if (results.length >= 6) break;
    const titleWithNum =
      houseNumber && !/\d/.test(pr.title)
        ? `${pr.title} ${houseNumber}`
        : pr.title;
    const localityPart = pr.subtitle.split(" · ")[0] || "";
    const key = `${titleWithNum}|${localityPart}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({
      ...pr,
      title: titleWithNum,
      label: [titleWithNum, localityPart].filter(Boolean).join(", "),
    });
  }

  // Se la query contiene un numero civico (es. "Via Roma 135C, Amelia"), raffina le coordinate
  // del primo risultato con il geocoder nativo (Apple Maps CLGeocoder su iOS) così il pin cade sul civico esatto
  if (houseNumber && results.length > 0 && !signal?.aborted) {
    const exactNative = await queryNativeSystemGeocode(results[0].label, 2200);
    if (exactNative && !signal?.aborted) {
      results[0] = {
        ...results[0],
        lat: exactNative.lat,
        lon: exactNative.lon,
      };
    }
  }

  if (!signal?.aborted) {
    if (placeSearchCache.has(cacheKey)) {
      placeSearchCache.delete(cacheKey);
    }
    placeSearchCache.set(cacheKey, { ts: Date.now(), results });
    while (placeSearchCache.size > MAX_PLACE_SEARCH_CACHE_ENTRIES) {
      const oldestKey = placeSearchCache.keys().next().value;
      if (oldestKey === undefined) break;
      placeSearchCache.delete(oldestKey);
    }
  }

  return results;
}

export interface StationPlatformNode {
  ref: string;
  lat: number;
  lon: number;
}

export interface StationParkingWalkEstimate {
  minutes: number;
  distanceMeters: number;
  source: "osm_parking" | "none";
  updatedAt: number;
  platformRef?: string;
  /** Fattore di saturazione parcheggio applicato (0 = vuoto/vicino, 1 = saturo/in fondo) */
  occupancyRatio?: number;
}

export interface ParkingOccupancyContext {
  /** Minuti dalla mezzanotte della partenza treno di andata (ora in cui l'auto viene parcheggiata) */
  outboundTrainDepMins?: number;
  /** True nei giorni feriali (Lun-Ven), false sabato/domenica */
  isWeekday?: boolean;
}

interface CachedStationGeometry {
  platforms: StationPlatformNode[];
  hasUnderpassOrSteps: boolean;
  nearestParking: { lat: number; lon: number; name?: string } | null;
  /** Punto più vicino ai binari del parcheggio stazione (parcheggio libero) */
  nearParkingPoint?: { lat: number; lon: number } | null;
  /** Punto più lontano / fondo del complesso parcheggi stazione (parcheggio saturo nelle ore di punta) */
  farParkingPoint?: { lat: number; lon: number } | null;
  walkByPlatform: Record<
    string,
    {
      minSeconds: number;
      maxSeconds: number;
      minMeters: number;
      maxMeters: number;
      needsPassage: boolean;
    }
  >;
  defaultMinSeconds: number;
  defaultMaxSeconds: number;
  defaultMinMeters: number;
  defaultMaxMeters: number;
  updatedAt: number;
}

const STATION_PARKING_WALK_CACHE_KEY = "@studici_station_parking_walk_v4";
const STATION_PARKING_WALK_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 giorni
const stationGeometryCache = new Map<string, CachedStationGeometry>();
const stationGeometryInFlight = new Map<
  string,
  Promise<CachedStationGeometry | null>
>();
const stationPlatformRouteInFlight = new Map<
  string,
  Promise<{
    minSeconds: number;
    maxSeconds: number;
    minMeters: number;
    maxMeters: number;
    needsPassage: boolean;
  }>
>();
const OUTBOUND_PARKING_ANCHOR_STORAGE_KEY = "@studici_outbound_parking_anchors_v1";

export interface OutboundParkingAnchorRecord {
  outboundTrainDepMins: number;
  walkMinutes?: number;
  stationKey?: string;
}

/** Mappa per data ISO (YYYY-MM-DD) dell'ancora di parcheggio dell'andata (orario treno + minuti a piedi calcolati), così il ritorno dello stesso giorno usa lo stesso posto auto */
const outboundParkingAnchorByDate = new Map<string, OutboundParkingAnchorRecord>();
let stationParkingWalkLoaded = false;

function persistOutboundParkingAnchors(): void {
  try {
    const entries = Array.from(outboundParkingAnchorByDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14);
    const obj: Record<string, OutboundParkingAnchorRecord> = {};
    for (const [k, v] of entries) {
      obj[k] = v;
    }
    void AsyncStorage.setItem(
      OUTBOUND_PARKING_ANCHOR_STORAGE_KEY,
      JSON.stringify(obj),
    );
  } catch {}
}

export function recordOutboundParkingAnchor(
  dateIso: string,
  outboundTrainDepMins: number,
  walkMinutes?: number,
  stationName?: string,
): void {
  if (!dateIso || !Number.isFinite(outboundTrainDepMins) || outboundTrainDepMins < 0) {
    return;
  }
  const prev = outboundParkingAnchorByDate.get(dateIso);
  const stationKey = stationName ? normalizeStationParkingKey(stationName) : prev?.stationKey;
  const resolvedWalk =
    typeof walkMinutes === "number" && Number.isFinite(walkMinutes) && walkMinutes >= 0
      ? Math.round(walkMinutes)
      : prev?.walkMinutes;
  outboundParkingAnchorByDate.set(dateIso, {
    outboundTrainDepMins,
    walkMinutes: resolvedWalk,
    stationKey,
  });
  persistOutboundParkingAnchors();
}

export function getOutboundParkingAnchor(dateIso: string): number | undefined {
  return dateIso ? outboundParkingAnchorByDate.get(dateIso)?.outboundTrainDepMins : undefined;
}

export function getOutboundParkingAnchorRecord(
  dateIso: string,
): OutboundParkingAnchorRecord | undefined {
  return dateIso ? outboundParkingAnchorByDate.get(dateIso) : undefined;
}

function smoothRamp(t: number, start: number, end: number): number {
  if (t <= start) return 0;
  if (t >= end) return 1;
  const x = (t - start) / (end - start);
  return x * x * (3 - 2 * x);
}

/**
 * Modello deterministico stock-and-flow di occupazione dei parcheggi di stazione pendolari [0.0 .. 1.0]
 * basato sull'orario di partenza del treno di ANDATA (momento in cui l'auto viene parcheggiata).
 *
 * Incrocia accumulo ingressi e ondate di svuotamento/rientro di 3 coorti reali:
 * - Coorte A (55% — lavoratori/pendolari full-time): parcheggiano 06:00–08:15, liberano 16:30–19:30
 * - Coorte B (30% — studenti mattutini / turni 7–13): parcheggiano 06:45–08:45, liberano 13:00–15:30
 * - Coorte C (15% — utenti tarda mattina/pomeriggio): parcheggiano 09:00–14:00, liberano 16:00–19:30
 *
 * Risultato:
 * - Weekend/festivi: 0.15 (parcheggio libero)
 * - Feriali < 06:00: ~0.12
 * - Feriali 06:00–08:15: riempimento rapido (0.12 -> 0.92)
 * - Feriali 08:15–13:00: plateau di saturazione piena (0.92 -> 1.00) perché i pendolari del mattino
 *   non hanno ancora smontato e tengono occupati i posti fino al rientro delle 13:00+
 * - Feriali 13:00–15:30: primo svuotamento parziale (1.00 -> ~0.68) al rientro della fascia 7–13
 * - Feriali 15:30–19:30: svuotamento progressivo fino al rientro serale (0.68 -> 0.12)
 */
export function computeParkingOccupancyRatio(
  ctx?: ParkingOccupancyContext,
): number {
  if (!ctx || typeof ctx.outboundTrainDepMins !== "number" || ctx.outboundTrainDepMins < 0) {
    return 0.45;
  }
  if (ctx.isWeekday === false) {
    return 0.15;
  }
  const t = ctx.outboundTrainDepMins;
  // Coorte A: pendolari full-time (entrano 06:00-08:15 [360..495], escono 16:30-19:30 [990..1170])
  const cohortA = 0.55 * (smoothRamp(t, 360, 495) - smoothRamp(t, 990, 1170));
  // Coorte B: studenti mattina / turni 7-13 (entrano 06:45-08:45 [405..525], escono 13:00-15:30 [780..930])
  const cohortB = 0.30 * (smoothRamp(t, 405, 525) - smoothRamp(t, 780, 930));
  // Coorte C: arrivi tarda mattina / pomeriggio (entrano 09:00-14:00 [540..840], escono 16:00-19:30 [960..1170])
  const cohortC = 0.15 * (smoothRamp(t, 540, 840) - smoothRamp(t, 960, 1170));

  const baseline = 0.12;
  const activeStock = Math.max(0, cohortA + cohortB + cohortC);
  return Math.max(0.12, Math.min(1.0, baseline + activeStock * 0.92));
}

function interpolateParkingWalk(
  minSeconds: number,
  maxSeconds: number,
  minMeters: number,
  maxMeters: number,
  needsPassage: boolean,
  occupancyRatio: number,
): { minutes: number; distanceMeters: number } {
  const ratio = Math.max(0, Math.min(1, occupancyRatio));
  const effMeters = Math.round(minMeters + ratio * Math.max(0, maxMeters - minMeters));
  const effBaseSec = minSeconds + ratio * Math.max(0, maxSeconds - minSeconds);
  const passageExtraSec = needsPassage && effMeters >= 20 ? 35 : 0;
  const totalSec = effBaseSec + passageExtraSec;
  const minutes =
    effMeters < 20
      ? 0
      : Math.max(1, Math.min(12, Math.round(totalSec / 60)));
  return { minutes, distanceMeters: effMeters };
}

function normalizeStationParkingKey(stationName: string): string {
  return (stationName || "")
    .toLowerCase()
    .replace(/\bstazione\b/g, "")
    .replace(/\bdi\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function normalizePlatformToken(platform?: string): string {
  return (platform || "")
    .toUpperCase()
    .replace(/\bBIN(ARIO)?\.?\b/g, "")
    .replace(/\s+/g, "")
    .trim();
}

function matchPlatformNode(
  platforms: StationPlatformNode[],
  platformNumber?: string,
): StationPlatformNode | null {
  const target = normalizePlatformToken(platformNumber);
  if (!target || platforms.length === 0) return null;

  for (const p of platforms) {
    const tokens = (p.ref || "")
      .toUpperCase()
      .split(/[;,/\s]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (tokens.includes(target)) {
      return p;
    }
  }
  // Fallback numerico (es. "3" su "3T" o "3 Nord")
  const digits = target.replace(/\D/g, "");
  if (digits) {
    for (const p of platforms) {
      const tokens = (p.ref || "")
        .toUpperCase()
        .split(/[;,/\s]+/)
        .map((t) => t.replace(/\D/g, ""))
        .filter(Boolean);
      if (tokens.includes(digits)) {
        return p;
      }
    }
  }
  return null;
}

async function ensureStationParkingWalkCacheLoaded(): Promise<void> {
  if (stationParkingWalkLoaded) return;
  stationParkingWalkLoaded = true;
  try {
    const [raw, rawAnchors] = await Promise.all([
      AsyncStorage.getItem(STATION_PARKING_WALK_CACHE_KEY),
      AsyncStorage.getItem(OUTBOUND_PARKING_ANCHOR_STORAGE_KEY),
    ]);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, CachedStationGeometry>;
      const now = Date.now();
      for (const [k, v] of Object.entries(parsed || {})) {
        if (
          v &&
          typeof v.updatedAt === "number" &&
          now - v.updatedAt < STATION_PARKING_WALK_TTL_MS
        ) {
          stationGeometryCache.set(k, v);
        }
      }
    }
    if (rawAnchors) {
      const parsedAnchors = JSON.parse(rawAnchors) as Record<
        string,
        OutboundParkingAnchorRecord
      >;
      for (const [dateIso, rec] of Object.entries(parsedAnchors || {})) {
        if (
          rec &&
          typeof rec.outboundTrainDepMins === "number" &&
          Number.isFinite(rec.outboundTrainDepMins) &&
          !outboundParkingAnchorByDate.has(dateIso)
        ) {
          outboundParkingAnchorByDate.set(dateIso, rec);
        }
      }
    }
  } catch {}
}

async function persistStationParkingWalkCache(): Promise<void> {
  try {
    const obj: Record<string, CachedStationGeometry> = {};
    for (const [k, v] of Array.from(stationGeometryCache.entries()).slice(-25)) {
      obj[k] = v;
    }
    await AsyncStorage.setItem(
      STATION_PARKING_WALK_CACHE_KEY,
      JSON.stringify(obj),
    );
  } catch {}
}

async function computeRawFootRoute(
  from: { lat: number; lon: number },
  to: { lat: number; lon: number },
  needsUnderpassOrSteps: boolean,
): Promise<{ seconds: number; distanceMeters: number }> {
  const straightMeters =
    haversineDistanceKm(from.lat, from.lon, to.lat, to.lon) * 1000;
  let walkMeters = Math.round(
    straightMeters * (needsUnderpassOrSteps ? 1.38 : 1.25),
  );
  let walkSeconds = Math.round((walkMeters / 75) * 60);

  if (straightMeters >= 15) {
    try {
      const ctrl = new AbortController();
      const tId = setTimeout(() => ctrl.abort(), 3000);
      try {
        const osrmUrl = `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${from.lon},${from.lat};${to.lon},${to.lat}?overview=false`;
        const res = await fetch(osrmUrl, {
          signal: ctrl.signal,
          headers: { "User-Agent": "StudICI-App/3.0 (Sapienza Commuter)" },
        });
        if (res.ok) {
          const data = await res.json();
          const route = data?.routes?.[0];
          if (
            route &&
            typeof route.distance === "number" &&
            typeof route.duration === "number" &&
            route.distance >= 0 &&
            route.distance <= 1400
          ) {
            walkMeters = Math.round(route.distance);
            walkSeconds = Math.round(route.duration);
          }
        }
      } finally {
        clearTimeout(tId);
      }
    } catch {}
  }

  return { seconds: walkSeconds, distanceMeters: walkMeters };
}

/**
 * Lettura sincrona dalla cache in memoria del tempo reale a piedi (binario <-> parcheggio)
 * per la stazione, il binario e la fascia oraria di occupazione parcheggio indicati.
 */
export function getCachedStationParkingWalkMinutesSync(
  stationName: string,
  platformNumber?: string,
  occupancyContext?: ParkingOccupancyContext,
): number {
  const key = normalizeStationParkingKey(stationName);
  if (!key) return 0;
  const cached = stationGeometryCache.get(key);
  if (
    cached &&
    Date.now() - cached.updatedAt < STATION_PARKING_WALK_TTL_MS
  ) {
    const ratio = computeParkingOccupancyRatio(occupancyContext);
    const platKey = normalizePlatformToken(platformNumber);
    if (platKey && cached.walkByPlatform?.[platKey]) {
      const pw = cached.walkByPlatform[platKey];
      return interpolateParkingWalk(
        pw.minSeconds,
        pw.maxSeconds,
        pw.minMeters,
        pw.maxMeters,
        pw.needsPassage,
        ratio,
      ).minutes;
    }
    return interpolateParkingWalk(
      cached.defaultMinSeconds,
      cached.defaultMaxSeconds,
      cached.defaultMinMeters,
      cached.defaultMaxMeters,
      cached.hasUnderpassOrSteps,
      ratio,
    ).minutes;
  }
  return 0;
}

/**
 * Scarica i dati OSM della stazione usando l'endpoint core `api.openstreetmap.org/api/0.6/map.json`
 * (~1-2s, nessuna coda Overpass). Se un grande nodo urbano eccede il limite nodi (HTTP 400),
 * riprova automaticamente con una bbox più stretta prima dell'eventuale fallback Overpass.
 */
async function fetchStationOsmElements(
  stCoords: { lat: number; lon: number },
): Promise<{
  ok: boolean;
  platforms: StationPlatformNode[];
  parkingPoints: { lat: number; lon: number; name?: string }[];
  hasUnderpassOrSteps: boolean;
}> {
  const empty = {
    ok: false,
    platforms: [] as StationPlatformNode[],
    parkingPoints: [] as { lat: number; lon: number; name?: string }[],
    hasUnderpassOrSteps: false,
  };

  // 1) Core OSM API v0.6 map.json (veloce ~1-2s): prova prima raggio ~320m, poi ~190m se troppo denso
  const bboxRadii: [number, number][] = [
    [0.0026, 0.0034],
    [0.0016, 0.0022],
  ];

  for (const [dLat, dLon] of bboxRadii) {
    const s = (stCoords.lat - dLat).toFixed(5);
    const w = (stCoords.lon - dLon).toFixed(5);
    const n = (stCoords.lat + dLat).toFixed(5);
    const e = (stCoords.lon + dLon).toFixed(5);
    const ctrl = new AbortController();
    const tId = setTimeout(() => ctrl.abort(), 8500);
    try {
      const res = await fetch(
        `https://api.openstreetmap.org/api/0.6/map.json?bbox=${w},${s},${e},${n}`,
        {
          signal: ctrl.signal,
          headers: { "User-Agent": "StudICI-App/3.0 (Sapienza Commuter)" },
        },
      );
      if (res.status === 400) {
        // Bbox troppo densa (es. centro metropolitano): prova il raggio più stretto
        continue;
      }
      if (!res.ok) break;
      const data = await res.json();
      const elements: any[] = Array.isArray(data?.elements) ? data.elements : [];

      const nodeCoords = new Map<number, { lat: number; lon: number }>();
      for (const el of elements) {
        if (
          el.type === "node" &&
          typeof el.id === "number" &&
          typeof el.lat === "number" &&
          typeof el.lon === "number"
        ) {
          nodeCoords.set(el.id, { lat: el.lat, lon: el.lon });
        }
      }

      const getElementCenter = (el: any): { lat: number; lon: number } | null => {
        if (typeof el.lat === "number" && typeof el.lon === "number") {
          return { lat: el.lat, lon: el.lon };
        }
        if (Array.isArray(el.nodes) && el.nodes.length > 0) {
          let sumLat = 0;
          let sumLon = 0;
          let count = 0;
          for (const nid of el.nodes) {
            const pt = nodeCoords.get(nid);
            if (pt) {
              sumLat += pt.lat;
              sumLon += pt.lon;
              count++;
            }
          }
          if (count > 0) {
            return { lat: sumLat / count, lon: sumLon / count };
          }
        }
        return null;
      };

      const platforms: StationPlatformNode[] = [];
      const parkingPoints: { lat: number; lon: number; name?: string }[] = [];
      let hasUnderpassOrSteps = false;

      for (const el of elements) {
        const tags = el.tags;
        if (!tags) continue;

        if (tags.railway === "platform" && el.type === "way") {
          const center = getElementCenter(el);
          if (center) {
            platforms.push({
              ref: String(tags.ref || tags.name || "").trim(),
              lat: center.lat,
              lon: center.lon,
            });
          }
        } else if (
          tags.amenity === "parking" &&
          tags.access !== "private" &&
          tags.access !== "no"
        ) {
          const center = getElementCenter(el);
          if (center) {
            parkingPoints.push({
              lat: center.lat,
              lon: center.lon,
              name: tags.name,
            });
          }
        } else if (
          tags.highway === "steps" ||
          (tags.tunnel === "yes" &&
            (tags.highway === "footway" ||
              tags.highway === "pedestrian" ||
              tags.highway === "steps"))
        ) {
          const center = getElementCenter(el);
          if (center) {
            const distFromSt =
              haversineDistanceKm(
                stCoords.lat,
                stCoords.lon,
                center.lat,
                center.lon,
              ) * 1000;
            if (distFromSt <= 180) {
              hasUnderpassOrSteps = true;
            }
          }
        }
      }

      return { ok: true, platforms, parkingPoints, hasUnderpassOrSteps };
    } catch {
      break;
    } finally {
      clearTimeout(tId);
    }
  }

  // 2) Fallback secondario: Overpass API
  try {
    const dLat = 0.0032;
    const dLon = 0.0042;
    const s = (stCoords.lat - dLat).toFixed(5);
    const w = (stCoords.lon - dLon).toFixed(5);
    const n = (stCoords.lat + dLat).toFixed(5);
    const e = (stCoords.lon + dLon).toFixed(5);
    const overpassQuery = `[out:json][timeout:10];(way["railway"="platform"](${s},${w},${n},${e});way["highway"="steps"](${s},${w},${n},${e});node["amenity"="parking"]["access"!="private"](${s},${w},${n},${e});way["amenity"="parking"]["access"!="private"](${s},${w},${n},${e}););out center 40;`;
    const ctrl = new AbortController();
    const tId = setTimeout(() => ctrl.abort(), 10000);
    try {
      const res = await fetch(
        `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(overpassQuery)}`,
        {
          signal: ctrl.signal,
          headers: { "User-Agent": "StudICI-App/3.0 (Sapienza Commuter)" },
        },
      );
      if (!res.ok) return empty;
      const data = await res.json();
      const elements: any[] = Array.isArray(data?.elements) ? data.elements : [];
      const platforms: StationPlatformNode[] = [];
      const parkingPoints: { lat: number; lon: number; name?: string }[] = [];
      let hasUnderpassOrSteps = false;

      for (const el of elements) {
        const pLat =
          typeof el.lat === "number"
            ? el.lat
            : typeof el.center?.lat === "number"
              ? el.center.lat
              : NaN;
        const pLon =
          typeof el.lon === "number"
            ? el.lon
            : typeof el.center?.lon === "number"
              ? el.center.lon
              : NaN;
        if (!Number.isFinite(pLat) || !Number.isFinite(pLon)) continue;

        if (el.tags?.railway === "platform") {
          platforms.push({
            ref: String(el.tags?.ref || el.tags?.name || "").trim(),
            lat: pLat,
            lon: pLon,
          });
        } else if (el.tags?.amenity === "parking") {
          parkingPoints.push({
            lat: pLat,
            lon: pLon,
            name: el.tags?.name,
          });
        } else if (el.tags?.highway === "steps") {
          const distFromSt =
            haversineDistanceKm(stCoords.lat, stCoords.lon, pLat, pLon) * 1000;
          if (distFromSt <= 180) hasUnderpassOrSteps = true;
        }
      }
      return { ok: true, platforms, parkingPoints, hasUnderpassOrSteps };
    } finally {
      clearTimeout(tId);
    }
  } catch {
    return empty;
  }
}

/**
 * Carica e salva (30 giorni) la geometria reale OSM della stazione:
 * binari con `ref`, presenza sottopassaggi/scale e parcheggio pubblico più vicino.
 */
async function fetchAndCacheStationGeometry(
  key: string,
  _stationName: string,
  stCoords: { lat: number; lon: number },
): Promise<CachedStationGeometry | null> {
  const inFlight = stationGeometryInFlight.get(key);
  if (inFlight) return inFlight;

  const task = (async (): Promise<CachedStationGeometry | null> => {
    try {
      const osm = await fetchStationOsmElements(stCoords);
      if (!osm.ok) return null;

      const { platforms, parkingPoints, hasUnderpassOrSteps } = osm;

      // Baricentro dei binari (se presenti) per misurare il parcheggio più vicino ai binari
      const avgPlatform =
        platforms.length > 0
          ? {
              lat:
                platforms.reduce((sum, p) => sum + p.lat, 0) / platforms.length,
              lon:
                platforms.reduce((sum, p) => sum + p.lon, 0) / platforms.length,
            }
          : stCoords;

      let nearestParking: { lat: number; lon: number; name?: string } | null =
        null;
      let farthestParking: { lat: number; lon: number; name?: string } | null =
        null;
      let minParkDist = Infinity;
      let maxParkDist = -1;
      for (const pk of parkingPoints) {
        const d =
          haversineDistanceKm(avgPlatform.lat, avgPlatform.lon, pk.lat, pk.lon) *
          1000;
        if (d < minParkDist) {
          minParkDist = d;
          nearestParking = pk;
        }
        // Parcheggio secondario / fondo area parcheggi entro 380m dai binari (es. parcheggi overflow pendolari)
        if (d <= 380 && d > maxParkDist) {
          maxParkDist = d;
          farthestParking = pk;
        }
      }

      if (!nearestParking) {
        const emptyGeo: CachedStationGeometry = {
          platforms,
          hasUnderpassOrSteps,
          nearestParking: null,
          nearParkingPoint: null,
          farParkingPoint: null,
          walkByPlatform: {},
          defaultMinSeconds: 0,
          defaultMaxSeconds: 0,
          defaultMinMeters: 0,
          defaultMaxMeters: 0,
          updatedAt: Date.now(),
        };
        stationGeometryCache.set(key, emptyGeo);
        void persistStationParkingWalkCache();
        return emptyGeo;
      }

      const needsPassageDefault = hasUnderpassOrSteps || platforms.length >= 2;
      const hasDistinctFarLot =
        Boolean(farthestParking) &&
        farthestParking !== nearestParking &&
        maxParkDist - minParkDist >= 45;

      const [nearRoute, farRouteRaw] = await Promise.all([
        computeRawFootRoute(avgPlatform, nearestParking, needsPassageDefault),
        hasDistinctFarLot && farthestParking
          ? computeRawFootRoute(avgPlatform, farthestParking, needsPassageDefault)
          : Promise.resolve(null),
      ]);

      // Se esiste un solo parcheggio vicino, il "fondo" dello spazio parcheggi aggiunge una profondità
      // realistica proporzionale al percorso base (da ~30s fino a max ~95s, es. ~70-120m di fila auto)
      const defaultMinSeconds = nearRoute.seconds;
      const defaultMinMeters = nearRoute.distanceMeters;
      const defaultMaxSeconds =
        farRouteRaw && farRouteRaw.seconds > nearRoute.seconds + 15
          ? Math.min(nearRoute.seconds + 240, farRouteRaw.seconds)
          : nearRoute.distanceMeters < 20
            ? nearRoute.seconds
            : nearRoute.seconds + Math.min(95, Math.max(35, Math.round(nearRoute.seconds * 0.55)));
      const defaultMaxMeters =
        farRouteRaw && farRouteRaw.distanceMeters > nearRoute.distanceMeters + 20
          ? Math.min(nearRoute.distanceMeters + 320, farRouteRaw.distanceMeters)
          : nearRoute.distanceMeters < 20
            ? nearRoute.distanceMeters
            : nearRoute.distanceMeters + Math.min(120, Math.max(45, Math.round(nearRoute.distanceMeters * 0.55)));

      const geo: CachedStationGeometry = {
        platforms,
        hasUnderpassOrSteps: needsPassageDefault,
        nearestParking,
        nearParkingPoint: { lat: nearestParking.lat, lon: nearestParking.lon },
        farParkingPoint:
          hasDistinctFarLot && farthestParking
            ? { lat: farthestParking.lat, lon: farthestParking.lon }
            : null,
        walkByPlatform: {},
        defaultMinSeconds,
        defaultMaxSeconds,
        defaultMinMeters,
        defaultMaxMeters,
        updatedAt: Date.now(),
      };
      stationGeometryCache.set(key, geo);
      void persistStationParkingWalkCache();
      return geo;
    } catch {
      return null;
    } finally {
      stationGeometryInFlight.delete(key);
    }
  })();

  stationGeometryInFlight.set(key, task);
  return task;
}

/**
 * Calcola dinamicamente il tempo reale di percorrenza a piedi tra il binario specifico
 * (se noto, es. Binario 3) o il baricentro binari della stazione e il parcheggio pubblico,
 * modulando la distanza tra ingresso parcheggio (libero) e fondo/overflow parcheggi (ore di punta)
 * in base alla curva di saturazione pendolari dell'orario di andata della giornata.
 */
export async function resolveStationParkingWalkMinutes(
  stationName: string,
  platformNumber?: string,
  providedStationCoords?: { lat: number; lon: number },
  occupancyContext?: ParkingOccupancyContext,
): Promise<StationParkingWalkEstimate> {
  const key = normalizeStationParkingKey(stationName);
  const occupancyRatio = computeParkingOccupancyRatio(occupancyContext);
  if (!key) {
    return {
      minutes: 0,
      distanceMeters: 0,
      source: "none",
      updatedAt: Date.now(),
      occupancyRatio,
    };
  }

  await ensureStationParkingWalkCacheLoaded();

  let geo = stationGeometryCache.get(key) || null;
  if (geo && Date.now() - geo.updatedAt >= STATION_PARKING_WALK_TTL_MS) {
    geo = null;
  }

  if (!geo) {
    const stCoords =
      providedStationCoords || (await resolveStationCoordinates(stationName));
    if (!stCoords) {
      return {
        minutes: 0,
        distanceMeters: 0,
        source: "none",
        updatedAt: Date.now(),
        occupancyRatio,
      };
    }

    // Avvia il recupero geometria OSM (map.json ~1.5s, fallback Overpass) e attendi fino a 5.5s
    // così già al primo caricamento il percorso reale binario -> parcheggio è pronto
    const geoPromise = fetchAndCacheStationGeometry(key, stationName, stCoords);
    geo = await Promise.race([
      geoPromise,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 5500)),
    ]);

    if (!geo) {
      try {
        const pRes = await queryPhotonGeocode(
          `parcheggio stazione ${stationName}`,
          2000,
        );
        if (pRes) {
          const straightM =
            haversineDistanceKm(stCoords.lat, stCoords.lon, pRes.lat, pRes.lon) *
            1000;
          if (straightM <= 450) {
            const quickRaw = await computeRawFootRoute(
              stCoords,
              { lat: pRes.lat, lon: pRes.lon },
              true,
            );
            const quick = interpolateParkingWalk(
              quickRaw.seconds,
              quickRaw.seconds + Math.min(90, Math.round(quickRaw.seconds * 0.5)),
              quickRaw.distanceMeters,
              quickRaw.distanceMeters + Math.min(110, Math.round(quickRaw.distanceMeters * 0.5)),
              true,
              occupancyRatio,
            );
            return {
              minutes: quick.minutes,
              distanceMeters: quick.distanceMeters,
              source: quick.minutes > 0 ? "osm_parking" : "none",
              updatedAt: Date.now(),
              occupancyRatio,
            };
          }
        }
      } catch {}
      return {
        minutes: 0,
        distanceMeters: 0,
        source: "none",
        updatedAt: Date.now(),
        occupancyRatio,
      };
    }
  }

  if (!geo.nearestParking) {
    return {
      minutes: 0,
      distanceMeters: 0,
      source: "none",
      updatedAt: geo.updatedAt,
      occupancyRatio,
    };
  }

  // Se conosciamo il binario esatto del treno (es. "3"), calcola/leggi il percorso reale DA QUEL BINARIO!
  const platKey = normalizePlatformToken(platformNumber);
  if (platKey) {
    if (geo.walkByPlatform?.[platKey]) {
      const cachedPlat = geo.walkByPlatform[platKey];
      const interp = interpolateParkingWalk(
        cachedPlat.minSeconds,
        cachedPlat.maxSeconds,
        cachedPlat.minMeters,
        cachedPlat.maxMeters,
        cachedPlat.needsPassage,
        occupancyRatio,
      );
      return {
        minutes: interp.minutes,
        distanceMeters: interp.distanceMeters,
        source: interp.minutes > 0 ? "osm_parking" : "none",
        updatedAt: geo.updatedAt,
        platformRef: platKey,
        occupancyRatio,
      };
    }

    const matchedPlatform = matchPlatformNode(geo.platforms, platKey);
    if (matchedPlatform) {
      const routeKey = `${key}__${platKey}`;
      let routeTask = stationPlatformRouteInFlight.get(routeKey);
      if (!routeTask) {
        const isNotFirstTrack = platKey !== "1" && platKey !== "1TR";
        const needsPassage = geo.hasUnderpassOrSteps || isNotFirstTrack;
        routeTask = (async () => {
          const [nearR, farR] = await Promise.all([
            computeRawFootRoute(matchedPlatform, geo.nearestParking!, needsPassage),
            geo.farParkingPoint
              ? computeRawFootRoute(matchedPlatform, geo.farParkingPoint, needsPassage)
              : Promise.resolve(null),
          ]);
          const minSeconds = nearR.seconds;
          const minMeters = nearR.distanceMeters;
          const maxSeconds =
            farR && farR.seconds > nearR.seconds + 15
              ? Math.min(nearR.seconds + 240, farR.seconds)
              : nearR.distanceMeters < 20
                ? nearR.seconds
                : nearR.seconds + Math.min(95, Math.max(35, Math.round(nearR.seconds * 0.55)));
          const maxMeters =
            farR && farR.distanceMeters > nearR.distanceMeters + 20
              ? Math.min(nearR.distanceMeters + 320, farR.distanceMeters)
              : nearR.distanceMeters < 20
                ? nearR.distanceMeters
                : nearR.distanceMeters + Math.min(120, Math.max(45, Math.round(nearR.distanceMeters * 0.55)));
          return { minSeconds, maxSeconds, minMeters, maxMeters, needsPassage };
        })().finally(() => {
          stationPlatformRouteInFlight.delete(routeKey);
        });
        stationPlatformRouteInFlight.set(routeKey, routeTask);
      }
      const platWalk = await routeTask;
      geo.walkByPlatform = {
        ...(geo.walkByPlatform || {}),
        [platKey]: platWalk,
      };
      void persistStationParkingWalkCache();
      const interp = interpolateParkingWalk(
        platWalk.minSeconds,
        platWalk.maxSeconds,
        platWalk.minMeters,
        platWalk.maxMeters,
        platWalk.needsPassage,
        occupancyRatio,
      );
      return {
        minutes: interp.minutes,
        distanceMeters: interp.distanceMeters,
        source: interp.minutes > 0 ? "osm_parking" : "none",
        updatedAt: geo.updatedAt,
        platformRef: platKey,
        occupancyRatio,
      };
    }
  }

  const defaultInterp = interpolateParkingWalk(
    geo.defaultMinSeconds,
    geo.defaultMaxSeconds,
    geo.defaultMinMeters,
    geo.defaultMaxMeters,
    geo.hasUnderpassOrSteps,
    occupancyRatio,
  );
  return {
    minutes: defaultInterp.minutes,
    distanceMeters: defaultInterp.distanceMeters,
    source: defaultInterp.minutes > 0 ? "osm_parking" : "none",
    updatedAt: geo.updatedAt,
    occupancyRatio,
  };
}

export interface ResolvedStationPlatformCoords {
  lat: number;
  lon: number;
  hasUnderpassOrSteps: boolean;
  matchedPlatform: boolean;
}

/**
 * Restituisce dinamicamente le coordinate reali OSM del binario di salita/discesa
 * (o il baricentro dei binari ferroviari della stazione se il numero binario non è noto)
 * e la presenza di sottopassaggi/scale, riutilizzando la cache geometrica 30 giorni.
 */
export async function resolveStationPlatformCoords(
  stationName: string,
  platformNumber?: string,
  providedStationCoords?: { lat: number; lon: number },
): Promise<ResolvedStationPlatformCoords | null> {
  const key = normalizeStationParkingKey(stationName);
  if (!key) return null;

  await ensureStationParkingWalkCacheLoaded();

  let geo = stationGeometryCache.get(key) || null;
  if (geo && Date.now() - geo.updatedAt >= STATION_PARKING_WALK_TTL_MS) {
    geo = null;
  }

  if (!geo) {
    const stCoords =
      providedStationCoords || (await resolveStationCoordinates(stationName));
    if (!stCoords) return null;

    const geoPromise = fetchAndCacheStationGeometry(key, stationName, stCoords);
    geo = await Promise.race([
      geoPromise,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
    ]);
  }

  if (!geo || geo.platforms.length === 0) {
    return null;
  }

  const matched = matchPlatformNode(geo.platforms, platformNumber);
  if (matched) {
    return {
      lat: matched.lat,
      lon: matched.lon,
      hasUnderpassOrSteps:
        geo.hasUnderpassOrSteps ||
        (normalizePlatformToken(platformNumber) !== "1" &&
          geo.platforms.length >= 2),
      matchedPlatform: true,
    };
  }

  const avgLat =
    geo.platforms.reduce((sum, p) => sum + p.lat, 0) / geo.platforms.length;
  const avgLon =
    geo.platforms.reduce((sum, p) => sum + p.lon, 0) / geo.platforms.length;

  return {
    lat: avgLat,
    lon: avgLon,
    hasUnderpassOrSteps: geo.hasUnderpassOrSteps || geo.platforms.length >= 2,
    matchedPlatform: false,
  };
}
