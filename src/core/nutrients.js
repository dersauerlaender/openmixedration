// Nährstoffe eines Futtermittels oder einer Charge: eigene Werte (Laborbericht, Lieferschein oder Sackanhänger) gehen vor Richtwerten aus der
// Futterwerttabelle; Lücken füllt die Tabelle, Energie und Eiweiß nach GfE 2023 rechnet die App, wenn sie im Bericht fehlen.

import { degradationOf, mixValues } from './feedmix.js';

/** @typedef {import('./events.js').OmrEvent} OmrEvent */
/** @typedef {import('./feedtable.js').FeedValues} FeedValues */
/** @typedef {import('./feedtable.js').FeedNutrients} FeedNutrients */
/** @typedef {keyof FeedValues} FeedValueKey */

/**
 * @typedef {Object} FeedAnalysis Inhalt des Ereignisses `feed.analysed`; Werte immer je kg TM
 * @property {string} feedId
 * @property {string} [batchId] nur für diese Charge; ohne Angabe für das Futtermittel allgemein
 * @property {'lab'|'label'|'table'} source Laborbericht, Lieferschein/Sackanhänger oder (nur Weide) Eintrag der Futterwerttabelle
 * @property {FeedNutrients} [table] bei `table` der zugeordnete Eintrag
 * @property {string} date YYYY-MM-DD
 * @property {number} [dmFraction] TS-Gehalt laut Bericht; bei `label` der, mit dem umgerechnet wurde
 * @property {FeedValues} values
 * @property {import('./feedmix.js').FeedComponent[]} [components] Zusammensetzung eines Mischfutters laut Lieferschein
 * @property {Partial<Record<'cu'|'zn'|'mn'|'se', number>>} [additives] zugesetzte Spurenelemente laut Lieferschein, mg je kg TM; kommen zum Gehalt des Futters dazu
 * @property {number} [maxPercent] Höchstanteil an der Ration laut Hersteller, %
 * @property {number} [maxFmKg] Höchstmenge laut Hersteller, kg FM je Tier und Tag
 * @property {string} [note]
 */

/** Werte im Laborbericht, in der Reihenfolge üblicher Berichte (Spalte „pro kg TS“) */
export const LAB_KEYS = /** @type {const} */ (['ash', 'cp', 'crudeFibre', 'fat', 'starch', 'sugar', 'andfom', 'adfom', 'me', 'omd', 'sidP', 'rmd', 'nel', 'nxp', 'rnb',
  'ca', 'p', 'na', 'mg', 'k', 'cl', 's', 'dcab', 'cu', 'zn', 'mn', 'fe', 'se']);
/** In % des Futters angegeben */
const LABEL_PERCENT = /** @type {const} */ (['cp', 'fat', 'crudeFibre', 'ash', 'starch', 'sugar', 'ca', 'p', 'na', 'mg']);
/** Je kg Futter angegeben */
const LABEL_PER_KG = /** @type {const} */ (['nel', 'nxp', 'rnb', 'me', 'sidP', 'rmd']);
/** Werte auf Lieferschein und Sackanhänger. Spurenelemente fehlen bewusst: Dort stehen nur die Zusätze, nicht der ganze Gehalt (`additives`). */
export const LABEL_KEYS = /** @type {const} */ ([...LABEL_PERCENT, ...LABEL_PER_KG]);

/** @param {'lab'|'label'} source @returns {readonly FeedValueKey[]} */
export const analysisKeys = (source) => (source === 'label' ? LABEL_KEYS : LAB_KEYS);
/** Faktor von der Eingabe zum Wert je kg TM @param {'lab'|'label'} source @param {FeedValueKey} key @param {number|undefined} dmFraction */
const toDm = (source, key, dmFraction) => (source === 'lab' ? 1 : (/** @type {readonly string[]} */ (LABEL_PERCENT).includes(key) ? 10 : 1) / Number(dmFraction));

/**
 * Eingabe (Laborbericht je kg TS, Lieferschein in % bzw. je kg Futter) → Werte je kg TM. Leere Felder entfallen.
 * @param {'lab'|'label'} source @param {Partial<Record<FeedValueKey, number|undefined>>} input @param {number} [dmFraction]
 * @returns {FeedValues}
 */
export function valuesFromInput(source, input, dmFraction) {
  /** @type {FeedValues} */
  const out = {};
  for (const key of analysisKeys(source)) { const x = input[key]; if (typeof x === 'number' && Number.isFinite(x)) out[key] = x * toDm(source, key, dmFraction); }
  return out;
}

