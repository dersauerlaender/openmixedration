// Laufende Beladung: Erfassung je Schaufel.
//
// Der Beladungszustand ist reine Daten (serialisierbar, übersteht Neustart). Alle Funktionen geben einen
// neuen Zustand zurück und ändern den alten nicht. Zeitpunkte und IDs kommen vom Aufrufer.
//
// Waagenmodi:
// - cumulative: Die Waage zeigt das Gesamtgewicht im Wagen. Menge einer Schaufel = Stand − vorheriger Stand.
// - perStep:    Die Waage startet je Schritt bei 0. Menge einer Schaufel = Stand − vorheriger Stand im Schritt.
// Feinwaage-Eingaben (kind 'direct') sind direkt eingegebene Mengen, z. B. 3,55 kg Frischhaltekonzentrat.
// Bei cumulative wird angenommen, dass die Mischwagenwaage sie mitwiegt; sie erhöhen den Bezugsstand.

import { toleranceBelow, toleranceAbove } from './thresholds.js';
import { fmToDm, dmToFm, assertDmFraction } from './units.js';
import { stepTargets } from './sequence.js';

/** @typedef {import('./types.js').Ration} Ration */
/** @typedef {import('./types.js').Feed} Feed */

/** Mengen unter dieser Grenze werden auf der Feinwaage abgewogen und direkt eingegeben. */
export const FINE_SCALE_LIMIT_KG = 10;

/**
 * @typedef {Object} ScaleReading
 * @property {string} id
 * @property {string} stepId
 * @property {'scale'|'direct'} kind 'scale' = Waagenstand, 'direct' = direkt eingegebene Menge
 * @property {number} value kg FM (Waagenstand oder Menge)
 * @property {string} at ISO-Zeitpunkt
 * @property {string} [feedId] Futtermittel bei Kategorie-Positionen
 */

/**
 * @typedef {Object} StepState
 * @property {string} [completedAt] Ladeschritt abgeschlossen
 * @property {string} [confirmedAt] Anweisung bestätigt
 * @property {string} [startedAt] Zeitschritt gestartet
 * @property {string} [stoppedAt] Zeitschritt beendet
 */

/**
 * @typedef {Object} LoadingSession
 * @property {'cumulative'|'perStep'} scaleMode
 * @property {number} startReading Waagenstand vor dem Laden (nur cumulative; Wagen nicht immer leer)
 * @property {number} tolerance z. B. 0.05
 * @property {number} [scaleStep] Anzeigeschritt der Waage in kg; ein Rest unter dem halben Schritt gilt als erreicht
 * @property {ScaleReading[]} readings in zeitlicher Reihenfolge
 * @property {Record<string, StepState>} steps
 * @property {{feedId:string, dmFraction:number, at:string}[]} [dmChanges] während der Beladung geänderte TS-Gehalte
 * @property {Record<string, string>} [batchChoice] von Hand gewählte Charge je Futtermittel (sonst FIFO)
 */

/**
 * Neue Beladung.
 * @param {{scaleMode:'cumulative'|'perStep', startReading?:number, tolerance?:number|{below:number, above:number}, scaleStep?:number, fineScaleLimitKg?:number}} options
 * @returns {LoadingSession}
 */
export function startLoading(options) {
  const tolerance = options.tolerance ?? 0.05;
  const ok = (/** @type {number} */ x) => x >= 0 && x < 1;
  if (!(ok(toleranceBelow(tolerance)) && ok(toleranceAbove(tolerance)))) throw new RangeError('Ungültige Toleranz');
  if (options.scaleMode !== 'cumulative' && options.scaleMode !== 'perStep') throw new RangeError('Unbekannter Waagenmodus');
  return { scaleMode: options.scaleMode, startReading: options.startReading ?? 0, tolerance, ...(options.scaleStep ? { scaleStep: options.scaleStep } : {}), ...(options.fineScaleLimitKg !== undefined ? { fineScaleLimitKg: options.fineScaleLimitKg } : {}), readings: [], steps: {} };
}

/**
 * Futtermittel, die in noch nicht abgeschlossenen Ladeschritten vorkommen (direkt oder in einer Kategorie-Position).
 * @param {LoadingSession} session
 * @param {Ration} ration
 * @returns {string[]}
 */
export function feedsInOpenSteps(session, ration) {
  const ids = new Set();
  for (const step of ration.sequence.steps) {
    if (step.kind !== 'load' || session.steps[step.id]?.completedAt) continue;
    const item = ration.items.find((i) => i.id === step.itemId);
    if (item?.kind === 'feed') ids.add(item.feedId);
    if (item?.kind === 'category') item.feeds.forEach((f) => ids.add(f.feedId));
  }
  return [...ids];
}

