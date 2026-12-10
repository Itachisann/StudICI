import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ResolvedClassroom,
  resolveSapienzaBuildingByCode,
} from './classroomLocations';

export const SAPIENZA_ROOMS_PDF_URL =
  'https://web.uniroma1.it/gareappalti/sites/default/files/Allegato_Elenco_Aule.pdf';

const STORAGE_KEY = '@studici_eng_classrooms_catalog_v1';
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 giorni

/** Codici edificio ufficiali delle sedi di Ingegneria Sapienza (ICI + I3S + Latina) */
const ENGINEERING_BUILDING_CODES = new Set<string>([
  'RM002', 'RM004', 'RM005', 'RM006', 'RM014', 'RM015', 'RM017', // Plesso Scarpa / Ex ABC
  'RM018', // Castro Laurenziano (Aule L di Ingegneria)
  'RM025', // Polo Tiburtina
  'RM031', 'RM032', 'RM033', 'RM034', 'RM035', 'RM036', 'RM037', 'RM038', 'RM039', // San Pietro in Vincoli
  'RM041', // Sette Sale / Centro Studi
  'RM081', // Progetto San Marco (Aerospaziale)
  'RM102', // Facoltà I3S (Via Ariosto)
  'LT005', // Ingegneria Civile e Industriale (Latina)
]);

interface StoredCatalogPayload {
  savedAt: number;
  sourceUrl: string;
  rooms: ResolvedClassroom[];
}

let memoryCatalog: ResolvedClassroom[] | null = null;
let inFlightPromise: Promise<ResolvedClassroom[]> | null = null;

// ─────────────────────────────────────────────────────────────────────────────
// Pure-JS RFC 1950/1951 Zlib Inflate (zero dipendenze, compatibile Hermes/iOS/Android)
// ─────────────────────────────────────────────────────────────────────────────

const LEN_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31,
  35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258,
];
const LEN_EXTRA = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2,
  3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
];
const DIST_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193,
  257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577,
];
const DIST_EXTRA = [
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6,
  7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13,
];
const CL_ORDER = [
  16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15,
];

interface HuffTable {
  counts: Int32Array;
  symbols: Int32Array;
  maxBits: number;
}

function buildHuffman(lengths: Int32Array | number[], numSymbols: number): HuffTable {
  const counts = new Int32Array(16);
  let maxBits = 0;
  for (let i = 0; i < numSymbols; i++) {
    const len = lengths[i];
    if (len > 0) {
      counts[len]++;
      if (len > maxBits) maxBits = len;
    }
  }
  const offsets = new Int32Array(16);
  let total = 0;
  for (let b = 1; b <= 15; b++) {
    offsets[b] = total;
    total += counts[b];
  }
  const symbols = new Int32Array(total);
  for (let i = 0; i < numSymbols; i++) {
    const len = lengths[i];
    if (len > 0) {
      symbols[offsets[len]++] = i;
    }
  }
  return { counts, symbols, maxBits };
}

let fixedLitTable: HuffTable | null = null;
let fixedDistTable: HuffTable | null = null;

function getFixedTables(): { lit: HuffTable; dist: HuffTable } {
  if (!fixedLitTable || !fixedDistTable) {
    const litLens = new Int32Array(288);
    for (let i = 0; i <= 143; i++) litLens[i] = 8;
    for (let i = 144; i <= 255; i++) litLens[i] = 9;
    for (let i = 256; i <= 279; i++) litLens[i] = 7;
    for (let i = 280; i <= 287; i++) litLens[i] = 8;
    const distLens = new Int32Array(32).fill(5);
    fixedLitTable = buildHuffman(litLens, 288);
    fixedDistTable = buildHuffman(distLens, 32);
  }
  return { lit: fixedLitTable, dist: fixedDistTable };
}

