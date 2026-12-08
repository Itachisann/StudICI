import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import * as Calendar from 'expo-calendar/legacy';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { StudICIAlarms } from '../../modules/studici-alarms/src';
import { ensureManagedStrikeCalendar } from './appleCalendar';

export const SAPIENZA_TUITION_URL =
  'https://www.uniroma1.it/it/pagina/contributi-e-agevolazioni';

const TUITION_CACHE_KEY = 'studici_tuition_fees_v1';
const TUITION_USER_STATE_KEY = 'studici_tuition_user_state_v1';
const TUITION_TTL_MS = 24 * 60 * 60 * 1000; // 24 ore

export type TuitionItemCategory = 'installment' | 'isee' | 'deadline';

export interface TuitionPenaltyInfo {
  label: string; // es. "Multa 65 €"
  fromDateIso: string; // YYYY-MM-DD
  fromDisplay: string; // es. "26 novembre 2026"
  detail?: string;
}

export interface TuitionLink {
  label: string;
  url: string;
}

export interface TuitionPaymentItem {
  id: string; // stabile per anno accademico, es. "2026-2027_rata_1"
  category: TuitionItemCategory;
  order: number;
  title: string; // es. "Prima rata"
  shortTitle: string; // es. "1ª rata"
  percentageLabel?: string; // es. "30% del totale"
  dueDate: string; // YYYY-MM-DD
  dueDisplay: string; // es. "25 novembre 2026"
  proroguedFromDisplay?: string; // es. "5 novembre"
  summary: string; // breve sottotitolo sintetico
  descriptionBullets: string[]; // descrizione riorganizzata opzionale
  penalties: TuitionPenaltyInfo[];
  links: TuitionLink[];
}

export interface TuitionGuideSection {
  id: string;
  title: string;
  category: 'notice' | 'exemptions' | 'isee' | 'amounts' | 'payment' | 'other';
  bullets: string[];
  links: TuitionLink[];
}

export interface TuitionFeesData {
  academicYear: string; // es. "2026/2027"
  academicYearSlug: string; // es. "2026-2027"
  sourceUrl: string;
  fetchedAt: number;
  items: TuitionPaymentItem[];
  guides: TuitionGuideSection[];
}

export interface TuitionUserItemState {
  paid: boolean;
  paidAt?: string;
  reminderEnabled: boolean;
  reminderDaysBefore?: number; // legacy/principale
  reminderDaysBeforeList?: number[]; // multi-avviso: es. [2, 1] (giorni prima alle 09:00)
  reminderDateIso?: string; // legacy/prima data
  reminderDatesIso?: string[]; // tutte le date di avviso ISO ordinate cronologicamente
  userDismissedDefault?: boolean;
  calendarEventId?: string;
  appleReminderId?: string;
  earlyAppleReminderId?: string;
  notificationId?: string;
  notificationIds?: string[];
}

export type TuitionUserStateMap = Record<string, TuitionUserItemState>;

export interface TuitionSummary {
  totalInstallments: number;
  paidInstallments: number;
  totalTracked: number;
  paidTracked: number;
  activeRemindersCount: number;
  nextUnpaidItem?: {
    item: TuitionPaymentItem;
    daysUntil: number; // < 0 se scaduta
  };
  subtitle: string;
  badgeText?: string;
  badgeTone: 'neutral' | 'accent' | 'warning' | 'danger' | 'success';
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

const FULL_MONTH_NAMES = [
  'gennaio',
  'febbraio',
  'marzo',
  'aprile',
  'maggio',
  'giugno',
  'luglio',
  'agosto',
  'settembre',
  'ottobre',
  'novembre',
  'dicembre',
];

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

let tuitionDataMemoryCache: TuitionFeesData | null = null;
let tuitionUserStateMemoryCache: TuitionUserStateMap | null = null;
const tuitionListeners = new Set<() => void>();

export function subscribeToTuitionStateChanges(cb: () => void): () => void {
  tuitionListeners.add(cb);
  return () => {
    tuitionListeners.delete(cb);
  };
}

function notifyTuitionStateChanged(): void {
  for (const cb of tuitionListeners) {
    try {
      cb();
    } catch {}
  }
}

export function getCachedTuitionFeesSync(): TuitionFeesData | null {
  return tuitionDataMemoryCache;
}

export function getCachedTuitionUserStateSync(): TuitionUserStateMap | null {
  return tuitionUserStateMemoryCache;
}

export async function warmTuitionFromCache(): Promise<void> {
  await Promise.allSettled([
    (async () => {
      if (tuitionDataMemoryCache) return;
      try {
        const raw = await AsyncStorage.getItem(TUITION_CACHE_KEY);
        if (raw) {
          const cached = JSON.parse(raw) as TuitionFeesData;
          if (cached && Array.isArray(cached.items) && cached.items.length > 0) {
            tuitionDataMemoryCache = cached;
          }
        }
      } catch {}
    })(),
    loadTuitionUserState(),
  ]);
}

function formatLocalIsoDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatTuitionDateFull(iso: string, includeYear = true): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  const year = m[1];
  const monthIdx = parseInt(m[2], 10) - 1;
  const day = parseInt(m[3], 10);
  const monthName = FULL_MONTH_NAMES[monthIdx] || m[2];
  return includeYear ? `${day} ${monthName} ${year}` : `${day} ${monthName}`;
}

export function formatTuitionDateShort(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  const monthIdx = parseInt(m[2], 10) - 1;
  const day = parseInt(m[3], 10);
  const monthName = SHORT_MONTH_NAMES[monthIdx] || m[2];
  return `${day} ${monthName}`;
}

