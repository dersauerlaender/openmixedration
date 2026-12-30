// Mitfüttern und Entladen: Mehrere Gruppen können dieselbe Ration bekommen und werden aus einer Beladung gefüttert.
// Jede Gruppe hat eigene Tierzahl und eigenes Restfutter; geladen wird die Summe. Beim Entladen wählt man die
// Gruppe und tippt den Waagenstand ein (wie beim Laden). Soll je Gruppe = ihr Anteil an der tatsächlich geladenen
// Menge. Was nicht entladen wird, bleibt im Wagen.

import { reduceTargets } from './trough.js';
import { feedingTargets } from './ration.js';
import { classify } from './loading.js';
import { rationCoGroups, activeRation } from './masterdata.js';

const EPS = 1e-9;

/**
 * Soll je Gruppe und gesamt für eine Beladung mit mehreren Gruppen.
 * @param {import('./types.js').Ration} ration
 * @param {Record<string, any>} feeds
 * @param {{groupId:string, animalCount?:number, refusalAllowance?:number, reserveDmKg?:number}[]} groups erste = Hauptgruppe; mit reserveDmKg eine Reserve
 * @param {number} hours
 */
export function groupTargets(ration, feeds, groups, hours) {
  // Mitgefütterte Gruppen fressen je Tier ihre eigene Menge: als „Kuh-Äquivalente“ gerechnet (Tierzahl × Faktor)
  // Reserve (Rest für eine andere Gruppe, z. B. Trockensteher): feste Menge TM, unabhängig von Stunden und Zuschlag
  const perAnimalDm = groups.some((g) => g.reserveDmKg !== undefined) ? mixPerAnimal(ration, feeds).totalDmKg : 1;
  const per = groups.map((g) => ({ ...g, targets: g.reserveDmKg !== undefined
    ? feedingTargets(ration, feeds, { animalCount: g.reserveDmKg / perAnimalDm, refusalAllowance: 0, hours: 24 })
    // Im Trog gelassene Futterreste kürzen das Soll dieser Gruppe anteilig
    : reduceTargets(feedingTargets(ration, feeds, { animalCount: g.animalCount * groupFeedingFactor(ration, feeds, g.groupId), refusalAllowance: g.refusalAllowance, hours }), g.troughDmKg ?? 0) }));
  const first = per[0].targets;
  const items = first.items.map((it) => {
    const sum = (key) => per.reduce((s, g) => s + /** @type {any} */ (g.targets.items.find((x) => x.itemId === it.itemId))[key], 0);
    return { ...it, fmKg: sum('fmKg'), dmKg: sum('dmKg') };
  });
  const total = {
    ...first, items, factor: per.reduce((s, g) => s + g.targets.factor, 0),
    totalFmKg: per.reduce((s, g) => s + g.targets.totalFmKg, 0), totalDmKg: per.reduce((s, g) => s + g.targets.totalDmKg, 0),
  };
  return { total, groups: per.map((g) => ({ groupId: g.groupId, animalCount: g.animalCount, refusalAllowance: g.refusalAllowance, targetFmKg: g.targets.totalFmKg, targetDmKg: g.targets.totalDmKg,
    ...(g.reserveDmKg !== undefined ? { reserve: true } : {}) })) };
}

/** TM-Anteil der Mischung einer Ration (je Tier, ohne Zuschlag) @param {any} ration @param {Record<string, any>} feeds */
function mixPerAnimal(ration, feeds) {
  const t = feedingTargets(ration, feeds, { animalCount: 1, refusalAllowance: 0, hours: 24 });
  if (!(t.totalFmKg > EPS)) throw new Error('Die Ration hat keine Menge');
  return t;
}

/**
 * Eingabe „kg FM Mischung je Tag für die Gruppe“ in kg TM je Tier umrechnen (mit der aktuellen Zusammensetzung).
 * @param {any} ration @param {Record<string, any>} feeds @param {{fmKg:number, animalCount:number}} input
 */
