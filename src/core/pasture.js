// Weide wirkt auf die Mischration: gleichmäßig kürzen, je Futtermittel mit einem Verdrängungsfaktor oder linear zwischen der
// Ration ohne Weide und einer bei voller Weide. Grundlage ist die geschätzte Aufnahme je Tier und Tag (ration.pasture).
// Belege und Herleitung der Vorschlagswerte: docs/weide.md

import { rationCoGroups } from './masterdata.js';
import { rationPerAnimal } from './ration.js';
import { rationProblems } from './rationedit.js';
import { mixRations, shrinkSteps, withDm } from './rationmix.js';
import { rationPasture } from './supplements.js';

const EPS = 1e-9;

/**
 * @typedef {Object} PastureEffect
 * @property {'off'|'even'|'feeds'|'between'} mode
 * @property {number} [perKg] gleichmäßig: kg TM Mischung, die 1 kg TM Weide ersetzt (Standard 1)
 * @property {Record<string, number>} [factors] je Futtermittel: kg TM der Position (Kennung) je kg TM Weide
 * @property {{items:any[], sequence:any}} [full] zwischen zwei Rationen: Positionen und Beladereihenfolge bei voller Weide
 * @property {number} [fullDmKg] zwischen zwei Rationen: Weideaufnahme in kg TM je Tier und Tag, ab der `full` voll gilt
 */

export const PASTURE_MODES = /** @type {const} */ (['off', 'even', 'feeds', 'between']);

/** Weideaufnahme in kg TM je Stunde nach Aufwuchs */
export const PASTURE_DM_PER_HOUR = /** @type {const} */ ({ low: 0.5, medium: 1, high: 1.5 });
/** Mehr nimmt eine Kuh auch bei Ganztagsweide kaum auf */
const MAX_INTAKE = 16;

/** Vorschlagswerte: kg TM je kg TM Weide, zusammen für alle Futtermittel der Art; andere Arten 0 */
export const SUGGESTED_FACTORS = /** @type {Record<string, number>} */ ({ grass: 0.8, protein: 0.2 });

/** Vorschlag für die Aufnahme in kg TM je Tier und Tag, null ohne gültige Weidezeit @param {number} hours @param {'low'|'medium'|'high'} quality */
export function suggestedPastureIntake(hours, quality) {
  const rate = PASTURE_DM_PER_HOUR[quality];
  return hours > 0 && hours <= 24 && rate ? Math.min(MAX_INTAKE, hours * rate) : null;
}

/** Weideaufnahme einer Gruppe in kg TM je Tier und Tag @param {any} ration @param {string} groupId */
export function pastureOf(ration, groupId) {
  const dm = rationPasture(ration).find((p) => p.groupId === groupId)?.dmKgPerAnimal ?? 0;
  return dm > 0 ? dm : 0;
}

/** Futterart einer Position; bei Kategorie-Positionen nur, wenn alle Futtermittel dieselbe haben @param {any} item @param {Record<string, any>} feeds @returns {string|undefined} */
export function itemFeedType(item, feeds) {
  if (item.kind !== 'category') return feeds[item.feedId]?.feedType;
  const types = new Set(item.feeds.map((/** @type {any} */ f) => feeds[f.feedId]?.feedType));
  return types.size === 1 ? [...types][0] : undefined;
}

/**
 * Vorschlagswerte je Position. Mehrere Futtermittel einer Art teilen sich den Wert nach ihrer Menge. `unknown`: Positionen ohne Futterart
 * (Faktor 0).
 * @param {any} ration @param {Record<string, any>} feeds
 * @returns {{factors:Record<string, number>, unknown:string[]}}
 */
export function suggestedPastureFactors(ration, feeds) {
  const dm = new Map(rationPerAnimal(ration, feeds).map((r) => [r.itemId, r.dmKg]));
  const typeOf = (/** @type {any} */ i) => itemFeedType(i, feeds);
  const total = (/** @type {string|undefined} */ type) => ration.items.filter((/** @type {any} */ i) => typeOf(i) === type).reduce((/** @type {number} */ s, /** @type {any} */ i) => s + (dm.get(i.id) ?? 0), 0);
  return {
    factors: Object.fromEntries(ration.items.map((/** @type {any} */ i) => {
      const f = SUGGESTED_FACTORS[typeOf(i) ?? ''] ?? 0;
      const all = total(typeOf(i));
      return [i.id, f && all > 0 ? Math.round((f * (dm.get(i.id) ?? 0) * 100) / all) / 100 : 0];
    })),
    unknown: ration.items.filter((/** @type {any} */ i) => !typeOf(i)).map((/** @type {any} */ i) => i.id),
  };
}