export function diffDaysFromTodayIso(targetIso: string, today: Date = new Date()): number {
  const [y1, m1, d1] = formatLocalIsoDate(today).split('-').map(Number);
  const [y2, m2, d2] = targetIso.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / (24 * 60 * 60 * 1000));
}

function decodeHtmlEntities(input: string, preserveNewlines = false): string {
  const decoded = input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&rsquo;|&lsquo;|&#8217;|&#39;/gi, "'")
    .replace(/&ldquo;|&rdquo;|&#8220;|&#8221;/gi, '"')
    .replace(/&ndash;|&#8211;|&mdash;|&#8212;/gi, '–')
    .replace(/&agrave;/gi, 'à')
    .replace(/&egrave;/gi, 'è')
    .replace(/&eacute;/gi, 'é')
    .replace(/&igrave;/gi, 'ì')
    .replace(/&ograve;/gi, 'ò')
    .replace(/&ugrave;/gi, 'ù')
    .replace(/&deg;/gi, '°')
    .replace(/&euro;/gi, '€')
    .replace(/&amp;/gi, '&')
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(parseInt(num, 10)))
    .replace(/\u00a0/g, ' ')
    .replace(/\buna\s+una\b/gi, 'una');

  if (preserveNewlines) {
    return decoded
      .replace(/[ \t\r\f\v]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
  return decoded.replace(/\s+/g, ' ').trim();
}

function stripTags(html: string, preserveNewlines = false): string {
  const withBreaks = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|div|h[1-6]|tr)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '');
  return decodeHtmlEntities(withBreaks, preserveNewlines);
}

function resolveAbsoluteUrl(href: string): string {
  const trimmed = href.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) return `https://www.uniroma1.it${trimmed}`;
  return `https://www.uniroma1.it/${trimmed}`;
}

function extractLinksFromHtml(html: string): TuitionLink[] {
  const links: TuitionLink[] = [];
  const seen = new Set<string>();
  const re = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const url = resolveAbsoluteUrl(m[1]);
    const label = stripTags(m[2], false).trim();
    if (!url || !label || seen.has(url)) continue;
    seen.add(url);
    links.push({ label, url });
  }
  return links;
}

function inferYearForMonth(month: number, startYear: number, endYear: number): number {
  return month >= 8 ? startYear : endYear;
}

