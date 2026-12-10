import { Linking } from 'react-native';

export interface BuildingInfo {
  code: string;
  name: string;
  address: string;
  campus: string;
  latitude: number;
  longitude: number;
}

export const SAPIENZA_BUILDINGS: Record<string, BuildingInfo> = {
  RM002: { code: 'RM002', name: 'Edificio RM002', address: 'Via Antonio Scarpa 16, 00161 Roma', campus: 'Plesso Scarpa', latitude: 41.90583, longitude: 12.51803 },
  RM004: { code: 'RM004', name: 'Edificio RM004', address: 'Via Antonio Scarpa 16, 00161 Roma', campus: 'Plesso Scarpa', latitude: 41.90583, longitude: 12.51803 },
  RM005: { code: 'RM005', name: 'Edificio RM005', address: 'Via Antonio Scarpa 14, 00161 Roma', campus: 'Plesso Scarpa', latitude: 41.90610, longitude: 12.51810 },
  RM006: { code: 'RM006', name: 'Edificio RM006', address: 'Via Antonio Scarpa 14, 00161 Roma', campus: 'Plesso Scarpa', latitude: 41.90610, longitude: 12.51810 },
  RM014: { code: 'RM014', name: 'Edificio RM014', address: 'Via Antonio Scarpa 14, 00161 Roma', campus: 'Plesso Scarpa', latitude: 41.90610, longitude: 12.51810 },
  RM015: { code: 'RM015', name: 'Edificio RM015', address: 'Via Antonio Scarpa 14, 00161 Roma', campus: 'Plesso Scarpa', latitude: 41.90610, longitude: 12.51810 },
  RM017: { code: 'RM017', name: 'Edificio RM017', address: 'Via Antonio Scarpa 14, 00161 Roma', campus: 'Plesso Scarpa', latitude: 41.90610, longitude: 12.51810 },
  RM018: { code: 'RM018', name: 'Edificio RM018', address: 'Via del Castro Laurenziano 7a, 00161 Roma', campus: 'Campus Castro Laurenziano', latitude: 41.90561, longitude: 12.51786 },
  RM019: { code: 'RM019', name: 'Edificio RM019', address: 'Via del Castro Laurenziano 9, 00161 Roma', campus: 'Campus Castro Laurenziano', latitude: 41.90642, longitude: 12.51875 },
  RM020: { code: 'RM020', name: 'Edificio RM020', address: 'Via del Castro Laurenziano 9, 00161 Roma', campus: 'Campus Castro Laurenziano', latitude: 41.90642, longitude: 12.51875 },
  RM021: { code: 'RM021', name: 'Edificio RM021', address: 'Viale dello Scalo San Lorenzo 82, 00159 Roma', campus: 'Polo San Lorenzo', latitude: 41.89815, longitude: 12.51840 },
  RM024: { code: 'RM024', name: 'Edificio RM024', address: 'Via dei Marsi 78, 00185 Roma', campus: 'San Lorenzo', latitude: 41.89925, longitude: 12.51412 },
  RM025: { code: 'RM025', name: 'Edificio RM025', address: 'Via Tiburtina 205, 00185 Roma', campus: 'Polo Tiburtina', latitude: 41.89985, longitude: 12.51685 },
  RM027: { code: 'RM027', name: 'Edificio RM027', address: 'Via dei Sabelli 108, 00185 Roma', campus: 'San Lorenzo', latitude: 41.89865, longitude: 12.51335 },
  RM029: { code: 'RM029', name: 'Edificio RM029', address: 'Via dei Sardi 58, 00185 Roma', campus: 'San Lorenzo', latitude: 41.89892, longitude: 12.51505 },
  RM031: { code: 'RM031', name: 'Edificio RM031', address: 'Via Eudossiana 18, 00184 Roma', campus: 'Sede Storica (S. Pietro in Vincoli)', latitude: 41.89324, longitude: 12.49362 },
  RM032: { code: 'RM032', name: 'Edificio RM032', address: 'Via Eudossiana 18, 00184 Roma', campus: 'Sede Storica (S. Pietro in Vincoli)', latitude: 41.89324, longitude: 12.49362 },
  RM033: { code: 'RM033', name: 'Edificio RM033', address: 'Via Eudossiana 18, 00184 Roma', campus: 'Sede Storica (S. Pietro in Vincoli)', latitude: 41.89324, longitude: 12.49362 },
  RM034: { code: 'RM034', name: 'Edificio RM034', address: 'Via Eudossiana 18, 00184 Roma', campus: 'Sede Storica (S. Pietro in Vincoli)', latitude: 41.89324, longitude: 12.49362 },
  RM035: { code: 'RM035', name: 'Edificio RM035', address: 'Via Eudossiana 18, 00184 Roma', campus: 'Sede Storica (S. Pietro in Vincoli)', latitude: 41.89324, longitude: 12.49362 },
  RM036: { code: 'RM036', name: 'Edificio RM036', address: 'Via Eudossiana 18, 00184 Roma', campus: 'Sede Storica (S. Pietro in Vincoli)', latitude: 41.89324, longitude: 12.49362 },
  RM037: { code: 'RM037', name: 'Edificio RM037', address: 'Via Eudossiana 18, 00184 Roma', campus: 'Sede Storica (S. Pietro in Vincoli)', latitude: 41.89324, longitude: 12.49362 },
  RM038: { code: 'RM038', name: 'Edificio RM038', address: 'Via Eudossiana 18, 00184 Roma', campus: 'Sede Storica (S. Pietro in Vincoli)', latitude: 41.89324, longitude: 12.49362 },
  RM039: { code: 'RM039', name: 'Edificio RM039', address: 'Via Eudossiana 18, 00184 Roma', campus: 'Sede Storica (S. Pietro in Vincoli)', latitude: 41.89324, longitude: 12.49362 },
  RM041: { code: 'RM041', name: 'Edificio RM041', address: 'Via delle Sette Sale 29, 00184 Roma', campus: 'Sede Sette Sale', latitude: 41.89374, longitude: 12.49665 },
  RM049: { code: 'RM049', name: 'Edificio RM049', address: 'Corso Vittorio Emanuele II 244, 00186 Roma', campus: 'Palazzo Baleani', latitude: 41.89764, longitude: 12.46908 },
  RM050: { code: 'RM050', name: 'Edificio RM050', address: 'Piazza Borghese 9, 00186 Roma', campus: 'Fontanella Borghese', latitude: 41.90418, longitude: 12.47652 },
  RM052: { code: 'RM052', name: 'Edificio RM052', address: 'Via Carlo Fea 2, 00161 Roma', campus: 'Villa Mirafiori', latitude: 41.91825, longitude: 12.51772 },
  RM054: { code: 'RM054', name: 'Edificio RM054', address: 'Via Carlo Fea 2, 00161 Roma', campus: 'Villa Mirafiori', latitude: 41.91825, longitude: 12.51772 },
  RM055: { code: 'RM055', name: 'Edificio RM055', address: 'Via Carlo Fea 2, 00161 Roma', campus: 'Villa Mirafiori', latitude: 41.91825, longitude: 12.51772 },
  RM057: { code: 'RM057', name: 'Edificio RM057', address: 'Via Alfonso Borelli 50, 00161 Roma', campus: 'Policlinico / Borelli', latitude: 41.90822, longitude: 12.51525 },
  RM062: { code: 'RM062', name: 'Edificio RM062', address: 'Via Salaria 113, 00198 Roma', campus: 'Polo Salaria', latitude: 41.91542, longitude: 12.50175 },
  RM063: { code: 'RM063', name: 'Edificio RM063', address: 'Corso d\'Italia 38a, 00198 Roma', campus: 'Corso d\'Italia', latitude: 41.91125, longitude: 12.49590 },
  RM064: { code: 'RM064', name: 'Edificio RM064', address: 'Via Antonio Gramsci 53, 00197 Roma', campus: 'Valle Giulia', latitude: 41.91788, longitude: 12.47935 },
  RM068: { code: 'RM068', name: 'Edificio RM068', address: 'Via Flaminia 70, 00196 Roma', campus: 'Flaminio', latitude: 41.91472, longitude: 12.47502 },
  RM069: { code: 'RM069', name: 'Edificio RM069', address: 'Via Fornaci di Tor di Quinto 64, 00191 Roma', campus: 'CUS Tor di Quinto', latitude: 41.94655, longitude: 12.48725 },
  RM076: { code: 'RM076', name: 'Edificio RM076', address: 'Via Salaria 851, 00138 Roma', campus: 'Polo Salaria', latitude: 41.97230, longitude: 12.50850 },
  RM081: { code: 'RM081', name: 'Edificio RM081', address: 'Via Salaria 851, 00138 Roma', campus: 'Polo Salaria', latitude: 41.97230, longitude: 12.50850 },
  RM089: { code: 'RM089', name: 'Edificio RM089', address: 'Via Cesare Gianturco 2, 00196 Roma', campus: 'Polo Gianturco', latitude: 41.91420, longitude: 12.47460 },
  RM092: { code: 'RM092', name: 'Edificio RM092', address: 'Piazza della Marina 32, 00196 Roma', campus: 'Flaminio', latitude: 41.91548, longitude: 12.47375 },
  RM101: { code: 'RM101', name: 'Edificio RM101', address: 'Via Caserta 6, 00161 Roma', campus: 'Policlinico', latitude: 41.90868, longitude: 12.51232 },
  RM102: { code: 'RM102', name: 'Edificio RM102', address: 'Via Ariosto 25, 00185 Roma', campus: 'Polo Ariosto', latitude: 41.89068, longitude: 12.50399 },
  RM103: { code: 'RM103', name: 'Edificio RM103', address: 'Via dei Volsci 122, 00185 Roma', campus: 'San Lorenzo', latitude: 41.89738, longitude: 12.51622 },
  RM111: { code: 'RM111', name: 'Edificio RM111', address: 'Viale Regina Elena 291, 00161 Roma', campus: 'Regina Elena', latitude: 41.90725, longitude: 12.51595 },
  RM115: { code: 'RM115', name: 'Edificio RM115', address: 'Viale Regina Elena 291, 00161 Roma', campus: 'Regina Elena', latitude: 41.90725, longitude: 12.51595 },
  RM118: { code: 'RM118', name: 'Edificio RM118', address: 'Via di Grottarossa 1035, 00189 Roma', campus: 'Sant\'Andrea', latitude: 41.97082, longitude: 12.48208 },
  RM158: { code: 'RM158', name: 'Edificio RM158', address: 'Via Tiburtina 205, 00185 Roma', campus: 'Polo Tiburtina', latitude: 41.89985, longitude: 12.51685 },
  LT002: { code: 'LT002', name: 'Edificio LT002', address: 'Viale XXIV Maggio 7, 04100 Latina', campus: 'Polo Pontino (Latina)', latitude: 41.46762, longitude: 12.90358 },
  LT005: { code: 'LT005', name: 'Edificio LT005', address: 'Via Andrea Doria 3, 04100 Latina', campus: 'Polo Pontino (Latina)', latitude: 41.46602, longitude: 12.90225 },
  LT007: { code: 'LT007', name: 'Edificio LT007', address: 'Corso della Repubblica 79, 04100 Latina', campus: 'Polo Pontino (Latina)', latitude: 41.46682, longitude: 12.90342 },
  LT008: { code: 'LT008', name: 'Edificio LT008', address: 'Corso della Repubblica 79, 04100 Latina', campus: 'Polo Pontino (Latina)', latitude: 41.46682, longitude: 12.90342 },
};