function inflateZlib(src: Uint8Array): Uint8Array | null {
  if (src.length < 6) return null;
  const cmf = src[0];
  const flg = src[1];
  if ((cmf & 0x0f) !== 8) return null;
  if (((cmf << 8) + flg) % 31 !== 0) return null;

  let pos = (flg & 0x20) ? 6 : 2;
  let bitBuf = 0;
  let bitCnt = 0;

  const readBits = (n: number): number => {
    while (bitCnt < n) {
      if (pos >= src.length) return -1;
      bitBuf |= src[pos++] << bitCnt;
      bitCnt += 8;
    }
    const val = bitBuf & ((1 << n) - 1);
    bitBuf >>>= n;
    bitCnt -= n;
    return val;
  };

  const decodeSym = (tbl: HuffTable): number => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len <= tbl.maxBits; len++) {
      const bit = readBits(1);
      if (bit < 0) return -1;
      code |= bit;
      const count = tbl.counts[len];
      if (code - count < first) {
        return tbl.symbols[index + (code - first)];
      }
      index += count;
      first = (first + count) << 1;
      code <<= 1;
    }
    return -1;
  };

  let out = new Uint8Array(Math.max(4096, src.length * 4));
  let outLen = 0;

  const ensureCap = (extra: number) => {
    if (outLen + extra <= out.length) return;
    let newCap = out.length * 2;
    while (newCap < outLen + extra) newCap *= 2;
    const next = new Uint8Array(newCap);
    next.set(out.subarray(0, outLen));
    out = next;
  };

  let bfinal = 0;
  while (!bfinal) {
    bfinal = readBits(1);
    const btype = readBits(2);
    if (bfinal < 0 || btype < 0) return null;

    if (btype === 0) {
      // Stored block
      bitBuf = 0;
      bitCnt = 0;
      if (pos + 4 > src.length) return null;
      const len = src[pos] | (src[pos + 1] << 8);
      pos += 4;
      if (pos + len > src.length) return null;
      ensureCap(len);
      out.set(src.subarray(pos, pos + len), outLen);
      outLen += len;
      pos += len;
    } else if (btype === 1 || btype === 2) {
      let litTbl: HuffTable;
      let distTbl: HuffTable;
      if (btype === 1) {
        const ft = getFixedTables();
        litTbl = ft.lit;
        distTbl = ft.dist;
      } else {
        const hlit = readBits(5) + 257;
        const hdist = readBits(5) + 1;
        const hclen = readBits(4) + 4;
        if (hlit < 257 || hdist < 1 || hclen < 4) return null;
        const clLens = new Int32Array(19);
        for (let i = 0; i < hclen; i++) {
          const v = readBits(3);
          if (v < 0) return null;
          clLens[CL_ORDER[i]] = v;
        }
        const clTbl = buildHuffman(clLens, 19);
        const totalLens = hlit + hdist;
        const allLens = new Int32Array(totalLens);
        let idx = 0;
        while (idx < totalLens) {
          const sym = decodeSym(clTbl);
          if (sym < 0) return null;
          if (sym < 16) {
            allLens[idx++] = sym;
          } else if (sym === 16) {
            const rep = readBits(2) + 3;
            const prev = idx > 0 ? allLens[idx - 1] : 0;
            for (let r = 0; r < rep && idx < totalLens; r++) allLens[idx++] = prev;
          } else if (sym === 17) {
            const rep = readBits(3) + 3;
            idx += rep;
          } else if (sym === 18) {
            const rep = readBits(7) + 11;
            idx += rep;
          }
        }
        litTbl = buildHuffman(allLens.subarray(0, hlit), hlit);
        distTbl = buildHuffman(allLens.subarray(hlit, totalLens), hdist);
      }

      while (true) {
        const sym = decodeSym(litTbl);
        if (sym < 0) return null;
        if (sym < 256) {
          ensureCap(1);
          out[outLen++] = sym;
        } else if (sym === 256) {
          break;
        } else {
          const lenIdx = sym - 257;
          if (lenIdx < 0 || lenIdx >= LEN_BASE.length) return null;
          const length = LEN_BASE[lenIdx] + (LEN_EXTRA[lenIdx] ? readBits(LEN_EXTRA[lenIdx]) : 0);
          const distSym = decodeSym(distTbl);
          if (distSym < 0 || distSym >= DIST_BASE.length) return null;
          const distance =
            DIST_BASE[distSym] + (DIST_EXTRA[distSym] ? readBits(DIST_EXTRA[distSym]) : 0);
          if (distance > outLen) return null;
          ensureCap(length);
          for (let k = 0; k < length; k++) {
            out[outLen] = out[outLen - distance];
            outLen++;
          }
        }
      }
    } else {
      return null;
    }
  }

  return out.subarray(0, outLen);
}

// ─────────────────────────────────────────────────────────────────────────────
// Parser tabellare per Allegato_Elenco_Aule.pdf (solo edifici di Ingegneria)
// ─────────────────────────────────────────────────────────────────────────────

const CP1252_EXTRA: Record<number, string> = {
  0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡',
  0x88: 'ˆ', 0x89: '‰', 0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ', 0x8e: 'Ž', 0x91: '‘',
  0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—', 0x98: '˜',
  0x99: '™', 0x9a: 'š', 0x9b: '›', 0x9c: 'œ', 0x9e: 'ž', 0x9f: 'Ÿ',
};