/** Wie viel 1 kg TM Weide je Futtermittel zusammen ersetzt @param {any} ration */
export const pastureFactorSum = (ration) => ration.items.reduce((/** @type {number} */ s, /** @type {any} */ i) => s + (ration.pastureEffect?.factors?.[i.id] ?? 0), 0);

/** Positionen auf neue Mengen setzen; was auf 0 fällt, entfällt samt Ladeschritten @param {any} ration @param {Map<string, number>} before @param {Map<string, number>} after kg TM je Tier */
function resize(ration, before, after) {
  const ratio = new Map([...before].map(([id, dm]) => [id, dm > 0 ? /** @type {number} */ (after.get(id)) / dm : 1]));
  const keep = ration.items.filter((/** @type {any} */ i) => /** @type {number} */ (after.get(i.id)) > EPS);
  const ids = new Set(keep.map((/** @type {any} */ i) => i.id));
  // „je 1000 kg Mischung“ bezieht sich auf die übrige Mischung, die kleiner wird: hier als feste Menge
  const items = keep.map((/** @type {any} */ i) => (ratio.get(i.id) === 1 && i.amount?.per !== 'mix1000' ? i : withDm(i, /** @type {number} */ (after.get(i.id)), /** @type {number} */ (ratio.get(i.id)))));
  return { items, sequence: { ...ration.sequence, steps: shrinkSteps(ration.sequence.steps.filter((/** @type {any} */ s) => s.kind !== 'load' || ids.has(s.itemId)), ratio) } };
}

/** Neue Mischung der Hauptgruppe bei der Weideaufnahme `dmKg` @param {any} ration @param {number} dmKg @param {Record<string, any>} feeds */
function reducedMix(ration, dmKg, feeds) {
  const effect = ration.pastureEffect;
  const rows = rationPerAnimal(ration, feeds);
  const before = new Map(rows.map((r) => [r.itemId, r.dmKg]));
  if (effect.mode === 'between') {
    const share = Math.min(1, dmKg / effect.fullDmKg);
    const full = { ...ration, items: effect.full.items, sequence: effect.full.sequence };
    const mix = share === 1 ? full : mixRations(ration, full, share, feeds).ration;
    return { items: mix.items, sequence: mix.sequence, share };
  }
  if (effect.mode === 'feeds') {
    return resize(ration, before, new Map(rows.map((r) => [r.itemId, Math.max(0, r.dmKg - (effect.factors?.[r.itemId] ?? 0) * dmKg)])));
  }
  // Gleichmäßig: Mineralfutter behält seine Menge, die anderen tragen die Kürzung im gleichen Verhältnis
  const held = new Set(ration.items.filter((/** @type {any} */ i) => itemFeedType(i, feeds) === 'mineral').map((/** @type {any} */ i) => i.id));
  const rest = rows.reduce((s, r) => s + (held.has(r.itemId) ? 0 : r.dmKg), 0);
  const k = rest > 0 ? Math.max(0, 1 - ((effect.perKg ?? 1) * dmKg) / rest) : 1;
  return resize(ration, before, new Map(rows.map((r) => [r.itemId, held.has(r.itemId) ? r.dmKg : r.dmKg * k])));
}

/**
 * Ration mit der Wirkung der Weide, mit `pastureApplied` (Art, Aufnahme, Mischung vorher und nachher in kg TM je Tier der Hauptgruppe).
 * Mitgefütterte Gruppen bekommen dieselbe Zusammensetzung; ihre Menge kürzt nur ihre eigene Weide. Bliebe von der Mischung nichts übrig oder
 * fehlen Angaben, bleibt die Ration unverändert und `pastureApplied.failed` ist gesetzt. Ohne Weide oder Wirkung kommt sie unverändert zurück.
 * @param {any} ration @param {Record<string, any>} feeds @returns {any}
 */