/**
 * TS-Gehalt eines Futtermittels während der Beladung ändern. Er gilt für die ganze Fütterung dieses Futtermittels:
 * Ziele offener Schritte werden neu gerechnet, bereits geladenes FM wird mit dem neuen Wert in TM umgerechnet.
 * Erlaubt nur, solange das Futtermittel noch einen offenen Ladeschritt hat.
 * @param {LoadingSession} session
 * @param {Ration} ration
 * @param {string} feedId
 * @param {number} dmFraction
 * @param {string} at
 * @returns {LoadingSession}
 */
export function changeDmFraction(session, ration, feedId, dmFraction, at) {
  const inRation = ration.items.some((i) => (i.kind === 'feed' && i.feedId === feedId) || (i.kind === 'category' && i.feeds.some((f) => f.feedId === feedId)));
  if (!inRation) throw new Error('Das Futtermittel ist nicht in dieser Ration');
  if (!feedsInOpenSteps(session, ration).includes(feedId)) throw new Error('Das Futtermittel ist schon abgeschlossen; erst den Schritt wieder öffnen');
  assertDmFraction(dmFraction);
  return { ...session, dmChanges: [...(session.dmChanges ?? []), { feedId, dmFraction, at }] };
}

/**
 * Charge für ein Futtermittel wählen. Leere ID = wieder automatisch nach FIFO.
 * @param {LoadingSession} session
 * @param {Ration} ration
 * @param {string} feedId
 * @param {string} batchId
 * @returns {LoadingSession}
 */
export function chooseBatch(session, ration, feedId, batchId) {
  const inRation = ration.items.some((i) => (i.kind === 'feed' && i.feedId === feedId) || (i.kind === 'category' && i.feeds.some((f) => f.feedId === feedId)));
  if (!inRation) throw new Error('Das Futtermittel ist nicht in dieser Ration');
  const { [feedId]: _old, ...rest } = session.batchChoice ?? {};
  return { ...session, batchChoice: batchId ? { ...rest, [feedId]: batchId } : rest };
}

/**
 * Futtermittel mit den in der Beladung geänderten TS-Gehalten. Die übergebenen Objekte bleiben unverändert.
 * @param {LoadingSession} session
 * @param {Record<string, Feed>} feedsById
 * @returns {Record<string, Feed>}
 */
export function sessionFeeds(session, feedsById) {
  if (!session.dmChanges?.length) return feedsById;
  const result = { ...feedsById };
  for (const c of session.dmChanges) if (result[c.feedId]) result[c.feedId] = { ...result[c.feedId], dmFraction: c.dmFraction };
  return result;
}

/**
 * Erster Schritt, der noch nicht erledigt ist (Ladeschritt abgeschlossen, Anweisung bestätigt, Zeitschritt beendet).
 * @param {LoadingSession} session
 * @param {Ration} ration
 * @returns {string|undefined}
 */
export function currentStepId(session, ration) {
  for (const step of ration.sequence.steps) {
    const s = session.steps[step.id] ?? {};
    const done = step.kind === 'load' ? s.completedAt : step.kind === 'instruction' ? s.confirmedAt : s.stoppedAt;
    if (!done) return step.id;
  }
  return undefined;
}

/**
 * @param {Ration} ration
 * @param {string} stepId
 */
function findStep(ration, stepId) {
  const step = ration.sequence.steps.find((s) => s.id === stepId);
  if (!step) throw new Error(`Unbekannter Schritt: ${stepId}`);
  return step;
}

/**
 * Prüft, ob vor diesem Schritt noch eine Anweisung offen ist.
 * @param {LoadingSession} session
 * @param {Ration} ration
 * @param {string} stepId
 */
function openInstructionBefore(session, ration, stepId) {
  for (const step of ration.sequence.steps) {
    if (step.id === stepId) return undefined;
    if (step.kind === 'instruction' && !session.steps[step.id]?.confirmedAt) return step;
  }
  return undefined;
}

/**
 * Eingabe nach einer Schaufel (Waagenstand) oder einer Feinwaage-Menge.
 * Ohne stepId gilt der aktuelle Schritt.
 * @param {LoadingSession} session
 * @param {Ration} ration
 * @param {{id:string, value:number, at:string, stepId?:string, kind?:'scale'|'direct', feedId?:string}} input
 * @returns {LoadingSession}
 */
