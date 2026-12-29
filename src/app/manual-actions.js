// Fütterungen nachtragen und korrigieren: Entwurf, Vorschau mit Soll und Ist je Ladeschritt, Speichern.
// Prüfen und Rechnen übernimmt der Kern (manual.js).

import { activeEntities, rationOfFeeding, rationsForCorrection, buildManualFeedingPayload, carryOverGroups, EVENT_TYPES, feedingHistory, groupTargets, stepTargets, validateManualFeeding } from '../core/index.js';
import { manualSummary, stepTargetText } from './manual-view.js';
import { uuidv7 } from './ids.js';
import { allFeeds, feedingRationOf, feeds, goBack, hhmm, now, ration, rationOfGroup, recordEvent, state, todayLocal, update } from './runtime.js';

export function newManualDraft() {
  const groupId = state.setup.groupId ?? activeEntities(state.master.feedGroup)[0]?.id ?? '';
  const r = rationOfGroup(groupId);
  return {
    groupId, date: todayLocal(), time: hhmm(), animalCount: state.master.feedGroup[groupId]?.animalCount ?? state.setup.animalCount,
    refusalPercent: (r?.refusalAllowance ?? state.setup.refusalAllowance) * 100, hours: r?.defaultIntervalHours ?? 24, amounts: {},
  };
}

/** Entwurf für eine Korrektur aus der gültigen Fassung einer Fütterung @param {string} feedingId */
export function correctionDraft(feedingId) {
  const entry = feedingHistory(state.events).find((h) => h.event.id === feedingId);
  if (!entry) return undefined;
  const p = entry.payload;
  const local = new Date(entry.occurredAt);
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(local);
  const time = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(local);
  /** @type {Record<string, number>} */
  const amounts = {};
  for (const s of p.steps) {
    if (s.kind !== 'load') continue;
    // Kategorie-Schritte: je Futtermittel aufsummieren
    if (s.readings?.some((r) => r.feedId && r.feedId !== p.items.find((i) => i.itemId === s.itemId)?.feedId)) {
      const byFeed = {};
      for (const r of s.readings) byFeed[r.feedId] = (byFeed[r.feedId] ?? 0) + r.fmKg;
      amounts[s.stepId] = byFeed;
    } else amounts[s.stepId] = s.actualFmKg;
  }
  return {
    correctionOf: feedingId, rations: rationsForCorrection(state.events, feedingId, state.master.ration), rationId: p.rationId, transition: p.transition, pasture: p.pasture, fed: p.fed, groupId: p.groupId, groupName: p.groupName, feedsSnapshot: p.feeds,
    date, time, animalCount: p.animalCount, refusalPercent: p.refusalAllowance * 100, hours: p.hours, amounts, reason: '',
  };
}

/** Ration, Futtermittel, Einstellungen und Zeitpunkt eines Entwurfs @param {any} d */
export function manualContext(d) {
  // Bei Korrekturen gilt der TS-Gehalt der ursprünglichen Fütterung
  // Bei Mischsilos zusätzlich deren gespeicherte Anteile, auch wenn das Silo inzwischen leer ist
  const base = allFeeds();
  const feeds = d.feedsSnapshot
    ? {
        ...base,
        ...Object.fromEntries(Object.entries(d.feedsSnapshot).map(([id, snap]) => [id, { ...(base[id] ?? { id, name: snap.name }), dmFraction: snap.dmFraction, ...(snap.components ? { components: snap.components } : {}) }])),
      }
    : base;
  const ration = d.correctionOf ? rationOfFeeding(d.rations, d, feeds) : rationOfDate(d.groupId, d.date);
  const setup = { animalCount: d.animalCount, refusalAllowance: Number.isFinite(d.refusalPercent) ? d.refusalPercent / 100 : NaN, hours: d.hours };
  let completedAt = '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(d.date ?? '') && /^\d{2}:\d{2}$/.test(d.time ?? '')) completedAt = new Date(`${d.date}T${d.time}:00`).toISOString();
  return { ration, feeds, setup, completedAt };
}

/**
 * Gruppen einer nachgetragenen oder korrigierten Fütterung. Korrektur mit mitgefütterten Gruppen: deren Werte bleiben,
 * die Hauptgruppe übernimmt Tierzahl und Restfutter aus dem Formular.
 * @param {any} d @param {{animalCount:number, refusalAllowance:number}} setup
 */
export function manualGroups(d, setup) {
  const main = { groupId: d.groupId, groupName: d.groupName ?? state.master.feedGroup[d.groupId]?.name ?? '', animalCount: setup.animalCount, refusalAllowance: setup.refusalAllowance };
  const orig = d.correctionOf ? feedingHistory(state.events).find((h) => h.event.id === d.correctionOf)?.payload : undefined;
  if (!orig?.groups || orig.groups.length < 2) return [main];
  return [main, ...orig.groups.slice(1).map((/** @type {any} */ g) => ({ groupId: g.groupId, groupName: g.groupName, animalCount: g.animalCount, refusalAllowance: g.refusalAllowance }))];
}

/** @param {string} groupId @param {string} date */
export const rationOfDate = (groupId, date) => feedingRationOf(groupId, date);

