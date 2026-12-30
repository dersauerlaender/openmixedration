// Vor der Beladung: Gruppe, Tierzahl und Zuschlag wählen, Futterreste abfragen, Beladung starten. Legt auch fest, mit welcher Ration und welchen
// Futtermitteln gerade gearbeitet wird (syncContext). Rechnet nichts selbst, sondern ruft den Rechenkern auf.

import {
  EVENT_TYPES, activeEntities, addReading, allowanceSuggestion, canFeedAlone, clockChangeHours, clockChangeOf, feedingTargets, groupTargets, inLoadOrder, isBaleRation, largeManualChange, loadItemIds,
  mainGroupDmPerAnimalDay, moveInOrder, orderGroups, perAnimalDay, possibleMixIndex, reserveTarget, restConsumers, restFeedId, scaleBase, sessionFeeds, startLoading,
  thresholdsOf, troughQuestion, wagonContents,
} from '../core/index.js';
import {
  allFeeds, closeViews, feedingRationOf, feeds, limits, now, openView, ration, rationOfGroup, recordEvent, reloadEvents, render, scaleStep,
  setWorking, state, todayLocal, update, setupState,
} from './runtime.js';
import { demoFeeds, demoRation } from './demo-data.js';
import { allowanceDetails, allowanceFor, animalCountFor, applyGroupDefaults, coGroupAllowanceFor, lastFeedingOf } from './start-setup.js';
import { uuidv7 } from './ids.js';
import { keepScreenOn } from './wakelock.js';
import { esc } from './home.js';
import { renderPossibleMixIndex } from './mix-index-view.js';
import { saveMasterData } from './masterdata-actions.js';
import { hoursMinutes, renderClockNote } from './clock-view.js';
import { largeChangeHint, renderAllowancePage } from './trough-view.js';
import { renderSetupStart } from './farm-setup-view.js';
import { renderCoGroups, renderReserves } from './unload-view.js';
import { formatKg, formatPercent, formatTarget } from './format.js';
import { renderTransition } from './transition-view.js';
import { renderPastureNote } from './pasture-view.js';
import { actionBar } from './form.js';
import { dateLocale, tr } from './i18n.js';

/** @typedef {import('./runtime.js').Active} Active */
/** @typedef {import('./runtime.js').Setup} Setup */

const QUICK_HOURS = [24, 36, 48];

