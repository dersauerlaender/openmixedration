// Aktionen beim Beladen und Entladen: Ziffernblock, Schritte, Korrekturen, Entladen, Abbrechen und Speichern der Fütterung.

import {
  EVENT_TYPES, addReading, addUnloadReading, baleBatchesOfFeeding, buildFeedingCompletedPayload, changeDmFraction, compensatedGroupTargets,
  completeStep, completeUnloadGroup, correctReading, correctUnloadReading, currentUnloadGroupId, decreasedScaleReading, dmEstimate,
  emptyWagonReading, fifoBatch, groupTargets, loadingEndedAt, makeEvent, orderGroups, percentToFraction, readingAmounts, reassignToNextStep,
  reopenStep, reopenUnloadGroup, startTimer, startUnloading, stopTimer, summarizeLoading, timerProgress, undoLastReading, undoLastUnload,
  wrongWayUnloadReading,
} from '../core/index.js';
import { evaluate, loadTargets, loadingBatch, stepCompensationOffer } from './loading-screen.js';
import { currentStock, feeds, now, openView, ration, reloadEvents, state, update } from './runtime.js';
import { inUnloadOrder } from './feeding-start.js';
import { parseInput } from './format.js';
import { uuidv7 } from './ids.js';
import { percentInput } from './feed-menu-view.js';
import { keepDmInMasterData } from './masterdata-actions.js';
import { armAlarm, ringAlarm } from './alarm.js';
import { confirmDialog } from './dialog.js';
import { keepScreenOn } from './wakelock.js';
import { applyGroupDefaults, forgetCoGroupAllowances } from './start-setup.js';
import { baleStats } from './bale-actions.js';
import { tr } from './i18n.js';
import * as store from './store.js';

/** @typedef {import('./runtime.js').Active} Active */
/** @typedef {import('./runtime.js').Setup} Setup */

/**
 * Waagenstand nach dem Laden (einfache Waage): letzter Waagenstand plus danach direkt zugegebene Mengen.
 * @param {Active} a
 */
function scaleAfterLoading(a) {
  const amounts = readingAmounts(a.session);
  let scale = a.session.startReading ?? 0;
  for (const r of a.session.readings) {
    if (r.kind === 'direct') scale += amounts.get(r.id) ?? 0;
    else scale = r.value;
  }
  return scale;
}

/** Entladen beginnen (oder fortsetzen, wenn schon begonnen) @param {Active} a */
function beginUnloading(a) {
  if (!a.unload) {
    const lt = loadTargets(a);
    const sum = summarizeLoading(evaluate(a).e, lt);
    const groups = a.groups?.length ? a.groups : [{ groupId: a.setup.groupId ?? '', groupName: a.groupName ?? '', animalCount: a.setup.animalCount, refusalAllowance: a.setup.refusalAllowance }];
    const gt0 = groupTargets(ration, feeds, groups, a.setup.hours);
    // Ausgleich einer Fehlbeladung: das Mehr an die Hauptgruppe oder als Rest im Wagen
    const gt = { ...gt0, groups: compensatedGroupTargets(gt0.groups, /** @type {any} */ (lt).adjustment?.extraFmKg ?? 0, /** @type {any} */ (a.session).adjust?.unloadMode) };
    const carried = (a.carriedOver ?? []).reduce((x, c) => x + c.fmKg, 0);
    a.unload = startUnloading({ scaleMode: a.setup.scaleMode, startReading: a.setup.scaleMode === 'cumulative' ? scaleAfterLoading(a) : 0, loadedFmKg: sum.total.actualFmKg + carried,
      groups: [...inUnloadOrder(gt.groups.filter((g) => !g.reserve)), ...gt.groups.filter((g) => g.reserve)].map((g) => ({ groupId: g.groupId, targetFmKg: g.targetFmKg, ...(g.reserve ? { reserve: true } : {}) })) });
    a.groups = groups;
  } else {
    // Zurück zur Beladung und die Reihenfolge geändert: die begonnene Entladung folgt ihr (Eingaben bleiben)
    const ids = orderGroups(a.unload.groups.filter((g) => !g.reserve).map((g) => g.groupId), state.master.feedGroup[a.groups?.[0]?.groupId ?? '']?.unloadOrder);
    const byId = new Map(a.unload.groups.map((g) => [g.groupId, g]));
    a.unload = { ...a.unload, groups: [...ids.map((id) => /** @type {any} */ (byId.get(id))), ...a.unload.groups.filter((g) => g.reserve)] };
  }
  a.phase = 'unload';
  a.ui = { input: '' };
  window.scrollTo(0, 0);
}