function decodePdfLiteral(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw.charCodeAt(i);
    if (ch === 0x5c && i + 1 < raw.length) {
      const nxt = raw.charCodeAt(i + 1);
      if (nxt >= 0x30 && nxt <= 0x37) {
        let oct = raw[i + 1];
        let j = i + 2;
        while (j < raw.length && j < i + 4 && raw.charCodeAt(j) >= 0x30 && raw.charCodeAt(j) <= 0x37) {
          oct += raw[j++];
        }
        const byteVal = parseInt(oct, 8);
        out += CP1252_EXTRA[byteVal] ?? String.fromCharCode(byteVal);
        i = j - 1;
        continue;
      }
      if (nxt === 0x6e) out += '\n';
      else if (nxt === 0x72) out += '\r';
      else if (nxt === 0x74) out += '\t';
      else out += CP1252_EXTRA[nxt] ?? String.fromCharCode(nxt);
      i++;
    } else {
      out += CP1252_EXTRA[ch] ?? String.fromCharCode(ch);
    }
  }
  return out;
}

function bytesToLatin1(bytes: Uint8Array): string {
  const CHUNK = 16384;
  let result = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(bytes.length, i + CHUNK));
    result += String.fromCharCode.apply(null, Array.from(slice));
  }
  return result;
}

function extractTextFromBtBlock(block: string): string {
  let text = '';
  const regex = /\[([\s\S]*?)\]\s*TJ|\(([^()]*(?:\\.[^()]*)*)\)\s*Tj/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(block)) !== null) {
    if (m[1] !== undefined) {
      const inner = m[1];
      const strRe = /\(([^()]*(?:\\.[^()]*)*)\)/g;
      let sm: RegExpExecArray | null;
      while ((sm = strRe.exec(inner)) !== null) {
        text += decodePdfLiteral(sm[1]);
      }
    } else if (m[2] !== undefined) {
      text += decodePdfLiteral(m[2]);
    }
  }
  return text;
}