/** Umkehrung zum Ändern eines Eintrags @param {FeedAnalysis} a @returns {Partial<Record<FeedValueKey, number>>} */
export function inputFromAnalysis(a) {
  /** @type {Partial<Record<FeedValueKey, number>>} */
  const out = {};
  // Rechenreste wie 17,500000000000004 abschneiden
  const source = a.source === 'label' ? 'label' : 'lab';
  for (const key of analysisKeys(source)) { const x = a.values[key]; if (x !== undefined) out[key] = Math.round((x / toDm(source, key, a.dmFraction)) * 1e6) / 1e6; }
  return out;
}

/** Zusätze je kg Futter ↔ je kg TM; leere Felder entfallen, ganz leer = nicht angegeben @param {Partial<Record<string, number|undefined>>|undefined} input @param {number} factor @returns {FeedAnalysis['additives']} */
export function scaleAdditives(input, factor) {
  const list = ['cu', 'zn', 'mn', 'se'].filter((k) => Number.isFinite(input?.[k])).map((k) => [k, Math.round(Number(input?.[k]) * factor * 1e6) / 1e6]);
  return list.length ? Object.fromEntries(list) : undefined;
}

const SIGNED = new Set(['rmd', 'rnb', 'dcab']);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Prüft eigene Werte vor dem Speichern. Leere Liste = in Ordnung.
 * @param {FeedAnalysis} a @param {{today:string}} info @returns {string[]}
 */
export function validateFeedAnalysis(a, { today }) {
  const problems = [];
  if (!DAY.test(a.date ?? '')) problems.push('Bitte ein Datum eingeben.');
  else if (a.date > today) problems.push('Das Datum liegt in der Zukunft.');
  const dm = a.dmFraction;
  if (a.source === 'label' ? !(dm !== undefined && dm > 0 && dm <= 1) : dm !== undefined && !(dm > 0 && dm <= 1)) problems.push('Der TS-Gehalt muss über 0 % und höchstens 100 % sein.');
  // Ohne gültigen TS-Gehalt lassen sich die Werte vom Lieferschein nicht umrechnen
  if (problems.length && a.source === 'label') return problems;
  const v = a.values;
  const list = Object.entries(v);
  if (!list.length && !a.components?.length && !a.additives) problems.push('Bitte mindestens einen Wert eintragen.');
  if (a.components?.some((c) => !(c.percent > 0 && c.percent <= 100))) problems.push('Anteile müssen zwischen 0 und 100 % liegen.');
  else if (a.components && mixValues(a.components).sum > 101) problems.push('Die Zusammensetzung ergibt mehr als 100 %.');
  if (Object.values(a.additives ?? {}).some((x) => !(Number.isFinite(x) && x >= 0))) problems.push('Zusätze dürfen nicht negativ sein.');
  if (a.maxPercent !== undefined && !(a.maxPercent > 0 && a.maxPercent <= 100)) problems.push('Der Höchstanteil an der Ration muss über 0 und höchstens 100 % sein.');
  if (a.maxFmKg !== undefined && !(a.maxFmKg > 0 && a.maxFmKg <= 100)) problems.push('Die Höchstmenge je Tier und Tag muss über 0 und höchstens 100 kg sein.');
  if (list.some(([key, x]) => !Number.isFinite(x) || (x < 0 && !SIGNED.has(key)))) problems.push('Negative Werte gibt es nur bei RMD, RNB und DCAB.');
  const parts = (v.ash ?? 0) + (v.cp ?? 0) + (v.fat ?? 0) + (v.starch ?? 0) + (v.sugar ?? 0) + Math.max(v.andfom ?? 0, v.crudeFibre ?? 0);
  // Harnstoff hat rechnerisch mehr als 1000 g Rohprotein; etwas Spielraum wegen der Messunsicherheit
  if ((v.cp ?? 0) <= 1000 && parts > 1050) problems.push('Zusammen sind es mehr als 1000 g je kg TM. Bitte die Werte und die Einheit prüfen.');
  if (v.andfom !== undefined && v.adfom !== undefined && v.adfom > v.andfom) problems.push('ADFom kann nicht größer als aNDFom sein.');
  if ((v.omd ?? 0) > 100) problems.push('Die Verdaulichkeit kann höchstens 100 % sein.');
  if ((v.me ?? 0) > 40 || (v.nel ?? 0) > 25) problems.push('Die Energie ist zu hoch. Gemeint sind MJ je kg.');
  if (v.me !== undefined && v.nel !== undefined && v.nel > v.me) problems.push('NEL kann nicht größer als ME sein.');
  return problems;
}

/**
 * Gültige eigene Werte je Futtermittel, neueste zuerst (Datum, dann Erfassung).
 * @param {OmrEvent[]} events
 * @returns {Map<string, {id:string, recordedAt:string, analysis:FeedAnalysis}[]>}
 */