export function addReading(session, ration, input) {
  const stepId = input.stepId ?? currentStepId(session, ration);
  if (!stepId) throw new Error('Alle Schritte sind erledigt');
  const step = findStep(ration, stepId);
  if (step.kind !== 'load') throw new Error('Der aktuelle Schritt ist kein Ladeschritt');
  const open = openInstructionBefore(session, ration, stepId);
  if (open) throw new Error(`Erst die Anweisung bestätigen: ${open.kind === 'instruction' ? open.text : ''}`);
  if (typeof input.value !== 'number' || !Number.isFinite(input.value) || input.value < 0) throw new RangeError('Ungültiger Wert');
  if (session.readings.some((r) => r.id === input.id)) throw new Error(`Eingabe ${input.id} gibt es schon`);

  const item = ration.items.find((i) => i.id === step.itemId);
  let feedId = input.feedId;
  if (item?.kind === 'category') {
    const allowed = item.feeds.map((f) => f.feedId);
    feedId ??= [...session.readings].reverse().find((r) => r.stepId === stepId)?.feedId ?? allowed[0];
    if (!feedId || !allowed.includes(feedId)) throw new Error(`Futtermittel ${feedId} ist in dieser Position nicht aktiv`);
  } else if (item?.kind === 'feed') {
    feedId = item.feedId;
  }

  /** @type {ScaleReading} */
  const reading = { id: input.id, stepId, kind: input.kind ?? 'scale', value: input.value, at: input.at, ...(feedId ? { feedId } : {}) };
  return { ...session, readings: [...session.readings, reading] };
}

/**
 * Eingabe korrigieren.
 * @param {LoadingSession} session
 * @param {string} readingId
 * @param {number} value
 */
export function correctReading(session, readingId, value) {
  if (!(value >= 0)) throw new RangeError('Ungültiger Wert');
  if (!session.readings.some((r) => r.id === readingId)) throw new Error(`Unbekannte Eingabe: ${readingId}`);
  return { ...session, readings: session.readings.map((r) => (r.id === readingId ? { ...r, value } : r)) };
}

/**
 * Letzte Eingabe rückgängig machen.
 * @param {LoadingSession} session
 */
export function undoLastReading(session) {
  return { ...session, readings: session.readings.slice(0, -1) };
}

/**
 * Schritt erledigen: Ladeschritt abschließen, Anweisung bestätigen.
 * @param {LoadingSession} session
 * @param {Ration} ration
 * @param {string} stepId
 * @param {string} at
 */
export function completeStep(session, ration, stepId, at) {
  const step = findStep(ration, stepId);
  const prev = session.steps[stepId] ?? {};
  /** @type {StepState} */
  let next;
  if (step.kind === 'load') next = { ...prev, completedAt: at };
  else if (step.kind === 'instruction') next = { ...prev, confirmedAt: at };
  else throw new Error('Zeitschritte werden mit startTimer und stopTimer erledigt');
  return { ...session, steps: { ...session.steps, [stepId]: next } };
}

/**
 * Ende des Beladens: Zeitpunkt des zuletzt abgeschlossenen Ladeschritts. Gilt als Uhrzeit der Fütterung,
 * unabhängig davon, wann sie gespeichert wird. Ohne abgeschlossenen Ladeschritt undefined.
 * @param {LoadingSession} session
 * @returns {string|undefined}
 */
export function loadingEndedAt(session) {
  /** @type {string|undefined} */
  let last;
  for (const s of Object.values(session.steps)) if (s.completedAt && (!last || s.completedAt > last)) last = s.completedAt;
  return last;
}

/**
 * Hinweis auf eine ungespeicherte Fütterung: Es gab seit mindestens `minIdleMinutes` keine Eingabe mehr
 * (Beladen, Schritte, Entladen). feedingAt ist die Uhrzeit, die die Fütterung beim Speichern bekäme.
 * @param {{session: LoadingSession, unloadReadings: {at:string}[], startedAt: string, now: string, minIdleMinutes?: number}} input
 * @returns {{feedingAt:string, idleMinutes:number}|undefined}
 */
export function openDraftHint({ session, unloadReadings, startedAt, now, minIdleMinutes = 30 }) {
  const times = [startedAt, ...session.readings.map((r) => r.at), ...unloadReadings.map((r) => r.at),
    ...Object.values(session.steps).flatMap((s) => [s.completedAt, s.confirmedAt, s.startedAt, s.stoppedAt])];
  const last = Math.max(...times.filter((t) => !!t).map((t) => Date.parse(/** @type {string} */ (t))));
  const idleMinutes = Math.floor((Date.parse(now) - last) / 60_000);
  return idleMinutes >= minIdleMinutes ? { feedingAt: loadingEndedAt(session) ?? startedAt, idleMinutes } : undefined;
}

/**
 * Ladeschritt wieder öffnen, z. B. zum Nachladen.
 * @param {LoadingSession} session
 * @param {string} stepId
 */
export function reopenStep(session, stepId) {
  const { completedAt, ...rest } = session.steps[stepId] ?? {};
  return { ...session, steps: { ...session.steps, [stepId]: rest } };
}

/**
 * @param {LoadingSession} session
 * @param {Ration} ration
 * @param {string} stepId
 * @param {string} at
 */
export function startTimer(session, ration, stepId, at) {
  if (findStep(ration, stepId).kind !== 'timer') throw new Error('Kein Zeitschritt');
  return { ...session, steps: { ...session.steps, [stepId]: { ...session.steps[stepId], startedAt: at } } };
}