export function parseEngineeringClassroomsFromPdfBuffer(buffer: ArrayBuffer): ResolvedClassroom[] {
  const pdfBytes = new Uint8Array(buffer);
  const latin1 = bytesToLatin1(pdfBytes);

  // Trova tutti gli stream compressi del PDF
  const streamMarker = 'stream';
  const endMarker = 'endstream';
  const results: ResolvedClassroom[] = [];
  const seen = new Set<string>();

  let searchPos = 0;
  while (searchPos < latin1.length) {
    const sIdx = latin1.indexOf(streamMarker, searchPos);
    if (sIdx < 0) break;
    let dataStart = sIdx + streamMarker.length;
    if (latin1[dataStart] === '\r' && latin1[dataStart + 1] === '\n') dataStart += 2;
    else if (latin1[dataStart] === '\n') dataStart += 1;
    else {
      searchPos = dataStart;
      continue;
    }

    const eIdx = latin1.indexOf(endMarker, dataStart);
    if (eIdx < 0) break;
    searchPos = eIdx + endMarker.length;

    let dataEnd = eIdx;
    while (dataEnd > dataStart && (pdfBytes[dataEnd - 1] === 0x0a || pdfBytes[dataEnd - 1] === 0x0d)) {
      dataEnd--;
    }

    const rawStream = pdfBytes.subarray(dataStart, dataEnd);
    const inflated = inflateZlib(rawStream);
    if (!inflated) continue;
    const dec = bytesToLatin1(inflated);
    if (!dec.includes('BT') || !dec.includes('ET')) continue;

    // Rileva le righe orizzontali della griglia tabellare
    const yLines = new Set<number>();
    const rectRe = /([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)\s+re\b/g;
    let rm: RegExpExecArray | null;
    while ((rm = rectRe.exec(dec)) !== null) {
      const y = parseFloat(rm[2]);
      const w = parseFloat(rm[3]);
      const h = parseFloat(rm[4]);
      if (w > 120 && h < 3 && !Number.isNaN(y)) {
        yLines.add(Math.round(y * 10) / 10);
      }
    }
    if (yLines.size < 2) continue;

    // Estrae tutti i blocchi testo BT ... ET con coordinate Tm
    const items: { x: number; y: number; txt: string }[] = [];
    const btRe = /BT([\s\S]*?)ET/g;
    let bm: RegExpExecArray | null;
    while ((bm = btRe.exec(dec)) !== null) {
      const blk = bm[1];
      const tm = /[\d.\-]+\s+[\d.\-]+\s+[\d.\-]+\s+[\d.\-]+\s+([\d.\-]+)\s+([\d.\-]+)\s+Tm/.exec(blk);
      if (!tm) continue;
      const x = parseFloat(tm[1]);
      const y = parseFloat(tm[2]);
      const txt = extractTextFromBtBlock(blk).trim();
      if (txt && !Number.isNaN(x) && !Number.isNaN(y)) {
        items.push({ x, y, txt });
      }
    }
    if (items.length === 0) continue;

    const sortedYs = [820.0, ...Array.from(yLines).sort((a, b) => b - a), 0.0];

    for (let i = 0; i < sortedYs.length - 1; i++) {
      const yTop = sortedYs[i];
      const yBot = sortedYs[i + 1];
      if (yTop - yBot < 6) continue;

      const col1: { y: number; x: number; txt: string }[] = [];
      const col2: { y: number; x: number; txt: string }[] = [];
      for (const it of items) {
        if (it.y >= yBot - 1.5 && it.y <= yTop + 1.5) {
          if (it.x < 218) col1.push(it);
          else if (it.x < 354) col2.push(it);
        }
      }
      if (col1.length === 0 || col2.length === 0) continue;

      const sortCell = (arr: { y: number; x: number; txt: string }[]) =>
        arr
          .sort((a, b) => Math.round(b.y * 10) - Math.round(a.y * 10) || a.x - b.x)
          .map((v) => v.txt)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();

      const c1 = sortCell(col1);
      const c2 = sortCell(col2);
      if (!c1 || c1.toLowerCase().startsWith('nome edificio')) continue;

      const codeMatch = c1.match(/^([A-Z]{2}\d{3})\b/i);
      if (!codeMatch) continue;
      const bCode = codeMatch[1].toUpperCase();
      if (!ENGINEERING_BUILDING_CODES.has(bCode)) continue;

      let roomName = c2.trim();
      if (!roomName || /^(?:s\.?n\.?|-)$/i.test(roomName)) continue;
      if (/^aula\s+/i.test(roomName)) {
        roomName = 'Aula ' + roomName.slice(5).trim();
      } else if (/^aula$/i.test(roomName)) {
        continue;
      }

      const dedupKey = `${bCode}|${roomName.toLowerCase()}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);

      const bInfo = resolveSapienzaBuildingByCode(bCode);
      results.push({
        displayName: roomName,
        buildingName: `Edificio ${bCode}`,
        buildingCode: bCode,
        address: bInfo?.address || '',
        campus: bInfo?.campus,
        latitude: bInfo?.latitude,
        longitude: bInfo?.longitude,
      });
    }
  }

  return results.sort((a, b) =>
    a.displayName.localeCompare(b.displayName, 'it', {
      numeric: true,
      sensitivity: 'base',
    })
  );
}

export function getCachedEngineeringClassroomsSync(): ResolvedClassroom[] {
  return memoryCatalog || [];
}

export async function fetchEngineeringClassroomsCatalog(
  forceRefresh = false
): Promise<ResolvedClassroom[]> {
  if (!forceRefresh && memoryCatalog && memoryCatalog.length > 0) {
    return memoryCatalog;
  }

  if (!forceRefresh) {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed: StoredCatalogPayload = JSON.parse(raw);
        if (
          parsed &&
          Array.isArray(parsed.rooms) &&
          parsed.rooms.length > 0 &&
          typeof parsed.savedAt === 'number' &&
          Date.now() - parsed.savedAt < CACHE_TTL_MS
        ) {
          memoryCatalog = parsed.rooms;
          return parsed.rooms;
        }
      }
    } catch {}
  }

  if (inFlightPromise) return inFlightPromise;

  inFlightPromise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(SAPIENZA_ROOMS_PDF_URL, {
        signal: controller.signal,
        headers: { Accept: 'application/pdf,*/*' },
      });
      clearTimeout(timer);
      if (!res.ok) {
        return memoryCatalog || [];
      }
      const buf = await res.arrayBuffer();
      const parsedRooms = parseEngineeringClassroomsFromPdfBuffer(buf);
      if (parsedRooms.length > 0) {
        memoryCatalog = parsedRooms;
        const payload: StoredCatalogPayload = {
          savedAt: Date.now(),
          sourceUrl: SAPIENZA_ROOMS_PDF_URL,
          rooms: parsedRooms,
        };
        AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(payload)).catch(() => {});
        return parsedRooms;
      }
      return memoryCatalog || [];
    } catch {
      clearTimeout(timer);
      return memoryCatalog || [];
    } finally {
      inFlightPromise = null;
    }
  })();

  return inFlightPromise;
}