export function analysesByFeed(events) {
  const voided = new Set(events.filter((e) => e.type === 'entry.voided').map((e) => e.payload.eventId));
  /** @type {Map<string, {id:string, recordedAt:string, analysis:FeedAnalysis}[]>} */
  const out = new Map();
  for (const e of events) {
    if (e.type !== 'feed.analysed' || voided.has(e.id) || !e.payload.values) continue;
    const list = out.get(e.payload.feedId);
    const entry = { id: e.id, recordedAt: e.recordedAt, analysis: e.payload };
    if (list) list.push(entry); else out.set(e.payload.feedId, [entry]);
  }
  for (const list of out.values()) list.sort((a, b) => (a.analysis.date !== b.analysis.date ? (a.analysis.date < b.analysis.date ? 1 : -1) : a.recordedAt !== b.recordedAt ? (a.recordedAt < b.recordedAt ? 1 : -1) : a.id < b.id ? 1 : -1));
  return out;
}

/** Kationen-Anionen-Bilanz, meq je kg TM (Äquivalente je g) @param {FeedValues} v */
export const dcabOf = (v) => (v.na === undefined || v.k === undefined || v.cl === undefined || v.s === undefined ? undefined : 43.5 * v.na + 25.6 * v.k - 28.2 * v.cl - 62.4 * v.s);

/**
 * Energie und Eiweiß nach GfE 2023 beim Futteraufnahmeniveau 1, soweit die Angaben reichen.
 * @param {FeedValues} v @returns {{ge?:number, me?:number, sidP?:number, rmd?:number}}
 */
export function gfe2023Values(v) {
  const { ash, cp, fat, starch, sugar, omd } = v;
  if (ash === undefined || cp === undefined || ash >= 1000) return {};
  /** @type {{ge?:number, me?:number, sidP?:number, rmd?:number}} */
  const out = {};
  const organic = 1000 - ash;
  if (fat !== undefined && starch !== undefined && sugar !== undefined) {
    const rest = organic - cp - fat - starch - sugar;
    // Harnstoff und Ähnliches: die Formel gilt nur für Futter aus Rohnährstoffen
    if (rest < 0) return {};
    out.ge = 0.0236 * cp + 0.0398 * fat + 0.0173 * starch + 0.016 * sugar + 0.0189 * rest;
    if (omd !== undefined) out.me = (out.ge * (omd - 3.3)) / 100 - ((0.7 + 0.014 * omd) * organic) / 1000 - 0.0037 * cp;
  }
  const { siDUdp } = v;
  const degradation = degradationOf(v);
  if (omd !== undefined && degradation !== undefined) {
    const microbial = ((organic * omd) / 100) * 0.15;
    const degraded = (cp * degradation) / 100;
    out.rmd = (degraded - microbial) / 6.25;
    if (siDUdp !== undefined) out.sidP = microbial * 0.78 * 0.85 + ((cp - degraded) * siDUdp) / 100;
  }
  return out;
}

/** Woher ein Wert kommt: eigene Angabe, Tabelle, aus den Bestandteilen, nach GfE 2023 gerechnet @typedef {'own'|'table'|'mix'|'calculated'} Origin */

/** Grenze laut Hersteller mit dem Eintrag, aus dem sie stammt; maxDmKg: Höchstmenge in kg TM je Tier und Tag, umgerechnet mit dem TS-Gehalt des Eintrags @typedef {{id:string, date:string, maxPercent?:number, maxFmKg?:number, maxDmKg?:number}} MakerLimit */

/**
 * Grenze laut Hersteller: Einträge der Charge vor allgemeinen, der neueste, der eine nennt. Ein neuerer Eintrag ohne Grenze (Laborbericht, unvollständiger Lieferschein) hebt sie nicht auf.
 * @param {{id:string, analysis:FeedAnalysis}[]|undefined} analyses neueste zuerst @param {string[]} batchIds @returns {MakerLimit|undefined}
 */
function makerLimitOf(analyses, batchIds) {
  for (const batchId of [...batchIds, undefined]) {
    const x = analyses?.find((y) => (y.analysis.batchId || undefined) === batchId && (y.analysis.maxPercent !== undefined || y.analysis.maxFmKg !== undefined));
    if (!x) continue;
    const { date, maxPercent, maxFmKg, dmFraction } = x.analysis;
    return { id: x.id, date, ...(maxPercent === undefined ? {} : { maxPercent }), ...(maxFmKg === undefined ? {} : { maxFmKg, maxDmKg: maxFmKg * (dmFraction ?? 1) }) };
  }
  return undefined;
}