/**
 * @param {LoadingSession} session
 * @param {Ration} ration
 * @param {string} stepId
 * @param {string} at
 */
export function stopTimer(session, ration, stepId, at) {
  if (findStep(ration, stepId).kind !== 'timer') throw new Error('Kein Zeitschritt');
  if (!session.steps[stepId]?.startedAt) throw new Error('Zeitschritt wurde nicht gestartet');
  return { ...session, steps: { ...session.steps, [stepId]: { ...session.steps[stepId], stoppedAt: at } } };
}

/**
 * Stand eines Zeitschritts zum Zeitpunkt `at`: vergangene Zeit, Restzeit bis zum Ziel, Zeit darüber, Anteil für den
 * Fortschrittsbalken (0–1). Ohne Ziel nur die vergangene Zeit.
 * @param {{startedAt?:string, stoppedAt?:string}|undefined} state @param {number|undefined} targetSeconds @param {string} at
 * @returns {{elapsedSeconds:number, remainingSeconds?:number, overSeconds:number, share?:number, reached:boolean}}
 */
export function timerProgress(state, targetSeconds, at) {
  const end = state?.stoppedAt ?? at;
  const elapsedSeconds = state?.startedAt ? Math.max(0, (Date.parse(end) - Date.parse(state.startedAt)) / 1000) : 0;
  if (!(typeof targetSeconds === 'number' && targetSeconds > 0)) return { elapsedSeconds, overSeconds: 0, reached: false };
  return {
    elapsedSeconds,
    remainingSeconds: Math.max(0, targetSeconds - elapsedSeconds),
    overSeconds: Math.max(0, elapsedSeconds - targetSeconds),
    share: Math.min(1, elapsedSeconds / targetSeconds),
    reached: !!state?.startedAt && elapsedSeconds >= targetSeconds,
  };
}

/**
 * Menge je Eingabe in kg FM.
 * @param {LoadingSession} session
 * @returns {Map<string, number>}
 */
export function readingAmounts(session) {
  /** @type {Map<string, number>} */
  const amounts = new Map();
  if (session.scaleMode === 'cumulative') {
    let base = session.startReading;
    for (const r of session.readings) {
      if (r.kind === 'direct') {
        amounts.set(r.id, r.value);
        base += r.value;
      } else {
        amounts.set(r.id, r.value - base);
        base = r.value;
      }
    }
  } else {
    /** @type {Map<string, number>} */
    const lastInStep = new Map();
    for (const r of session.readings) {
      if (r.kind === 'direct') {
        amounts.set(r.id, r.value);
      } else {
        amounts.set(r.id, r.value - (lastInStep.get(r.stepId) ?? 0));
        lastInStep.set(r.stepId, r.value);
      }
    }
  }
  return amounts;
}

/**
 * Prüft eine neue Waagen-Eingabe vor dem Eintragen: Zeigt die Waage weniger als vorher, wäre die Menge negativ
 * (meist ein Tippfehler). Direkt eingegebene Mengen (Feinwaage) werden nicht geprüft.
 * @param {LoadingSession} session
 * @param {{stepId:string, value:number, kind?:'scale'|'direct'}} reading
 * @returns {number|undefined} bisheriger Waagenstand, wenn die Eingabe darunter liegt
 */
export function decreasedScaleReading(session, reading) {
  if (reading.kind === 'direct') return undefined;
  const probe = { id: '__probe', stepId: reading.stepId, value: reading.value, kind: 'scale', at: '' };
  const amount = readingAmounts({ ...session, readings: [...session.readings, /** @type {any} */ (probe)] }).get('__probe') ?? 0;
  return amount < -1e-9 ? scaleBase(session, reading.stepId) : undefined;
}

/**
 * Erwartete Anzeige der Waage jetzt, als Bezug für „Laden bis“.
 * - cumulative: letzter Waagenstand plus seither direkt eingegebene Mengen (Startstand, wenn noch nichts geladen)
 * - perStep: letzter Waagenstand im angegebenen Schritt, sonst 0
 * @param {LoadingSession} session
 * @param {string} [stepId]
 */
export function scaleBase(session, stepId) {
  if (session.scaleMode === 'cumulative') {
    let base = session.startReading;
    for (const r of session.readings) base = r.kind === 'direct' ? base + r.value : r.value;
    return base;
  }
  const last = [...session.readings].reverse().find((r) => r.stepId === stepId && r.kind === 'scale');
  return last ? last.value : 0;
}

