// Fett und Eiweiß der Milch (`milk.analysed`): von Hand (Molkerei, Milchkontrolle) oder aus der Tabelle der Robotersoftware. Sie bestimmen, wie viel
// Energie und Eiweiß ein Kilo Milch kostet. Mittelwerte werden immer aus den Einträgen berechnet.

import { MILK_SOURCES } from './milk.js';
import { voidedIds } from './stock.js';
import { shiftDate } from './weatherdays.js';

/** @typedef {import('./events.js').OmrEvent} OmrEvent */
/** @typedef {{fatPercent:number, proteinPercent:number}} MilkContents */

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const FAT_RANGE = Object.freeze([1, 10]);
export const PROTEIN_RANGE = Object.freeze([1, 8]);
/** So weit gilt ein Eintrag für Tage ohne eigenen Wert */
export const CONTENTS_REACH_DAYS = 30;

const inRange = (/** @type {any} */ x, /** @type {readonly number[]} */ [min, max]) => Number.isFinite(x) && x >= min && x <= max;
/** @param {any} x @returns {x is MilkContents} */
export const validContents = (x) => inRange(x?.fatPercent, FAT_RANGE) && inRange(x?.proteinPercent, PROTEIN_RANGE);

/**
 * Prüft einen Eintrag vor dem Speichern. Leere Liste = in Ordnung.
 * @param {{from?:string, to?:string, groupId?:string, fatPercent?:number, proteinPercent?:number, source?:string}} c
 * @param {{groups: Record<string, {id:string, lactating?:boolean}>, today:string}} context
 * @returns {string[]}
 */
export function validateMilkContents(c, { groups, today }) {
  const problems = [];
  if (!DAY.test(c.from ?? '') || !DAY.test(c.to ?? '')) problems.push('Bitte Anfang und Ende des Zeitraums eingeben.');
  else {
    if (/** @type {string} */ (c.to) < /** @type {string} */ (c.from)) problems.push('Das Ende darf nicht vor dem Anfang liegen.');
    if (/** @type {string} */ (c.to) > today) problems.push('Der Zeitraum darf nicht in der Zukunft liegen.');
  }
  if (c.groupId !== undefined && !groups[c.groupId]?.lactating) problems.push('Bitte eine laktierende Gruppe wählen.');
  if (c.fatPercent === undefined || c.proteinPercent === undefined) problems.push('Bitte Fett und Eiweiß zusammen eintragen.');
  if (c.fatPercent !== undefined && !inRange(c.fatPercent, FAT_RANGE)) problems.push('Der Fettgehalt der Milch muss zwischen 1 und 10 % liegen.');
  if (c.proteinPercent !== undefined && !inRange(c.proteinPercent, PROTEIN_RANGE)) problems.push('Der Eiweißgehalt der Milch muss zwischen 1 und 8 % liegen.');
  if (!MILK_SOURCES.some((s) => s.key === c.source)) problems.push('Bitte die Quelle wählen.');
  return problems;
}

/** Nicht stornierte Einträge, zuletzt erfasste zuerst @param {OmrEvent[]} events */
export function milkContentEntries(events) {
  const voided = voidedIds(events);
  return events.filter((e) => e.type === 'milk.analysed' && !voided.has(e.id) && validContents(e.payload)).sort((a, b) => (`${a.recordedAt}|${a.id}` < `${b.recordedAt}|${b.id}` ? 1 : -1));
}

/** Vorrang der Quelle: von Hand (Molkerei, dann andere) vor dem Roboter, dessen Werte Sensorwerte sind @param {string} s */
const sourceRank = (s) => (s === 'tanker' ? 0 : s === 'robot' ? 2 : 1);

/**
 * Fett und Eiweiß je Tag für eine Gruppe, nur Tage mit Eintrag. Vorrang: Eintrag der Gruppe vor „alle“, dann die Quelle, dann zuletzt erfasst.
 * @param {OmrEvent[]} events @param {string} groupId @param {{from:string, to:string}} range @returns {Record<string, MilkContents>}
 */