/** Eigene Angaben, nach denen sich Energie und Eiweiß ändern */
const NUTRIENT_INPUTS = /** @type {const} */ (['ash', 'cp', 'fat', 'starch', 'sugar', 'omd']);

/**
 * Geltende Nährstoffe: Werte der Charge, sonst die neuesten allgemeinen eigenen Werte; Lücken aus der Tabelle. Fehlen Energie und Eiweiß nach GfE 2023 im
 * Bericht, werden sie aus den eigenen Nährstoffen gerechnet, statt den Tabellenwert für ein anderes Futter zu nehmen. Bei Mischfutter mit Zusammensetzung
 * füllen die Bestandteile die Lücken, nicht der Tabelleneintrag.
 * @param {FeedNutrients|undefined} table Richtwert am Futtermittel
 * @param {{id:string, analysis:FeedAnalysis}[]|undefined} analyses eigene Werte des Futtermittels, neueste zuerst
 * @param {string[]} [batchIds] Charge und die Chargen, aus denen sie umgelagert wurde
 * @returns {{values:FeedValues, origin:Partial<Record<FeedValueKey, Origin>>, own?:{id:string, analysis:FeedAnalysis}, table?:FeedNutrients, mix?:ReturnType<typeof mixValues>, maker?:MakerLimit}|undefined}
 */
export function effectiveNutrients(table, analyses, batchIds = []) {
  let own;
  for (const id of batchIds) own ??= analyses?.find((x) => x.analysis.batchId === id);
  own ??= analyses?.find((x) => !x.analysis.batchId);
  if (!own && !table) return undefined;
  const mix = own?.analysis.components ? mixValues(own.analysis.components) : undefined;
  /** @type {FeedValues} */
  const values = { ...(mix?.values ?? table?.values), ...own?.analysis.values };
  /** @type {Partial<Record<FeedValueKey, Origin>>} */
  const origin = {};
  for (const key of /** @type {FeedValueKey[]} */ (Object.keys(values))) origin[key] = own && own.analysis.values[key] !== undefined ? 'own' : mix?.values ? 'mix' : 'table';
  if (own) {
    const mine = own.analysis.values;
    /** @param {FeedValueKey} key @param {number|undefined} x */
    const put = (key, x) => { if (x !== undefined && mine[key] === undefined) { values[key] = x; origin[key] = 'calculated'; } };
    if (NUTRIENT_INPUTS.some((k) => mine[k] !== undefined)) for (const [key, x] of Object.entries(gfe2023Values(values))) put(/** @type {FeedValueKey} */ (key), x);
    if ([mine.na, mine.k, mine.cl, mine.s].some((x) => x !== undefined)) put('dcab', dcabOf(values));
  }
  const maker = makerLimitOf(analyses, batchIds);
  return { values, origin, own, table, mix, ...(maker ? { maker } : {}) };
}

/** Charge und ihre Herkunft bei Umlagerung @param {string} batchId @param {Record<string, {movedFrom?:string}>} batches */
export function batchLineage(batchId, batches) {
  const out = [];
  for (let id = /** @type {string|undefined} */ (batchId); id && !out.includes(id); id = batches[id]?.movedFrom) out.push(id);
  return out;
}

// ---------- Weide ----------

/** Kennung der Weide in `feed.analysed`: kein Futtermittel im Lager, aber mit Nährstoffen wie jedes andere */
export const PASTURE_ID = '@pasture';
/** Weide als Futtermittel für die Nährstoffseiten; der TS-Gehalt dient nur den Vorschlägen */
export const PASTURE_FEED = Object.freeze({ id: PASTURE_ID, name: 'Weide', dmFraction: 0.17, feedType: 'grass', homeGrown: true });

/**
 * Nährstoffe der Weide an einem Tag. Der Aufwuchs ändert sich im Lauf der Saison: Es gilt der letzte Eintrag bis zu dem Tag, davor der erste. Lücken in eigenen
 * Laborwerten füllt der Tabelleneintrag, der an dem Tag gilt.
 * @param {{id:string, analysis:FeedAnalysis}[]|undefined} entries Einträge der Weide, neueste zuerst @param {string} date
 * @returns {{id:string, nutrients:ReturnType<typeof effectiveNutrients>}|undefined}
 */
export function pastureNutrientsOn(entries, date) {
  const at = (/** @type {{id:string, analysis:FeedAnalysis}[]} */ list) => list.find((x) => x.analysis.date <= date) ?? list.at(-1);
  const now = at(entries ?? []);
  if (!now) return undefined;
  const table = at((entries ?? []).filter((x) => x.analysis.source === 'table'))?.analysis.table;
  return { id: now.id, nutrients: effectiveNutrients(table, now.analysis.source === 'table' ? undefined : [now]) };
}