/**
 * Menge, die geladen bzw. entladen ist, wenn die Waage den angezeigten (auf den Waagenschritt gerundeten) Stand „Laden bis“
 * bzw. „Entladen bis“ erreicht. Genauer geht es nicht, deshalb werden Abweichung und Vorschlag daran gemessen. Ohne
 * Waagenschritt oder bei einem Soll unter dem halben Schritt das genaue Soll.
 * @param {number} targetFmKg @param {number} actualFmKg @param {number} reading Waagenstand nach der letzten Eingabe dazu
 * @param {number} scaleStep @param {1|-1} [direction] -1, wenn der Waagenstand dabei sinkt (Entladen mit einfacher Waage)
 */
export function reachableTarget(targetFmKg, actualFmKg, reading, scaleStep, direction = 1) {
  if (!(scaleStep > 0)) return targetFmKg;
  const until = Math.round((reading + direction * (targetFmKg - actualFmKg)) / scaleStep) * scaleStep;
  const goal = actualFmKg + direction * (until - reading);
  return goal > 1e-9 ? goal : targetFmKg;
}

/**
 * Abweichung vom erreichbaren Ziel; bis zum halben Waagenschritt daneben 0.
 * @param {number} actual @param {number} goal @param {number} scaleStep
 */
export function deviationFromGoal(actual, goal, scaleStep) {
  if (scaleStep > 0 && goal >= scaleStep / 2 && Math.abs(actual - goal) <= scaleStep / 2 + 1e-9) return 0;
  return actual / goal - 1;
}

/** Waagenstand direkt nach der letzten Eingabe eines Schritts (spätere Schritte ändern ihn nicht) @param {LoadingSession} session @param {string} stepId */
function scaleAfterStep(session, stepId) {
  const last = session.readings.findLastIndex((r) => r.stepId === stepId);
  return scaleBase(last < 0 ? session : { ...session, readings: session.readings.slice(0, last + 1) }, stepId);
}

/**
 * Lage eines Ist-Werts zum Soll und der passende Vorschlag (siehe Konzept, Vorschläge nach jeder Eingabe).
 * Bei einem Bereich gilt der Bereich als Soll.
 * - 'continue':        mehr als Toleranz unter Soll → weiterladen
 * - 'completeOrTopUp': bis Toleranz unter Soll oder innerhalb des Bereichs → abschließen oder nachladen
 * - 'nextOrCorrect':   Soll erreicht, bis Toleranz darüber → weiter zum nächsten Schritt oder korrigieren
 * - 'overload':        mehr als Toleranz über Soll
 * Mit Waagenschritt gilt eine Abweichung bis zum halben Schritt als erreicht, unter wie über Soll: Die Waage kann sie nicht anzeigen,
 * und „Laden bis“ ist auf den Schritt gerundet.
 * @param {number} actual
 * @param {{min:number, max:number}} target bei festem Soll min = max
 * @param {number|{below:number, above:number}} tolerance Anteil; getrennt unter und über Soll möglich
 * @param {number} [scaleStep] Anzeigeschritt der Waage in kg (0 = genau, z. B. Feinwaage)
 * @returns {'continue'|'completeOrTopUp'|'nextOrCorrect'|'overload'}
 */
export function classify(actual, target, tolerance, scaleStep = 0) {
  const eps = 1e-9;
  if (target.max <= 0) return actual <= eps ? 'nextOrCorrect' : 'overload';
  if (actual < target.max - scaleStep / 2 - eps) return actual < target.min * (1 - toleranceBelow(tolerance)) - eps ? 'continue' : 'completeOrTopUp';
  if (actual <= Math.max(target.max * (1 + toleranceAbove(tolerance)), target.max + scaleStep / 2) + eps) return 'nextOrCorrect';
  return 'overload';
}

/**
 * Letzte Schaufel eines Schritts dem nächsten Ladeschritt zuordnen (vergessen umzuschalten).
 * Der bisherige Schritt wird abgeschlossen. Bei perStep wird aus dem Stand die Menge der Schaufel,
 * weil die Waage für den neuen Schritt bei 0 beginnt.
 * @param {LoadingSession} session
 * @param {Ration} ration
 * @param {string} readingId
 * @param {string} at
 */
export function reassignToNextStep(session, ration, readingId, at) {
  const reading = session.readings.find((r) => r.id === readingId);
  if (!reading) throw new Error(`Unbekannte Eingabe: ${readingId}`);
  const loadSteps = ration.sequence.steps.filter((s) => s.kind === 'load');
  const index = loadSteps.findIndex((s) => s.id === reading.stepId);
  const next = loadSteps[index + 1];
  if (!next || next.kind !== 'load') throw new Error('Es gibt keinen nächsten Ladeschritt');
  const nextItem = ration.items.find((i) => i.id === next.itemId);
  const nextFeedId = nextItem?.kind === 'feed' ? nextItem.feedId : nextItem?.kind === 'category' ? nextItem.feeds[0]?.feedId : undefined;
  const amount = readingAmounts(session).get(readingId) ?? 0;
  const readings = session.readings.map((r) => {
    if (r.id !== readingId) return r;
    const moved = { ...r, stepId: next.id, ...(nextFeedId ? { feedId: nextFeedId } : {}) };
    return session.scaleMode === 'perStep' && r.kind === 'scale' ? { ...moved, value: amount } : moved;
  });
  const steps = { ...session.steps, [reading.stepId]: { ...session.steps[reading.stepId], completedAt: at } };
  return { ...session, readings, steps };
}

