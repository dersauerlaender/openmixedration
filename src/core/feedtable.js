// Futterwerttabelle: die von der DLG bereitgestellte Datei „DLG-Futterwerttabellen Wiederkäuer“ (JSON) einlesen, durchsuchen und Einträge
// für ein Futtermittel vorschlagen. Die Tabelle selbst gehört nicht zur App: Jeder Betrieb lädt sie selbst bei der DLG.

/**
 * @typedef {Object} FeedValues Futterwerte je kg TM, Tabellenwerte beim Futteraufnahmeniveau 1. Fehlt ein Wert, ist er unbekannt (nicht 0).
 * @property {number} [me] umsetzbare Energie, MJ
 * @property {number} [ge] Bruttoenergie, MJ
 * @property {number} [sidP] dünndarmverdauliches Protein, g
 * @property {number} [rmd] ruminale mikrobielle Differenz, g N
 * @property {number} [nel] Nettoenergie Laktation, MJ (älteres System, GfE 2001)
 * @property {number} [nxp] nutzbares Rohprotein, g (älteres System)
 * @property {number} [rnb] ruminale Stickstoffbilanz, g N (älteres System)
 * @property {number} [cp] Rohprotein, g
 * @property {number} [crudeFibre] Rohfaser, g
 * @property {number} [fat] Rohfett, g
 * @property {number} [ash] Rohasche, g
 * @property {number} [starch] Stärke, g
 * @property {number} [resistantStarch] beständige Stärke, g
 * @property {number} [sugar] Zucker, g
 * @property {number} [andfom] aNDFom, g
 * @property {number} [adfom] ADFom, g
 * @property {number} [omd] Verdaulichkeit der organischen Masse, %
 * @property {number} [ndfd] Verdaulichkeit der aNDFom, %
 * @property {number} [ca] g @property {number} [p] g @property {number} [mg] g @property {number} [na] g @property {number} [k] g @property {number} [cl] g @property {number} [s] g
 * @property {number} [dcab] Kationen-Anionen-Bilanz, meq
 * @property {number} [fe] mg @property {number} [zn] mg @property {number} [mn] mg @property {number} [cu] mg @property {number} [se] mg
 * @property {number} [lys] Lysin, g je 100 g Rohprotein
 * @property {number} [met] Methionin, g je 100 g Rohprotein
 * @property {number} [sidLys] dünndarmverdauliches Lysin, g
 * @property {number} [sidMet] dünndarmverdauliches Methionin, g
 * @property {number} [siDUdp] Dünndarmverdaulichkeit des UDP, %
 * @property {number} [siDLysUdp] % @property {number} [siDMetUdp] %
 * @property {number} [passageRate] Passagerate k, %/h
 * @property {number} [edg] effektiver Abbau des Rohproteins, %
 * @property {number} [degA] rasch abbaubar, % @property {number} [degB] potenziell abbaubar, % @property {number} [degC] Abbaurate, %/h @property {number} [degLag] Verzögerung, h
 *
 * @typedef {{id:string, name:string, conservation?:string, growth?:string, longName?:string, dmFraction?:number, values:FeedValues}} FeedTableEntry
 *   growth: Aufwuchs „1“ bis „5“ oder „>1“
 * @typedef {{source:'table', table:string, entryId:string, name:string, conservation?:string, values:FeedValues}} FeedNutrients Nährstoffe eines Futtermittels (Feld `nutrients`)
 */

export const DLG_TABLE_NAME = 'DLG-Futterwerttabellen Wiederkäuer';

/** Feld der App → Feld der DLG-Datei @type {Partial<Record<keyof FeedValues, string>>} */
const DLG_FIELDS = {
  me: 'MEFAN1', ge: 'GE', sidP: 'SIDPFAN1', rmd: 'RMDFAN1', cp: 'CP', fat: 'CL', ash: 'CA', starch: 'STAERKE', resistantStarch: 'BESTSTAERKE', sugar: 'ZUCKER',
  andfom: 'ANDFOM', adfom: 'ADFOM', omd: 'OMDFAN1', ndfd: 'NDFD', ca: 'CAMIN', p: 'P', mg: 'MG', na: 'NA', k: 'K', cl: 'CLMIN', s: 'S', dcab: 'DCAB',
  fe: 'FE', zn: 'ZN', mn: 'MN', cu: 'CU', se: 'SE', lys: 'LYS', met: 'MET', sidLys: 'SIDLYSFAN1', sidMet: 'SIDMETFAN1', siDUdp: 'SIDUDP', siDLysUdp: 'SIDLYSUDP',
  siDMetUdp: 'SIDMETUDP', passageRate: 'PASSAGERATE1', edg: 'EDGFAN1', degA: 'A', degB: 'B', degC: 'C', degLag: 'LAGTIME',
};

