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
  DrivingTrafficETAResult,
  StudICIAlarms,
} from "../../modules/studici-alarms/src";
import { getCachedTrafficSignalsForRoute } from "./trafficSignals";
import * as Location from "expo-location";
import { Platform } from "react-native";
import { resolveStationGeoCoordinates } from "./trenitaliaApi";

export interface DrivingEstimate {
  durationMinutes: number;
  baseDurationMinutes: number;
  trafficDelayMinutes: number;
  distanceKm: number;
  isCalculated: boolean;
  routeSummary: string;
  trafficCondition?: string;
  isPeakHour?: boolean;
  mainRoads?: string;
  fluencyStatus?: "scorrevole" | "moderato" | "rallentamenti" | "intenso";
  trafficSource?: "apple_mapkit_live" | "apple_mapkit_forecast" | "model";
  weatherLabel?: string;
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

const DRIVING_STORAGE_KEY = "studici_driving_route_cache_v1";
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

export interface RouteDrivingWeather {
  condition:
    | "sereno"
    | "pioggia_debole"
    | "pioggia_forte"
    | "temporale"
    | "nebbia"
    | "neve_ghiaccio"
    | "vento_forte";
  precipitationMm: number;
  windSpeedKmh: number;
  visibilityMeters: number | null;
  baseSpeedMultiplier: number;
  congestionMultiplier: number;
  label: string;
  isForecast: boolean;
}

const routeDrivingWeatherCache = new Map<
  string,
  { timestamp: number; data: RouteDrivingWeather }
>();
const routeDrivingWeatherInFlight = new Map<
  string,
  Promise<RouteDrivingWeather | null>
>();
const ROUTE_WEATHER_LIVE_TTL_MS = 15 * 60 * 1000;
const ROUTE_WEATHER_FORECAST_TTL_MS = 60 * 60 * 1000;

function classifyDrivingWeather(
  code: number,
  precipMm: number,
  windSpeedKmh: number,
  visibilityMeters: number | null,
  isForecast: boolean,
): RouteDrivingWeather {
  const suffix = isForecast ? "prevista" : "in corso";
  const suffixM = isForecast ? "previsto" : "in corso";

  // Neve, pioggia congelantesi o grandine (WMO 56-57, 66-67, 71-77, 85-86)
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
      precipitationMm: precipMm,
      windSpeedKmh,
      visibilityMeters,
      baseSpeedMultiplier: 1.32,
      congestionMultiplier: 1.35,
      label: isForecast ? "neve o ghiaccio previsti" : "neve o ghiaccio",
      isForecast,
    };
  }

  // Temporale (WMO 95-99)
  if (code >= 95 && code <= 99) {
    return {
      condition: "temporale",
      precipitationMm: precipMm,
      windSpeedKmh,
      visibilityMeters,
      baseSpeedMultiplier: 1.26,
      congestionMultiplier: 1.35,
      label: `temporale ${suffixM}`,
      isForecast,
    };
  }

  // Pioggia intensa / rovesci forti
  if (
    precipMm >= 4.0 ||
    code === 65 ||
    code === 81 ||
    code === 82 ||
    code === 63
  ) {
    return {
      condition: "pioggia_forte",
      precipitationMm: precipMm,
      windSpeedKmh,
      visibilityMeters,
      baseSpeedMultiplier: 1.18,
      congestionMultiplier: 1.28,
      label: `pioggia intensa ${suffix}`,
      isForecast,
    };
  }

  // Nebbia fitta / visibilità ridotta (WMO 45, 48 o < 900m)
  if (
    code === 45 ||
    code === 48 ||
    (visibilityMeters !== null && visibilityMeters > 0 && visibilityMeters < 900)
  ) {
    return {
      condition: "nebbia",
      precipitationMm: precipMm,
      windSpeedKmh,
      visibilityMeters,
      baseSpeedMultiplier: 1.15,
      congestionMultiplier: 1.18,
      label: isForecast ? "nebbia prevista" : "nebbia / scarsa visibilità",
      isForecast,
    };
  }

  // Pioggia leggera / pioviggine
  if (
    precipMm >= 0.2 ||
    (code >= 51 && code <= 62) ||
    code === 80
  ) {
    return {
      condition: "pioggia_debole",
      precipitationMm: precipMm,
      windSpeedKmh,
      visibilityMeters,
      baseSpeedMultiplier: 1.1,
      congestionMultiplier: 1.2,
      label: `pioggia ${suffix}`,
      isForecast,
    };
  }

  // Vento forte (>= 50 km/h)
  if (windSpeedKmh >= 50) {
    return {
      condition: "vento_forte",
      precipitationMm: 0,
      windSpeedKmh,
      visibilityMeters,
      baseSpeedMultiplier: 1.06,
      congestionMultiplier: 1.05,
      label: isForecast ? "vento forte previsto" : "vento forte",
      isForecast,
    };
  }

  return {
    condition: "sereno",
    precipitationMm: 0,
    windSpeedKmh,
    visibilityMeters,
    baseSpeedMultiplier: 1.0,
    congestionMultiplier: 1.0,
    label: "",
    isForecast,
  };
}