/**
 * Wertet eine Beladung aus: Ist, Soll, Abweichung und Vorschlag je Schritt, Summen in FM und TM.
 * @param {LoadingSession} session
 * @param {Ration} ration
 * @param {Record<string, Feed>} feedsById
 * @param {ReturnType<typeof import('./ration.js').feedingTargets>} targets
 */
export function evaluateLoading(session, ration, feedsById, targets) {
  const amounts = readingAmounts(session);
  const dmOf = (feedId, fmKg) => fmToDm(fmKg, feedsById[feedId].dmFraction);

  /** @type {Record<string, number>} */
  const actualFmByStep = {};
  for (const r of session.readings) actualFmByStep[r.stepId] = (actualFmByStep[r.stepId] ?? 0) + (amounts.get(r.id) ?? 0);
  const planned = new Map(stepTargets(ration, targets, actualFmByStep).map((t) => [t.stepId, t]));
  const targetByItem = new Map(targets.items.map((t) => [t.itemId, t]));

  /** @type {{readingId:string, code:'scaleDecreased'}[]} */
  const warnings = [];
  for (const r of session.readings) if ((amounts.get(r.id) ?? 0) < -1e-9) warnings.push({ readingId: r.id, code: 'scaleDecreased' });

  /** @type {Record<string, {fmKg:number, dmKg:number}>} */
  const totalsByFeed = {};
  const loadStepIds = ration.sequence.steps.filter((s) => s.kind === 'load').map((s) => s.id);

  const steps = ration.sequence.steps.map((step) => {
    const state = session.steps[step.id] ?? {};
    if (step.kind === 'instruction') return { stepId: step.id, kind: step.kind, text: step.text, done: !!state.confirmedAt };
    if (step.kind === 'timer') {
      const durationSeconds = state.startedAt && state.stoppedAt ? (Date.parse(state.stoppedAt) - Date.parse(state.startedAt)) / 1000 : undefined;
      /** @type {'ok'|'tooShort'|'tooLong'|undefined} */
      let timing;
      if (durationSeconds !== undefined) {
        timing = step.minSeconds !== undefined && durationSeconds < step.minSeconds ? 'tooShort'
          : step.maxSeconds !== undefined && durationSeconds > step.maxSeconds ? 'tooLong' : 'ok';
      }
      return { stepId: step.id, kind: step.kind, label: step.label, targetSeconds: step.targetSeconds, durationSeconds, timing, done: !!state.stoppedAt };
    }

    const readings = session.readings.filter((r) => r.stepId === step.id);
    /** @type {Record<string, {fmKg:number, dmKg:number}>} */
    const byFeed = {};
    for (const r of readings) {
      const fm = amounts.get(r.id) ?? 0;
      const feedId = /** @type {string} */ (r.feedId);
      byFeed[feedId] ??= { fmKg: 0, dmKg: 0 };
      byFeed[feedId].fmKg += fm;
      byFeed[feedId].dmKg += dmOf(feedId, fm);
      totalsByFeed[feedId] ??= { fmKg: 0, dmKg: 0 };
      totalsByFeed[feedId].fmKg += fm;
      totalsByFeed[feedId].dmKg += dmOf(feedId, fm);
    }
    const actualFmKg = Object.values(byFeed).reduce((s, v) => s + v.fmKg, 0);
    const actualDmKg = Object.values(byFeed).reduce((s, v) => s + v.dmKg, 0);
    const target = /** @type {ReturnType<typeof stepTargets>[number]} */ (planned.get(step.id));
    const item = ration.items.find((i) => i.id === step.itemId);
    const fineScale = target.type !== 'range' && (target.fmKg ?? 0) < (session.fineScaleLimitKg ?? FINE_SCALE_LIMIT_KG);

    // Kategorie-Positionen werden in TM bewertet, feste Futtermittel in FM.
    /** @type {{min:number, max:number}} */
    let bounds;
    let actualForBounds;
    /** @type {undefined | {targetDmKg:number, remainingDmKg:number, remainingFmByFeed:Record<string, number>, overFmByFeed:Record<string, number>, notes:{feedId:string, code:'maxReached'|'maxExceeded'|'minMissing', limitDmKg:number}[]}} */
    let category;
    if (item?.kind === 'category') {
      const targetDmKg = /** @type {any} */ (targetByItem.get(item.id)).dmKg;
      bounds = { min: targetDmKg, max: targetDmKg };
      actualForBounds = actualDmKg;
      const remainingDmKg = Math.max(0, targetDmKg - actualDmKg);
      /** @type {Record<string, number>} */
      const remainingFmByFeed = {};
      /** Menge über dem Soll in kg FM, ausgedrückt je Futtermittel @type {Record<string, number>} */
      const overFmByFeed = {};
      /** @type {{feedId:string, code:'maxReached'|'maxExceeded'|'minMissing', limitDmKg:number}[]} */
      const notes = [];
      for (const limit of item.feeds) {
        const feed = feedsById[limit.feedId];
        remainingFmByFeed[limit.feedId] = dmToFm(remainingDmKg, feed.dmFraction);
        overFmByFeed[limit.feedId] = dmToFm(Math.max(0, actualDmKg - targetDmKg), feed.dmFraction);
        const loaded = byFeed[limit.feedId]?.dmKg ?? 0;
        const scale = (spec) => {
          const perAnimal = spec.per === 'group' ? spec.value / spec.referenceAnimalCount : spec.value;
          const dm = spec.basis === 'fm' ? fmToDm(perAnimal, feed.dmFraction) : perAnimal;
          return dm * targets.factor;
        };
        if (limit.max) {
          const maxDm = scale(limit.max);
          if (loaded > maxDm * (1 + 1e-9)) notes.push({ feedId: limit.feedId, code: 'maxExceeded', limitDmKg: maxDm });
          else if (loaded >= maxDm * (1 - toleranceBelow(session.tolerance))) notes.push({ feedId: limit.feedId, code: 'maxReached', limitDmKg: maxDm });
        }
        if (limit.min) {
          const minDm = scale(limit.min);
          if (loaded < minDm * (1 - 1e-9)) notes.push({ feedId: limit.feedId, code: 'minMissing', limitDmKg: minDm });
        }
      }
      category = { targetDmKg, remainingDmKg, remainingFmByFeed, overFmByFeed, notes };
    } else {
      bounds = target.type === 'range' ? { min: target.minFmKg ?? 0, max: target.maxFmKg ?? 0 } : { min: target.fmKg ?? 0, max: target.fmKg ?? 0 };
      actualForBounds = actualFmKg;
    }

    // Waagenschritt nur bei FM-Zielen, die die Waage anzeigt (nicht Feinwaage, nicht Kategorie in TM)
    const stepKg = item?.kind === 'category' || fineScale ? 0 : session.scaleStep ?? 0;
    // Festes Ziel: gemessen am angezeigten, auf den Waagenschritt gerundeten Ziel; bounds bleibt das genaue Soll
    const goal = stepKg > 0 && target.type !== 'range' && bounds.max > 0 ? reachableTarget(bounds.max, actualFmKg, scaleAfterStep(session, step.id), stepKg) : undefined;
    const suggestion = readings.length ? classify(actualForBounds, goal === undefined ? bounds : { min: goal, max: goal }, session.tolerance, stepKg) : 'continue';
    // Bei einem Bereich (z. B. 500–700 kg): Liegt das Ist schon darin?
    const inRange = bounds.max > bounds.min && actualForBounds >= bounds.min - 1e-9 && actualForBounds <= bounds.max + 1e-9;
    const reference = bounds.max > 0 ? (actualForBounds < bounds.min ? bounds.min : actualForBounds > bounds.max ? bounds.max : actualForBounds) : 0;
    const deviation = goal !== undefined ? deviationFromGoal(actualForBounds, goal, stepKg) : reference > 0 ? actualForBounds / reference - 1 : null;

    // Umbuchen anbieten, wenn der Schritt vor der letzten Schaufel schon im Zielbereich war.
    let canReassign = false;
    const last = readings.at(-1);
    const hasNext = loadStepIds.indexOf(step.id) < loadStepIds.length - 1;
    if (suggestion === 'overload' && last && last.kind === 'scale' && hasNext) {
      const lastFm = amounts.get(last.id) ?? 0;
      const before = item?.kind === 'category' ? actualForBounds - dmOf(/** @type {string} */ (last.feedId), lastFm) : actualForBounds - lastFm;
      canReassign = classify(before, bounds, session.tolerance) !== 'continue';
    }

    // Rest bis zum Soll in kg FM (bei einem Bereich bis zur Unter- und Obergrenze)
    /** @type {{fmKg?:number, toMinFmKg?:number, toMaxFmKg?:number}} */
    const remaining = target.type === 'range'
      ? { toMinFmKg: Math.max(0, (target.minFmKg ?? 0) - actualFmKg), toMaxFmKg: Math.max(0, (target.maxFmKg ?? 0) - actualFmKg) }
      : { fmKg: Math.max(0, (target.fmKg ?? 0) - actualFmKg) };

    // „Laden bis“: Waagenanzeige, bei der das Soll erreicht ist (nur für den aktuellen Schritt sinnvoll).
    // Bewusst nicht auf den aktuellen Waagenstand begrenzt: Nach einer Überladung oder während einer
    // Korrektur bleibt das eigentliche Ziel stehen, auch wenn es unter dem aktuellen Stand liegt.
    const base = scaleBase(session, step.id);
    /** @type {{fmKg?:number, minFmKg?:number, maxFmKg?:number, byFeed?:Record<string, number>}} */
    let loadUntil;
    if (category) {
      const openDmKg = category.targetDmKg - actualDmKg;
      loadUntil = { byFeed: Object.fromEntries(item.feeds.map((f) => [f.feedId, base + dmToFm(openDmKg, feedsById[f.feedId].dmFraction)])) };
    } else if (target.type === 'range') {
      loadUntil = { minFmKg: base + (target.minFmKg ?? 0) - actualFmKg, maxFmKg: base + (target.maxFmKg ?? 0) - actualFmKg };
    } else {
      loadUntil = { fmKg: base + (target.fmKg ?? 0) - actualFmKg };
    }

    return {
      stepId: step.id,
      kind: step.kind,
      itemId: step.itemId,
      inRange,
      target,
      scaleBase: base,
      loadUntil,
      remaining,
      fineScale,
      actualFmKg,
      actualDmKg,
      byFeed,
      readingIds: readings.map((r) => r.id),
      suggestion,
      deviation,
      canReassign,
      category,
      done: !!state.completedAt,
    };
  });

  const totalFmKg = Object.values(totalsByFeed).reduce((s, v) => s + v.fmKg, 0);
  const totalDmKg = Object.values(totalsByFeed).reduce((s, v) => s + v.dmKg, 0);
  return { currentStepId: currentStepId(session, ration), steps, totalsByFeed, totalFmKg, totalDmKg, warnings };
}