/** @param {any} cell Zahl, Text oder {value, unit} @returns {number|undefined} */
function numberOf(cell) {
  const v = cell !== null && typeof cell === 'object' ? cell.value : cell;
  if (v === null || v === undefined || String(v).trim() === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

/** @param {any} v */
const textOf = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().replace(/,$/, '').replace(/\s+/g, ' ') : '');

/** Kationen-Anionen-Bilanz ohne Natrium, meq (Äquivalente je g) @param {FeedValues} v */
const dcabWithoutSodium = (v) => 25.6 * Number(v.k) - 28.2 * Number(v.cl) - 62.4 * Number(v.s);
const SODIUM_MEQ = 43.5;

/**
 * Stehen Natrium und Magnesium in der Datei vertauscht (Fehler der Ausgabe 07/2025)? Maßgeblich ist die mitgelieferte DCAB: Sie enthält Natrium,
 * aber kein Magnesium, passt also nur mit dem richtigen Wert.
 * @param {FeedValues[]} rows
 */
export function sodiumMagnesiumSwapped(rows) {
  let asNamed = 0;
  let swapped = 0;
  for (const v of rows) {
    if ([v.na, v.mg, v.k, v.cl, v.s, v.dcab].some((x) => x === undefined) || Math.abs(Number(v.na) - Number(v.mg)) < 0.2) continue;
    const off = (/** @type {number} */ sodium) => Math.abs(dcabWithoutSodium(v) + SODIUM_MEQ * sodium - Number(v.dcab));
    if (off(Number(v.mg)) < off(Number(v.na))) swapped++; else asNamed++;
  }
  return swapped > asNamed;
}

/**
 * DLG-Datei (JSON) lesen.
 * @param {string} text
 * @returns {{entries: FeedTableEntry[], fixedSodium: boolean}} fixedSodium: Natrium und Magnesium waren vertauscht und sind richtiggestellt
 */
export function parseFeedTable(text) {
  let rows;
  try { rows = JSON.parse(text.replace(/^\ufeff/, '')); } catch { throw new Error('Das ist keine lesbare JSON-Datei. Bitte das ZIP der DLG oder die JSON-Datei daraus wählen.'); }
  if (!Array.isArray(rows) || !rows.some((r) => r && typeof r === 'object' && 'KURZBEZEICHNUNG' in r && 'MEFAN1' in r)) {
    throw new Error('Das ist nicht die Futterwerttabelle der DLG. Bitte das ZIP „Downloadbare Dateien für Programmierer“ oder die JSON-Datei daraus wählen.');
  }
  /** @type {FeedTableEntry[]} */
  const entries = [];
  const seen = new Set();
  for (const r of rows) {
    const id = textOf(r?.PRIMARYID?.value ?? r?.PRIMARYID);
    const short = textOf(r?.KURZBEZEICHNUNG);
    if (!id || !short || seen.has(id)) continue;
    seen.add(id);
    /** @type {any} */
    const values = {};
    for (const [key, field] of Object.entries(DLG_FIELDS)) {
      const n = numberOf(r[field]);
      if (n !== undefined) values[key] = n;
    }
    if (values.me === undefined && values.cp === undefined) continue;
    const growth = /^(>1|[1-9])$/.exec(textOf(r.AUFWUCHS))?.[1];
    // Bei Dauergrünland steht der Aufwuchs nur im eigenen Feld
    const name = growth && !/aufw/i.test(short) ? `${short}, ${growth === '>1' ? 'Folgeaufwüchse' : `${growth}. Aufwuchs`}` : short;
    const dm = numberOf(r.TMGEHALT);
    entries.push({ id, name, conservation: textOf(r.KONSERVIERUNG) || undefined, growth, longName: textOf(r.FUTTERMITTELBEZEICHNUNG) || undefined, dmFraction: dm === undefined ? undefined : dm / 1000, values });
  }
  if (!entries.length) throw new Error('In der Datei stehen keine Futterwerte.');
  const fixedSodium = sodiumMagnesiumSwapped(entries.map((e) => e.values));
  if (fixedSodium) {
    for (const { values } of entries) {
      const { na, mg } = values;
      delete values.na;
      delete values.mg;
      if (mg !== undefined) values.na = mg;
      if (na !== undefined) values.mg = na;
    }
  }
  return { entries, fixedSodium };
}

/** Nährstoffe für ein Futtermittel aus einem Tabelleneintrag @param {FeedTableEntry} e @returns {FeedNutrients} */
export function nutrientsFromEntry(e) {
  return { source: 'table', table: DLG_TABLE_NAME, entryId: e.id, name: e.name, ...(e.conservation ? { conservation: e.conservation } : {}), values: { ...e.values } };
}

const lower = (/** @type {string} */ s) => s.toLocaleLowerCase('de');
const isGrassland = (/** @type {FeedTableEntry} */ e) => /^(dauergrünland|grasaufwüchse|ackergras)/i.test(e.name);

/** Suchtext eines Eintrags mit den auf Betrieben üblichen Namen @param {FeedTableEntry} e */
function searchText(e) {
  const t = lower(`${e.name} ${e.longName ?? ''} ${e.conservation ?? ''}`);
  const extra = [];
  if (e.growth) extra.push(e.growth === '>1' ? '2. 3. 4. 5. schnitt' : `${e.growth}. schnitt`);
  if (isGrassland(e) && /siliert/.test(t)) extra.push('grassilage');
  for (const [, stem] of t.matchAll(/(raps|soja|lein|sonnenblumen)extraktionsschrot/g)) extra.push(`${stem}schrot`);
  if (/^feuchtmais/.test(t)) extra.push('ccm');
  if (/^maiskolben/.test(t)) extra.push('lks');
  return `${t} ${extra.join(' ')}`;
}

/** Einträge, in denen alle Suchwörter vorkommen @param {FeedTableEntry[]} entries @param {string} query */
export function searchFeedTable(entries, query) {
  const words = lower(query).split(/[\s,]+/).filter(Boolean);
  if (!words.length) return entries;
  return entries.filter((e) => { const t = searchText(e); return words.every((w) => t.includes(w)); });
}

/** Wortstämme, die ein Futtermittel eindeutig benennen */
const STEMS = ['raps', 'soja', 'lein', 'sonnenblume', 'lupine', 'erbse', 'ackerbohne', 'gerste', 'weizen', 'roggen', 'hafer', 'triticale', 'kartoffel', 'luzerne', 'klee', 'stroh', 'gps', 'melasse',
  'zuckerrübe', 'futterrübe', 'pressschnitzel', 'palmkern', 'schlempe', 'treber', 'malzkeim', 'körnermais', 'feuchtmais', 'kleber', 'harnstoff', 'glycerin', 'propylenglykol', 'zitrus', 'tapioca', 'sorghum', 'kokos'];
/** Verarbeitung: zählt nur zusätzlich zum Futtermittel selbst */
const PARTS = ['schrot', 'kuchen', 'kleie', 'öl', 'schalen', 'schlempe', 'pülpe', 'protein'];
/** Abkürzungen und andere Namen → Wortstamm */
const ALIASES = /** @type {[RegExp, string][]} */ ([[/\bccm\b/, 'feuchtmais'], [/\blks\b|kolbenschrot/, 'maiskolben'], [/trockenschnitzel/, 'melasseschnitzel'], [/nassschnitzel/, 'pressschnitzel']]);

/**
 * Einträge, die zu einem Futtermittel passen könnten, bester zuerst. Nur ein Vorschlag nach Name, Kategorie und TS-Gehalt; gewählt wird von Hand.
 * @param {{name:string, dmFraction?:number, feedType?:string}} feed @param {string} category Kategorie als Text
 * @param {FeedTableEntry[]} entries @param {number} [limit]
 */
export function suggestFeedTableEntries(feed, category, entries, limit = 6) {
  let text = lower(`${feed.name} ${category}`);
  for (const [re, stem] of ALIASES) if (re.test(text)) text += ` ${stem}`;
  const stems = [...STEMS, 'maiskolben', 'melasseschnitzel'].filter((s) => text.includes(s));
  const dm = feed.dmFraction;
  const maize = /mais/.test(text) && !/korn|körner|feucht|kolben|kleber|mehl/.test(text);
  const grass = !stems.length && !maize && (feed.feedType === 'grass' || /gras|schnitt|aufwuchs|wiese|weide|\bheu/.test(text));
  const cut = Number([...lower(feed.name).matchAll(/([1-9])\s*\.?\s*(schnitt|aufwuchs)/g)].at(-1)?.[1] ?? NaN);
  const state = dm === undefined ? '' : dm >= 0.75 ? 'dry' : dm >= 0.2 ? 'silage' : 'fresh';
  const fits = (/** @type {string} */ c) => (state === 'dry' ? /trocken|heu|grün/ : state === 'silage' ? /siliert/ : /frisch/).test(c);
  return entries.map((e, index) => {
    const name = lower(e.name);
    let score = stems.filter((s) => name.includes(s)).length * 4;
    if (grass && isGrassland(e)) score += /^ackergras/.test(name) && !/acker/.test(text) ? 3.5 : 4;
    if (maize && /^maissilage/.test(name)) score += 6;
    if (!score) return { e, index, score };
    score += PARTS.filter((p) => text.includes(p) && name.includes(p)).length * 2;
    if (state && e.conservation) score += fits(lower(e.conservation)) ? 2 : -3;
    if (cut && e.growth) score += e.growth === String(cut) ? 5 : e.growth === '>1' && cut > 1 ? 2 : -2;
    if (!cut && e.growth) score -= 1;
    if (grass && /weide/.test(name) !== /weide/.test(text)) score -= 3;
    return { e, index, score };
  }).filter((x) => x.score >= 4).sort((a, b) => b.score - a.score || a.index - b.index).slice(0, limit).map((x) => x.e);
}