export function coGroupDmPerAnimal(ration, feeds, { fmKg, animalCount }) {
  if (!(animalCount > 0)) throw new RangeError('Tierzahl muss größer 0 sein');
  const t = mixPerAnimal(ration, feeds);
  return (fmKg * (t.totalDmKg / t.totalFmKg)) / animalCount;
}

/** Umkehrung: kg FM Mischung je Tag für die Gruppe @param {any} ration @param {Record<string, any>} feeds @param {{dmKgPerAnimal:number, animalCount:number}} input */
export function coGroupFmForGroup(ration, feeds, { dmKgPerAnimal, animalCount }) {
  const t = mixPerAnimal(ration, feeds);
  return (dmKgPerAnimal * animalCount) / (t.totalDmKg / t.totalFmKg);
}

/**
 * Wie viel ein Tier dieser Gruppe im Verhältnis zu einem Tier der Hauptgruppe bekommt (TM bleibt gleich).
 * @param {any} ration @param {Record<string, any>} feeds @param {string} groupId
 */
export function groupFeedingFactor(ration, feeds, groupId) {
  if (groupId === ration.groupId) return 1;
  const co = rationCoGroups(ration).find((g) => g.groupId === groupId);
  if (!co?.dmKgPerAnimal) return 1;
  return co.dmKgPerAnimal / mixPerAnimal(ration, feeds).totalDmKg;
}

/**
 * @typedef {Object} UnloadSession
 * @property {'cumulative'|'perStep'} scaleMode
 * @property {number} startReading Waagenstand nach dem Laden (einfache Waage)
 * @property {number} loadedFmKg
 * @property {{groupId:string, targetFmKg:number, reserve?:boolean}[]} groups Soll laut Plan; reserve = bleibt im Wagen
 * @property {{id:string, groupId:string, value:number, at:string}[]} readings
 * @property {Record<string, {doneAt:string}>} [done] abgeschlossene Gruppen
 */

/** @param {Omit<UnloadSession, 'readings'>} input @returns {UnloadSession} */
export function startUnloading(input) {
  if (input.scaleMode !== 'cumulative' && input.scaleMode !== 'perStep') throw new RangeError('Unbekannter Waagenmodus');
  return { ...input, readings: [] };
}

/** @param {UnloadSession} s @param {{id:string, groupId:string, value:number, at:string}} r */
export function addUnloadReading(s, r) {
  const g = s.groups.find((x) => x.groupId === r.groupId);
  if (!g) throw new Error('Diese Gruppe ist bei dieser Fütterung nicht dabei');
  if (g.reserve) throw new Error('Eine Reserve bleibt im Wagen und wird nicht entladen');
  if (!(Number.isFinite(r.value) && r.value >= 0)) throw new RangeError('Ungültiger Wert');
  return { ...s, readings: [...s.readings, { id: r.id, groupId: r.groupId, value: r.value, at: r.at }] };
}

/**
 * Prüft eine neue Eingabe beim Entladen vor dem Eintragen: Die entladene Menge wäre negativ, wenn die Waage bei der
 * einfachen Waage mehr bzw. bei der Additionswaage weniger als vorher zeigt (meist ein Tippfehler).
 * @param {UnloadSession} s @param {{groupId:string, value:number}} r
 * @returns {number|undefined} bisheriger Waagenstand, wenn die Eingabe in die falsche Richtung geht
 */
export function wrongWayUnloadReading(s, r) {
  const probe = { id: '__probe', groupId: r.groupId, value: r.value, at: '' };
  const amount = unloadAmounts({ ...s, readings: [...s.readings, probe] }).get('__probe') ?? 0;
  if (amount >= -1e-9) return undefined;
  return s.scaleMode === 'cumulative'
    ? s.readings.at(-1)?.value ?? s.startReading
    : [...s.readings].reverse().find((x) => x.groupId === r.groupId)?.value ?? 0;
}