/**
 * Risolve le informazioni edificio/indirizzo/coordinate per qualunque codice edificio Sapienza
 * (RMxxx, CUxxx Città Universitaria, PLxxx Policlinico Umberto I, LTxxx Polo Pontino).
 */
export function resolveSapienzaBuildingByCode(
  code?: string,
  fallbackName?: string
): BuildingInfo | null {
  const norm = (code || '').toUpperCase().match(/(?:RM|CU|PL|LT)\d{3}/)?.[0];
  if (!norm) return null;
  if (SAPIENZA_BUILDINGS[norm]) {
    const base = SAPIENZA_BUILDINGS[norm];
    return fallbackName ? { ...base, name: fallbackName } : base;
  }
  if (norm.startsWith('CU')) {
    return {
      code: norm,
      name: fallbackName || `Edificio ${norm}`,
      address: 'Piazzale Aldo Moro 5, 00185 Roma',
      campus: 'Città Universitaria',
      latitude: 41.90342,
      longitude: 12.51435,
    };
  }
  if (norm.startsWith('PL')) {
    return {
      code: norm,
      name: fallbackName || `Edificio ${norm}`,
      address: 'Viale del Policlinico 155, 00161 Roma',
      campus: 'Policlinico Umberto I',
      latitude: 41.90625,
      longitude: 12.51225,
    };
  }
  return null;
}