/** Kategorie-Schritte erfassen je Futtermittel: dort ist die Menge ein Objekt {feedId: kg} @param {any} d @param {any} ration */
export function ensureCategoryAmounts(d, ration) {
  for (const s of ration?.sequence.steps ?? []) {
    const item = ration.items.find((i) => i.id === s.itemId);
    if (s.kind === 'load' && item?.kind === 'category' && (typeof d.amounts[s.id] !== 'object' || d.amounts[s.id] === null)) d.amounts[s.id] = {};
  }
}

/** Nur eingetragene Mengen; leere Felder fallen weg @param {Record<string, any>} amounts */
export function cleanAmounts(amounts) {
  /** @type {Record<string, any>} */
  const out = {};
  for (const [stepId, x] of Object.entries(amounts)) {
    if (typeof x === 'number' && Number.isFinite(x)) out[stepId] = x;
    else if (x && typeof x === 'object') {
      const inner = Object.fromEntries(Object.entries(x).filter(([, kg]) => Number.isFinite(kg)));
      if (Object.keys(inner).length) out[stepId] = inner;
    }
  }
  return out;
}

/** Soll je Schritt und Summe zum Entwurf (rechnet der Kern) @param {any} d */
export function manualPreview(d) {
  const { ration, feeds, setup } = manualContext(d);
  /** @type {Record<string, any>} */
  const byStep = {};
  if (!ration) return { stepTargets: byStep, summary: '' };
  try {
    const targets = groupTargets(ration, feeds, manualGroups(d, setup), setup.hours).total;
    const actual = cleanAmounts(d.amounts);
    // Für das Soll der Rest-Schritte zählt die Summe je Schritt
    const byStepTotal = Object.fromEntries(Object.entries(actual).map(([k, x]) => [k, typeof x === 'number' ? x : Object.values(x).reduce((a, b) => a + b, 0)]));
    for (const t of stepTargets(ration, targets, byStepTotal)) byStep[t.stepId] = t;
    // Kategorie-Positionen werden in TM bewertet: Soll in TM zeigen
    for (const s of ration.sequence.steps) {
      const item = s.kind === 'load' ? ration.items.find((i) => i.id === s.itemId) : undefined;
      if (item?.kind === 'category') byStep[s.id] = { type: 'category', dmKg: targets.items.find((x) => x.itemId === item.id)?.dmKg ?? 0 };
    }
    let n = 0;
    const p = buildManualFeedingPayload({ ration, feedsById: feeds, groupId: d.groupId, groups: manualGroups(d, setup), setup, amounts: actual, completedAt: new Date().toISOString(), newId: () => `vorschau-${++n}` });
    return { stepTargets: byStep, summary: manualSummary(targets, p.totals, p.items) };
  } catch {
    return { stepTargets: byStep, summary: 'Soll erscheint, sobald Tierzahl, Restfutter und Stunden stimmen.' };
  }
}

/** Soll-Texte und Summe aktualisieren, ohne neu zu zeichnen (Tastatur bleibt offen) @param {any} d */
export function refreshManual(d) {
  const preview = manualPreview(d);
  for (const [stepId, t] of Object.entries(preview.stepTargets)) {
    const el = document.getElementById(`t-${stepId}`);
    if (el) el.textContent = stepTargetText(t);
  }
  const sum = document.getElementById('manual-summary');
  if (sum) sum.innerHTML = preview.summary;
}

export async function saveManual() {
  const v = state.view;
  if (v?.kind !== 'manual') return;
  const d = v.draft;
  const { ration, feeds, setup, completedAt } = manualContext(d);
  if (!ration) return;
  // Leere Felder zählen als „nicht eingetragen“ (0 kg)
  const amounts = cleanAmounts(d.amounts);
  const problems = validateManualFeeding({ ration, amounts, completedAt, now: now(), setup, correction: !!d.correctionOf, reason: d.reason ?? '' });
  if (!Number.isFinite(setup.refusalAllowance) || setup.refusalAllowance < 0) problems.push('Bitte den Restfutter-Zuschlag in % angeben.');
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  try {
    const groupName = d.groupName ?? state.master.feedGroup[d.groupId]?.name;
    let payload = buildManualFeedingPayload({ ration, feedsById: feeds, groupName, groupId: d.groupId, groups: manualGroups(d, setup), setup, amounts, completedAt, newId: uuidv7 });
    if (d.correctionOf) {
      const orig = feedingHistory(state.events).find((h) => h.event.id === d.correctionOf);
      if (orig) payload = carryOverGroups(orig.payload, payload);
      await recordEvent(EVENT_TYPES.feedingCorrected, { feedingId: d.correctionOf, reason: d.reason.trim(), replacement: payload }, completedAt);
      state.message = 'Korrektur gespeichert. Das Original bleibt sichtbar.';
    } else {
      await recordEvent(EVENT_TYPES.feedingCompleted, payload, completedAt);
      state.message = 'Fütterung nachgetragen.';
    }
    goBack();
  } catch (err) {
    update(() => { v.problems = [err instanceof Error ? err.message : String(err)]; });
  }
}