/** Gruppe abschließen @param {UnloadSession} s @param {string} groupId @param {string} at */
export function completeUnloadGroup(s, groupId, at) {
  return { ...s, done: { ...(s.done ?? {}), [groupId]: { doneAt: at } } };
}

/** Gruppe wieder öffnen @param {UnloadSession} s @param {string} groupId */
export function reopenUnloadGroup(s, groupId) {
  const done = { ...(s.done ?? {}) };
  delete done[groupId];
  return { ...s, done };
}

/** Erste noch offene Gruppe in der Entladereihenfolge @param {UnloadSession} s */
export function currentUnloadGroupId(s) {
  return s.groups.find((g) => !g.reserve && !s.done?.[g.groupId])?.groupId;
}

/** Letzte Eingabe löschen, mit Gruppe nur deren letzte. @param {UnloadSession} s @param {string} [groupId] */
export function undoLastUnload(s, groupId) {
  const last = groupId === undefined ? s.readings.length - 1 : s.readings.findLastIndex((r) => r.groupId === groupId);
  return last < 0 ? s : { ...s, readings: s.readings.filter((_, i) => i !== last) };
}

/** @param {UnloadSession} s @param {string} readingId @param {number} value */
export function correctUnloadReading(s, readingId, value) {
  if (!(Number.isFinite(value) && value >= 0)) throw new RangeError('Ungültiger Wert');
  return { ...s, readings: s.readings.map((r) => (r.id === readingId ? { ...r, value } : r)) };
}

/**
 * Entladene Menge je Eingabe. Einfache Waage: vorheriger Stand minus neuer Stand. Additionswaage: Stand seit dem
 * Nullstellen für diese Gruppe (Differenz zur vorherigen Eingabe derselben Gruppe).
 * @param {UnloadSession} s @returns {Map<string, number>}
 */
export function unloadAmounts(s) {
  const out = new Map();
  let prev = s.startReading;
  /** @type {Record<string, number>} */ const lastByGroup = {};
  for (const r of s.readings) {
    if (s.scaleMode === 'cumulative') { out.set(r.id, prev - r.value); prev = r.value; }
    else { out.set(r.id, r.value - (lastByGroup[r.groupId] ?? 0)); lastByGroup[r.groupId] = r.value; }
  }
  return out;
}

/**
 * Soll je Gruppe beim Entladen. Ohne abgeschlossene Gruppe ist es der Anteil am Plan, umgerechnet auf die tatsächlich
 * geladene Menge. Nach jeder abgeschlossenen Gruppe (in der Reihenfolge des Abschließens) wird das, was im Wagen
 * bleibt (ohne Reserve), neu auf die noch offenen Gruppen verteilt, im Verhältnis ihres Plans: Bekam eine Gruppe mehr,
 * tragen alle folgenden das anteilig mit, nicht nur die letzte. Die abgeschlossene Gruppe behält das Soll, das bei
 * ihrem Abschluss galt. Eine begonnene, aber nicht abgeschlossene Gruppe ändert noch nichts.
 * @param {UnloadSession} s @param {Map<string, number>} amounts entladene Menge je Eingabe
 * @returns {Map<string, number>}
 */
function unloadTargets(s, amounts) {
  const planned = s.groups.reduce((x, g) => x + g.targetFmKg, 0);
  const scale = planned > EPS ? s.loadedFmKg / planned : 1;
  const out = new Map(s.groups.map((g) => [g.groupId, g.targetFmKg * scale]));
  const sharing = s.groups.filter((g) => !g.reserve);
  let pool = s.loadedFmKg - s.groups.filter((g) => g.reserve).reduce((x, g) => x + g.targetFmKg * scale, 0);
  let weight = sharing.reduce((x, g) => x + g.targetFmKg, 0);
  if (!(weight > EPS)) return out;
  const doneOrder = sharing.filter((g) => s.done?.[g.groupId]).sort((a, b) => ((s.done?.[a.groupId]?.doneAt ?? '') < (s.done?.[b.groupId]?.doneAt ?? '') ? -1 : (s.done?.[a.groupId]?.doneAt ?? '') > (s.done?.[b.groupId]?.doneAt ?? '') ? 1 : 0));
  const unloadedOf = (/** @type {string} */ groupId) => s.readings.filter((r) => r.groupId === groupId).reduce((x, r) => x + (amounts.get(r.id) ?? 0), 0);
  for (const g of doneOrder) {
    out.set(g.groupId, Math.max(0, (pool * g.targetFmKg) / weight));
    pool -= unloadedOf(g.groupId);
    weight -= g.targetFmKg;
  }
  if (weight > EPS) for (const g of sharing) if (!s.done?.[g.groupId]) out.set(g.groupId, Math.max(0, (pool * g.targetFmKg) / weight));
  return out;
}

