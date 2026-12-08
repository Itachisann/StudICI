import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const ICI_STUDENTI_URL = 'https://ici.web.uniroma1.it/it/studenti-iscritti';
export const ICI_CALENDAR_URL = 'https://ici.web.uniroma1.it/node/57';
const CALENDAR_CACHE_KEY = 'academic_calendar_v5';
const SAPIENZA_CLOSURES_INDEX_URL = 'https://www.uniroma1.it/it/pagina/asilo-nido';
const SAPIENZA_CLOSURES_URL_PATTERN = (year: number) =>
  `https://www.uniroma1.it/it/pagina/calendario-chiusure-anno-${year}`;
const CALENDAR_TTL_MS = 24 * 60 * 60 * 1000; // 24 ore

export interface DateRangePeriod {
  id: string;
  label: string;
  shortLabel: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  startDisplay: string; // es. "7 gen 2027"
  endDisplay: string; // es. "20 feb 2027"
  semesterNumber?: 1 | 2;
  isHoliday?: boolean;
  note?: string;
}

export interface AcademicCalendarData {
  academicYear: string;
  sourceUrl: string;
  fetchedAt: number;
  lectures: DateRangePeriod[];
  examSessions: DateRangePeriod[];
  extraordinarySessions: DateRangePeriod[];
  suspensions: DateRangePeriod[];
  holidays: DateRangePeriod[];
}

export type AcademicPeriodKind =
  | 'lectures'
  | 'exam_session'
  | 'suspension'
  | 'holiday_break';

export type ScheduleSemesterRelation = 'current' | 'preview' | 'archive' | 'unknown';

export interface AcademicPeriodStatus {
  kind: AcademicPeriodKind;
  isLecturesActiveToday: boolean;
  title: string;
  shortBadge: string;
  dateRangeLabel: string;
  activePeriod?: DateRangePeriod;
  activeLectureCycle?: DateRangePeriod;
  todayBreakNote?: string;
  isLongBreak?: boolean;
  activeExtraordinary?: DateRangePeriod;
  nextPeriod?: {
    kind: 'lectures' | 'exam_session';
    label: string;
    startDate: string;
    startDisplay: string;
    daysUntil: number;
  };
  scheduleRelation: ScheduleSemesterRelation;
  scheduleSemesterNumber?: 1 | 2;
  scheduleStartDate?: string;
  scheduleStartDisplay?: string;
  scheduleStartsInDays?: number;
}

const ITALIAN_MONTHS: Record<string, number> = {
  gennaio: 1,
  gen: 1,
  febbraio: 2,
  feb: 2,
  marzo: 3,
  mar: 3,
  aprile: 4,
  apr: 4,
  maggio: 5,
  mag: 5,
  giugno: 6,
  giu: 6,
  luglio: 7,
  lug: 7,
  agosto: 8,
  ago: 8,
  settembre: 9,
  set: 9,
  sett: 9,
  ottobre: 10,
  ott: 10,
  novembre: 11,
  nov: 11,
  dicembre: 12,
  dic: 12,
};

const SHORT_MONTH_NAMES = [
  'gen',
  'feb',
  'mar',
  'apr',
  'mag',
  'giu',
  'lug',
  'ago',
  'set',
  'ott',
  'nov',
  'dic',
];

export function formatLocalIsoDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatIsoDateShort(iso: string, includeYear = false): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  const year = m[1];
  const monthIdx = parseInt(m[2], 10) - 1;
  const day = parseInt(m[3], 10);
  const monthStr = SHORT_MONTH_NAMES[monthIdx] || m[2];
  return includeYear ? `${day} ${monthStr} ${year}` : `${day} ${monthStr}`;
}

export function formatIsoDateSlash(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  const parseLocalNoon = (iso: string): number => {
    const [y, m, d] = iso.split('-').map((n) => parseInt(n, 10));
    return new Date(y, m - 1, d, 12, 0, 0).getTime();
  };
  return Math.round((parseLocalNoon(toIso) - parseLocalNoon(fromIso)) / (24 * 60 * 60 * 1000));
}

function addDaysIso(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split('-').map((n) => parseInt(n, 10));
  const dt = new Date(y, m - 1, d, 12, 0, 0);
  dt.setDate(dt.getDate() + deltaDays);
  return formatLocalIsoDate(dt);
}

/**
 * Ricava automaticamente i periodi di chiusura Sapienza (Natalizia ed Estiva)
 * dagli intervalli tra i cicli di lezioni e le sessioni d'esame dell'A.A. corrente.
 */
function buildDerivedSapienzaClosures(
  startYear: number,
  endYear: number,
  lectures: DateRangePeriod[],
  examSessions: DateRangePeriod[],
  existingSuspensions: DateRangePeriod[]
): DateRangePeriod[] {
  const derived: DateRangePeriod[] = [];

  // 1. Chiusura Natalizia: dal giorno dopo la fine del 1° semestre fino al 6 gennaio (o vigilia sessione invernale)
  const hasChristmas = existingSuspensions.some((s) =>
    s.label.toLowerCase().includes('natal')
  );
  if (!hasChristmas) {
    const sem1 = lectures.find((l) => l.semesterNumber === 1) || lectures[0];
    const winterExam = examSessions.find((e) => e.startDate.startsWith(`${endYear}-01`));
    const startIso = sem1?.endDate ? addDaysIso(sem1.endDate, 1) : `${startYear}-12-23`;
    const endIso = winterExam?.startDate ? addDaysIso(winterExam.startDate, -1) : `${endYear}-01-06`;
    if (startIso <= endIso) {
      derived.push({
        id: `closure-christmas-${startYear}`,
        label: 'Chiusura Natalizia',
        shortLabel: 'Chiusura Natalizia',
        startDate: startIso,
        endDate: endIso,
        startDisplay: formatIsoDateShort(startIso, true),
        endDisplay: formatIsoDateShort(endIso, true),
      });
    }
  }

  // 2. Chiusura Estiva: tra fine sessione estiva (luglio) e inizio sessione autunnale (settembre)
  const hasSummer = existingSuspensions.some((s) =>
    s.label.toLowerCase().includes('estiv')
  );
  if (!hasSummer) {
    const summerExam = examSessions.find((e) => e.endDate.startsWith(`${endYear}-07`));
    const autumnExam = examSessions.find((e) => e.startDate.startsWith(`${endYear}-09`));
    const startIso = summerExam?.endDate ? addDaysIso(summerExam.endDate, 1) : `${endYear}-08-01`;
    const endIso = autumnExam?.startDate ? addDaysIso(autumnExam.startDate, -1) : `${endYear}-08-31`;
    if (startIso <= endIso) {
      derived.push({
        id: `closure-summer-${endYear}`,
        label: 'Chiusura Estiva',
        shortLabel: 'Chiusura Estiva',
        startDate: startIso,
        endDate: endIso,
        startDisplay: formatIsoDateShort(startIso, true),
        endDisplay: formatIsoDateShort(endIso, true),
      });
    }
  }

  return [...existingSuspensions, ...derived].sort((a, b) =>
    a.startDate.localeCompare(b.startDate)
  );
}