export interface ResolvedClassroom {
  displayName: string;
  buildingName: string;
  buildingCode: string;
  address: string;
  campus?: string;
  latitude?: number;
  longitude?: number;
}

/**
 * Normalizza il nome visualizzato dell'aula garantendo il prefisso "Aula" e gli accenti corretti (es. lunedì)
 */
export function normalizeDisplayName(name: string): string {
  if (!name) return '';
  let clean = name.trim();
  if (!clean.toLowerCase().startsWith('aula')) {
    clean = `Aula ${clean}`;
  }
  // Accento corretto in italiano per i giorni della settimana
  clean = clean
    .replace(/\blunedi\b/gi, 'lunedì')
    .replace(/\bmartedi\b/gi, 'martedì')
    .replace(/\bmercoledi\b/gi, 'mercoledì')
    .replace(/\bgiovedi\b/gi, 'giovedì')
    .replace(/\bvenerdi\b/gi, 'venerdì');
  return clean;
}

/**
 * Chiave canonica per deduplicare aule indipendentemente da accenti, maiuscole/minuscole o prefisso "Aula"
 * Es: "Aula 15 (lunedì)" -> "15 (lunedi)"
 *     "Aula 15 (lunedi)" -> "15 (lunedi)"
 *     "15 (LUNEDI)"      -> "15 (lunedi)"
 */