/**
 * Menge, die entladen ist, wenn die Waage den angezeigten (auf den Waagenschritt gerundeten) Stand „Entladen bis“ erreicht.
 * Genauer kann man nicht entladen, deshalb werden Abweichung und Vorschlag daran gemessen. Ohne Waagenschritt oder bei
 * einem Soll unter dem halben Schritt das genaue Soll.
 * @param {number} targetFmKg @param {number} unloadedFmKg @param {number} reading Waagenstand nach der letzten Eingabe der Gruppe
 * @param {boolean} cumulative @param {number} scaleStep
 */
function reachableTarget(targetFmKg, unloadedFmKg, reading, cumulative, scaleStep) {
  if (!(scaleStep > 0)) return targetFmKg;
  const open = targetFmKg - unloadedFmKg;
  const until = Math.round((cumulative ? reading - open : reading + open) / scaleStep) * scaleStep;
  const goal = unloadedFmKg + (cumulative ? reading - until : until - reading);
  return goal > EPS ? goal : targetFmKg;
}

/**
 * Stand des Entladens je Gruppe mit Vorschlag (wie beim Laden, Rest unter dem halben Waagenschritt gilt als erreicht).
 * Abweichung und Vorschlag beziehen sich auf das angezeigte Ziel (siehe reachableTarget); bis zum halben Schritt daneben ist die Abweichung 0.
 * targetFmKg ist das angepasste Soll (siehe unloadTargets), plannedFmKg das ursprüngliche.
 * @param {UnloadSession} s @param {number} [tolerance] @param {number} [scaleStep] Anzeigeschritt der Waage in kg
 */
export function evaluateUnloading(s, tolerance = 0.05, scaleStep = 0) {
  const amounts = unloadAmounts(s);
  const planned = s.groups.reduce((x, g) => x + g.targetFmKg, 0);
  const scale = planned > EPS ? s.loadedFmKg / planned : 1;
  const targets = unloadTargets(s, amounts);
  const unloadedFmKg = [...amounts.values()].reduce((x, v) => x + v, 0);
  const currentScale = s.scaleMode === 'cumulative' ? (s.readings.at(-1)?.value ?? s.startReading) : 0;
  const groups = s.groups.map((g) => {
    const ids = s.readings.filter((r) => r.groupId === g.groupId).map((r) => r.id);
    const unloaded = ids.reduce((x, rid) => x + (amounts.get(rid) ?? 0), 0);
    const targetFmKg = targets.get(g.groupId) ?? g.targetFmKg * scale;
    const open = targetFmKg - unloaded;
    const lastReading = [...s.readings].reverse().find((r) => r.groupId === g.groupId);
    const goal = reachableTarget(targetFmKg, unloaded, lastReading?.value ?? currentScale, s.scaleMode === 'cumulative', scaleStep);
    return {
      groupId: g.groupId, done: !!s.done?.[g.groupId], ...(g.reserve ? { reserve: true } : {}), targetFmKg, plannedFmKg: g.targetFmKg * scale, unloadedFmKg: unloaded, remainingTargetFmKg: Math.max(0, open), readingIds: ids,
      // Einfache Waage: Stand, bei dem das Soll der Gruppe erreicht ist; Additionswaage: Anzeige seit dem Nullstellen
      unloadUntil: s.scaleMode === 'cumulative' ? currentScale - open : (lastReading?.value ?? 0) + open,
      suggestion: ids.length ? classify(unloaded, { min: goal, max: goal }, tolerance, scaleStep) : undefined,
      deviation: !(targetFmKg > EPS) ? null : scaleStep > 0 && goal >= scaleStep / 2 && Math.abs(unloaded - goal) <= scaleStep / 2 + EPS ? 0 : unloaded / goal - 1,
    };
  });
  return { groups, unloadedFmKg, wagonFmKg: s.loadedFmKg - unloadedFmKg, currentScale };
}