/**
 * Calcola la data della Domenica di Pasqua per qualsiasi anno (algoritmo di Meeus/Jones/Butcher).
 */
function computeEasterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3=Marzo, 4=Aprile
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day, 12, 0, 0);
}

/**
 * Genera automaticamente tutte le festività nazionali e il Santo Patrono di Roma (29 giugno)
 * in cui la Sapienza è chiusa per un dato anno accademico (startYear / endYear).
 */
export function buildSapienzaHolidays(
  startYear: number,
  endYear: number,
  suspensions: DateRangePeriod[] = []
): DateRangePeriod[] {
  const easter = computeEasterSunday(endYear);
  const easterMonday = new Date(easter.getTime() + 24 * 60 * 60 * 1000);
  const easterIso = formatLocalIsoDate(easter);
  const easterMondayIso = formatLocalIsoDate(easterMonday);

  const rawList: { id: string; label: string; date: string }[] = [
    { id: `hol-${startYear}-11-01`, label: 'Ognissanti', date: `${startYear}-11-01` },
    { id: `hol-${startYear}-12-08`, label: 'Immacolata Concezione', date: `${startYear}-12-08` },
    { id: `hol-${startYear}-12-25`, label: 'Natale', date: `${startYear}-12-25` },
    { id: `hol-${startYear}-12-26`, label: 'Santo Stefano', date: `${startYear}-12-26` },
    { id: `hol-${endYear}-01-01`, label: 'Capodanno', date: `${endYear}-01-01` },
    { id: `hol-${endYear}-01-06`, label: 'Epifania', date: `${endYear}-01-06` },
    { id: `hol-${endYear}-easter`, label: 'Pasqua', date: easterIso },
    { id: `hol-${endYear}-easter-mon`, label: "Lunedì dell'Angelo (Pasquetta)", date: easterMondayIso },
    { id: `hol-${endYear}-04-25`, label: 'Festa della Liberazione', date: `${endYear}-04-25` },
    { id: `hol-${endYear}-05-01`, label: 'Festa dei Lavoratori', date: `${endYear}-05-01` },
    { id: `hol-${endYear}-06-02`, label: 'Festa della Repubblica', date: `${endYear}-06-02` },
    { id: `hol-${endYear}-06-29`, label: 'SS. Pietro e Paolo (Patrono di Roma)', date: `${endYear}-06-29` },
    { id: `hol-${endYear}-08-15`, label: 'Ferragosto', date: `${endYear}-08-15` },
  ];

  // Evita duplicati visivi se una festività è già compresa in una sospensione ufficiale (es. Pasqua/Pasquetta)
  return rawList
    .filter(
      (h) =>
        !suspensions.some((s) => h.date >= s.startDate && h.date <= s.endDate)
    )
    .map((h) => {
      const disp = formatIsoDateShort(h.date, true);
      return {
        id: h.id,
        label: h.label,
        shortLabel: h.label,
        startDate: h.date,
        endDate: h.date,
        startDisplay: disp,
        endDisplay: disp,
        isHoliday: true,
      };
    });
}

function decodeHtmlEntities(str: string, preserveNewlines = false): string {
  const decoded = str
    .replace(/&nbsp;|\u00a0/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&rsquo;|&#39;|&apos;/gi, "'")
    .replace(/&ldquo;|&rdquo;|&quot;/gi, '"')
    .replace(/&ndash;/gi, '–')
    .replace(/&mdash;/gi, '—')
    .replace(/&agrave;/gi, 'à')
    .replace(/&egrave;/gi, 'è')
    .replace(/&eacute;/gi, 'é')
    .replace(/&igrave;/gi, 'ì')
    .replace(/&ograve;/gi, 'ò')
    .replace(/&ugrave;/gi, 'ù')
    .replace(/&deg;/gi, '°')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(parseInt(code, 10)));

  if (preserveNewlines) {
    return decoded
      .split(/\r?\n/)
      .map((line) => line.replace(/[ \t]+/g, ' ').trim())
      .filter(Boolean)
      .join('\n');
  }

  return decoded.replace(/\s+/g, ' ').trim();
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '));
}