export function milkContentsByDay(events, groupId, { from, to }) {
  const entries = milkContentEntries(events).filter((e) => (!e.payload.groupId || e.payload.groupId === groupId) && e.payload.from <= to && e.payload.to >= from)
    .map((e, i) => ({ p: e.payload, rank: (e.payload.groupId ? 0 : 10) + sourceRank(e.payload.source), i })).sort((a, b) => a.rank - b.rank || a.i - b.i);
  /** @type {Record<string, MilkContents>} */
  const out = {};
  for (const { p } of entries) for (let d = p.from > from ? p.from : from; d <= to && d <= p.to; d = shiftDate(d, 1)) out[d] ??= { fatPercent: p.fatPercent, proteinPercent: p.proteinPercent };
  return out;
}

/** Laktose ist kaum veränderlich und steht selten im Bericht */
export const LACTOSE_PERCENT = 4.8;
/** Energie in 1 kg ECM (4 % Fett, 3,4 % Eiweiß, 4,8 % Laktose), MJ; DLG-Information 1/2025 */
const ECM_MJ = 3.15;
/** Energie in 1 kg Milch, MJ @param {MilkContents} c */
export const milkEnergyMj = (c) => (38.5 * c.fatPercent * 10 + 24.2 * c.proteinPercent * 10 + 16.5 * LACTOSE_PERCENT * 10) / 1000;
/** kg energiekorrigierte Milch (ECM) je kg Milch @param {MilkContents} c */
export const ecmFactor = (c) => milkEnergyMj(c) / ECM_MJ;

/**
 * ECM je kg Milch einer Gruppe an einem Tag: Milch-Eintrag des Tags oder in der Nähe, sonst die festen Werte der Gruppe; ohne beides undefined (keine Annahme).
 * @param {OmrEvent[]} events @param {string} groupId @param {any} group @param {{from:string, to:string}} range @returns {(date:string) => number|undefined}
 */
export function ecmLookup(events, groupId, group, range) {
  const of = milkContentsLookup(events, groupId, range);
  const fixed = { fatPercent: group?.milkFatPercent, proteinPercent: group?.milkProteinPercent };
  return (date) => { const c = of(date) ?? (validContents(fixed) ? fixed : undefined); return c && ecmFactor(c); };
}

/** Mittel mehrerer Tage @param {MilkContents[]} list @returns {MilkContents|undefined} */
export const meanContents = (list) => (list.length ? { fatPercent: list.reduce((s, x) => s + x.fatPercent, 0) / list.length, proteinPercent: list.reduce((s, x) => s + x.proteinPercent, 0) / list.length } : undefined);

/**
 * Fett und Eiweiß an einem beliebigen Tag: Eintrag des Tags, sonst der letzte davor, sonst der nächste danach, höchstens 30 Tage entfernt.
 * @param {OmrEvent[]} events @param {string} groupId @param {{from:string, to:string}} range @returns {(date:string) => MilkContents|undefined}
 */
export function milkContentsLookup(events, groupId, { from, to }) {
  const byDay = milkContentsByDay(events, groupId, { from: shiftDate(from, -CONTENTS_REACH_DAYS), to: shiftDate(to, CONTENTS_REACH_DAYS) });
  return (date) => {
    for (const step of [-1, 1]) for (let k = 0; k <= CONTENTS_REACH_DAYS; k++) { const x = byDay[shiftDate(date, step * k)]; if (x) return x; }
    return undefined;
  };
}

/**
 * Aktuelle Werte: Mittel der letzten bis zu 7 Tage mit Eintrag, höchstens 30 Tage alt.
 * @param {OmrEvent[]} events @param {string} groupId @param {{today:string}} info @returns {(MilkContents & {days:number})|undefined}
 */
export function recentMilkContents(events, groupId, { today }) {
  const byDay = milkContentsByDay(events, groupId, { from: shiftDate(today, -CONTENTS_REACH_DAYS), to: today });
  const list = Object.keys(byDay).sort().reverse().slice(0, 7).map((d) => byDay[d]);
  const mean = meanContents(list);
  return mean && { ...mean, days: list.length };
}