/**
 * Anteil einer Gruppe an der geladenen Menge (entladen plus Rest im Wagen); null ohne Menge oder unbekannte Gruppe.
 * @param {ReturnType<typeof evaluateUnloading>} ev @param {string} groupId
 */
export function unloadedShare(ev, groupId) {
  const loaded = ev.unloadedFmKg + ev.wagonFmKg;
  const g = ev.groups.find((x) => x.groupId === groupId);
  return g && loaded > EPS ? g.unloadedFmKg / loaded : null;
}

/** Stunden einer Fütterung; null bei einer noch offenen Vorlage nach Bedarf @param {any} p */
const hoursOf = (p) => (p.hours === null ? null : p.hours ?? 24);

/**
 * Anteile der Gruppen an einer gespeicherten Fütterung (für Auswertungen). Ohne Entladen geht alles an die Gruppe.
 * @param {any} p Inhalt von feeding.completed
 * @returns {{groupId:string, groupName:string, animalCount:number, hours:number|null, share:number, fmKg:number}[]}
 */
export function feedingGroupShares(p) {
  // Übernommener Rest aus dem Wagen gehört mit zur Mischung dieser Fütterung
  const total = (p.totals?.actualFmKg ?? 0) + (p.carriedOver ?? []).reduce((/** @type {number} */ s, /** @type {any} */ c) => s + c.fmKg, 0);
  const planned = (p.groups ?? []).reduce((/** @type {number} */ x, /** @type {any} */ g) => x + (g.targetFmKg ?? 0), 0);
  if (!p.unloads?.length && (p.groups?.length ?? 0) > 1 && planned > EPS) {
    // Mitgefüttert, aber kein Entladen erfasst: nach dem Soll der Gruppen verteilen; eine Reserve bleibt im Wagen
    return p.groups.filter((/** @type {any} */ g) => !g.reserve).map((/** @type {any} */ g) => ({ groupId: g.groupId, groupName: g.groupName ?? g.groupId, animalCount: g.animalCount ?? 0, hours: g.hours !== undefined ? g.hours : hoursOf(p), share: g.targetFmKg / planned, fmKg: (total * g.targetFmKg) / planned }));
  }
  if (!p.unloads?.length || !(total > EPS)) {
    return [{ groupId: p.groupId ?? '?', groupName: p.groupName ?? p.rationName ?? '?', animalCount: p.animalCount ?? 0, hours: hoursOf(p), share: 1, fmKg: total }];
  }
  const info = Object.fromEntries((p.groups ?? []).map((g) => [g.groupId, g]));
  /** @type {Map<string, number>} */
  const byGroup = new Map();
  for (const u of p.unloads) byGroup.set(u.groupId, (byGroup.get(u.groupId) ?? 0) + u.fmKg);
  const order = [...(p.groups ?? []).map((g) => g.groupId), ...byGroup.keys()].filter((g, i, a) => a.indexOf(g) === i && byGroup.has(g));
  return order.map((groupId) => ({
    groupId, groupName: info[groupId]?.groupName ?? groupId, animalCount: info[groupId]?.animalCount ?? 0, hours: info[groupId]?.hours !== undefined ? info[groupId].hours : hoursOf(p),
    share: /** @type {number} */ (byGroup.get(groupId)) / total, fmKg: /** @type {number} */ (byGroup.get(groupId)),
  }));
}