function parseItalianDateToIso(raw: string, fallbackYear?: number): string | null {
  if (!raw) return null;
  const clean = raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  // Formato numerico: DD/MM/YYYY, DD-MM-YYYY o DD.MM.YYYY
  const numMatch = clean.match(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})\b/);
  if (numMatch) {
    const d = parseInt(numMatch[1], 10);
    const m = parseInt(numMatch[2], 10);
    let y = parseInt(numMatch[3], 10);
    if (y < 100) y += 2000;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // Formato testuale: "(Gio) 24 settembre 2026" o "25 marzo"
  const textMatch = clean.match(
    /\b(\d{1,2})\s+(gennaio|gen|febbraio|feb|marzo|mar|aprile|apr|maggio|mag|giugno|giu|luglio|lug|agosto|ago|settembre|sett|set|ottobre|ott|novembre|nov|dicembre|dic)(?:\s+(\d{4}))?\b/
  );
  if (textMatch) {
    const d = parseInt(textMatch[1], 10);
    const m = ITALIAN_MONTHS[textMatch[2]];
    const y = textMatch[3] ? parseInt(textMatch[3], 10) : fallbackYear;
    if (m && y && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  return null;
}

function extractTableRows(tableHtml: string): { headers: string[]; rows: string[][] } {
  const headers: string[] = [];
  const rows: string[][] = [];

  const theadMatch = tableHtml.match(/<thead[\s\S]*?<\/thead>/i);
  if (theadMatch) {
    const thMatches = theadMatch[0].match(/<th[^>]*>[\s\S]*?<\/th>/gi) || [];
    thMatches.forEach((th) => headers.push(stripTags(th)));
  }

  const tbodyMatch = tableHtml.match(/<tbody[\s\S]*?<\/tbody>/i);
  const bodySource = tbodyMatch ? tbodyMatch[0] : tableHtml;
  const trMatches = bodySource.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];

  trMatches.forEach((tr) => {
    const tdMatches = tr.match(/<td[^>]*>[\s\S]*?<\/td>/gi) || [];
    if (tdMatches.length > 0) {
      rows.push(tdMatches.map((td) => stripTags(td)));
    }
  });

  return { headers, rows };
}

function buildExamSessionLabel(rawLabel: string, startIso: string): { label: string; shortLabel: string } {
  const lower = rawLabel.toLowerCase();
  const month = parseInt(startIso.slice(5, 7), 10);
  if (lower.includes('straordinaria')) {
    if (lower.includes('autunn')) {
      return { label: 'Sessione Straordinaria Autunnale', shortLabel: 'Straord. Autunnale' };
    }
    if (lower.includes('primav')) {
      return { label: 'Sessione Straordinaria Primaverile', shortLabel: 'Straord. Primaverile' };
    }
    return { label: `Sessione ${rawLabel}`, shortLabel: rawLabel };
  }
  if (month === 1 || month === 2 || /^i\s+e\s+ii/i.test(lower)) {
    return { label: 'Sessione Invernale', shortLabel: 'Sessione Invernale' };
  }
  if (month === 6 || month === 7 || /^iii\s+e\s+iv/i.test(lower)) {
    return { label: 'Sessione Estiva', shortLabel: 'Sessione Estiva' };
  }
  if (month === 9 || /^v\b/i.test(lower)) {
    return { label: 'Sessione Autunnale', shortLabel: 'Sessione Autunnale' };
  }
  return { label: `Sessione ${rawLabel}`, shortLabel: rawLabel };
}

/**
 * Estrae dinamicamente l'URL del Calendario Didattico dalla pagina indice Studenti Iscritti
 * così da rimanere resiliente anche se la Facoltà cambia URL o nodo Drupal.
 */
function discoverCalendarUrlFromIndexHtml(html: string): string | null {
  const linkRegex = /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  let fallbackCandidate: string | null = null;

  while ((match = linkRegex.exec(html)) !== null) {
    const href = match[1].trim();
    const text = stripTags(match[2]).toLowerCase();
    const hrefLower = href.toLowerCase();

    if (
      hrefLower.includes('calendario-didattico') ||
      (text.includes('calendario didattico') && !hrefLower.startsWith('#'))
    ) {
      const fullUrl = href.startsWith('http')
        ? href
        : `https://ici.web.uniroma1.it${href.startsWith('/') ? '' : '/'}${href}`;
      if (hrefLower.includes('calendario-didattico')) {
        return fullUrl;
      }
      if (!fallbackCandidate) {
        fallbackCandidate = fullUrl;
      }
    }
  }

  return fallbackCandidate;
}

export function parseAcademicCalendarHtml(
  html: string,
  sourceUrl: string = ICI_CALENDAR_URL
): { data: AcademicCalendarData; previousYearUrl: string | null } {
  const plainText = decodeHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<\/(p|li|div|tr|h\d|br)\s*>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
    true
  );

  const ayMatch =
    plainText.match(/Calendario\s+didattico\s+A\.?\s*A\.?\s*(\d{4})\s*[/–-]\s*(\d{4})/i) ||
    plainText.match(/anno\s+accademico\s+(\d{4})\s*[/–-]\s*(\d{4})/i);
  const academicYear = ayMatch ? `${ayMatch[1]}/${ayMatch[2]}` : '';
  const startAyYear = ayMatch ? parseInt(ayMatch[1], 10) : new Date().getFullYear();
  const endAyYear = ayMatch ? parseInt(ayMatch[2], 10) : startAyYear + 1;

  // Cerca il link all'A.A. precedente (utile nella finestra estiva/settembrina quando la pagina è già passata al nuovo A.A.)
  let previousYearUrl: string | null = null;
  const prevAyStr = `${startAyYear - 1}/${startAyYear}`;
  const linkRegex = /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let linkMatch: RegExpExecArray | null;
  while ((linkMatch = linkRegex.exec(html)) !== null) {
    const href = linkMatch[1];
    const text = stripTags(linkMatch[2]);
    if (text.includes(prevAyStr) || href.includes(`${startAyYear - 1}${startAyYear}`)) {
      previousYearUrl = href.startsWith('http')
        ? href
        : `https://ici.web.uniroma1.it${href.startsWith('/') ? '' : '/'}${href}`;
      break;
    }
  }

  const lectures: DateRangePeriod[] = [];
  const examSessions: DateRangePeriod[] = [];
  const extraordinarySessions: DateRangePeriod[] = [];
  const suspensions: DateRangePeriod[] = [];

  const tableMatches = html.match(/<table[\s\S]*?<\/table>/gi) || [];

  tableMatches.forEach((tableHtml) => {
    const { headers, rows } = extractTableRows(tableHtml);
    const headerJoined = headers.join(' ').toLowerCase();

    if (headerJoined.includes('ciclo di lezioni')) {
      rows.forEach((row, idx) => {
        if (row.length < 3) return;
        const startIso = parseItalianDateToIso(row[1], startAyYear);
        const endIso = parseItalianDateToIso(row[2], endAyYear);
        if (!startIso || !endIso) return;
        const isFirst = /^i\b/i.test(row[0].trim()) || idx === 0;
        const semNum: 1 | 2 = isFirst ? 1 : 2;
        lectures.push({
          id: `lecture-sem-${semNum}`,
          label: `${semNum}° Semestre`,
          shortLabel: `${semNum}° Semestre`,
          startDate: startIso,
          endDate: endIso,
          startDisplay: formatIsoDateShort(startIso, true),
          endDisplay: formatIsoDateShort(endIso, true),
          semesterNumber: semNum,
        });
      });
    } else if (headerJoined.includes('sessione esami')) {
      rows.forEach((row, idx) => {
        if (row.length < 3) return;
        const rawName = row[0].replace(/\(\*\)/g, '').trim();
        const startIso = parseItalianDateToIso(row[1], endAyYear);
        const endIso = parseItalianDateToIso(row[2], endAyYear);
        if (!startIso || !endIso) return;
        const { label, shortLabel } = buildExamSessionLabel(rawName, startIso);
        const item: DateRangePeriod = {
          id: `exam-${rawName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${idx}`,
          label,
          shortLabel,
          startDate: startIso,
          endDate: endIso,
          startDisplay: formatIsoDateShort(startIso, true),
          endDisplay: formatIsoDateShort(endIso, true),
          note: rawName,
        };
        if (rawName.toLowerCase().includes('straordinaria')) {
          extraordinarySessions.push(item);
        } else {
          examSessions.push(item);
        }
      });
    }
  });

  // Estrai eventuali sospensioni didattiche dal testo (es. "Sospensione didattica: da Giovedì 25 marzo a Martedì 30 marzo 2027 per la Pasqua.")
  const suspRegex =
    /sospensione\s+didattica\s*:?\s*da(?:l|lla)?\s+([^\n.;]+?)\s+a(?:l|lla)?\s+([^\n.;]+?)(?:\s+per\s+([^\n.;]+))?(?:[.;\n]|$)/gi;
  let suspMatch: RegExpExecArray | null;
  while ((suspMatch = suspRegex.exec(plainText)) !== null) {
    const endIso = parseItalianDateToIso(suspMatch[2], endAyYear);
    const endYear = endIso ? parseInt(endIso.slice(0, 4), 10) : endAyYear;
    const startIso = parseItalianDateToIso(suspMatch[1], endYear);
    if (startIso && endIso) {
      const reason = suspMatch[3] ? suspMatch[3].trim().replace(/^la\s+/i, '') : 'Sospensione didattica';
      const label = reason.toLowerCase().includes('pasqua')
        ? 'Sospensione Pasquale'
        : `Sospensione (${reason})`;
      suspensions.push({
        id: `susp-${startIso}`,
        label,
        shortLabel: label,
        startDate: startIso,
        endDate: endIso,
        startDisplay: formatIsoDateShort(startIso, true),
        endDisplay: formatIsoDateShort(endIso, true),
      });
    }
  }

  const allSuspensions = buildDerivedSapienzaClosures(
    startAyYear,
    endAyYear,
    lectures,
    examSessions,
    suspensions
  );
  const holidays = buildSapienzaHolidays(startAyYear, endAyYear, allSuspensions);

  return {
    data: {
      academicYear: academicYear || `${startAyYear}/${endAyYear}`,
      sourceUrl,
      fetchedAt: Date.now(),
      lectures,
      examSessions,
      extraordinarySessions,
      suspensions: allSuspensions,
      holidays,
    },
    previousYearUrl,
  };
}