/** Aktionen beim Beladen und Entladen; ohne laufende Beladung geschieht nichts @param {string|undefined} action @param {HTMLElement} el */
export function handleLoading(action, el) {
  const a = state.active;
  if (!a) return;
  const { e, shown } = evaluate(a);
  const lastId = shown?.readingIds?.at(-1);

  if (a.phase === 'unload' || a.phase === 'unloadDone') {
    const u = /** @type {import('../core/unloading.js').UnloadSession} */ (a.unload);
    const shownId = a.ui.viewUnloadId && a.ui.viewUnloadId !== 'Σ' ? a.ui.viewUnloadId : currentUnloadGroupId(u);
    const lastOfShown = [...u.readings].reverse().find((r) => r.groupId === shownId)?.id;
    const toCurrent = () => { a.ui = { input: '' }; window.scrollTo(0, 0); };
    switch (action) {
      case 'ok':
      case 'ok-anyway':
        return update(() => {
          const value = parseInput(a.ui.input);
          if (!Number.isFinite(value)) throw new Error('Bitte eine Zahl eingeben');
          if (a.ui.editingUnloadId) { a.unload = correctUnloadReading(u, a.ui.editingUnloadId, value); a.ui.editingUnloadId = undefined; a.ui.dismissedUnloadId = undefined; }
          else {
            if (!shownId) throw new Error('Keine Gruppe offen');
            // Falsche Richtung: erst nachfragen, nicht schon eintragen
            const previous = action === 'ok-anyway' ? undefined : wrongWayUnloadReading(u, { groupId: shownId, value });
            if (previous !== undefined) { a.ui.wrongWay = previous; return; }
            a.unload = addUnloadReading(u, { id: uuidv7(), groupId: shownId, value, at: now() });
          }
          a.ui.wrongWay = undefined;
          a.ui.input = '';
        });
      case 'fix-input': return update(() => { a.ui.wrongWay = undefined; a.ui.input = ''; });
      case 'view-unload':
        return update(() => {
          const g = el.dataset.group;
          a.phase = 'unload';
          a.ui = { input: '', viewUnloadId: g === '__current' || g === currentUnloadGroupId(u) ? undefined : g };
          window.scrollTo(0, 0);
        });
      case 'edit-unload':
      case 'edit-last-unload':
        return update(() => {
          const rid = action === 'edit-last-unload' ? lastOfShown : el.dataset.reading;
          const r = u.readings.find((x) => x.id === rid);
          if (!r || a.ui.editingUnloadId === r.id) { a.ui.editingUnloadId = undefined; a.ui.input = ''; return; }
          a.ui.editingUnloadId = r.id;
          a.ui.input = String(r.value).replace('.', ',');
        });
      case 'empty-wagon':
        // Letzte Gruppe: alles, was noch im Wagen ist, entladen und die Gruppe abschließen
        return update(() => {
          if (!shownId) return;
          const at = now();
          a.unload = completeUnloadGroup(addUnloadReading(u, { id: uuidv7(), groupId: shownId, value: emptyWagonReading(u, shownId), at }), shownId, at);
          toCurrent();
        });
      case 'dismiss-unload': return update(() => { a.ui.dismissedUnloadId = lastOfShown; });
      case 'undo-unload':
        return update(() => {
          a.unload = undoLastUnload(u, shownId);
          a.ui.editingUnloadId = undefined; a.ui.input = '';
        });
      case 'complete-unload-group': return update(() => { if (shownId) a.unload = completeUnloadGroup(u, shownId, now()); toCurrent(); });
      case 'reopen-unload-group': return update(() => { if (shownId) a.unload = reopenUnloadGroup(u, shownId); a.ui = { input: '', dismissedUnloadId: lastOfShown }; });
      case 'resume-unload': return update(() => { a.phase = 'unload'; toCurrent(); });
      case 'back-to-load': return update(() => { a.phase = 'load'; a.ui = { input: '' }; window.scrollTo(0, 0); });
      case 'finish': return finishFeeding();
      case 'cancel': break;
      case 'key': break;
      default: return;
    }
  }

  switch (action) {
    case 'start-unload': return update(() => { a.unloadDeclined = false; beginUnloading(a); });
    case 'accept-compensation-next': return update(() => {
      /** @type {any} */ (a.session).adjust = { stepId: el.dataset.step, at: now() };
      a.session = completeStep(a.session, ration, /** @type {string} */ (el.dataset.step), now());
      a.ui = { input: '' };
    });
    case 'complete-without-compensation': return update(() => {
      const stepId = /** @type {string} */ (el.dataset.step);
      a.session = completeStep(a.session, ration, stepId, now());
      a.ui = { input: '', dismissedCompensation: stepId };
    });
    case 'back-to-loading': return update(() => { a.ui.confirmCompensation = undefined; a.ui.dismissedReadingId = lastId; });
    case 'undo-compensation': return update(() => { delete (/** @type {any} */ (a.session).adjust); a.ui.dismissedCompensation = undefined; });
    case 'compensation-mode': return update(() => { const adj = /** @type {any} */ (a.session).adjust; if (adj) adj.unloadMode = el.dataset.value; });
    case 'decline-unload': return update(() => { a.unloadDeclined = true; window.scrollTo(0, 0); });
    case 'key':
      return update(() => {
        const k = el.dataset.key ?? '';
        if (k === '⌫') a.ui.input = a.ui.input.slice(0, -1);
        else if (k === ',') { if (!a.ui.input.includes(',')) a.ui.input = (a.ui.input || '0') + ','; }
        else if (a.ui.input.length < 8) a.ui.input = a.ui.input === '0' ? k : a.ui.input + k;
      });
    case 'ok':
    case 'ok-anyway':
      return update(() => {
        const value = parseInput(a.ui.input);
        if (!Number.isFinite(value)) throw new Error('Bitte eine Zahl eingeben');
        if (a.ui.editingReadingId) {
          a.session = correctReading(a.session, a.ui.editingReadingId, value);
          a.ui.editingReadingId = undefined;
          a.ui.dismissedReadingId = undefined;
        } else {
          if (!shown || shown.kind !== 'load') throw new Error('Kein Ladeschritt ausgewählt');
          const item = ration.items.find((i) => i.id === shown.itemId);
          const feedId = item?.kind === 'category' ? a.ui.selectedFeedId : undefined;
          const kind = shown.fineScale ? 'direct' : 'scale';
          // Waage zeigt weniger als vorher: erst nachfragen, nicht schon eintragen
          const previous = action === 'ok-anyway' ? undefined : decreasedScaleReading(a.session, { stepId: shown.stepId, value, kind });
          if (previous !== undefined) { a.ui.wrongWay = previous; return; }
          a.session = addReading(a.session, ration, {
            id: uuidv7(), value, at: now(), stepId: shown.stepId, kind, ...(feedId ? { feedId } : {}),
          });
        }
        a.ui.wrongWay = undefined;
        a.ui.input = '';
      });
    case 'fix-input': return update(() => { a.ui.wrongWay = undefined; a.ui.input = ''; });
    case 'view-step':
      return update(() => {
        const target = el.dataset.step;
        a.ui.viewStepId = target === '__current' || target === e.currentStepId ? undefined : target;
        a.ui.wrongWay = undefined;
        window.scrollTo(0, 0);
        a.ui.editingReadingId = undefined;
        a.ui.feedMenu = undefined;
        a.ui.input = '';
      });
    case 'select-feed': return update(() => { a.ui.selectedFeedId = el.dataset.feed; if (!a.ui.editingReadingId) a.ui.input = ''; });
    case 'dismiss': return update(() => { a.ui.dismissedReadingId = lastId; });
    case 'complete-step':
      return update(() => {
        if (!shown) return;
        // Außerhalb der Toleranz mit Ausgleich: erst fragen (Überlagerung), noch nicht abschließen
        if (stepCompensationOffer(a, shown.stepId)) {
          a.ui.confirmCompensation = shown.stepId;
          a.ui.input = '';
          return;
        }
        a.session = completeStep(a.session, ration, shown.stepId, now());
        a.ui = { input: '' };
      });
    case 'reopen-step':
      return update(() => {
        if (shown) a.session = reopenStep(a.session, shown.stepId);
        a.ui = { input: '', dismissedReadingId: lastId };
      });
    case 'reassign':
      return update(() => {
        if (lastId) a.session = reassignToNextStep(a.session, ration, lastId, now());
        a.ui = { input: '' };
      });
    case 'edit-last':
    case 'edit-reading':
      return update(() => {
        const rid = action === 'edit-last' ? lastId : el.dataset.reading;
        const r = a.session.readings.find((x) => x.id === rid);
        if (!r) return;
        if (a.ui.editingReadingId === r.id) { a.ui.editingReadingId = undefined; a.ui.input = ''; return; }
        a.ui.editingReadingId = r.id;
        a.ui.input = String(r.value).replace('.', ',');
      });
    case 'feed-menu': return update(() => { const feedId = el.dataset.feed ?? ''; a.ui.feedMenu = { feedId, input: percentInput(feeds[feedId].dmFraction) }; });
    case 'feed-menu-close': return update(() => { a.ui.feedMenu = undefined; });
    case 'feed-menu-step': return update(() => {
      const m = a.ui.feedMenu;
      if (!m) return;
      const value = parseInput(m.input);
      const from = Number.isFinite(value) ? value : feeds[m.feedId].dmFraction * 100;
      m.input = percentInput(Math.min(100, Math.max(1, from + Number(el.dataset.value))) / 100);
      m.problem = undefined;
    });
    case 'feed-menu-reset':
    case 'feed-menu-save': return update(() => {
      const m = a.ui.feedMenu;
      if (!m) return;
      const batch = loadingBatch(m.feedId, a);
      const base = action === 'feed-menu-reset' ? dmEstimate(state.events, feeds[m.feedId], batch)?.base : undefined;
      let dmFraction;
      try { dmFraction = base ?? percentToFraction(parseInput(m.input)); } catch { m.problem = tr('Der TS-Gehalt muss über 0 % und höchstens 100 % sein.'); return; }
      a.ui.feedMenu = undefined;
      if (Math.abs(dmFraction - feeds[m.feedId].dmFraction) < 1e-6) return;
      a.session = changeDmFraction(a.session, ration, m.feedId, dmFraction, now());
      keepDmInMasterData(m.feedId, dmFraction, batch);
    });
    case 'undo': return update(() => { a.session = undoLastReading(a.session); a.ui.editingReadingId = undefined; a.ui.input = ''; });
    case 'confirm-instruction': return update(() => { if (shown) a.session = completeStep(a.session, ration, shown.stepId, now()); a.ui = { input: '' }; });
    case 'timer-start': armAlarm(); return update(() => { if (shown) a.session = startTimer(a.session, ration, shown.stepId, now()); });
    case 'timer-stop':
      if (shown) {
        const step = ration.sequence.steps.find((x) => x.id === shown.stepId);
        const p = timerProgress(a.session.steps[shown.stepId], step?.kind === 'timer' ? step.targetSeconds : undefined, now());
        if (p.remainingSeconds !== undefined && !p.reached) return update(() => { a.ui.confirmTimerStop = shown.stepId; });
      }
    // falls through
    case 'timer-stop-anyway': return update(() => { if (shown) a.session = stopTimer(a.session, ration, shown.stepId, now()); a.ui = { input: '' }; });
    case 'timer-continue': return update(() => { a.ui.confirmTimerStop = undefined; });
    case 'cancel':
      return confirmDialog(tr('Beladung abbrechen? Die Eingaben dieser Beladung gehen verloren.'), { ok: tr('Beladung abbrechen'), cancel: tr('Weiter beladen'), danger: true })
        .then((ok) => { if (ok) update(() => { state.active = null; keepScreenOn(false); }); });
    case 'finish':
      return finishFeeding();
  }
}