/**
 * Übersicht einer Beladung je Rationsposition und gesamt.
 * Je Futtermittel sind die prozentualen Abweichungen in FM und TM gleich (gleicher TS-Gehalt);
 * deshalb gibt es je Position die Abweichung in kg FM und Prozent, und nur für die Summe zusätzlich in TM.
 * `deviation` ist genau gerechnet und wird gespeichert; `shownDeviation` (nur Anzeige beim Beladen) misst feste Futtermittel am
 * auf den Waagenschritt gerundeten Ziel wie der Ladeschritt.
 * @param {ReturnType<typeof evaluateLoading>} evaluation
 * @param {ReturnType<typeof import('./ration.js').feedingTargets>} targets
 */
export function summarizeLoading(evaluation, targets) {
  const rel = (actual, target) => (target > 0 ? actual / target - 1 : null);
  const items = targets.items.map((t) => {
    const steps = evaluation.steps.filter((s) => s.kind === 'load' && /** @type {any} */ (s).itemId === t.itemId);
    const actualFmKg = steps.reduce((sum, s) => sum + /** @type {any} */ (s).actualFmKg, 0);
    const actualDmKg = steps.reduce((sum, s) => sum + /** @type {any} */ (s).actualDmKg, 0);
    // Kategorie-Positionen werden in TM bewertet (ihr FM-Ziel beruht nur auf einem mittleren TS-Gehalt)
    const basis = t.kind === 'category' ? 'dm' : 'fm';
    const deviation = basis === 'dm' ? rel(actualDmKg, t.dmKg) : rel(actualFmKg, t.fmKg);
    // Nur wenn ein Schritt das ganze Futtermittel lädt; bei mehreren Schritten oder Bereich zählt das genaue Soll
    const only = steps.length === 1 ? /** @type {any} */ (steps[0]) : undefined;
    const rounded = basis === 'fm' && only && only.target.type !== 'range' && Math.abs((only.target.fmKg ?? 0) - t.fmKg) < 1e-6;
    return {
      itemId: t.itemId,
      basis,
      targetFmKg: t.fmKg,
      actualFmKg,
      deviationFmKg: actualFmKg - t.fmKg,
      deviation,
      shownDeviation: rounded ? only.deviation : deviation,
      targetDmKg: t.dmKg,
      actualDmKg,
      deviationDmKg: actualDmKg - t.dmKg,
    };
  });
  return {
    items,
    total: {
      targetFmKg: targets.totalFmKg,
      actualFmKg: evaluation.totalFmKg,
      deviationFmKg: evaluation.totalFmKg - targets.totalFmKg,
      deviationFm: rel(evaluation.totalFmKg, targets.totalFmKg),
      targetDmKg: targets.totalDmKg,
      actualDmKg: evaluation.totalDmKg,
      deviationDmKg: evaluation.totalDmKg - targets.totalDmKg,
      deviationDm: rel(evaluation.totalDmKg, targets.totalDmKg),
    },
  };
}