// Fallback offline di sicurezza (A.A. 2026/2027)
const FALLBACK_SUSPENSIONS_2026_2027: DateRangePeriod[] = [
  {
    id: 'closure-christmas-2026',
    label: 'Chiusura Natalizia',
    shortLabel: 'Chiusura Natalizia',
    startDate: '2026-12-23',
    endDate: '2027-01-06',
    startDisplay: '23 dic 2026',
    endDisplay: '6 gen 2027',
  },
  {
    id: 'susp-2027-03-25',
    label: 'Sospensione Pasquale',
    shortLabel: 'Sospensione Pasquale',
    startDate: '2027-03-25',
    endDate: '2027-03-30',
    startDisplay: '25 mar 2027',
    endDisplay: '30 mar 2027',
  },
  {
    id: 'closure-summer-2027',
    label: 'Chiusura Estiva',
    shortLabel: 'Chiusura Estiva',
    startDate: '2027-08-01',
    endDate: '2027-08-31',
    startDisplay: '1 ago 2027',
    endDisplay: '31 ago 2027',
  },
];

const FALLBACK_CALENDAR_2026_2027: AcademicCalendarData = {
  academicYear: '2026/2027',
  sourceUrl: ICI_CALENDAR_URL,
  fetchedAt: 0,
  lectures: [
    {
      id: 'lecture-sem-1',
      label: '1° Semestre',
      shortLabel: '1° Semestre',
      startDate: '2026-09-24',
      endDate: '2026-12-22',
      startDisplay: '24 set 2026',
      endDisplay: '22 dic 2026',
      semesterNumber: 1,
    },
    {
      id: 'lecture-sem-2',
      label: '2° Semestre',
      shortLabel: '2° Semestre',
      startDate: '2027-02-22',
      endDate: '2027-05-28',
      startDisplay: '22 feb 2027',
      endDisplay: '28 mag 2027',
      semesterNumber: 2,
    },
  ],
  examSessions: [
    {
      id: 'exam-invernale',
      label: 'Sessione Invernale',
      shortLabel: 'Sessione Invernale',
      startDate: '2027-01-07',
      endDate: '2027-02-20',
      startDisplay: '7 gen 2027',
      endDisplay: '20 feb 2027',
      note: 'I e II',
    },
    {
      id: 'exam-estiva',
      label: 'Sessione Estiva',
      shortLabel: 'Sessione Estiva',
      startDate: '2027-06-03',
      endDate: '2027-07-31',
      startDisplay: '3 giu 2027',
      endDisplay: '31 lug 2027',
      note: 'III e IV',
    },
    {
      id: 'exam-autunnale',
      label: 'Sessione Autunnale',
      shortLabel: 'Sessione Autunnale',
      startDate: '2027-09-01',
      endDate: '2027-09-18',
      startDisplay: '1 set 2027',
      endDisplay: '18 set 2027',
      note: 'V',
    },
  ],
  extraordinarySessions: [
    {
      id: 'exam-straord-aut',
      label: 'Sessione Straordinaria Autunnale',
      shortLabel: 'Straord. Autunnale',
      startDate: '2026-10-05',
      endDate: '2026-11-07',
      startDisplay: '5 ott 2026',
      endDisplay: '7 nov 2026',
    },
    {
      id: 'exam-straord-prim',
      label: 'Sessione Straordinaria Primaverile',
      shortLabel: 'Straord. Primaverile',
      startDate: '2027-03-01',
      endDate: '2027-04-10',
      startDisplay: '1 mar 2027',
      endDisplay: '10 apr 2027',
    },
  ],
  suspensions: FALLBACK_SUSPENSIONS_2026_2027,
  holidays: buildSapienzaHolidays(2026, 2027, FALLBACK_SUSPENSIONS_2026_2027),
};

interface ParsedSapienzaClosures {
  ranges: { label: string; startDate: string; endDate: string }[];
  days: string[];
}

function discoverSapienzaClosuresUrlsFromIndexHtml(html: string): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  const linkRegex = /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;

  while ((match = linkRegex.exec(html)) !== null) {
    const href = match[1].trim();
    const text = stripTags(match[2]).toLowerCase();
    const hrefLower = href.toLowerCase();
    if (
      hrefLower.includes('calendario-chiusure') ||
      (text.includes('calendario') && text.includes('chiusur') && !hrefLower.startsWith('#'))
    ) {
      const fullUrl = href.startsWith('http')
        ? href
        : `https://www.uniroma1.it${href.startsWith('/') ? '' : '/'}${href}`;
      if (!seen.has(fullUrl)) {
        seen.add(fullUrl);
        urls.push(fullUrl);
      }
    }
  }
  return urls;
}