/** Charge des aktuellen Ladeschritts (gewählt oder FIFO), als Vorschlag für einen Verwurf während der Beladung */
export function currentLoadingBatch() {
  const a = state.active;
  if (!a) return undefined;
  const { shown } = evaluate(a);
  const item = shown ? ration.items.find((i) => i.id === shown.itemId) : undefined;
  const feedId = item?.kind === 'feed' ? item.feedId : item?.kind === 'category' ? a.ui.selectedFeedId ?? item.feeds[0]?.feedId : undefined;
  if (!feedId) return undefined;
  return a.session.batchChoice?.[feedId] ?? fifoBatch(currentStock(), feedId, /** @type {any} */ (ration).excludedBatchIds)?.id;
}

async function finishFeeding() {
  const a = state.active;
  if (!a) return;
  try {
    const savedAt = now();
    // Uhrzeit der Fütterung = Ende des Beladens, nicht der Zeitpunkt des Speicherns
    const completedAt = loadingEndedAt(a.session) ?? savedAt;
    a.feedingId ??= uuidv7();
    const payload = buildFeedingCompletedPayload({ ration, feedsById: feeds, groupName: a.groupName, setup: a.setup, session: a.session, startedAt: a.startedAt, completedAt,
      ...(a.groups && a.groups.length > 1 ? { groups: a.groups } : {}),
      ...(a.phase !== 'load' && a.unload?.readings.length ? { unloading: a.unload, groups: a.groups } : {}),
      ...(a.carriedOver?.length ? { carriedOver: a.carriedOver } : {}) });
    if (a.trough) payload.trough = a.trough;
    if (a.coTroughs?.length) payload.coTroughs = a.coTroughs;
    const event = makeEvent({ id: a.feedingId, type: EVENT_TYPES.feedingCompleted, deviceId: state.deviceId, occurredAt: completedAt, recordedAt: savedAt, payload });
    // Erst sicher speichern, dann die laufende Beladung beenden. Wird die App dazwischen beendet,
    // bleibt die Beladung offen und das erneute Speichern legt wegen der festen ID kein Duplikat an.
    await store.addEvent(event);
    await reloadEvents();
    update(() => {
      state.active = null; state.message = 'Fütterung gespeichert.'; keepScreenOn(false);
      // Mitgefütterte Gruppen: nächstes Mal gilt der jetzt gefütterte Zuschlag (bzw. die Regelung ohne Verschiebung)
      forgetCoGroupAllowances((a.groups ?? []).slice(1).map((g) => g.groupId));
      // Nächste Beladung: Stunden wieder aus dem Standardabstand der Ration
      if (state.setup.groupId) applyGroupDefaults(state.setup.groupId);
      // Ballen in der Mischung: nachfragen, wie viele ganze Ballen es waren
      const lines = baleBatchesOfFeeding(payload, baleStats(), currentStock(), state.master.feed);
      if (lines.length) {
        const discards = state.events.filter((e) => e.type === EVENT_TYPES.discardRecorded && e.payload.feedingId === event.id);
        openView({ kind: 'bale-count', draft: { feedingId: event.id, lines: lines.map((l) => ({ ...l, fed: 0, disc: 0,
          discardedKg: discards.filter((d) => d.payload.batchId === l.batchId).reduce((x, d) => x + d.payload.fmKg, 0) })) }, problems: [] });
      }
    });
  } catch (err) {
    update(() => { state.message = tr('Speichern fehlgeschlagen: {error}', { error: err instanceof Error ? err.message : String(err) }); });
  }
}

/** Zeitschritte, die schon Alarm gegeben haben (Fütterung:Schritt) */
const alarmed = new Set();

/** Einmal Alarm geben, sobald ein laufender Zeitschritt sein Ziel erreicht (auch wenn ein anderer Schritt gezeigt wird) @param {Active} a */
export function checkTimerAlarms(a) {
  for (const step of a.ration.sequence.steps) {
    if (step.kind !== 'timer') continue;
    const st = a.session.steps[step.id];
    const key = `${a.feedingId}:${step.id}`;
    if (!st?.startedAt || st.stoppedAt || alarmed.has(key)) continue;
    if (timerProgress(st, step.targetSeconds, now()).reached) { alarmed.add(key); ringAlarm(); }
  }
}