export function applyPasture(ration, feeds) {
  const effect = ration.pastureEffect;
  if (!effect || effect.mode === 'off') return ration;
  const co = rationCoGroups(ration);
  const dmKg = pastureOf(ration, ration.groupId);
  if (!(dmKg > 0) && !co.some((g) => pastureOf(ration, g.groupId) > 0)) return ration;
  const failed = { ...ration, pastureApplied: { mode: effect.mode, dmKg, failed: true } };
  if (effect.mode === 'between' && !(effect.full?.items?.length && effect.fullDmKg > 0)) return failed;
  try {
    const total = (/** @type {any} */ r) => rationPerAnimal(r, feeds).reduce((s, x) => s + x.dmKg, 0);
    const beforeDmKg = total(ration);
    const { share, ...mix } = /** @type {any} */ (dmKg > 0 ? reducedMix(ration, dmKg, feeds) : { items: ration.items, sequence: ration.sequence });
    const afterDmKg = mix.items.length ? total({ ...ration, ...mix }) : 0;
    if (!(afterDmKg > EPS)) return failed;
    // kg TM Mischung, die 1 kg TM Weide zusammen ersetzt, für mitgefütterte Gruppen
    const perKg = effect.mode === 'even' ? effect.perKg ?? 1 : effect.mode === 'feeds' ? pastureFactorSum(ration)
      : Math.max(0, (beforeDmKg - total({ ...ration, items: effect.full.items })) / effect.fullDmKg);
    const coGroups = co.map((g) => ({ ...g, dmKgPerAnimal: Math.max(1e-6, (g.dmKgPerAnimal ?? beforeDmKg) - perKg * pastureOf(ration, g.groupId)) }));
    return { ...ration, ...mix, ...(co.length ? { coGroups } : {}), pastureApplied: { mode: effect.mode, dmKg, beforeDmKg, afterDmKg, ...(share === undefined ? {} : { share }) } };
  } catch {
    return failed;
  }
}

/**
 * Prüft die Wirkung der Weide. Leere Liste = in Ordnung.
 * @param {any} ration @param {Record<string, any>} feeds @param {Record<string, any>} groups @returns {string[]}
 */
export function validatePastureEffect(ration, feeds, groups) {
  const e = ration.pastureEffect;
  if (!e || e.mode === 'off' || !rationPasture(ration).length) return [];
  if (!PASTURE_MODES.includes(e.mode)) return ['Weide: Bitte wählen, wie sie auf die Ration wirkt.'];
  const ok = (/** @type {any} */ x) => Number.isFinite(x) && x >= 0 && x <= 2;
  if (e.mode === 'even') return e.perKg === undefined || (ok(e.perKg) && e.perKg > 0) ? [] : ['Weide: 1 kg TM Weide muss mehr als 0 und höchstens 2 kg TM der Mischung ersetzen.'];
  if (e.mode === 'feeds') {
    const values = ration.items.map((/** @type {any} */ i) => e.factors?.[i.id] ?? 0);
    if (values.some((/** @type {any} */ x) => !ok(x))) return ['Weide: Die Werte je Futtermittel müssen zwischen 0 und 2 liegen.'];
    return values.some((/** @type {number} */ x) => x > 0) ? [] : ['Weide: Bitte für mindestens ein Futtermittel einen Wert über 0 eintragen.'];
  }
  const problems = [];
  if (!(e.fullDmKg > 0 && e.fullDmKg <= 25)) problems.push('Weide: Bitte die Weideaufnahme bei voller Weide eintragen (bis 25 kg TM).');
  if (!e.full?.items?.length) problems.push('Weide: Bitte die Ration bei voller Weide eintragen.');
  else problems.push(...pastureFullProblems(ration, e.full, feeds, groups).map((t) => `Ration bei voller Weide: ${t}`));
  return problems;
}

/** Prüft Positionen und Beladereihenfolge der Ration bei voller Weide @param {any} ration @param {{items:any[], sequence:any}} full @param {Record<string, any>} feeds @param {Record<string, any>} groups @returns {string[]} */
export const pastureFullProblems = (ration, full, feeds, groups) => rationProblems({ ...ration, ...full }, feeds, groups).filter((p) => p.section === 'items' || p.section === 'sequence').map((p) => p.text);