export function getCanonicalRoomKey(name: string): string {
  if (!name) return '';
  return name
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // rimuove accenti
    .replace(/^aula\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Confronta dinamicamente due aule per determinare se rappresentano la stessa aula fisica
 * anche quando il foglio del corso usa un nome abbreviato rispetto al catalogo ufficiale
 * (es. "Aula Bandinelli" vs "Aula Ranuccio Bianchi Bandinelli", o "Aula 1" vs 'Aula 1 "Antonio Ruberti"').
 */
export function areSameClassroom(
  a: Pick<ResolvedClassroom, 'displayName' | 'buildingCode'>,
  b: Pick<ResolvedClassroom, 'displayName' | 'buildingCode'>
): boolean {
  const codeA = (a.buildingCode || '').trim().toUpperCase();
  const codeB = (b.buildingCode || '').trim().toUpperCase();
  if (codeA && codeB && codeA !== codeB) {
    return false;
  }

  const canonA = getCanonicalRoomKey(a.displayName);
  const canonB = getCanonicalRoomKey(b.displayName);
  if (!canonA || !canonB) return false;
  if (canonA === canonB) return true;

  const tokenize = (s: string): string[] =>
    s
      .replace(/["'“”‘’()[\],.:;\-–—/]/g, ' ')
      .replace(/\b(?:auletta|sala|laboratorio|lab|di|del|della|dello|dei|degli|delle|ex)\b/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 0);

  const tokA = tokenize(canonA);
  const tokB = tokenize(canonB);
  if (tokA.length === 0 || tokB.length === 0) return false;

  const [shorter, longer] = tokA.length <= tokB.length ? [tokA, tokB] : [tokB, tokA];
  if (shorter.length === longer.length) {
    return shorter.every((t) => longer.includes(t));
  }

  if (shorter.length === 1 && /^\d+[a-z]?$/.test(shorter[0])) {
    return (
      longer[0] === shorter[0] &&
      longer.length >= 2 &&
      /^[a-z]{3,}$/.test(longer[1])
    );
  }

  const hasSignificantWord = shorter.some((t) => t.length >= 3 && /^[a-z]+$/.test(t));
  if (!hasSignificantWord) return false;

  return shorter.every((t) => longer.includes(t));
}

/**
 * Assicura che l'indirizzo abbia il CAP corretto per le sedi della Sapienza.
 * Tiburtina -> 00185
 * Scarpa / Castro Laurenziano -> 00161
 * Eudossiana / Sette Sale -> 00184
 * Salaria -> 00138
 * Ariosto -> 00185
 */
export function formatSapienzaAddress(rawAddress: string = '', buildingCode?: string): string {
  const code = (buildingCode || '').toUpperCase().match(/(?:RM|CU|PL|LT)\d{3}/)?.[0];
  let addr = (rawAddress || '').trim();

  // Se abbiamo sia un indirizzo esplicito sia il codice edificio, verifichiamo se sono coerenti
  // (es. RM006 con "Scarpa 16" mantiene il civico 16; ma se addr è vuoto o appartiene a un altro plesso, usa l'indirizzo ufficiale dell'edificio)
  if (addr) {
    if (/tiburtina/i.test(addr) && (!code || code === 'RM025' || code === 'RM158')) {
      return 'Via Tiburtina 205, 00185 Roma';
    }
    if (/eudossiana/i.test(addr) && (!code || /^RM03[1-9]$/.test(code))) {
      return 'Via Eudossiana 18, 00184 Roma';
    }
    if (/sette sale/i.test(addr) && (!code || code === 'RM041')) {
      return 'Via delle Sette Sale 29, 00184 Roma';
    }
    if (/salaria/i.test(addr) && (!code || code === 'RM076')) {
      return 'Via Salaria 851, 00138 Roma';
    }
    if (/ariosto/i.test(addr) && (!code || code === 'RM102')) {
      return 'Via Ariosto 25, 00185 Roma';
    }
    if (/scarpa/i.test(addr) && (!code || code === 'RM002' || code === 'RM004' || code === 'RM006' || code === 'RM014')) {
      return addr.includes('16') ? 'Via Antonio Scarpa 16, 00161 Roma' : 'Via Antonio Scarpa 14, 00161 Roma';
    }
    if (/castro laurenziano/i.test(addr) && (!code || code === 'RM018')) {
      return 'Via del Castro Laurenziano 7a, 00161 Roma';
    }
  }

  if (code) {
    const resolvedB = resolveSapienzaBuildingByCode(code);
    if (resolvedB) return resolvedB.address;
  }

  if (/tiburtina/i.test(addr)) {
    return 'Via Tiburtina 205, 00185 Roma';
  }
  if (/eudossiana/i.test(addr)) {
    return 'Via Eudossiana 18, 00184 Roma';
  }
  if (/sette sale/i.test(addr)) {
    return 'Via delle Sette Sale 29, 00184 Roma';
  }
  if (/salaria/i.test(addr)) {
    return 'Via Salaria 851, 00138 Roma';
  }
  if (/ariosto/i.test(addr)) {
    return 'Via Ariosto 25, 00185 Roma';
  }
  if (/scarpa/i.test(addr)) {
    return addr.includes('16') ? 'Via Antonio Scarpa 16, 00161 Roma' : 'Via Antonio Scarpa 14, 00161 Roma';
  }
  if (/castro laurenziano/i.test(addr)) {
    return 'Via del Castro Laurenziano 7a, 00161 Roma';
  }
  if (addr && !addr.toLowerCase().includes('roma')) {
    return `${addr}, Roma`;
  }
  return addr;
}

/**
 * Ricava con precisione l'edificio e l'indirizzo di un'aula dal testo dell'aula e dal contesto del foglio
 */
export function resolveClassroom(roomText: string, contextText: string = ''): ResolvedClassroom {
  const cleanRoom = roomText.replace(/^aula\s+/i, '').trim();
  let buildingCode = '';
  let aula = cleanRoom;

  // 1. Cerca il codice edificio Sapienza direttamente nel testo dell'aula (es. "RM031 aula 21", "CU006 aula H")
  const rmMatch = cleanRoom.match(/((?:RM|CU|PL|LT)\d{3})/i);
  if (rmMatch) {
    buildingCode = rmMatch[1].toUpperCase();
    aula = cleanRoom.replace(/(?:RM|CU|PL|LT)\d{3}/i, '').replace(/aula/i, '').trim();
  }

  // 2. Se non presente nella cella, cerca se il contesto contiene l'aula e un codice RM adiacente
  if (!buildingCode && contextText) {
    const canonRoom = getCanonicalRoomKey(cleanRoom);
    const escaped = canonRoom.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const normContext = contextText.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const hasDayInQuery = /\b(lunedi|martedi|mercoledi|giovedi|venerdi|sabato|domenica)\b/i.test(canonRoom);
    // Se cerchiamo un'aula standard (es. "15"), non deve fare match con una riga specifica di un solo giorno (es. "15 (lunedi)")
    const dayNegativeLookahead = hasDayInQuery
      ? ''
      : '(?!\\s*\\([^)]*(?:lunedi|martedi|mercoledi|giovedi|venerdi|sabato|domenica))';
    const monthNegativeLookahead = '(?!\\s+(?:gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)\\b)';

    const aulaRegex = new RegExp(
      `(?:AULA\\s+)?(?:\\b${escaped}\\b${dayNegativeLookahead}${monthNegativeLookahead}|\\b${escaped}\\s+e\\s+\\d+|\\d+\\s+e\\s+${escaped}\\b)[^\\n|]{0,45}?[|\\s]+(RM\\d{3})`,
      'i'
    );
    const match = normContext.match(aulaRegex);
    if (match) {
      buildingCode = match[1].toUpperCase();
    } else {
      // Eccezione aula 15 lunedì Tiburtina RM025
      if (canonRoom.includes('15') && (normContext.includes('tiburtina') || normContext.includes('rm025')) && canonRoom.includes('lunedi')) {
        buildingCode = 'RM025';
      } else {
        const singleRm = normContext.match(/edificio\s+(RM\d{3})/i);
        if (singleRm) {
          buildingCode = singleRm[1].toUpperCase();
        } else {
          // Riconoscimento generico da indirizzo/plesso esplicito nel contesto (nessun default statico)
          const lowerCtx = normContext.toLowerCase();
          if (lowerCtx.includes('eudossiana') || lowerCtx.includes('pietro in vincoli')) {
            buildingCode = 'RM031';
          } else if (lowerCtx.includes('tiburtina')) {
            buildingCode = 'RM025';
          } else if (lowerCtx.includes('scarpa 16')) {
            buildingCode = 'RM002';
          } else if (lowerCtx.includes('scarpa')) {
            buildingCode = 'RM006';
          } else if (lowerCtx.includes('castro laurenziano')) {
            buildingCode = 'RM018';
          } else if (lowerCtx.includes('sette sale')) {
            buildingCode = 'RM041';
          } else if (lowerCtx.includes('ariosto')) {
            buildingCode = 'RM102';
          } else if (lowerCtx.includes('salaria')) {
            buildingCode = 'RM076';
          } else if (lowerCtx.includes('gianturco')) {
            buildingCode = 'RM089';
          } else if (lowerCtx.includes('baleani')) {
            buildingCode = 'RM049';
          }
        }
      }
    }
  }

  // Normalizza nome aula
  const displayName = normalizeDisplayName(aula);

  // 3. Risolvi da SAPIENZA_BUILDINGS / CU / PL / LT se trovato buildingCode
  if (buildingCode) {
    const b = resolveSapienzaBuildingByCode(buildingCode);
    if (b) {
      return {
        displayName: displayName || `Edificio ${buildingCode}`,
        buildingName: b.name,
        buildingCode: b.code,
        address: b.address,
        campus: b.campus,
        latitude: b.latitude,
        longitude: b.longitude,
      };
    }
  }

  // 4. Nessun codice edificio o indirizzo trovato: restituisci dati neutri senza inventare sedi statiche
  return {
    displayName: displayName || cleanRoom || 'Aula',
    buildingName: buildingCode ? `Edificio ${buildingCode}` : '',
    buildingCode: buildingCode || '',
    address: '',
  };
}

/**
 * Apre la posizione in Apple Mappe o Google Maps con navigazione turn-by-turn
 */
export function openInMaps(classroom: ResolvedClassroom, provider: 'apple' | 'google') {
  const lat = classroom.latitude || 41.90561;
  const lng = classroom.longitude || 12.51786;

  if (provider === 'apple') {
    // Navigazione pedonale diretta su Apple Maps alle coordinate esatte dell'edificio
    // Omettiamo 'q' per evitare che il motore di Apple Maps geocodifichi su Piazzale Aldo Moro
    const appleUrl = `http://maps.apple.com/?daddr=${lat},${lng}&dirflg=w`;
    Linking.openURL(appleUrl).catch((err) => {
      console.warn('Errore apertura Apple Maps', err);
    });
  } else {
    // Navigazione pedonale diretta su Google Maps alle coordinate esatte dell'edificio
    const gmapsNativeUrl = `comgooglemaps://?daddr=${lat},${lng}&directionsmode=walking`;
    const gmapsWebUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=walking`;

    Linking.canOpenURL('comgooglemaps://')
      .then((supported) => {
        if (supported) {
          Linking.openURL(gmapsNativeUrl);
        } else {
          Linking.openURL(gmapsWebUrl);
        }
      })
      .catch(() => {
        Linking.openURL(gmapsWebUrl).catch((err) => {
          console.warn('Errore apertura Google Maps', err);
        });
      });
  }
}