function parseItalianDate(
  text: string,
  startYear: number,
  endYear: number
): string | null {
  const cleaned = text
    .toLowerCase()
    .replace(/(\d{1,2})\s*[°º]/g, '$1')
    .trim();

  // Formato numerico DD.MM.YYYY o DD/MM/YYYY
  const numericMatch = cleaned.match(/\b(\d{1,2})[./](\d{1,2})[./](\d{4})\b/);
  if (numericMatch) {
    const day = parseInt(numericMatch[1], 10);
    const month = parseInt(numericMatch[2], 10);
    const year = parseInt(numericMatch[3], 10);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // Formato testuale "25 novembre 2026" o "25 novembre"
  const monthKeys = Object.keys(ITALIAN_MONTHS).join('|');
  const wordRe = new RegExp(
    `\\b(\\d{1,2})\\s+(${monthKeys})\\b(?:\\s+(\\d{4}))?`,
    'i'
  );
  const wordMatch = cleaned.match(wordRe);
  if (wordMatch) {
    const day = parseInt(wordMatch[1], 10);
    const month = ITALIAN_MONTHS[wordMatch[2].toLowerCase()];
    const year = wordMatch[3]
      ? parseInt(wordMatch[3], 10)
      : inferYearForMonth(month, startYear, endYear);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  return null;
}

function extractStrikethroughDateDisplay(rawHtml: string): string | undefined {
  const m = rawHtml.match(/<(?:s|del)\b[^>]*>([\s\S]*?)<\/(?:s|del)>/i);
  if (!m) return undefined;
  const txt = stripTags(m[1], false).trim();
  return txt || undefined;
}

function removeStrikethroughTags(rawHtml: string): string {
  return rawHtml.replace(/<(?:s|del)\b[^>]*>[\s\S]*?<\/(?:s|del)>/gi, ' ');
}

interface ParsedAccordion {
  id: string;
  title: string;
  bodyHtml: string;
  cleanText: string;
  links: TuitionLink[];
}

function extractAccordions(html: string): ParsedAccordion[] {
  const bodyIdx = html.indexOf('field-name-field-body');
  const scope = bodyIdx >= 0 ? html.slice(bodyIdx) : html;
  const navIdx = scope.indexOf('field-name-field-navigazione-interna');
  const trimmedScope = navIdx > 0 ? scope.slice(0, navIdx) : scope;

  const accordions: ParsedAccordion[] = [];
  const headerRe =
    /<h3[^>]*class=["'][^"']*jquery-ui-filter-accordion-header[^"']*["'][^>]*>([\s\S]*?)<\/h3>\s*<div[^>]*class=["'][^"']*jquery-ui-filter-accordion-container[^"']*["'][^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi;

  let m: RegExpExecArray | null;
  let idx = 0;
  while ((m = headerRe.exec(trimmedScope)) !== null) {
    const title = stripTags(m[1], false).trim();
    const bodyHtml = m[2];
    const cleanText = stripTags(removeStrikethroughTags(bodyHtml), true);
    const links = extractLinksFromHtml(bodyHtml);
    if (title) {
      accordions.push({
        id: `acc_${idx++}`,
        title,
        bodyHtml,
        cleanText,
        links,
      });
    }
  }

  return accordions;
}

function detectAcademicYear(
  accordions: ParsedAccordion[],
  fallbackDate: Date = new Date()
): { startYear: number; endYear: number; academicYear: string; slug: string } {
  const allTitlesAndText = accordions
    .map((a) => `${a.title}\n${a.cleanText}`)
    .join('\n');

  // Preferisci l'anno indicato nell'accordion "Scadenze per il YYYY-YYYY"
  const scadenzeAcc = accordions.find((a) => /scadenze/i.test(a.title));
  const candidates = [scadenzeAcc?.title || '', allTitlesAndText];

  for (const text of candidates) {
    const match = text.match(/\b(20\d{2})\s*[-/]\s*(20\d{2})\b/);
    if (match) {
      const y1 = parseInt(match[1], 10);
      const y2 = parseInt(match[2], 10);
      if (y2 === y1 + 1) {
        return {
          startYear: y1,
          endYear: y2,
          academicYear: `${y1}/${y2}`,
          slug: `${y1}-${y2}`,
        };
      }
    }
  }

  const nowYear = fallbackDate.getFullYear();
  const startYear = fallbackDate.getMonth() >= 7 ? nowYear : nowYear - 1;
  const endYear = startYear + 1;
  return {
    startYear,
    endYear,
    academicYear: `${startYear}/${endYear}`,
    slug: `${startYear}-${endYear}`,
  };
}

function classifyGuideCategory(
  title: string
): TuitionGuideSection['category'] {
  const t = title.toLowerCase();
  if (/prorog|avvis|scadenz/.test(t)) return 'notice';
  if (/esoner|esenzion|agevolaz|bors/.test(t)) return 'exemptions';
  if (/isee/.test(t)) return 'isee';
  if (/pagopa|infostud|come pagare/.test(t)) return 'payment';
  if (/import|master|specializzazion|ester/.test(t)) return 'amounts';
  return 'other';
}

function reorganizeParagraphsToBullets(bodyHtml: string): string[] {
  const withoutLinksOnly = removeStrikethroughTags(bodyHtml)
    .replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, '')
    .replace(/<meta[^>]*>/gi, '');

  const rawLines = stripTags(withoutLinksOnly, true)
    .split('\n')
    .map((l) =>
      l
        .replace(/^[•\-\s]+/, '')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((l) => l.length >= 4 && !/^(vai alla pagina|consulta|leggi)/i.test(l));

  // Deduplica righe identiche
  const out: string[] = [];
  const seen = new Set<string>();
  for (const line of rawLines) {
    const key = line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(line);
  }
  return out;
}

export function parseTuitionFeesHtml(
  html: string,
  now: Date = new Date()
): TuitionFeesData | null {
  const accordions = extractAccordions(html);
  if (accordions.length === 0) return null;

  const { startYear, endYear, academicYear, slug } = detectAcademicYear(
    accordions,
    now
  );

  const scadenzeAcc = accordions.find(
    (a) => /^scadenze\b/i.test(a.title) || /scadenze per il/i.test(a.title)
  );
  const prorogaAcc = accordions.find((a) => /prorog/i.test(a.title));
  const iseeAcc = accordions.find((a) => /\bisee\b/i.test(a.title));
  const pagopaAcc = accordions.find((a) => /pagopa/i.test(a.title));

  // Estrai blocchi HTML <p> e <li> dall'accordion Scadenze
  const scadenzeHtml = scadenzeAcc?.bodyHtml || '';
  const scadenzeBlocks = scadenzeHtml
    .split(/<\/(?:p|li)>/i)
    .map((b) => b.trim())
    .filter(Boolean);

  // Percentuali rate (default 30% / 35% / 35% se non trovate)
  let pct1 = '30%';
  let pct2 = '35%';
  let pct3 = '35%';
  const pctBlock = scadenzeBlocks.find((b) => /prima rata/i.test(b) && /%/.test(b));
  if (pctBlock) {
    const pctText = stripTags(pctBlock, false);
    const m1 = pctText.match(/(\d{1,2}%)\s*\(?prima rata\)?/i);
    const m2 = pctText.match(/(\d{1,2}%)\s*\(?seconda rata\)?/i);
    const m3 = pctText.match(/(\d{1,2}%)\s*\(?terza rata\)?/i);
    if (m1) pct1 = m1[1];
    if (m2) pct2 = m2[1];
    if (m3) pct3 = m3[1];
  }

  // Scadenza 1ª rata
  let due1: string | null = null;
  let due1ProroguedFrom: string | undefined;
  const r1Block = scadenzeBlocks.find(
    (b) =>
      /prima rata/i.test(b) &&
      /scadenza|anni successivi|entro/i.test(b) &&
      !/multa|a partire dal/i.test(b)
  );
  if (r1Block) {
    due1ProroguedFrom = extractStrikethroughDateDisplay(r1Block);
    due1 = parseItalianDate(
      stripTags(removeStrikethroughTags(r1Block), false),
      startYear,
      endYear
    );
  }
  if (!due1 && prorogaAcc) {
    const p1 = prorogaAcc.cleanText
      .split('\n')
      .find((l) => /prima rata|anni successivi/i.test(l));
    if (p1) due1 = parseItalianDate(p1, startYear, endYear);
  }

  // Scadenza 2ª rata
  let due2: string | null = null;
  let due2ProroguedFrom: string | undefined;
  const r2Block = scadenzeBlocks.find(
    (b) =>
      /seconda rata/i.test(b) &&
      /va pagata|scade|entro/i.test(b) &&
      !/multa|a partire dal/i.test(b)
  );
  if (r2Block) {
    due2ProroguedFrom = extractStrikethroughDateDisplay(r2Block);
    due2 = parseItalianDate(
      stripTags(removeStrikethroughTags(r2Block), false),
      startYear,
      endYear
    );
  }
  if (!due2 && prorogaAcc) {
    const p2 = prorogaAcc.cleanText
      .split('\n')
      .find((l) => /seconda rata/i.test(l));
    if (p2) due2 = parseItalianDate(p2, startYear, endYear);
  }

  // Scadenza 3ª rata
  let due3: string | null = null;
  let due3ProroguedFrom: string | undefined;
  const r3Block = scadenzeBlocks.find(
    (b) =>
      /terza rata/i.test(b) &&
      /va pagata|scade|entro/i.test(b) &&
      !/multa|a partire dal/i.test(b)
  );
  if (r3Block) {
    due3ProroguedFrom = extractStrikethroughDateDisplay(r3Block);
    due3 = parseItalianDate(
      stripTags(removeStrikethroughTags(r3Block), false),
      startYear,
      endYear
    );
  }
  if (!due3 && prorogaAcc) {
    const p3 = prorogaAcc.cleanText
      .split('\n')
      .find((l) => /terza rata/i.test(l));
    if (p3) due3 = parseItalianDate(p3, startYear, endYear);
  }

  // Verifica ISEE su Infostud
  let dueIsee: string | null = null;
  const iseeCheckBlock = scadenzeBlocks.find(
    (b) => /verifica/i.test(b) && /isee/i.test(b) && /infostud/i.test(b)
  );
  const iseeLateBlock = scadenzeBlocks.find(
    (b) => /acquisire in ritardo/i.test(b) && /isee/i.test(b)
  );
  if (iseeCheckBlock) {
    dueIsee =
      parseItalianDate(
        stripTags(removeStrikethroughTags(iseeCheckBlock), false),
        startYear,
        endYear
      ) || due2;
  } else if (due2) {
    dueIsee = due2;
  }

  // Chiusura pagamenti anno accademico (es. 30 giugno)
  let dueRegolarizzazione: string | null = null;
  const regBlock = scadenzeBlocks.find(
    (b) => /pagamenti dopo il|rate mancanti entro/i.test(b)
  );
  if (regBlock) {
    dueRegolarizzazione = parseItalianDate(
      stripTags(removeStrikethroughTags(regBlock), false),
      startYear,
      endYear
    );
  }

  // Estrai multe (65€ e 130€) per ciascuna rata
  const penaltiesByRata: Record<1 | 2 | 3, TuitionPenaltyInfo[]> = {
    1: [],
    2: [],
    3: [],
  };

  let currentPenaltyAmount: string | null = null;
  for (const block of scadenzeBlocks) {
    const clean = stripTags(removeStrikethroughTags(block), false);
    const amountMatch = clean.match(/multa di\s+(\d+)\s*euro/i);
    if (amountMatch && /pagher[aà]/i.test(clean)) {
      currentPenaltyAmount = `${amountMatch[1]} €`;
      continue;
    }

    if (currentPenaltyAmount && /a partire dal/i.test(clean)) {
      const fromIso = parseItalianDate(clean, startYear, endYear);
      if (!fromIso) continue;
      const rataNum: 1 | 2 | 3 | null = /prima rata/i.test(clean)
        ? 1
        : /seconda rata/i.test(clean)
        ? 2
        : /terza rata/i.test(clean)
        ? 3
        : null;
      if (rataNum) {
        penaltiesByRata[rataNum].push({
          label: `Multa ${currentPenaltyAmount}`,
          fromDateIso: fromIso,
          fromDisplay: formatTuitionDateFull(fromIso),
        });
      }
    }
  }

  // Nota mora ISEE in ritardo
  const iseePenalties: TuitionPenaltyInfo[] = [];
  let iseeLateDetail = '';
  if (iseeLateBlock) {
    const cleanLate = stripTags(removeStrikethroughTags(iseeLateBlock), false);
    iseeLateDetail = cleanLate;
    const firstDate = parseItalianDate(cleanLate, startYear, endYear);
    if (firstDate) {
      iseePenalties.push({
        label: 'Sanzione ISEE (50 € – 100 €)',
        fromDateIso: firstDate,
        fromDisplay: formatTuitionDateFull(firstDate),
        detail: '+2,50 €/giorno fino a max 100 € (cumulabile con sanzioni rate)',
      });
    }
  }

  const pagopaLinks = pagopaAcc?.links || [];
  const iseeLinks = iseeAcc?.links || [];

  const items: TuitionPaymentItem[] = [];

  if (due1) {
    const bullets: string[] = [
      `Quota pari al ${pct1} del contributo unico di iscrizione.`,
    ];
    if (due1ProroguedFrom) {
      bullets.push(`Scadenza prorogata rispetto al ${due1ProroguedFrom}.`);
    }
    bullets.push(
      'Valida per iscrizioni ad anni successivi al primo e corsi con prova di verifica delle conoscenze (per corsi a numero programmato fa fede il bando).'
    );
    bullets.push('I bollettini si generano su Infostud e si pagano esclusivamente tramite PagoPA.');

    items.push({
      id: `${slug}_rata_1`,
      category: 'installment',
      order: 1,
      title: 'Prima rata',
      shortTitle: '1ª rata',
      percentageLabel: `${pct1} del contributo`,
      dueDate: due1,
      dueDisplay: formatTuitionDateFull(due1),
      proroguedFromDisplay: due1ProroguedFrom,
      summary: `${pct1} del contributo unico • Infostud / PagoPA`,
      descriptionBullets: bullets,
      penalties: penaltiesByRata[1],
      links: pagopaLinks,
    });
  }

  if (due2) {
    const bullets: string[] = [
      `Quota pari al ${pct2} del contributo unico di iscrizione.`,
      'Entro la stessa scadenza occorre verificare su Infostud la corretta acquisizione del valore ISEE.',
      'I bollettini si generano su Infostud e si pagano tramite PagoPA.',
    ];
    items.push({
      id: `${slug}_rata_2`,
      category: 'installment',
      order: 2,
      title: 'Seconda rata',
      shortTitle: '2ª rata',
      percentageLabel: `${pct2} del contributo`,
      dueDate: due2,
      dueDisplay: formatTuitionDateFull(due2),
      proroguedFromDisplay: due2ProroguedFrom,
      summary: `${pct2} del contributo unico • Infostud / PagoPA`,
      descriptionBullets: bullets,
      penalties: penaltiesByRata[2],
      links: pagopaLinks,
    });
  }

  if (dueIsee) {
    const bullets: string[] = [
      'Verifica su Infostud la presenza del valore ISEE per il diritto allo studio universitario tramite la funzione "Acquisisci Isee".',
      'Se il valore non compare dopo l\'acquisizione, contatta subito la tua Segreteria amministrativa.',
      'In assenza di ISEE entro la scadenza si applica la fascia massima dei contributi.',
    ];
    if (iseeLateDetail) {
      bullets.push(iseeLateDetail);
    }
    items.push({
      id: `${slug}_isee`,
      category: 'isee',
      order: 3,
      title: 'Verifica ISEE su Infostud',
      shortTitle: 'Verifica ISEE',
      dueDate: dueIsee,
      dueDisplay: formatTuitionDateFull(dueIsee),
      summary: 'Acquisizione ISEE per riduzione contributi',
      descriptionBullets: bullets,
      penalties: iseePenalties,
      links: iseeLinks,
    });
  }

  if (due3) {
    const bullets: string[] = [
      `Quota residua pari al ${pct3} del contributo unico di iscrizione.`,
      'I bollettini si generano su Infostud e si pagano tramite PagoPA.',
    ];
    items.push({
      id: `${slug}_rata_3`,
      category: 'installment',
      order: 4,
      title: 'Terza rata',
      shortTitle: '3ª rata',
      percentageLabel: `${pct3} del contributo`,
      dueDate: due3,
      dueDisplay: formatTuitionDateFull(due3),
      proroguedFromDisplay: due3ProroguedFrom,
      summary: `${pct3} del contributo unico • Infostud / PagoPA`,
      descriptionBullets: bullets,
      penalties: penaltiesByRata[3],
      links: pagopaLinks,
    });
  }

  if (dueRegolarizzazione) {
    const bullets: string[] = [
      'Termine ultimo per regolarizzare eventuali rate mancanti (con relative sanzioni) o acquisire l\'ISEE in ritardo.',
      'Oltre questa data sarà necessario attendere l\'apertura del nuovo anno accademico per regolarizzare la posizione.',
    ];
    items.push({
      id: `${slug}_regolarizzazione`,
      category: 'deadline',
      order: 5,
      title: 'Termine regolarizzazione anno',
      shortTitle: 'Regolarizzazione',
      dueDate: dueRegolarizzazione,
      dueDisplay: formatTuitionDateFull(dueRegolarizzazione),
      summary: 'Chiusura pagamenti tardivi e ISEE in ritardo',
      descriptionBullets: bullets,
      penalties: [],
      links: [],
    });
  }

  items.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.order - b.order);

  // Riorganizza tutti gli altri accordion come guide opzionali pulite
  const guides: TuitionGuideSection[] = accordions
    .filter((acc) => acc !== scadenzeAcc)
    .map((acc) => ({
      id: acc.id,
      title: acc.title,
      category: classifyGuideCategory(acc.title),
      bullets: reorganizeParagraphsToBullets(acc.bodyHtml),
      links: acc.links,
    }))
    .filter((g) => g.bullets.length > 0 || g.links.length > 0);

  return {
    academicYear,
    academicYearSlug: slug,
    sourceUrl: SAPIENZA_TUITION_URL,
    fetchedAt: Date.now(),
    items,
    guides,
  };
}

export async function fetchTuitionFees(
  forceRefresh = false
): Promise<TuitionFeesData | null> {
  if (!forceRefresh && tuitionDataMemoryCache) {
    if (Date.now() - tuitionDataMemoryCache.fetchedAt < TUITION_TTL_MS) {
      return tuitionDataMemoryCache;
    }
  }

  if (!forceRefresh) {
    try {
      const raw = await AsyncStorage.getItem(TUITION_CACHE_KEY);
      if (raw) {
        const cached = JSON.parse(raw) as TuitionFeesData;
        if (
          cached &&
          Array.isArray(cached.items) &&
          cached.items.length > 0 &&
          Date.now() - cached.fetchedAt < TUITION_TTL_MS
        ) {
          tuitionDataMemoryCache = cached;
          return cached;
        }
      }
    } catch {}
  }

  try {
    const resp = await axios.get<string>(SAPIENZA_TUITION_URL, {
      timeout: 12000,
      responseType: 'text',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; StudICI/3.0)',
      },
    });
    if (typeof resp.data === 'string' && resp.data.length > 500) {
      const parsed = parseTuitionFeesHtml(resp.data);
      if (parsed && parsed.items.length > 0) {
        tuitionDataMemoryCache = parsed;
        AsyncStorage.setItem(TUITION_CACHE_KEY, JSON.stringify(parsed)).catch(
          () => {}
        );
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Errore caricamento pagina contributi Sapienza:', err);
  }

  // Fallback cache scaduta se offline
  try {
    const raw = await AsyncStorage.getItem(TUITION_CACHE_KEY);
    if (raw) {
      const stale = JSON.parse(raw) as TuitionFeesData;
      if (stale && Array.isArray(stale.items) && stale.items.length > 0) {
        tuitionDataMemoryCache = stale;
        return stale;
      }
    }
  } catch {}

  return tuitionDataMemoryCache;
}

export async function loadTuitionUserState(): Promise<TuitionUserStateMap> {
  if (tuitionUserStateMemoryCache) {
    return tuitionUserStateMemoryCache;
  }
  try {
    const raw = await AsyncStorage.getItem(TUITION_USER_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as TuitionUserStateMap;
      if (parsed && typeof parsed === 'object') {
        tuitionUserStateMemoryCache = parsed;
        return parsed;
      }
    }
  } catch {}
  tuitionUserStateMemoryCache = {};
  return {};
}

async function saveTuitionUserState(state: TuitionUserStateMap): Promise<void> {
  tuitionUserStateMemoryCache = { ...state };
  try {
    await AsyncStorage.setItem(
      TUITION_USER_STATE_KEY,
      JSON.stringify(tuitionUserStateMemoryCache)
    );
  } catch {}
  notifyTuitionStateChanged();
}

export function computeReminderDateFromDaysBefore(
  dueDateIso: string,
  daysBefore: number,
  hour = 9,
  minute = 0
): Date {
  const [y, m, d] = dueDateIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d, hour, minute, 0, 0);
  dt.setDate(dt.getDate() - daysBefore);
  return dt;
}

async function deleteSingleAppleReminder(id?: string): Promise<void> {
  if (Platform.OS !== 'ios' || !id) return;
  let deletedNative = false;
  if (StudICIAlarms?.deleteStrikeReminder) {
    try {
      deletedNative = await StudICIAlarms.deleteStrikeReminder(id);
    } catch {}
  }
  if (!deletedNative) {
    try {
      await Calendar.deleteReminderAsync(id);
    } catch {}
  }
}

async function cancelTuitionAlerts(entry?: TuitionUserItemState): Promise<void> {
  if (!entry) return;
  if (entry.calendarEventId) {
    try {
      await Calendar.deleteEventAsync(entry.calendarEventId, {
        futureEvents: false,
      });
    } catch {}
  }
  if (Platform.OS === 'ios') {
    await Promise.all([
      deleteSingleAppleReminder(entry.appleReminderId),
      deleteSingleAppleReminder(entry.earlyAppleReminderId),
    ]);
  }
  if (entry.notificationId) {
    try {
      await Notifications.cancelScheduledNotificationAsync(entry.notificationId);
    } catch {}
  }
  if (Array.isArray(entry.notificationIds)) {
    for (const nid of entry.notificationIds) {
      try {
        await Notifications.cancelScheduledNotificationAsync(nid);
      } catch {}
    }
  }
}

export const DEFAULT_INSTALLMENT_DAYS_BEFORE = [2, 1];

async function scheduleTuitionAlerts(
  item: TuitionPaymentItem,
  academicYear: string,
  daysBeforeList: number[],
  existing?: TuitionUserItemState,
  requestPermissionsIfNeeded = true
): Promise<{
  ok: boolean;
  backend?: 'apple_calendar' | 'local_notification';
  calendarEventId?: string;
  notificationIds?: string[];
  scheduledDaysBefore?: number[];
  scheduledDatesIso?: string[];
  reason?: string;
}> {
  const uniqueDays = Array.from(
    new Set(daysBeforeList.filter((d) => Number.isFinite(d) && d >= 0))
  ).sort((a, b) => b - a); // ordine cronologico (es. 7 -> 2 -> 1 -> 0)

  const validPairs = uniqueDays
    .map((daysBefore) => ({
      daysBefore,
      date: computeReminderDateFromDaysBefore(item.dueDate, daysBefore, 9, 0),
    }))
    .filter((p) => !isNaN(p.date.getTime()) && p.date.getTime() > Date.now() - 60_000);

  if (validPairs.length === 0) {
    return { ok: false, reason: 'Tutte le date selezionate sono già trascorse.' };
  }

  await cancelTuitionAlerts(existing);

  const [dueY, dueM, dueD] = item.dueDate.split('-').map(Number);
  const startOfDueDay = new Date(dueY, dueM - 1, dueD, 0, 0, 0, 0);
  const endOfDueDay = new Date(dueY, dueM - 1, dueD + 1, 0, 0, 0, 0);

  const alarms: Calendar.Alarm[] = validPairs.map((p) => ({
    relativeOffset: Math.round(
      (p.date.getTime() - startOfDueDay.getTime()) / 60_000
    ),
  }));

  const title = `Sapienza · ${item.title}`;
  const penaltyLine =
    item.penalties.length > 0
      ? `\n${item.penalties.map((p) => `${p.label} dal ${p.fromDisplay}`).join(' · ')}`
      : '';
  const notes = `Scadenza: ${item.dueDisplay} (A.A. ${academicYear})\n${item.summary}${penaltyLine}\nBollettini su Infostud / PagoPA`;

  let calendarEventId: string | undefined;

  // 1. Crea un singolo evento tutto il giorno con tutti gli allarmi nativi (multi-avviso)
  try {
    const isAvailable = await Calendar.isAvailableAsync();
    if (isAvailable) {
      let granted =
        (await Calendar.getCalendarPermissionsAsync()).status === 'granted';
      if (!granted && requestPermissionsIfNeeded) {
        const req = await Calendar.requestCalendarPermissionsAsync();
        granted = req.status === 'granted';
      }
      if (granted) {
        const { targetCalendarId } = await ensureManagedStrikeCalendar();
        if (targetCalendarId) {
          const tz =
            Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Rome';
          calendarEventId = await Calendar.createEventAsync(targetCalendarId, {
            title,
            notes,
            url: SAPIENZA_TUITION_URL,
            startDate: startOfDueDay,
            endDate: endOfDueDay,
            allDay: true,
            timeZone: tz,
            alarms,
          });
        }
      }
    }
  } catch (err) {
    console.warn('Errore creazione evento calendario rata:', err);
  }

  // 2. Fallback: notifiche locali se il calendario non è disponibile o senza permessi
  let notificationIds: string[] | undefined;
  if (!calendarEventId) {
    try {
      const perms = await Notifications.getPermissionsAsync();
      let granted = perms.status === 'granted';
      if (!granted && requestPermissionsIfNeeded) {
        const req = await Notifications.requestPermissionsAsync();
        granted = req.status === 'granted';
      }
      if (granted) {
        const scheduledIds: string[] = [];
        for (const p of validPairs) {
          const leadLabel =
            p.daysBefore > 0
              ? p.daysBefore === 1
                ? ' (domani)'
                : ` (tra ${p.daysBefore} giorni)`
              : '';
          const nid = await Notifications.scheduleNotificationAsync({
            content: {
              title,
              body: `Scadenza ${item.dueDisplay}${leadLabel} · ${item.summary}`,
              sound: true,
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: p.date,
            },
          });
          scheduledIds.push(nid);
        }
        notificationIds = scheduledIds;
      } else {
        return {
          ok: false,
          reason:
            'Concedi i permessi a Calendario o Notifiche dalle Impostazioni del dispositivo per attivare gli avvisi.',
        };
      }
    } catch (err) {
      console.warn('Errore programmazione notifica locale rata:', err);
      return {
        ok: false,
        reason: 'Impossibile programmare l\'avviso sul dispositivo.',
      };
    }
  }

  return {
    ok: true,
    backend: calendarEventId ? 'apple_calendar' : 'local_notification',
    calendarEventId,
    notificationIds,
    scheduledDaysBefore: validPairs.map((p) => p.daysBefore),
    scheduledDatesIso: validPairs.map((p) => p.date.toISOString()),
  };
}

export async function ensureDefaultInstallmentAlerts(
  data: TuitionFeesData | null
): Promise<TuitionUserStateMap> {
  const current = { ...(await loadTuitionUserState()) };
  if (!data || data.items.length === 0) return current;

  let changed = false;
  for (const item of data.items) {
    if (item.category !== 'installment') continue;
    const prev = current[item.id];
    // Non sovrascrivere se l'utente ha già pagato, già configurato o rimosso l'avviso
    if (prev && (prev.paid || prev.reminderEnabled || prev.userDismissedDefault)) {
      continue;
    }
    const validDefaults = DEFAULT_INSTALLMENT_DAYS_BEFORE.filter(
      (d) =>
        computeReminderDateFromDaysBefore(item.dueDate, d, 9, 0).getTime() >
        Date.now() + 60_000
    );
    if (validDefaults.length === 0) continue;

    // Non forza il popup permessi di sistema: se il permesso è già concesso crea subito l'evento
    const res = await scheduleTuitionAlerts(
      item,
      data.academicYear,
      validDefaults,
      prev,
      false
    );
    if (res.ok && res.scheduledDaysBefore && res.scheduledDatesIso) {
      current[item.id] = {
        ...(prev || { paid: false, reminderEnabled: false }),
        reminderEnabled: true,
        reminderDaysBefore: res.scheduledDaysBefore[0],
        reminderDaysBeforeList: res.scheduledDaysBefore,
        reminderDateIso: res.scheduledDatesIso[0],
        reminderDatesIso: res.scheduledDatesIso,
        calendarEventId: res.calendarEventId,
        notificationId: res.notificationIds?.[0],
        notificationIds: res.notificationIds,
      };
      changed = true;
    }
  }

  if (changed) {
    await saveTuitionUserState(current);
  }
  return current;
}

export async function toggleTuitionItemPaid(
  item: TuitionPaymentItem,
  academicYear: string
): Promise<TuitionUserStateMap> {
  const current = { ...(await loadTuitionUserState()) };
  const prev = current[item.id] || { paid: false, reminderEnabled: false };
  const nextPaid = !prev.paid;

  const updated: TuitionUserItemState = {
    ...prev,
    paid: nextPaid,
    paidAt: nextPaid ? new Date().toISOString() : undefined,
  };

  if (nextPaid) {
    await cancelTuitionAlerts(prev);
    updated.calendarEventId = undefined;
    updated.appleReminderId = undefined;
    updated.earlyAppleReminderId = undefined;
    updated.notificationId = undefined;
    updated.notificationIds = undefined;
  } else if (prev.reminderEnabled) {
    const daysList =
      prev.reminderDaysBeforeList && prev.reminderDaysBeforeList.length > 0
        ? prev.reminderDaysBeforeList
        : typeof prev.reminderDaysBefore === 'number'
        ? [prev.reminderDaysBefore]
        : DEFAULT_INSTALLMENT_DAYS_BEFORE;
    const res = await scheduleTuitionAlerts(
      item,
      academicYear,
      daysList,
      prev,
      true
    );
    if (res.ok && res.scheduledDaysBefore && res.scheduledDatesIso) {
      updated.reminderDaysBefore = res.scheduledDaysBefore[0];
      updated.reminderDaysBeforeList = res.scheduledDaysBefore;
      updated.reminderDateIso = res.scheduledDatesIso[0];
      updated.reminderDatesIso = res.scheduledDatesIso;
      updated.calendarEventId = res.calendarEventId;
      updated.notificationId = res.notificationIds?.[0];
      updated.notificationIds = res.notificationIds;
    }
  }

  current[item.id] = updated;
  await saveTuitionUserState(current);
  return current;
}

export async function setTuitionItemReminders(
  item: TuitionPaymentItem,
  academicYear: string,
  enabled: boolean,
  daysBeforeList?: number[]
): Promise<{
  state: TuitionUserStateMap;
  ok: boolean;
  backend?: 'apple_calendar' | 'local_notification';
  reason?: string;
}> {
  const current = { ...(await loadTuitionUserState()) };
  const prev = current[item.id] || { paid: false, reminderEnabled: false };

  if (!enabled || !daysBeforeList || daysBeforeList.length === 0) {
    await cancelTuitionAlerts(prev);
    current[item.id] = {
      ...prev,
      reminderEnabled: false,
      userDismissedDefault: true,
      reminderDaysBefore: undefined,
      reminderDaysBeforeList: undefined,
      reminderDateIso: undefined,
      reminderDatesIso: undefined,
      calendarEventId: undefined,
      appleReminderId: undefined,
      earlyAppleReminderId: undefined,
      notificationId: undefined,
      notificationIds: undefined,
    };
    await saveTuitionUserState(current);
    return { state: current, ok: true };
  }

  const res = await scheduleTuitionAlerts(
    item,
    academicYear,
    daysBeforeList,
    prev,
    true
  );
  if (!res.ok || !res.scheduledDaysBefore || !res.scheduledDatesIso) {
    return { state: current, ok: false, reason: res.reason };
  }

  current[item.id] = {
    ...prev,
    reminderEnabled: true,
    userDismissedDefault: false,
    reminderDaysBefore: res.scheduledDaysBefore[0],
    reminderDaysBeforeList: res.scheduledDaysBefore,
    reminderDateIso: res.scheduledDatesIso[0],
    reminderDatesIso: res.scheduledDatesIso,
    calendarEventId: res.calendarEventId,
    appleReminderId: undefined,
    earlyAppleReminderId: undefined,
    notificationId: res.notificationIds?.[0],
    notificationIds: res.notificationIds,
  };
  await saveTuitionUserState(current);
  return { state: current, ok: true, backend: res.backend };
}

export function getTuitionSummary(
  data: TuitionFeesData | null,
  userState: TuitionUserStateMap,
  now: Date = new Date()
): TuitionSummary {
  if (!data || data.items.length === 0) {
    return {
      totalInstallments: 0,
      paidInstallments: 0,
      totalTracked: 0,
      paidTracked: 0,
      activeRemindersCount: 0,
      subtitle: 'Scadenze rate, ISEE e agevolazioni Sapienza',
      badgeTone: 'neutral',
    };
  }

  const installments = data.items.filter((i) => i.category === 'installment');
  const paidInstallments = installments.filter(
    (i) => Boolean(userState[i.id]?.paid)
  ).length;

  const totalTracked = data.items.length;
  const paidTracked = data.items.filter((i) => Boolean(userState[i.id]?.paid)).length;
  const activeRemindersCount = data.items.filter(
    (i) => Boolean(userState[i.id]?.reminderEnabled && !userState[i.id]?.paid)
  ).length;

  // Trova la prossima scadenza non ancora segnata come pagata (priorità alle rate/ISEE)
  const unpaid = data.items
    .filter((i) => !userState[i.id]?.paid)
    .map((item) => ({ item, daysUntil: diffDaysFromTodayIso(item.dueDate, now) }));

  // Preferisci la prima futura o la più vicina scaduta tra rate/ISEE
  const unpaidPrimary = unpaid.filter((u) => u.item.category !== 'deadline');
  const pool = unpaidPrimary.length > 0 ? unpaidPrimary : unpaid;
  const nextFuture = pool.find((u) => u.daysUntil >= 0);
  const nextOverdue = pool.find((u) => u.daysUntil < 0);
  const nextUnpaidItem = nextOverdue || nextFuture;

  if (installments.length > 0 && paidInstallments === installments.length) {
    return {
      totalInstallments: installments.length,
      paidInstallments,
      totalTracked,
      paidTracked,
      activeRemindersCount,
      nextUnpaidItem,
      subtitle: `Tutte le ${installments.length} rate pagate • A.A. ${data.academicYear}`,
      badgeText: 'In regola',
      badgeTone: 'success',
    };
  }

  if (nextUnpaidItem) {
    const { item, daysUntil } = nextUnpaidItem;
    const paidPrefix =
      installments.length > 0
        ? `${paidInstallments}/${installments.length} pagate • `
        : '';

    if (daysUntil < 0) {
      return {
        totalInstallments: installments.length,
        paidInstallments,
        totalTracked,
        paidTracked,
        activeRemindersCount,
        nextUnpaidItem,
        subtitle: `${paidPrefix}${item.shortTitle} scaduta il ${formatTuitionDateShort(item.dueDate)}`,
        badgeText: 'Scaduta',
        badgeTone: 'danger',
      };
    }

    if (daysUntil === 0) {
      return {
        totalInstallments: installments.length,
        paidInstallments,
        totalTracked,
        paidTracked,
        activeRemindersCount,
        nextUnpaidItem,
        subtitle: `${paidPrefix}${item.shortTitle} scade oggi`,
        badgeText: 'Oggi',
        badgeTone: 'danger',
      };
    }

    if (daysUntil <= 10) {
      return {
        totalInstallments: installments.length,
        paidInstallments,
        totalTracked,
        paidTracked,
        activeRemindersCount,
        nextUnpaidItem,
        subtitle: `${paidPrefix}${item.shortTitle} tra ${daysUntil}g (${formatTuitionDateShort(item.dueDate)})`,
        badgeText: `Tra ${daysUntil}g`,
        badgeTone: 'warning',
      };
    }

    return {
      totalInstallments: installments.length,
      paidInstallments,
      totalTracked,
      paidTracked,
      activeRemindersCount,
      nextUnpaidItem,
      subtitle: `${paidPrefix}${item.shortTitle} · ${formatTuitionDateShort(item.dueDate)}`,
      badgeText: `Tra ${daysUntil}g`,
      badgeTone: 'accent',
    };
  }

  return {
    totalInstallments: installments.length,
    paidInstallments,
    totalTracked,
    paidTracked,
    activeRemindersCount,
    subtitle: `A.A. ${data.academicYear}`,
    badgeTone: 'neutral',
  };
}