const clockText = (date) =>
  new Intl.DateTimeFormat(dateLocale(), { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(date);

/** Arbeitsstand (ration, feeds) festlegen; vor jedem Zeichnen und jeder Aktion */
export function syncContext() {
  const a = state.active;
  if (a) {
    // Ältere laufende Beladungen ohne gesicherten Stand liefen mit den Beispieldaten
    setWorking(a.ration ?? demoRation, sessionFeeds(a.session, a.feeds ?? demoFeeds));
    return;
  }
  setWorking(ration, allFeeds());
  // Gruppen mit Ballen-Ration haben keine Beladung
  const groups = activeEntities(state.master.feedGroup).filter((g) => !isBaleRation(rationOfGroup(g.id)));
  const sel = state.setup.groupId ? rationOfGroup(state.setup.groupId) : undefined;
  if (!groups.some((g) => g.id === state.setup.groupId) || (sel && !canFeedAlone(sel, /** @type {string} */ (state.setup.groupId)))) {
    // Bevorzugt die Hauptgruppe einer Ration, nicht eine mitgefütterte Gruppe
    const alone = (/** @type {any} */ g) => { const r = rationOfGroup(g.id); return !!r && canFeedAlone(r, g.id); };
    const first = groups.find((g) => alone(g) && rationOfGroup(g.id)?.groupId === g.id) ?? groups.find(alone) ?? groups.find((g) => !rationOfGroup(g.id));
    if (first) applyGroupDefaults(first.id);
    else state.setup.groupId = undefined;
  }
  // Die gewählte Gruppe hat inzwischen ihre erste Ration: Zuschlag und Stunden daraus übernehmen
  if (state.setup.groupId && state.setup.refusalAllowance === undefined && rationOfGroup(state.setup.groupId)) applyGroupDefaults(state.setup.groupId);
  // Tierzahl inzwischen in der Gruppe geändert (hier oder auf einem anderen Gerät): die neuere gilt
  if (state.setup.groupId) state.setup.animalCount = animalCountFor(state.setup.groupId, state.setup);
  setWorking(/** @type {any} */ (state.setup.groupId ? feedingRationOf(state.setup.groupId) : undefined), feeds);
}

/** @param {string} itemId @param {string} [feedId] */
export function itemLabel(itemId, feedId) {
  const item = ration.items.find((i) => i.id === itemId);
  if (!item) return itemId;
  if (item.kind === 'feed') return feeds[item.feedId].name;
  if (feedId) return feeds[feedId]?.name ?? feedId;
  return tr('{name} (frei)', { name: state.master.feedCategory[item.categoryId]?.name ?? tr('Kategorie') });
}

/** Stunden bis zur nächsten Fütterung mit Zeitumstellung; frei eingegebene gelten genau so */
const clockHours = () => { const s = state.setup; return s.hoursExact ? { hours: s.hours } : clockChangeHours(now(), s.hours, clockChangeOf(state.master)); };

/** Starteinstellungen mit den Stunden, für die wirklich gerechnet wird @returns {Setup} */
function plannedSetup() {
  const { hoursExact, ...s } = state.setup;
  return { ...s, hours: clockHours().hours };
}

/**
 * Soll der Beladung; mit mitgefütterten Gruppen die Summe aller Gruppen.
 * @param {Setup} setup @param {{groupId:string, animalCount:number, refusalAllowance:number}[]} [groups]
 */
export function targetsFor(setup, groups) {
  if (groups?.length) return groupTargets(ration, feeds, groups, setup.hours).total;
  return feedingTargets(ration, feeds, { animalCount: setup.animalCount, refusalAllowance: setup.refusalAllowance, hours: setup.hours });
}

/** Nach der Frage nach Futterresten: noch ein Rest im Wagen? Erst fragen, was damit passiert, sonst starten */
/**
 * Futterreste vor dem Start abfragen: erst die Hauptgruppe, dann jede mitgefütterte Gruppe mit voriger Fütterung,
 * je einmal pro Start. Jede Frage ersetzt die vorige Seite (kein weiterer Schritt im Verlauf).
 */
export function askNextTrough() {
  const s = state.setup;
  const ids = [s.groupId ?? '', ...setupGroups().slice(1).filter((g) => !g.reserve).map((g) => g.groupId)];
  for (const id of ids) {
    const asked = id === s.groupId ? s.trough !== undefined : s.coTroughs?.[id] !== undefined;
    if (asked) continue;
    const q = troughQuestion(state.events, id);
    if (!q) continue;
    // Vorgabe: was beim letzten Mal mit den Resten dieser Gruppe passiert ist
    const view = { kind: 'trough', groupId: id, question: q, draft: { weighed: false, action: q.lastAction, targetGroupId: q.lastTargetGroupId }, problems: [] };
    return update(() => { if (state.view?.kind === 'trough') state.view = /** @type {any} */ (view); else openView(/** @type {any} */ (view)); window.scrollTo(0, 0); });
  }
  return showAllowance();
}

/** Zuschlag der Hauptgruppe nach Restfutter-Regelung bestimmen (gerade erfasste Reste + Änderung von Hand); true, wenn angepasst wird */
export function syncMainAllowance() {
  const s = state.setup;
  const adjust = !!(ration?.adjustAllowance && s.groupId);
  if (adjust) s.refusalAllowance = allowanceFor(/** @type {string} */ (s.groupId), /** @type {any} */ (ration).refusalAllowance, s.trough ? [s.trough] : [], s.refusalOffset ?? 0);
  return adjust;
}

/**
 * Nach den Futterresten: Zuschläge aller Gruppen gesammelt zeigen, wenn mindestens eine nach Resten angepasst wird
 * (sonst gleich weiter). Ersetzt wie die Reste-Fragen die vorige Seite.
 */
function showAllowance() {
  const coAdjusted = setupGroups().slice(1).filter((g) => !(/** @type {any} */ (g).reserve)).some((g) => coGroupAllowanceFor(ration, g.groupId).adjusted);
  if (!ration?.adjustAllowance && !coAdjusted) return startAfterTrough();
  return update(() => {
    syncMainAllowance();
    if (state.view?.kind === 'trough') state.view = { kind: 'allowance' }; else openView({ kind: 'allowance' });
    window.scrollTo(0, 0);
  });
}

export function startAfterTrough() {
  if (wagonContents(state.events).length && state.view?.kind !== 'wagon-start') {
    // Die Frage nach Futterresten bzw. die Zuschlag-Seite durch die Frage zum Wagen ersetzen (kein weiterer Schritt im Verlauf)
    return update(() => { if (state.view?.kind === 'trough' || state.view?.kind === 'allowance') state.view = { kind: 'wagon-start' }; else openView({ kind: 'wagon-start' }); });
  }
  return update(() => { startNewLoading([]); closeViews(); });
}

/**
 * Neue Beladung beginnen. Ein übernommener Rest liegt schon im Wagen: Bei der einfachen Waage beginnt die Beladung
 * bei seinem Gewicht.
 * @param {ReturnType<typeof carriedOverEntry>[]} carriedOver
 */
export function startNewLoading(carriedOver, asRestLoad = false) {
  // Es gilt der Tag, an dem die Beladung startet (Seite kann über Mitternacht offen gewesen sein)
  syncContext();
  const s = state.setup;
  if (!ration) throw new Error('Keine gültige Ration');
  window.scrollTo(0, 0);
  // Restfutter-Regelung: Zuschlag jetzt mit den gerade erfassten Resten bestimmen (außer von Hand geändert)
  const adjust = syncMainAllowance();
  const groups = setupGroups();
  const carried = carriedOver.reduce((x, c) => x + c.fmKg, 0);
  const startReading = s.scaleMode === 'cumulative' && carried > 0 ? Math.round(carried * 10) / 10 : s.startReading;
  state.active = { setup: { ...plannedSetup(), startReading }, groups, phase: 'load', ration: structuredClone(ration), feeds: structuredClone(feeds), groupName: state.master.feedGroup[s.groupId ?? '']?.name, startedAt: now(), feedingId: uuidv7(),
    session: startLoading({ scaleMode: s.scaleMode, startReading, scaleStep: limits().scaleStepKg, tolerance: limits().load, fineScaleLimitKg: limits().fineScaleLimitKg }), ui: { input: '' }, ...(carriedOver.length ? { carriedOver } : {}), ...(s.trough ? { trough: s.trough } : {}),
    ...(adjust ? { allowanceAdjusted: { target: ration.refusalAllowance + (s.refusalOffset ?? 0) } } : {}) };
  // Futterreste der mitgefütterten Gruppen (nur die jetzt dabei sind)
  const coTroughs = groups.slice(1).map((g) => s.coTroughs?.[g.groupId]).filter(Boolean);
  if (coTroughs.length) state.active.coTroughs = coTroughs;
  // Die Frage nach Futterresten gilt nur für diesen Start
  delete s.trough;
  delete s.coTroughs;
  // Rest im Wagen als Restbeladung: liegt schon im Wagen, also gleich als Waagenstand im passenden Schritt eintragen
  if (asRestLoad) {
    const a = state.active;
    for (const w of wagonContents(state.events)) {
      const item = ration.items.find((i) => i.kind === 'feed' && i.feedId === restFeedId(w.groupId ?? ''));
      const step = item && ration.sequence.steps.find((st) => st.kind === 'load' && st.itemId === item.id);
      if (!step) continue;
      const base = scaleBase(a.session, step.id);
      a.session = addReading(a.session, ration, { id: uuidv7(), value: Math.round((base + w.fmKg) * 10) / 10, at: now(), stepId: step.id, kind: 'scale' });
    }
  }
  keepScreenOn(true);
  updateAnimalCounts(groups);
}

/** Alle Reste verwerfen, dann die Beladung beginnen */
export async function discardAllAndStart() {
  try {
    for (const w of wagonContents(state.events)) await recordEvent(EVENT_TYPES.wagonDiscarded, { sourceFeedingId: w.sourceFeedingId, fmKg: w.fmKg, reason: 'Rest im Wagen' });
    update(() => { startNewLoading([]); closeViews(); });
  } catch (err) {
    update(() => { state.message = tr('Verwerfen fehlgeschlagen: {error}', { error: String(err) }); });
  }
}

/** Entladereihenfolge auf dem Startbildschirm: eingeklappt eine Zeile, aufgeklappt mit Pfeilen @param {{groupId:string, groupName:string}[]} sg */
function unloadOrderHtml(sg) {
  const ordered = inUnloadOrder(sg).filter((g) => !g.reserve);
  const open = /** @type {any} */ (state).unloadOrderOpen;
  const summary = ordered.map((g) => esc(g.groupName)).join(' → ');
  if (!open) return `<button class="link unload-order" data-action="toggle-unload-order">${tr('Entladen: {list}', { list: summary })} <span aria-hidden="true">▾</span></button>`;
  return `<div class="field unload-order"><button class="link" data-action="toggle-unload-order">${tr('Entladereihenfolge')} <span aria-hidden="true">▴</span></button>
    <ol class="order-list">${unloadOrderRows(ordered)}</ol><p class="muted small">${tr('Gilt als Standard für {name}. Beim Entladen kann man jederzeit eine andere Gruppe antippen.', { name: esc(sg[0].groupName) })}</p></div>`;
}

/** Zeilen der Entladereihenfolge mit Pfeilen @param {{groupId:string, groupName:string}[]} ordered */
export function unloadOrderRows(ordered) {
  return ordered.map((g, i) => `<li><span>${i + 1}. ${esc(g.groupName)}</span>
      <span class="order-btns"><button data-action="unload-move" data-group="${esc(g.groupId)}" data-dir="-1" ${i === 0 ? 'disabled' : ''} aria-label="${tr('{name} früher', { name: esc(g.groupName) })}">↑</button>
      <button data-action="unload-move" data-group="${esc(g.groupId)}" data-dir="1" ${i === ordered.length - 1 ? 'disabled' : ''} aria-label="${tr('{name} später', { name: esc(g.groupName) })}">↓</button></span></li>`).join('');
}

/** Neue Entladereihenfolge bei der Hauptgruppe speichern @param {string} groupId @param {-1|1} dir */
export function moveUnloadGroup(groupId, dir) {
  // Vor dem Entladen („Jetzt entladen?“) gelten die Gruppen der laufenden Fütterung, sonst die des Startbildschirms
  const sg = (state.active?.groups?.length ? state.active.groups : setupGroups()).filter((g) => !(/** @type {any} */ (g).reserve));
  const order = moveInOrder(inUnloadOrder(sg).map((g) => g.groupId), groupId, dir);
  const main = state.master.feedGroup[sg[0].groupId];
  if (!main) return;
  // Bisher gespeicherte, gerade nicht gewählte Gruppen hinten behalten
  const keep = (main.unloadOrder ?? []).filter((/** @type {string} */ g) => !order.includes(g));
  saveMasterData('feedGroup', main, { ...main, unloadOrder: [...order, ...keep] })
    .then(reloadEvents).then(() => render())
    .catch((err) => update(() => { state.message = tr('Reihenfolge konnte nicht gespeichert werden: {error}', { error: String(err) }); }));
}

/** Gruppen für die Auswahl auf dem Startbildschirm: ohne Gruppen, die nur mitgefüttert werden */
export function startGroups() {
  return activeEntities(state.master.feedGroup).filter((g) => !isBaleRation(rationOfGroup(g.id)))
    .filter((g) => { const r = rationOfGroup(g.id); return !r || canFeedAlone(r, g.id) || g.id === state.setup.groupId; });
}

/** Gruppen, die dieselbe (heute gültige) Ration wie die gewählte Gruppe bekommen */
function coGroupCandidates() {
  if (!ration) return [];
  return activeEntities(state.master.feedGroup).filter((g) => g.id !== state.setup.groupId && rationOfGroup(g.id)?.id === ration.id);
}

/** Einstellungen einer mitgefütterten Gruppe (gemerkt oder aus Gruppe und Ration) @param {string} groupId */
export function coGroupValues(groupId) {
  return {
    animalCount: animalCountFor(groupId),
    // Eigenes Ziel aus der Ration (Vorgabe 0, die Menge ist schon die vorgelegte), mitgeschleift oder nach Resten angepasst
    refusalAllowance: coGroupAllowanceFor(ration, groupId).allowance,
  };
}

/** Änderung von Hand am Zuschlag einer Gruppe (verschiebt das Ziel) @param {string} groupId @param {boolean} main */
function manualOffset(groupId, main) {
  return main ? state.setup.refusalOffset : state.setupByGroup[groupId]?.refusalOffset;
}

/** Hinweis auf dem Startbildschirm, wenn eine Gruppe mit Restfutter-Regelung von Hand stark geändert wurde */
function largeChangeHintHtml() {
  const rc = thresholdsOf(state.master).refusalControl;
  const mainLarge = !!ration?.adjustAllowance && largeManualChange(state.setup.refusalOffset, rc);
  const coLarge = setupGroups().slice(1).filter((g) => !(/** @type {any} */ (g).reserve))
    .some((g) => coGroupAllowanceFor(ration, g.groupId).adjusted && largeManualChange(manualOffset(g.groupId, false), rc));
  return mainLarge || coLarge ? largeChangeHint() : '';
}

/** Seite „Zuschlag“ nach den Futterresten: je Gruppe der Zuschlag, wie ihn die Beladung gleich übernimmt */
export function allowancePageHtml() {
  const s = state.setup;
  syncMainAllowance(); // nach jeder Änderung neu, damit Seite und Beladung dieselben Eingaben nutzen
  const groups = setupGroups();
  const rows = groups.filter((g) => !(/** @type {any} */ (g).reserve)).map((g, i) => {
    const main = i === 0;
    const info = main
      ? (ration?.adjustAllowance ? allowanceDetails(g.groupId, ration?.refusalAllowance ?? 0, s.trough ? [s.trough] : [], s.refusalOffset ?? 0) : { adjusted: false, target: g.refusalAllowance, feedings: 0 })
      : coGroupAllowanceFor(ration, g.groupId);
    const adjusted = main ? !!ration?.adjustAllowance : info.adjusted;
    return { groupId: g.groupId, groupName: g.groupName, main, allowance: g.refusalAllowance, adjusted, target: info.target, feedings: /** @type {any} */ (info).feedings ?? 0,
      trough: main ? s.trough : s.coTroughs?.[g.groupId], largeChange: adjusted && largeManualChange(manualOffset(g.groupId, main), thresholdsOf(state.master).refusalControl) };
  });
  return renderAllowancePage(rows, targetsFor(plannedSetup(), groups).totalFmKg);
}

/** Hauptgruppe und eingeschaltete mitgefütterte Gruppen für die nächste Beladung */
function setupGroups() {
  const s = state.setup;
  // Im Trog gelassene Futterreste kürzen das Soll der Gruppe (anteilig, im Kern), auch bei Mitgefütterten
  const left = s.trough?.action === 'leave' ? { troughDmKg: s.trough.dmKg } : {};
  const coLeft = (/** @type {string} */ id) => (s.coTroughs?.[id]?.action === 'leave' ? { troughDmKg: s.coTroughs[id].dmKg } : {});
  const main = { groupId: s.groupId ?? '', groupName: state.master.feedGroup[s.groupId ?? '']?.name ?? '', animalCount: s.animalCount, refusalAllowance: s.refusalAllowance, ...left };
  const ids = coGroupCandidates().map((g) => g.id).filter((id) => (s.coGroups ?? []).includes(id));
  const reserves = reserveCandidates().filter((r) => (s.reserves ?? []).includes(r.groupId))
    .map((r) => ({ groupId: r.groupId, groupName: r.groupName, reserveDmKg: r.dmKg, reserve: true }));
  return [main, ...ids.map((id) => ({ groupId: id, groupName: state.master.feedGroup[id]?.name ?? '', ...coGroupValues(id), ...coLeft(id) })), ...reserves];
}

/**
 * Gruppen, die den Rest dieser Mischung als Restbeladung bekommen (z. B. Trockensteher), mit ihrer geplanten Menge
 * für die nächste Fütterung (Tierzahl aus den Stammdaten).
 */
function reserveCandidates() {
  const main = state.setup.groupId;
  if (!main) return [];
  const all = allFeeds();
  return restConsumers(state.master.ration, state.master.feedGroup, main, todayLocal(), feedingRationOf).map((c) => {
    const g = state.master.feedGroup[c.groupId];
    let t = { fmKg: 0, dmKg: 0 };
    try { t = reserveTarget(c.ration, all, c.itemId, { animalCount: g?.animalCount ?? 0 }); } catch { /* ohne TS-Gehalt keine Menge */ }
    return { groupId: c.groupId, groupName: g?.name ?? '', fmKg: t.fmKg, dmKg: t.dmKg };
  }).filter((r) => r.dmKg > 0);
}

/** Geänderte Tierzahlen beim Start in die Stammdaten der Gruppen übernehmen @param {{groupId:string, animalCount:number}[]} groups */
function updateAnimalCounts(groups) {
  const changes = groups.filter((g) => { const m = state.master.feedGroup[g.groupId]; return m && !(/** @type {any} */ (g).reserve) && Number.isFinite(g.animalCount) && m.animalCount !== g.animalCount; });
  if (!changes.length) return;
  (async () => {
    for (const g of changes) { const before = state.master.feedGroup[g.groupId]; await saveMasterData('feedGroup', before, { ...before, animalCount: g.animalCount }); }
    await reloadEvents();
  })().catch((err) => update(() => { state.message = tr('Tierzahl konnte nicht in den Stammdaten gespeichert werden: {error}', { error: String(err) }); }));
}

/** Entladereihenfolge der Hauptgruppe (Stammdaten) auf diese Gruppen anwenden @param {{groupId:string}[]} groups */
export function inUnloadOrder(groups) {
  const order = orderGroups(groups.map((g) => g.groupId), state.master.feedGroup[groups[0]?.groupId ?? '']?.unloadOrder);
  return order.map((id) => /** @type {any} */ (groups.find((g) => g.groupId === id)));
}

export function renderSetup() {
  const s = state.setup;
  const groups = startGroups();
  if (!groups.length) return renderSetupStart(setupState());
  const groupPicker = groups.length > 1
    ? `<div class="segmented groups">${groups.map((g) => `<button data-action="select-group" data-id="${esc(g.id)}" class="${g.id === s.groupId ? 'on' : ''}">${esc(g.name)}</button>`).join('')}</div>`
    : `<p class="muted">${esc(groups[0].name)}</p>`;
  if (!ration) {
    return `<section class="card">${groupPicker}
      <p class="message">${tr('Für diese Gruppe gibt es heute keine gültige Ration.')}</p>
      <button class="primary big" data-action="new-ration" data-group="${esc(s.groupId ?? '')}">${tr('Ration anlegen')}</button></section>`;
  }
  const sg = setupGroups();
  const planned = plannedSetup();
  const t = targetsFor(planned, sg);
  const perGroup = sg.length > 1 ? groupTargets(ration, feeds, sg, planned.hours) : undefined;
  const coHtml = renderCoGroups(coGroupCandidates(), s.coGroups ?? [], Object.fromEntries(coGroupCandidates().map((g) => [g.id, coGroupValues(g.id)])),
    Object.fromEntries((perGroup?.groups ?? []).map((g) => [g.groupId, g.targetFmKg])))
    + renderReserves(reserveCandidates(), s.reserves ?? []);
  const next = new Date(Date.now() + planned.hours * 3600_000);
  const last = lastFeedingOf(s.groupId ?? '');
  // Ist der letzten Fütterung je Position (gleiche Position oder gleiches Futtermittel)
  const lastActual = (it) => {
    const x = last?.items?.find((i) => i.itemId === it.itemId) ?? (it.feedId ? last?.items?.find((i) => i.feedId === it.feedId) : undefined);
    return x ? `<br><span class="hint">${tr('zuletzt {value}', { value: formatTarget(x.actualFmKg, scaleStep()) })}</span>` : '';
  };
  // TM je Tier der Hauptgruppe (bei Mitfüttern: Anteil der Hauptgruppe am Soll)
  const mainShare = perGroup ? perGroup.groups[0].targetFmKg / perGroup.total.totalFmKg : 1;
  const perAnimal = (kg) => { const x = perAnimalDay(kg * mainShare, planned); return x === null ? '–' : `${formatKg(x).replace(' kg', '')} kg`; };
  const rows = inLoadOrder(ration, t.items)
    .map((it) => `<tr><td>${esc(itemLabel(it.itemId))}</td><td class="num">${formatTarget(it.fmKg, scaleStep())}${lastActual(it)}</td><td class="num">${perAnimal(it.dmKg)}</td></tr>`)
    .join('');
  const lastDm = last ? mainGroupDmPerAnimalDay(last) : null;
  return `
    <section class="card">
      ${groupPicker}
      <div class="mini-head"><p class="muted">${tr('Ration: {name}', { name: esc(ration.name) })}</p>${state.master.ration[ration.id] ? `<button class="link small" data-action="edit-ration" data-id="${esc(ration.id)}">${tr('Ration ändern').replaceAll(' ', '&nbsp;')}&nbsp;›</button>` : ''}</div>
      ${renderTransition(/** @type {any} */ (ration).transition, true)}
      ${/** @type {any} */ (ration).pasture?.length ? renderPastureNote(/** @type {any} */ (ration).pastureApplied, ration.id) : ''}
      ${stepper(tr('Tierzahl'), String(s.animalCount), 'animals', last ? tr('zuletzt {value}', { value: last.animalCount }) : '')}
      ${ration.adjustAllowance
    ? stepper(tr('Restfutter-Ziel'), formatPercent(ration.refusalAllowance + (s.refusalOffset ?? 0)), 'refusal', tr('Zuschlag {percent}, nach Resten angepasst', { percent: formatPercent(s.refusalAllowance) }))
    : stepper(tr('Restfutter'), formatPercent(s.refusalAllowance), 'refusal', last ? tr('zuletzt {value}', { value: formatPercent(last.refusalAllowance) }) : '')}
      ${allowanceSuggestionHtml()}
      ${coHtml}
      ${largeChangeHintHtml()}
      ${sg.filter((g) => !(/** @type {any} */ (g).reserve)).length > 1 ? unloadOrderHtml(sg) : ''}
      <div class="field">
        <span class="label">${tr('Fütterung für')}</span>
        <div class="segmented hours">
          ${QUICK_HOURS.map((h) => `<button data-action="hours" data-value="${h}" class="${s.hours === h ? 'on' : ''}">${h} h</button>`).join('')}
          <label class="hours-free ${QUICK_HOURS.includes(s.hours) ? '' : 'on'}">
            <input data-input="hours" type="text" inputmode="decimal" value="${QUICK_HOURS.includes(s.hours) ? '' : esc(String(s.hours).replace('.', ','))}" placeholder="${tr('frei')}" aria-label="${tr('Stunden frei eingeben')}"> h
          </label>
        </div>
        <p class="muted">${tr('Nächste Fütterung: {time}', { time: `<strong>${tr('{time} Uhr', { time: esc(clockText(next)) })}</strong>` })}${last ? ` <span class="hint">· ${tr('zuletzt {value}', { value: esc(hoursMinutes(last.hours)) })}</span>` : ''}</p>
        ${renderClockNote(clockHours(), s.hours)}
      </div>
      <table class="targets">
        <thead><tr><th>${tr('Zielgewichte')}</th><th class="num">${tr('FM')}</th><th class="num">${tr('TM/Tier')}</th></tr></thead>
        <tbody>${rows}
          <tr class="total"><td>${tr('Gesamt')}</td><td class="num">${formatTarget(t.totalFmKg, scaleStep())}${last?.totals ? `<br><span class="hint">${tr('zuletzt {value}', { value: formatTarget(last.totals.actualFmKg, scaleStep()) })}</span>` : ''}</td>
            <td class="num">${perAnimal(t.totalDmKg)}${lastDm !== null ? `<br><span class="hint">${tr('zuletzt {value}', { value: formatKg(lastDm) })}</span>` : ''}</td></tr>
        </tbody>
      </table>
      ${renderPossibleMixIndex(possibleMixIndex(t.items, loadItemIds(ration), { scaleMode: s.scaleMode, startReading: s.startReading, scaleStepKg: limits().scaleStepKg, fineScaleLimitKg: limits().fineScaleLimitKg }), limits().scaleStepKg, itemLabel)}
      <p class="muted small">${perGroup ? tr('TM je Tier und Tag für {name}, wie vorgelegt (mit Restfutter-Zuschlag).', { name: esc(sg[0].groupName) }) : tr('TM je Tier und Tag, wie vorgelegt (mit Restfutter-Zuschlag).')}${perGroup ? ` ${tr('FM gesamt für alle Gruppen: {list}.', { list: perGroup.groups.map((g) => `${esc(state.master.feedGroup[g.groupId]?.name ?? '')} ${formatTarget(g.targetFmKg, scaleStep())}`).join(', ') })}` : ''}</p>
      <div class="field">
        <span class="label">${tr('Waage')}</span>
        <div class="segmented">
          <button data-action="mode" data-value="cumulative" class="${s.scaleMode === 'cumulative' ? 'on' : ''}">${tr('Zeigt Gesamtgewicht')}</button>
          <button data-action="mode" data-value="perStep" class="${s.scaleMode === 'perStep' ? 'on' : ''}">${tr('Startet je Futtermittel bei 0')}</button>
        </div>
      </div>
      ${actionBar({ ok: `${tr('Beladung starten')} · ${formatTarget(t.totalFmKg, scaleStep())}`, okAction: 'start', fixed: true })}
    </section>
    `;
}

/** @param {string} label @param {string} value @param {string} key */
function stepper(label, value, key, hint = '') {
  return `
    <div class="field stepper">
      <span class="label">${label}${hint ? `<br><span class="hint">${esc(hint)}</span>` : ''}</span>
      <button data-action="${key}-dec" aria-label="${tr('{name} verringern', { name: label })}">−</button>
      <output>${esc(value)}</output>
      <button data-action="${key}-inc" aria-label="${tr('{name} erhöhen', { name: label })}">+</button>
    </div>`;
}

/** Restfutter-Regelung: Vorschlag, den Zuschlag der Ration anzupassen (Regeln in allowanceSuggestion im Kern) */
function allowanceSuggestionHtml() {
  const s = state.setup;
  if (!ration?.adjustAllowance || !s.groupId) return '';
  const rc = limits().refusalControl;
  const sug = allowanceSuggestion(state.events, { groupId: s.groupId, target: ration.refusalAllowance, settings: rc });
  if (!sug) return '';
  const v = { count: rc.suggestAfter, percent: formatPercent(rc.suggestAbove), target: formatPercent(ration.refusalAllowance) };
  return `<div class="message small"><span>${sug.deviation < 0 ? tr('Der Zuschlag lag {count} Fütterungen in Folge mehr als {percent} unter dem Ziel {target}.', v) : tr('Der Zuschlag lag {count} Fütterungen in Folge mehr als {percent} über dem Ziel {target}.', v)}
    ${tr('Zuschlag der Ration auf {percent} ändern?', { percent: formatPercent(sug.allowance) })}</span>
    <button class="secondary" data-action="ration-apply-allowance" data-id="${esc(ration.id)}" data-value="${sug.allowance}">${tr('Ration anpassen')}</button></div>`;
}