function buildTargetDepartureDate(
  targetDate?: Date,
  targetTimeStr?: string,
): Date | null {
  if (!targetDate && !targetTimeStr) return null;
  const base = targetDate ? new Date(targetDate.getTime()) : new Date();
  if (targetTimeStr && targetTimeStr.includes(":")) {
    const [h, m] = targetTimeStr.split(":").map(Number);
    if (!Number.isNaN(h) && !Number.isNaN(m)) {
      base.setHours(h, m, 0, 0);
    }
  }
  return base;
}

function formatLocalYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Rileva il meteo stradale reale (live) o previsionale orario (Open-Meteo, 0 API key)
 * per l'esatta ora di partenza della tratta in auto.
 */
export async function fetchRouteDrivingWeather(
  lat: number,
  lon: number,
  targetDate?: Date,
  targetTimeStr?: string,
): Promise<RouteDrivingWeather | null> {
  const now = new Date();
  const depDate = buildTargetDepartureDate(targetDate, targetTimeStr) || now;
  const diffMs = depDate.getTime() - now.getTime();
  // Usa il meteo live se la partenza è entro ±45 minuti da adesso
  const useLive = Math.abs(diffMs) <= 45 * 60 * 1000;
  // Open-Meteo forecast copre fino a 14 giorni avanti; se fuori range non chiamare
  if (!useLive && (diffMs < -45 * 60 * 1000 || diffMs > 13 * 24 * 60 * 60 * 1000)) {
    return null;
  }

  const dateKey = useLive
    ? "live"
    : `${formatLocalYMD(depDate)}_${String(depDate.getHours()).padStart(2, "0")}`;
  const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}|${dateKey}`;
  const ttl = useLive ? ROUTE_WEATHER_LIVE_TTL_MS : ROUTE_WEATHER_FORECAST_TTL_MS;

  const cached = routeDrivingWeatherCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < ttl) {
    return cached.data;
  }
  const inflight = routeDrivingWeatherInFlight.get(cacheKey);
  if (inflight) return inflight;

  const p = (async (): Promise<RouteDrivingWeather | null> => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000);
    try {
      if (useLive) {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&current=precipitation,rain,showers,weather_code,wind_speed_10m,visibility&timezone=auto`;
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timeoutId);
        if (!res.ok) return null;
        const json = await res.json();
        const cur = json?.current;
        if (!cur) return null;
        const precip = Math.max(
          Number(cur.precipitation ?? 0),
          Number(cur.rain ?? 0),
          Number(cur.showers ?? 0),
        );
        const code = Number(cur.weather_code ?? 0);
        const wind = Number(cur.wind_speed_10m ?? 0);
        const vis =
          typeof cur.visibility === "number" ? Number(cur.visibility) : null;
        const result = classifyDrivingWeather(code, precip, wind, vis, false);
        routeDrivingWeatherCache.set(cacheKey, {
          timestamp: Date.now(),
          data: result,
        });
        return result;
      }

      const ymd = formatLocalYMD(depDate);
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&hourly=precipitation,weather_code,wind_speed_10m,visibility&start_date=${ymd}&end_date=${ymd}&timezone=auto`;
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);
      if (!res.ok) return null;
      const json = await res.json();
      const hourly = json?.hourly;
      if (!hourly || !Array.isArray(hourly.time) || hourly.time.length === 0) {
        return null;
      }
      const targetHour = Math.max(
        0,
        Math.min(hourly.time.length - 1, depDate.getHours()),
      );
      const precip = Number(hourly.precipitation?.[targetHour] ?? 0);
      const code = Number(hourly.weather_code?.[targetHour] ?? 0);
      const wind = Number(hourly.wind_speed_10m?.[targetHour] ?? 0);
      const rawVis = hourly.visibility?.[targetHour];
      const vis = typeof rawVis === "number" ? rawVis : null;
      const result = classifyDrivingWeather(code, precip, wind, vis, true);
      routeDrivingWeatherCache.set(cacheKey, {
        timestamp: Date.now(),
        data: result,
      });
      return result;
    } catch {
      clearTimeout(timeoutId);
      return null;
    } finally {
      routeDrivingWeatherInFlight.delete(cacheKey);
    }
  })();

  routeDrivingWeatherInFlight.set(cacheKey, p);
  return p;
}

const mapKitEtaCache = new Map<
  string,
  { timestamp: number; data: DrivingTrafficETAResult }
>();
const mapKitEtaInFlight = new Map<
  string,
  Promise<DrivingTrafficETAResult | null>
>();
const MAPKIT_LIVE_TTL_MS = 5 * 60 * 1000; // 5 minuti per traffico live
const MAPKIT_FORECAST_TTL_MS = 60 * 60 * 1000; // 60 minuti per traffico previsionale

/**
 * Interroga nativamente Apple MapKit (MKDirections.calculateETA) su iOS
 * per ottenere il tempo reale con traffico live (incidenti, deviazioni, code)
 * o il profilo traffico storico di Apple Maps per i giorni futuri.
 * Zero API key e zero quote condivise lato server.
 */
async function fetchAppleMapKitTrafficETA(
  originLat: number,
  originLon: number,
  destLat: number,
  destLon: number,
  targetDate?: Date,
  targetTimeStr?: string,
): Promise<DrivingTrafficETAResult | null> {
  if (Platform.OS !== "ios" || !StudICIAlarms?.getDrivingTrafficETA) {
    return null;
  }

  const nowMs = Date.now();
  const depDate = buildTargetDepartureDate(targetDate, targetTimeStr);
  const depMs = depDate ? depDate.getTime() : null;
  // Passa departureDateMs solo se la partenza è > 3 min nel futuro; altrimenti traffico LIVE ora
  const isFutureDeparture = Boolean(depMs && depMs > nowMs + 180_000);
  // Bucket a 15 min per future departure così la cache riutilizza richieste molto vicine
  const timeBucket =
    isFutureDeparture && depMs
      ? `f:${Math.round(depMs / (15 * 60 * 1000))}`
      : "live";
  const cacheKey = `${originLat.toFixed(4)},${originLon.toFixed(4)}->${destLat.toFixed(4)},${destLon.toFixed(4)}|${timeBucket}`;
  const ttl = isFutureDeparture ? MAPKIT_FORECAST_TTL_MS : MAPKIT_LIVE_TTL_MS;

  const cached = mapKitEtaCache.get(cacheKey);
  if (cached && nowMs - cached.timestamp < ttl) {
    return cached.data;
  }
  const inflight = mapKitEtaInFlight.get(cacheKey);
  if (inflight) return inflight;

  const p = (async (): Promise<DrivingTrafficETAResult | null> => {
    try {
      const res = await StudICIAlarms.getDrivingTrafficETA!(
        originLat,
        originLon,
        destLat,
        destLon,
        isFutureDeparture ? depMs : null,
      );
      if (
        res &&
        typeof res.expectedTravelTimeSeconds === "number" &&
        res.expectedTravelTimeSeconds > 0
      ) {
        mapKitEtaCache.set(cacheKey, { timestamp: Date.now(), data: res });
        return res;
      }
      return null;
    } catch {
      return null;
    } finally {
      mapKitEtaInFlight.delete(cacheKey);
    }
  })();

  mapKitEtaInFlight.set(cacheKey, p);
  return p;
}

/**
 * Analizzatore delle condizioni di scorrevolezza e traffico:
 * Combina (quando disponibile su iOS) il traffico reale Apple MapKit,
 * il meteo reale/orario Open-Meteo, fasce orarie, festività italiane ed esodi,
 * senza tetti artificiali sui minuti di coda.
 */
export function analyzeRouteFluency(options: {
  distanceKm: number;
  durationSec: number;
  steps?: any[];
  mainRoadSummary?: string;
  intersectionsCount?: number;
  /** Semafori reali lungo il percorso (OSM), se già in cache: aggiungono attesa al tempo base */
  trafficSignalsCount?: number | null;
  targetTimeStr?: string;
  targetDate?: Date;
  stationName?: string;
  originName?: string;
  weather?: RouteDrivingWeather | null;
  appleMapKitEta?: DrivingTrafficETAResult | null;
}): RouteFluencyResult & {
  trafficSource: "apple_mapkit_live" | "apple_mapkit_forecast" | "model";
  weatherLabel?: string;
} {
  const {
    distanceKm,
    durationSec,
    steps,
    mainRoadSummary,
    intersectionsCount,
    trafficSignalsCount,
    targetTimeStr,
    targetDate,
    stationName,
    originName,
    weather = null,
    appleMapKitEta = null,
  } = options;

  let totalMins = 0;
  if (targetTimeStr && targetTimeStr.includes(":")) {
    const [th, tm] = targetTimeStr.split(":").map(Number);
    totalMins = th * 60 + tm;
  } else {
    const now = new Date();
    totalMins = now.getHours() * 60 + now.getMinutes();
  }

  // Tempistica base reale a strada libera (allineata a Google Maps / Mappe Apple con Math.ceil)
  const baseMinutes = Math.max(2, Math.ceil(durationSec / 60));
  const speedKmh = Math.round(distanceKm / (baseMinutes / 60));

  let totalIntersections = intersectionsCount || 0;
  const roadNames = new Set<string>();

  if (steps && Array.isArray(steps) && steps.length > 0) {
    totalIntersections = 0;
    for (const s of steps) {
      totalIntersections += s.intersections?.length || 1;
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

  const intersectionsPerKm =
    distanceKm > 0 ? totalIntersections / distanceKm : 1;
  const mainRoadsList = Array.from(roadNames).slice(0, 2);
  const resolvedMainRoads =
    mainRoadsList.length > 0 ? mainRoadsList.join(" e ") : mainRoadSummary;
  const mainRoadsText = resolvedMainRoads ? ` via ${resolvedMainRoads}` : "";

  const dateObj = targetDate || new Date();
  const dayOfWeek = dateObj.getDay(); // 0 = Domenica, 6 = Sabato
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

  // Analisi vacanze, ponti ed esodi festivi
  const holidayProfile = getItalianHolidayProfile(
    dateObj,
    totalMins,
    distanceKm,
  );

  // Calcolo intensità oraria (usato sia per i semafori sia per il modello fallback)
  let signalIntensity = 0;
  let isPeakHour = false;
  if (!holidayProfile.isHoliday && !isWeekend) {
    // Picco mattutino pendolari 07:15–09:00 centrato alle 07:55 (475 min)
    const morningDiff = totalMins - 475;
    const morningIntensity = Math.exp(
      -(morningDiff * morningDiff) / (2 * 38 * 38),
    );
    // Fascia uscita scuole / pranzo centrata alle 13:30 (810 min)
    const middayDiff = totalMins - 810;
    const middayIntensity =
      0.48 * Math.exp(-(middayDiff * middayDiff) / (2 * 30 * 30));
    // Picco serale rientro pendolare 16:45–19:15 centrato alle 17:50 (1070 min)
    const eveningDiff = totalMins - 1070;
    const eveningIntensity = Math.exp(
      -(eveningDiff * eveningDiff) / (2 * 48 * 48),
    );

    // Lunedì ha carico pieno; venerdì pomeriggio/sera più intenso per rientri weekend
    let dayWeight = 1.0;
    if (dayOfWeek === 5) {
      dayWeight = totalMins >= 930 ? 1.12 : 0.95;
    }

    signalIntensity =
      Math.max(morningIntensity, middayIntensity, eveningIntensity) *
      dayWeight *
      holidayProfile.commuterReductionFactor;
    isPeakHour = signalIntensity > 0.45;
  }

  // Attesa ai semafori reali lungo il percorso (~15-25 s l'uno in punta, ridotta fuori punta).
  // Fa parte del tempo base (non del traffico): non altera lo stato scorrevole/moderato/intenso.
  let signalMinutes = 0;
  if (typeof trafficSignalsCount === "number" && trafficSignalsCount > 0) {
    const peakness = Math.min(1, signalIntensity / 0.45);
    const perSignalSec = (15 + 10 * peakness) * (0.6 + 0.4 * peakness);
    signalMinutes = Math.min(
      Math.round((trafficSignalsCount * perSignalSec) / 60),
      Math.floor(baseMinutes * 0.35),
    );
  }
  const adjustedBaseMinutes = baseMinutes + signalMinutes;

  const weatherTag = weather?.label ? ` • ${weather.label}` : "";
  const classifyTrafficStatus = (
    delayMins: number,
  ): "scorrevole" | "moderato" | "rallentamenti" | "intenso" => {
    const ratio = adjustedBaseMinutes > 0 ? delayMins / adjustedBaseMinutes : 0;
    if (delayMins <= 1) return "scorrevole";
    if (delayMins <= 4 && ratio < 0.18) return "moderato";
    if (delayMins <= 8 && ratio < 0.32) return "rallentamenti";
    return "intenso";
  };

  let delayMinutes = 0;
  let status: "scorrevole" | "moderato" | "rallentamenti" | "intenso" =
    "scorrevole";
  let conditionDescription = "Viabilità attuale: traffico scorrevole";
  let trafficSource: "apple_mapkit_live" | "apple_mapkit_forecast" | "model" =
    "model";

  // ── 1. PRIORITÀ: Apple MapKit nativo su iOS (traffico LIVE con incidenti/deviazioni o storico Apple Maps) ──
  if (appleMapKitEta && appleMapKitEta.expectedTravelTimeSeconds > 0) {
    trafficSource = appleMapKitEta.isLive
      ? "apple_mapkit_live"
      : "apple_mapkit_forecast";
    const mapKitRawMinutes = Math.max(
      2,
      Math.ceil(appleMapKitEta.expectedTravelTimeSeconds / 60),
    );
    // Su giorni futuri MapKit usa solo profili storici e non conosce la pioggia/nebbia prevista:
    // sommiamo un margine meteo realistico se Open-Meteo prevede maltempo a quell'ora.
    const forecastWeatherExtra =
      !appleMapKitEta.isLive && weather && weather.baseSpeedMultiplier > 1.0
        ? Math.round(
            adjustedBaseMinutes * (weather.baseSpeedMultiplier - 1.0) * 0.75,
          )
        : 0;
    const effectiveTotalMinutes = mapKitRawMinutes + forecastWeatherExtra;
    delayMinutes = Math.max(0, effectiveTotalMinutes - adjustedBaseMinutes);
    status = classifyTrafficStatus(delayMinutes);
    if (delayMinutes >= 5) isPeakHour = true;

    const livePrefix = appleMapKitEta.isLive
      ? "Traffico live"
      : "Viabilità prevista";
    if (status === "scorrevole") {
      conditionDescription = `${livePrefix}: scorrevole${weatherTag}`;
    } else if (status === "moderato") {
      conditionDescription = `${livePrefix}: moderato (+${delayMinutes} min${weatherTag})`;
    } else if (status === "rallentamenti") {
      conditionDescription = `${livePrefix}: rallentamenti (+${delayMinutes} min${weatherTag})`;
    } else {
      conditionDescription = `${livePrefix}: intenso (+${delayMinutes} min${weatherTag})`;
    }
  } else {
    // ── 2. FALLBACK POTENZIATO: Modello dinamico + Meteo Open-Meteo + curve realistiche (nessun tetto a 6 min) ──
    const month = dateObj.getMonth() + 1;
    const isWinterSeason = month <= 3 || month >= 10;
    const isDarkHour = isWinterSeason
      ? totalMins < 420 || totalMins >= 1020 // < 07:00 o >= 17:00
      : totalMins < 345 || totalMins >= 1230; // < 05:45 o >= 20:30
    const hasAdverseWeather = Boolean(
      weather && weather.baseSpeedMultiplier > 1.0,
    );
    const darkWeatherBoost = isDarkHour && hasAdverseWeather ? 0.08 : 0;

    const weatherBaseDelay = hasAdverseWeather
      ? Math.max(
          1,
          Math.round(
            baseMinutes *
              (weather!.baseSpeedMultiplier - 1.0 + darkWeatherBoost),
          ),
        )
      : 0;

    if (holidayProfile.isHoliday || isWeekend) {
      delayMinutes = holidayProfile.extraDelayMinutes + weatherBaseDelay;
      status = classifyTrafficStatus(delayMinutes);
      if (delayMinutes > 1) {
        conditionDescription = holidayProfile.description
          ? `Viabilità: ${holidayProfile.description} (+${delayMinutes} min${weatherTag})`
          : `Viabilità: rallentamenti (+${delayMinutes} min${weatherTag})`;
        isPeakHour = delayMinutes >= 4;
      } else {
        conditionDescription = holidayProfile.isHoliday
          ? `Viabilità: ${holidayProfile.description}${weatherTag}`
          : `Viabilità: traffico scorrevole${weatherTag}`;
        isPeakHour = false;
      }
    } else {
      const speedFactor = speedKmh > 75 ? 0.85 : 1.0;
      const urbanDensityFactor = intersectionsPerKm > 1.25 ? 1.2 : 1.0;
      // Nessun tetto artificiale a 6 min: scala in proporzione alla durata della tratta (fino al ~60%)
      const maxCongestionDelay = Math.min(
        Math.max(12, Math.round(baseMinutes * 0.6)),
        Math.max(
          4,
          Math.round(baseMinutes * 0.42 * speedFactor * urbanDensityFactor),
        ),
      );
      const weatherCongestionMult = weather?.congestionMultiplier ?? 1.0;
      const congestionDelay = Math.round(
        maxCongestionDelay * signalIntensity * weatherCongestionMult,
      );

      delayMinutes =
        congestionDelay + weatherBaseDelay + holidayProfile.extraDelayMinutes;
      status = classifyTrafficStatus(delayMinutes);
      if (delayMinutes >= 5) isPeakHour = true;

      if (status === "scorrevole") {
        conditionDescription = holidayProfile.description
          ? `Viabilità: ${holidayProfile.description}${weatherTag}`
          : isPeakHour
            ? `Viabilità: traffico scorrevole (ora di punta regolare${weatherTag})`
            : `Viabilità: traffico scorrevole${weatherTag}`;
      } else if (status === "moderato") {
        conditionDescription = holidayProfile.description
          ? `Viabilità: ${holidayProfile.description} (+${delayMinutes} min${weatherTag})`
          : `Viabilità: traffico moderato (+${delayMinutes} min${weatherTag})`;
      } else if (status === "rallentamenti") {
        conditionDescription = holidayProfile.description
          ? `Viabilità: ${holidayProfile.description} (+${delayMinutes} min${weatherTag})`
          : `Viabilità: rallentamenti verso la stazione (+${delayMinutes} min${weatherTag})`;
      } else {
        conditionDescription = holidayProfile.description
          ? `Viabilità: ${holidayProfile.description} (+${delayMinutes} min${weatherTag})`
          : `Viabilità: traffico intenso (+${delayMinutes} min${weatherTag})`;
      }
    }
  }

  // Somma sempre i minuti di traffico alla tempistica base
  const finalMinutes = Math.max(2, adjustedBaseMinutes + delayMinutes);

  const destName = stationName || "Stazione FS";
  const startName = originName || "Partenza";
  const kmFormatted = +distanceKm.toFixed(1);

  const delayText =
    delayMinutes > 0 ? ` • +${delayMinutes}m traffico` : " • scorrevole";
  const routeSummary = `${startName} ➔ ${destName} (${kmFormatted} km${mainRoadsText} • ~${finalMinutes} min${delayText})`;

  return {
    finalMinutes,
    baseMinutes: adjustedBaseMinutes,
    delayMinutes,
    status,
    conditionDescription,
    routeSummary,
    isPeakHour,
    mainRoads: resolvedMainRoads,
    speedKmh,
    trafficSource,
    weatherLabel: weather?.label || undefined,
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
 * Calcola in modo REALE e PRECISO la distanza stradale e il tempo di percorrenza
 * (comprensivo di traffico aggiunto alla tempistica base) tra l'indirizzo scelto e la stazione scelta.
 */
export async function calculateDrivingEstimate(
  originAddress: string,
  stationName: string,
  targetTimeStr?: string,
  originCoords?: { lat: number; lon: number },
  targetDate?: Date,
  signal?: AbortSignal,
): Promise<DrivingEstimate> {
  const origin = originAddress.trim() || "Amelia";
  const station = stationName.trim() || "Orte";

  try {
    if (signal?.aborted) {
      throw new Error("Aborted");
    }
    // Se l'indirizzo contiene un numero civico (es. "Via Roma 135c"), risolvi sempre con il geocoder
    // aggiornato (con cache in memoria) per evitare che vecchie coordinate salvate sulla via generica falsino i km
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
      const isKnownFrontPlaza = Boolean(findKnownStationInfo(station));
      const midLat = (coordsOrigin.lat + coordsStation.lat) / 2;
      const midLon = (coordsOrigin.lon + coordsStation.lon) / 2;

      const [routeData, routeWeather, appleMapKitEta] = await Promise.all([
        fetchRealRoadRoute(
          coordsOrigin.lat,
          coordsOrigin.lon,
          coordsStation.lat,
          coordsStation.lon,
          isKnownFrontPlaza,
        ),
        fetchRouteDrivingWeather(midLat, midLon, targetDate, targetTimeStr),
        fetchAppleMapKitTrafficETA(
          coordsOrigin.lat,
          coordsOrigin.lon,
          coordsStation.lat,
          coordsStation.lon,
          targetDate,
          targetTimeStr,
        ),
      ]);

      if (routeData) {
        const fluency = analyzeRouteFluency({
          distanceKm: routeData.distanceKm,
          durationSec: routeData.durationSec,
          steps: routeData.steps,
          mainRoadSummary: routeData.mainRoadSummary,
          intersectionsCount: routeData.intersectionsCount,
          trafficSignalsCount: getCachedTrafficSignalsForRoute(
            coordsOrigin.lat,
            coordsOrigin.lon,
            coordsStation.lat,
            coordsStation.lon,
          ),
          targetTimeStr,
          targetDate,
          stationName: coordsStation.name,
          originName: origin,
          weather: routeWeather,
          appleMapKitEta,
        });

        return {
          durationMinutes: fluency.finalMinutes,
          baseDurationMinutes: fluency.baseMinutes,
          trafficDelayMinutes: fluency.delayMinutes,
          distanceKm: routeData.distanceKm,
          isCalculated: true,
          routeSummary: fluency.routeSummary,
          trafficCondition: fluency.conditionDescription,
          isPeakHour: fluency.isPeakHour,
          mainRoads: fluency.mainRoads,
          fluencyStatus: fluency.status,
          trafficSource: fluency.trafficSource,
          weatherLabel: fluency.weatherLabel,
        };
      }

      // Fallback solo in assenza totale di connessione internet
      const directKm = haversineDistanceKm(
        coordsOrigin.lat,
        coordsOrigin.lon,
        coordsStation.lat,
        coordsStation.lon,
      );
      const roadKm = +(directKm * 1.32).toFixed(1);
      const estimatedSec = (roadKm / 48) * 3600;

      const fluency = analyzeRouteFluency({
        distanceKm: roadKm,
        durationSec: estimatedSec,
        targetTimeStr,
        targetDate,
        stationName: coordsStation.name,
        originName: origin,
        weather: routeWeather,
        appleMapKitEta,
      });

      return {
        durationMinutes: fluency.finalMinutes,
        baseDurationMinutes: fluency.baseMinutes,
        trafficDelayMinutes: fluency.delayMinutes,
        distanceKm: roadKm,
        isCalculated: true,
        routeSummary: fluency.routeSummary,
        trafficCondition: fluency.conditionDescription,
        isPeakHour: fluency.isPeakHour,
        fluencyStatus: fluency.status,
        trafficSource: fluency.trafficSource,
        weatherLabel: fluency.weatherLabel,
      };
    }
  } catch {}

  const fallbackKm = 15.0;
  const fallbackSec = (fallbackKm / 48) * 3600;
  const fallbackFluency = analyzeRouteFluency({
    distanceKm: fallbackKm,
    durationSec: fallbackSec,
    targetTimeStr,
    targetDate,
    stationName: station,
    originName: origin,
  });

  return {
    durationMinutes: fallbackFluency.finalMinutes,
    baseDurationMinutes: fallbackFluency.baseMinutes,
    trafficDelayMinutes: fallbackFluency.delayMinutes,
    distanceKm: fallbackKm,
    isCalculated: false,
    routeSummary: fallbackFluency.routeSummary,
    trafficCondition: fallbackFluency.conditionDescription,
    isPeakHour: fallbackFluency.isPeakHour,
    fluencyStatus: fallbackFluency.status,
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