/**
 * Bei einer Korrektur Gruppen und Entladungen des Originals übernehmen; der Rest im Wagen folgt aus der neuen Menge.
 * @param {any} original gültiger Inhalt der Fütterung vor der Korrektur
 * @param {any} replacement neu berechneter Inhalt
 */
export function carryOverGroups(original, replacement) {
  const out = { ...replacement };
  if (original.groups?.length) out.groups = original.groups;
  if (original.unloads?.length) {
    out.unloads = original.unloads;
    out.wagonRemainderFmKg = (replacement.totals?.actualFmKg ?? 0) - original.unloads.reduce((/** @type {number} */ s, /** @type {any} */ u) => s + u.fmKg, 0);
  }
  return out;
}

/** Ist das die einzige noch offene Gruppe? @param {UnloadSession} s @param {string} groupId */
export function isLastOpenUnloadGroup(s, groupId) {
  const open = s.groups.filter((g) => !g.reserve && !s.done?.[g.groupId]);
  return open.length === 1 && open[0].groupId === groupId;
}

/**
 * Waagenstand für „komplett leer“: alles, was noch im Wagen ist, geht an diese Gruppe.
 * Einfache Waage: 0. Additionswaage: bisherige Anzeige der Gruppe plus Rest im Wagen.
 * @param {UnloadSession} s @param {string} groupId
 */
export function emptyWagonReading(s, groupId) {
  // Die Reserve (Soll, auf die geladene Menge umgerechnet) bleibt im Wagen
  const ev = evaluateUnloading(s);
  const reserve = ev.groups.filter((g) => g.reserve).reduce((x, g) => x + g.targetFmKg, 0);
  if (s.scaleMode === 'cumulative') return reserve;
  const wagon = ev.wagonFmKg - reserve;
  const last = [...s.readings].reverse().find((r) => r.groupId === groupId)?.value ?? 0;
  return last + Math.max(0, wagon);
}

/**
 * Gruppen, deren heute gültige Ration den Rest dieser Gruppe als Restbeladung enthält (z. B. Trockensteher).
 * @param {Record<string, any>} rations @param {Record<string, {id:string, name:string, archived?:boolean}>} groups
 * @param {string} groupId Herkunftsgruppe @param {string} today
 * @param {(groupId:string) => any} [rationOf] gefütterte Ration einer Gruppe (im Übergang gemischt), Standard die gültige
 */
export function restConsumers(rations, groups, groupId, today, rationOf = (id) => activeRation(rations, id, today)) {
  const feedId = `@rest:${groupId}`;
  /** @type {{groupId:string, rationId:string, itemId:string, ration:any}[]} */
  const out = [];
  for (const g of Object.values(groups)) {
    if (g.archived || g.id === groupId) continue;
    const r = rationOf(g.id);
    const item = r?.items.find((/** @type {any} */ i) => i.kind === 'feed' && i.feedId === feedId);
    if (r && item && r.groupId === g.id) out.push({ groupId: g.id, rationId: r.id, itemId: item.id, ration: r });
  }
  return out;
}

/**
 * Geplante Menge einer Restbeladungs-Position für eine Fütterung der verbrauchenden Gruppe.
 * @param {any} ration Ration der verbrauchenden Gruppe @param {Record<string, any>} feeds mit dem Futtermittel „Rest …“
 * @param {string} itemId @param {{animalCount:number, refusalAllowance?:number, hours?:number}} setup
 */
export function reserveTarget(ration, feeds, itemId, setup) {
  const t = feedingTargets(ration, feeds, { animalCount: setup.animalCount, refusalAllowance: setup.refusalAllowance ?? ration.refusalAllowance ?? 0, hours: setup.hours ?? ration.defaultIntervalHours ?? 24 });
  const it = t.items.find((x) => x.itemId === itemId);
  return { fmKg: it?.fmKg ?? 0, dmKg: it?.dmKg ?? 0 };
}