/**
 * Estrae da una pagina "Calendario chiusure anno YYYY" di uniroma1.it i singoli giorni di chiusura (ponti)
 * e i periodi (vacanze natalizie/estive), ignorando il testo non pertinente.
 */
export function parseSapienzaClosuresHtml(html: string): ParsedSapienzaClosures {
  // Limita l'estrazione al corpo principale dell'articolo per evitare date in footer o sidebar
  const bodyStart = html.indexOf('field-name-field-body');
  let scopedHtml = html;
  if (bodyStart !== -1) {
    const endMarkers = ['group-box-destro-wrapper', 'class="a2a_kit', '</article>'];
    let bodyEnd = html.length;
    for (const marker of endMarkers) {
      const idx = html.indexOf(marker, bodyStart);
      if (idx !== -1 && idx < bodyEnd) bodyEnd = idx;
    }
    scopedHtml = html.slice(bodyStart, bodyEnd);
  }

  const text = decodeHtmlEntities(
    scopedHtml
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<\/(p|li|div|tr|h\d)\s*>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
    true
  );

  const lines = text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  const ranges: ParsedSapienzaClosures['ranges'] = [];
  const days: string[] = [];

  const titleYearMatch =
    text.match(/per\s+l['’]?\s*anno\s+(\d{4})/i) ||
    html.match(/calendario\s+chiusure\s+(?:anno\s+)?(\d{4})/i);
  const pageYear = titleYearMatch ? parseInt(titleYearMatch[1], 10) : undefined;

  const rangeRe =
    /(?:vacanze|chiusur[ae]|sospensione)\s+([a-zà-ù'\s]+?)\s+dal(?:l['’])?\s+([^\n;]+?)\s+al(?:l['’])?\s+(\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{1,2}\s*°?\s+[a-z]+(?:\s+\d{4})?)/i;

  for (const line of lines) {
    if (/determinazione|aggiornamento|copyright|per\s+l['’]?\s*anno\s+\d{4}/i.test(line)) {
      continue;
    }

    const r = line.match(rangeRe);
    if (r) {
      const endIso = parseItalianDateToIso(r[3].replace(/°/g, ''), pageYear);
      const endYear = endIso ? parseInt(endIso.slice(0, 4), 10) : pageYear;
      const startIso = parseItalianDateToIso(r[2].replace(/°/g, ''), endYear);
      if (startIso && endIso) {
        const kind = r[1].toLowerCase();
        const label = kind.includes('natal')
          ? 'Chiusura Natalizia'
          : kind.includes('estiv')
            ? 'Chiusura Estiva'
            : kind.includes('pasqu')
              ? 'Sospensione Pasquale'
              : `Chiusura (${r[1].trim()})`;
        ranges.push({
          label,
          startDate: startIso,
          endDate: endIso,
        });
      }
      continue;
    }

    // Singolo giorno / ponte (es. "1° giugno 2026", "7 dicembre 2026", "lunedì 7 dicembre 2026")
    const cleanedLine = line.replace(/(\d{1,2})\s*°/g, '$1');
    const dayIso = parseItalianDateToIso(cleanedLine, pageYear);
    if (dayIso && !/\bdal\b|\bal\b/i.test(cleanedLine)) {
      days.push(dayIso);
    }
  }
  return { ranges, days };
}

/**
 * Integra nel calendario i giorni di chiusura ufficiali Sapienza (ponti e vacanze) pubblicati
 * nelle pagine "calendario-chiusure-anno-YYYY" (con discovery automatica da /it/pagina/asilo-nido)
 * per gli anni coperti dall'A.A. Le pagine non ancora pubblicate (404) vengono ignorate e restano
 * le chiusure derivate automaticamente.
 */
async function mergeOfficialSapienzaClosures(cal: AcademicCalendarData): Promise<AcademicCalendarData> {
  const [startYear, endYear] = cal.academicYear.split('/').map((n) => parseInt(n, 10));
  if (!startYear || !endYear) return cal;
  const windowStart = `${startYear}-09-01`;
  const windowEnd = `${endYear}-09-30`;

  const candidateUrls = new Set<string>([
    SAPIENZA_CLOSURES_URL_PATTERN(startYear),
    SAPIENZA_CLOSURES_URL_PATTERN(endYear),
  ]);

  // Discovery aggiuntiva dalla pagina indice Uniroma1 in caso di cambio slug/URL nei prossimi anni
  try {
    const indexRes = await axios.get<string>(SAPIENZA_CLOSURES_INDEX_URL, { timeout: 6000 });
    discoverSapienzaClosuresUrlsFromIndexHtml(indexRes.data).forEach((u) => {
      candidateUrls.add(u);
    });
  } catch {}

  const results = await Promise.all(
    Array.from(candidateUrls).map(async (url) => {
      try {
        const res = await axios.get<string>(url, { timeout: 8000 });
        return parseSapienzaClosuresHtml(res.data);
      } catch {
        return null;
      }
    })
  );

  const rangesMap = new Map<string, { label: string; startDate: string; endDate: string }>();
  const daysSet = new Set<string>();
  results.forEach((r) => {
    r?.ranges.forEach((rng) => {
      rangesMap.set(`${rng.startDate}|${rng.endDate}|${rng.label}`, rng);
    });
    r?.days.forEach((d) => daysSet.add(d));
  });

  const ranges = Array.from(rangesMap.values());
  const days = Array.from(daysSet);
  if (ranges.length === 0 && days.length === 0) return cal;

  let suspensions = [...cal.suspensions];
  ranges
    .filter((r) => r.endDate >= windowStart && r.startDate <= windowEnd)
    .forEach((r) => {
      // Sostituisci l'eventuale chiusura derivata dello stesso tipo con quella ufficiale
      suspensions = suspensions.filter(
        (s) => !(s.id.startsWith('closure-') && s.label === r.label)
      );
      if (!suspensions.some((s) => s.startDate === r.startDate && s.endDate === r.endDate)) {
        suspensions.push({
          id: `official-${r.startDate}`,
          label: r.label,
          shortLabel: r.label,
          startDate: r.startDate,
          endDate: r.endDate,
          startDisplay: formatIsoDateShort(r.startDate, true),
          endDisplay: formatIsoDateShort(r.endDate, true),
        });
      }
    });
  suspensions.sort((a, b) => a.startDate.localeCompare(b.startDate));

  const baseHolidays = buildSapienzaHolidays(startYear, endYear, suspensions);
  const bridgeHolidays: DateRangePeriod[] = days
    .filter(
      (iso) =>
        iso >= windowStart &&
        iso <= windowEnd &&
        !baseHolidays.some((h) => h.startDate === iso) &&
        !suspensions.some((s) => iso >= s.startDate && iso <= s.endDate)
    )
    .map((iso) => ({
      id: `bridge-${iso}`,
      label: 'Ponte · Chiusura Sapienza',
      shortLabel: 'Ponte',
      startDate: iso,
      endDate: iso,
      startDisplay: formatIsoDateShort(iso, true),
      endDisplay: formatIsoDateShort(iso, true),
      isHoliday: true,
    }));

  return {
    ...cal,
    suspensions,
    holidays: [...baseHolidays, ...bridgeHolidays].sort((a, b) =>
      a.startDate.localeCompare(b.startDate)
    ),
  };
}

let memoryCalendarCache: AcademicCalendarData | null = null;
let inflightCalendarPromise: Promise<AcademicCalendarData> | null = null;

export function getCachedAcademicCalendarSync(): AcademicCalendarData | null {
  return memoryCalendarCache;
}

function isCalendarCoveringDate(cal: AcademicCalendarData, isoDate: string): boolean {
  const allDates = [
    ...cal.lectures.map((p) => p.startDate),
    ...cal.examSessions.map((p) => p.startDate),
    ...cal.lectures.map((p) => p.endDate),
    ...cal.examSessions.map((p) => p.endDate),
  ].sort();
  if (allDates.length < 2) return false;
  return isoDate >= allDates[0] && isoDate <= allDates[allDates.length - 1];
}

export async function fetchAcademicCalendar(forceRefresh = false): Promise<AcademicCalendarData> {
  const now = Date.now();
  const todayIso = formatLocalIsoDate();

  if (!forceRefresh && memoryCalendarCache) {
    const isFresh = now - memoryCalendarCache.fetchedAt < CALENDAR_TTL_MS;
    if (isFresh) return memoryCalendarCache;
  }

  if (!forceRefresh) {
    try {
      const raw = await AsyncStorage.getItem(CALENDAR_CACHE_KEY);
      if (raw) {
        const parsed: AcademicCalendarData = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.lectures) && parsed.lectures.length > 0) {
          memoryCalendarCache = parsed;
          if (now - parsed.fetchedAt < CALENDAR_TTL_MS && isCalendarCoveringDate(parsed, todayIso)) {
            return parsed;
          }
        }
      }
    } catch {}
  }

  if (inflightCalendarPromise) {
    return inflightCalendarPromise;
  }

  inflightCalendarPromise = (async () => {
    try {
      // 1. Discovery dinamica dalla pagina ufficiale Studenti Iscritti (resiliente a cambi di URL/nodo)
      let targetUrl = ICI_CALENDAR_URL;
      try {
        const indexRes = await axios.get<string>(ICI_STUDENTI_URL, { timeout: 8000 });
        const discovered = discoverCalendarUrlFromIndexHtml(indexRes.data);
        if (discovered) {
          targetUrl = discovered;
        }
      } catch {
        // Se studenti-iscritti non risponde, usa direttamente /node/57
      }

      let primary: AcademicCalendarData | null = null;
      let previousYearUrl: string | null = null;

      try {
        const res = await axios.get<string>(targetUrl, { timeout: 10000 });
        const parsed = parseAcademicCalendarHtml(res.data, targetUrl);
        if (parsed.data.lectures.length > 0 || parsed.data.examSessions.length > 0) {
          primary = parsed.data;
          previousYearUrl = parsed.previousYearUrl;
        }
      } catch {}

      // Fallback su /node/57 se l'URL scoperto non conteneva tabelle o era irraggiungibile
      if (!primary && targetUrl !== ICI_CALENDAR_URL) {
        const res = await axios.get<string>(ICI_CALENDAR_URL, { timeout: 10000 });
        const parsed = parseAcademicCalendarHtml(res.data, ICI_CALENDAR_URL);
        primary = parsed.data;
        previousYearUrl = parsed.previousYearUrl;
      }

      if (primary) {
        let chosen = primary;

        // Se oggi cade PRIMA dell'inizio dell'A.A. pubblicato (es. estate/settembre),
        // carica anche il calendario dell'A.A. precedente se copre la data odierna.
        const primaryFirstDate = [
          ...primary.lectures.map((p) => p.startDate),
          ...primary.examSessions.map((p) => p.startDate),
        ].sort()[0];

        if (primaryFirstDate && todayIso < primaryFirstDate && previousYearUrl) {
          try {
            const prevRes = await axios.get<string>(previousYearUrl, { timeout: 10000 });
            const { data: prevCal } = parseAcademicCalendarHtml(prevRes.data, previousYearUrl);
            if (prevCal.lectures.length > 0 && isCalendarCoveringDate(prevCal, todayIso)) {
              chosen = prevCal;
            }
          } catch {}
        }

        if (chosen.lectures.length > 0 || chosen.examSessions.length > 0) {
          try {
            chosen = await mergeOfficialSapienzaClosures(chosen);
          } catch {}
          memoryCalendarCache = chosen;
          AsyncStorage.setItem(CALENDAR_CACHE_KEY, JSON.stringify(chosen)).catch(() => {});
          return chosen;
        }
      }
    } catch (e) {
      console.log('[AcademicCalendar] Fetch fallback:', (e as Error)?.message || e);
    }

    const fallback = memoryCalendarCache || FALLBACK_CALENDAR_2026_2027;
    memoryCalendarCache = fallback;
    return fallback;
  })();

  try {
    return await inflightCalendarPromise;
  } finally {
    inflightCalendarPromise = null;
  }
}

/**
 * Estrae il numero di semestre (1 o 2) ed eventuali date esplicite dalla stringa semestre del foglio corso.
 */
function parseScheduleSemesterMeta(
  semesterText?: string,
  calendar?: AcademicCalendarData | null
): { semNum?: 1 | 2; startDate?: string; endDate?: string } {
  if (!semesterText) return {};
  const lower = semesterText.toLowerCase();

  let semNum: 1 | 2 | undefined;
  if (/\b(2\s*°|ii\s*°?|secondo)\s*sem/i.test(lower)) semNum = 2;
  else if (/\b(1\s*°|i\s*°?|primo)\s*sem/i.test(lower)) semNum = 1;

  const dalAl = semesterText.match(/dal\s+(.+?)\s+al\s+(.+?)(?:$|[.;|])/i);
  let startDate: string | undefined;
  let endDate: string | undefined;
  if (dalAl) {
    const endParsed = parseItalianDateToIso(dalAl[2]);
    const endYear = endParsed ? parseInt(endParsed.slice(0, 4), 10) : undefined;
    const startParsed = parseItalianDateToIso(dalAl[1], endYear);
    if (startParsed) startDate = startParsed;
    if (endParsed) endDate = endParsed;
  }

  // Se il foglio ha una data vecchia di anni fa (es. refuso "25/09/2017") o non ha date,
  // aggancia le date ufficiali del semestre dal calendario didattico dell'A.A. corrente
  if (calendar && semNum) {
    const matchingLecture = calendar.lectures.find((l) => l.semesterNumber === semNum);
    if (matchingLecture) {
      const sheetYear = startDate ? parseInt(startDate.slice(0, 4), 10) : 0;
      const calYear = parseInt(matchingLecture.startDate.slice(0, 4), 10);
      if (!startDate || Math.abs(sheetYear - calYear) >= 2) {
        startDate = matchingLecture.startDate;
        endDate = matchingLecture.endDate;
      }
    }
  }

  return { semNum, startDate, endDate };
}

/**
 * Determina se una data ISO (YYYY-MM-DD) rientra in un ciclo di lezioni attivo
 * (escluse sospensioni didattiche e festività nazionali / Santo Patrono di Roma).
 */
export function isDateInActiveLectures(
  isoDate: string,
  calendar: AcademicCalendarData | null
): boolean {
  if (!calendar || calendar.lectures.length === 0) return true;
  const inLecture = calendar.lectures.some(
    (p) => isoDate >= p.startDate && isoDate <= p.endDate
  );
  if (!inLecture) return false;
  const inSuspension = calendar.suspensions.some(
    (s) => isoDate >= s.startDate && isoDate <= s.endDate
  );
  if (inSuspension) return false;
  const inHoliday = (calendar.holidays || []).some(
    (h) => isoDate >= h.startDate && isoDate <= h.endDate
  );
  return !inHoliday;
}

/**
 * Calcola lo stato accademico corrente (lezioni, sessione esami, sospensione, festività/pausa)
 * e la relazione con l'orario attualmente caricato (in corso, anteprima semestre successivo, archivio semestre concluso).
 */
export function getAcademicPeriodStatus(
  calendar: AcademicCalendarData | null,
  scheduleSemesterText?: string,
  nowDate: Date = new Date()
): AcademicPeriodStatus {
  const todayIso = formatLocalIsoDate(nowDate);

  if (!calendar || (calendar.lectures.length === 0 && calendar.examSessions.length === 0)) {
    return {
      kind: 'lectures',
      isLecturesActiveToday: true,
      title: 'Periodo di lezioni',
      shortBadge: 'Lezioni',
      dateRangeLabel: '',
      scheduleRelation: 'current',
    };
  }

  const activeExtraordinary = calendar.extraordinarySessions.find(
    (s) => todayIso >= s.startDate && todayIso <= s.endDate
  );

  const upcomingCandidates: {
    kind: 'lectures' | 'exam_session';
    label: string;
    startDate: string;
    startDisplay: string;
    daysUntil: number;
  }[] = [
    ...calendar.lectures
      .filter((p) => p.startDate > todayIso)
      .map((p) => ({
        kind: 'lectures' as const,
        label: `Lezioni ${p.label}`,
        startDate: p.startDate,
        startDisplay: formatIsoDateShort(p.startDate),
        daysUntil: diffDaysIso(todayIso, p.startDate),
      })),
    ...calendar.examSessions
      .filter((p) => p.startDate > todayIso)
      .map((p) => ({
        kind: 'exam_session' as const,
        label: p.label,
        startDate: p.startDate,
        startDisplay: formatIsoDateShort(p.startDate),
        daysUntil: diffDaysIso(todayIso, p.startDate),
      })),
  ].sort((a, b) => a.startDate.localeCompare(b.startDate));

  const nextPeriod = upcomingCandidates[0];

  const schedMeta = parseScheduleSemesterMeta(scheduleSemesterText, calendar);
  let scheduleRelation: ScheduleSemesterRelation = 'unknown';
  let scheduleStartsInDays: number | undefined;

  if (schedMeta.startDate && schedMeta.endDate) {
    if (todayIso < schedMeta.startDate) {
      scheduleRelation = 'preview';
      scheduleStartsInDays = diffDaysIso(todayIso, schedMeta.startDate);
    } else if (todayIso > schedMeta.endDate) {
      scheduleRelation = 'archive';
    } else {
      scheduleRelation = 'current';
    }
  }

  const activeLectureToday = calendar.lectures.find(
    (p) => todayIso >= p.startDate && todayIso <= p.endDate
  );

  // 1. Sospensione didattica ufficiale (es. Pasqua)
  const activeSuspension = calendar.suspensions.find(
    (s) => todayIso >= s.startDate && todayIso <= s.endDate
  );
  if (activeSuspension) {
    const isMultiDay = activeSuspension.startDate !== activeSuspension.endDate;
    return {
      kind: 'suspension',
      isLecturesActiveToday: false,
      title: activeSuspension.label,
      shortBadge: 'Sospensione',
      dateRangeLabel: `${formatIsoDateShort(activeSuspension.startDate)} – ${formatIsoDateShort(activeSuspension.endDate)}`,
      activePeriod: activeSuspension,
      activeLectureCycle: activeLectureToday,
      todayBreakNote: `Oggi: ${activeSuspension.label}`,
      isLongBreak: isMultiDay,
      activeExtraordinary,
      nextPeriod,
      scheduleRelation,
      scheduleSemesterNumber: schedMeta.semNum,
      scheduleStartDate: schedMeta.startDate,
      scheduleStartDisplay: schedMeta.startDate ? formatIsoDateShort(schedMeta.startDate) : undefined,
      scheduleStartsInDays,
    };
  }

  // 2. Giorno festivo / chiusura Sapienza (es. 1 nov, 8 dic, 25 apr, 1 mag, 2 giu, 29 giu, ecc.)
  const activeHoliday = (calendar.holidays || []).find(
    (h) => todayIso >= h.startDate && todayIso <= h.endDate
  );
  if (activeHoliday) {
    const isMultiDay = activeHoliday.startDate !== activeHoliday.endDate;
    return {
      kind: 'holiday_break',
      isLecturesActiveToday: false,
      title: activeHoliday.label,
      shortBadge: 'Festivo',
      dateRangeLabel: isMultiDay
        ? `${formatIsoDateShort(activeHoliday.startDate)} – ${formatIsoDateShort(activeHoliday.endDate)}`
        : formatIsoDateShort(activeHoliday.startDate),
      activePeriod: activeHoliday,
      activeLectureCycle: activeLectureToday,
      todayBreakNote: `Oggi: ${activeHoliday.label}`,
      isLongBreak: isMultiDay,
      activeExtraordinary,
      nextPeriod,
      scheduleRelation,
      scheduleSemesterNumber: schedMeta.semNum,
      scheduleStartDate: schedMeta.startDate,
      scheduleStartDisplay: schedMeta.startDate ? formatIsoDateShort(schedMeta.startDate) : undefined,
      scheduleStartsInDays,
    };
  }

  // 3. Ciclo di lezioni attivo
  const activeLecture = activeLectureToday;
  if (activeLecture) {
    return {
      kind: 'lectures',
      isLecturesActiveToday: true,
      title: `Lezioni ${activeLecture.label}`,
      shortBadge: activeLecture.label,
      dateRangeLabel: `${formatIsoDateShort(activeLecture.startDate)} – ${formatIsoDateShort(activeLecture.endDate)}`,
      activePeriod: activeLecture,
      activeExtraordinary,
      nextPeriod,
      scheduleRelation: scheduleRelation === 'unknown' ? 'current' : scheduleRelation,
      scheduleSemesterNumber: schedMeta.semNum || activeLecture.semesterNumber,
      scheduleStartDate: schedMeta.startDate || activeLecture.startDate,
      scheduleStartDisplay: formatIsoDateShort(schedMeta.startDate || activeLecture.startDate),
      scheduleStartsInDays,
    };
  }

  // 4. Sessione esami ordinaria attiva
  const activeExam = calendar.examSessions.find(
    (p) => todayIso >= p.startDate && todayIso <= p.endDate
  );
  if (activeExam) {
    return {
      kind: 'exam_session',
      isLecturesActiveToday: false,
      title: activeExam.label,
      shortBadge: activeExam.shortLabel,
      dateRangeLabel: `${formatIsoDateShort(activeExam.startDate)} – ${formatIsoDateShort(activeExam.endDate)}`,
      activePeriod: activeExam,
      activeExtraordinary,
      nextPeriod,
      scheduleRelation,
      scheduleSemesterNumber: schedMeta.semNum,
      scheduleStartDate: schedMeta.startDate,
      scheduleStartDisplay: schedMeta.startDate ? formatIsoDateShort(schedMeta.startDate) : undefined,
      scheduleStartsInDays,
    };
  }

  // 5. Pausa tra fine lezioni e inizio sessione (es. vacanze natalizie 23 dic – 6 gen, agosto, ecc.)
  const month = nowDate.getMonth() + 1;
  const breakTitle =
    month === 12 || month === 1
      ? 'Pausa natalizia'
      : month === 8
        ? 'Pausa estiva'
        : 'Pausa didattica';

  return {
    kind: 'holiday_break',
    isLecturesActiveToday: false,
    title: breakTitle,
    shortBadge: 'Pausa',
    dateRangeLabel: nextPeriod
      ? `${nextPeriod.label} dal ${nextPeriod.startDisplay}`
      : '',
    isLongBreak: true,
    activeExtraordinary,
    nextPeriod,
    scheduleRelation,
    scheduleSemesterNumber: schedMeta.semNum,
    scheduleStartDate: schedMeta.startDate,
    scheduleStartDisplay: schedMeta.startDate ? formatIsoDateShort(schedMeta.startDate) : undefined,
    scheduleStartsInDays,
  };
}

/**
 * Restituisce il ciclo di lezioni corrente (o prossimo imminente se siamo in pausa/sessione
 * tra due semestri, oppure l'ultimo concluso a fine anno accademico) dal calendario didattico.
 */
export function getCurrentLectureCycle(
  calendar: AcademicCalendarData | null,
  nowDate: Date = new Date()
): DateRangePeriod | null {
  if (!calendar || !Array.isArray(calendar.lectures) || calendar.lectures.length === 0) {
    return null;
  }
  const todayIso = formatLocalIsoDate(nowDate);
  const sorted = [...calendar.lectures].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const active = sorted.find((p) => todayIso >= p.startDate && todayIso <= p.endDate);
  if (active) return active;
  const upcoming = sorted.find((p) => p.startDate > todayIso);
  if (upcoming) return upcoming;
  return sorted[sorted.length - 1] || null;
}

/**
 * Formatta un ciclo di lezioni nel formato compatto della card "CALENDARIO ACCADEMICO":
 * es. "1° Semestre · 21/09/2026 – 18/12/2026".
 */
export function formatLectureCycleBannerText(cycle: DateRangePeriod | null): string {
  if (!cycle) return '';
  return `${cycle.label} · ${formatIsoDateSlash(cycle.startDate)} – ${formatIsoDateSlash(cycle.endDate)}`;
}

/**
 * Pre-idrata in RAM la cache locale del calendario accademico (0 byte di rete)
 * per evitare ritardi di comparsa all'apertura di Orari/Aule.
 */
export async function warmAcademicCalendarFromCache(): Promise<AcademicCalendarData | null> {
  if (memoryCalendarCache) return memoryCalendarCache;
  try {
    const raw = await AsyncStorage.getItem(CALENDAR_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AcademicCalendarData;
      if (parsed && Array.isArray(parsed.lectures) && parsed.lectures.length > 0) {
        memoryCalendarCache = parsed;
        return parsed;
      }
    }
  } catch {}
  return null;
}

/**
 * Restituisce la data di fine del semestre corrente (o prossimo imminente) in formato YYYY-MM-DD
 * basandosi esclusivamente sui cicli di lezioni del calendario didattico.
 */
export function getAcademicSemesterEndDate(
  calendar: AcademicCalendarData | null,
  nowDate: Date = new Date()
): string | null {
  const cal = calendar || memoryCalendarCache;
  if (!cal || !Array.isArray(cal.lectures) || cal.lectures.length === 0) return null;
  const todayIso = formatLocalIsoDate(nowDate);
  const cycle = getCurrentLectureCycle(cal, nowDate);
  if (cycle && cycle.endDate >= todayIso) {
    return cycle.endDate;
  }
  return null;
}
