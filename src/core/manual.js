// Fütterungen nachtragen und korrigieren: Ist-Menge je Ladeschritt statt Erfassung je Schaufel.
// Das Ergebnis ist eine normale Fütterung (gleicher Inhalt wie bei der Erfassung am Mischwagen), markiert als manual.

import { startLoading, addReading, completeStep, startTimer, stopTimer } from './loading.js';
import { buildFeedingCompletedPayload, resolveFeedings } from './events.js';
import { projectMasterData } from './masterdata.js';

/** @typedef {import('./types.js').Ration} Ration */

/**
 * Rationen für die Korrektur einer Fütterung: der Stand, als sie erfasst wurde. Spätere Änderungen an der Ration dürfen das Soll einer alten
 * Fütterung nicht verschieben. Passen deren Ladeschritte nicht zu den Mengen (früher schon mit einer umgebauten Ration korrigiert), gilt der
 * Stand der letzten Korrektur, sonst der heutige.
 * @param {import('./events.js').OmrEvent[]} events @param {string} feedingId @param {Record<string, Ration>} current heutige Rationen
 * @returns {Record<string, Ration>}
 */
export function rationsForCorrection(events, feedingId, current) {
  const f = resolveFeedings(events).find((x) => x.id === feedingId);
  if (!f) return current;
  const loaded = f.payload.steps.filter((/** @type {any} */ s) => s.kind === 'load').map((/** @type {any} */ s) => s.stepId);
  for (const e of [f.original, f.corrections.at(-1)]) {
    if (!e) continue;
    const rations = projectMasterData(events.filter((x) => x.recordedAt <= e.recordedAt)).ration;
    const steps = new Set(rations[f.payload.rationId]?.sequence?.steps?.map((/** @type {any} */ s) => s.id));
    if (loaded.length && loaded.every((/** @type {string} */ id) => steps.has(id))) return rations;
  }
  return current;
}

/**
 * Inhalt einer nachgetragenen Fütterung.
 * amounts: kg FM je Ladeschritt; bei Kategorie-Positionen auch {feedId: kg}. Fehlende Schritte zählen als 0 kg.
 * groupId: gefütterte Gruppe; bei einer mitgefütterten Gruppe gilt deren eigene Menge je Tier.
 * groups: alle Gruppen dieser Fütterung (z. B. Korrektur einer Fütterung mit mitgefütterten Gruppen), erste = Hauptgruppe.
 * @param {{ration: Ration, feedsById: Record<string, import('./types.js').Feed>, groupName?: string, groupId?: string, groups?: {groupId:string, animalCount:number, refusalAllowance:number}[],
 *   setup: {animalCount:number, refusalAllowance:number, hours:number}, amounts: Record<string, number|Record<string, number>|undefined>,
 *   completedAt: string, newId: () => string}} input
 */
export function buildManualFeedingPayload({ ration, feedsById, groupName, groupId, groups, setup, amounts, completedAt, newId }) {
  let s = startLoading({ scaleMode: 'perStep' });
  const at = completedAt;
  for (const step of ration.sequence.steps) {
    if (step.kind === 'instruction') { s = completeStep(s, ration, step.id, at); continue; }
    if (step.kind === 'timer') { s = stopTimer(startTimer(s, ration, step.id, at), ration, step.id, at); continue; }
    const amount = amounts[step.id];
    if (typeof amount === 'number' && amount > 0) {
      s = addReading(s, ration, { id: newId(), stepId: step.id, value: amount, at });
    } else if (amount && typeof amount === 'object') {
      // Kategorie: je Futtermittel; bei der Additionswaage zählt der Stand innerhalb des Schritts hoch
      let sum = 0;
      for (const [feedId, kg] of Object.entries(amount)) {
        if (!(kg > 0)) continue;
        sum += kg;
        s = addReading(s, ration, { id: newId(), stepId: step.id, value: sum, feedId, at });
      }
    }
    s = completeStep(s, ration, step.id, at);
  }
  const payload = buildFeedingCompletedPayload({
    ration, feedsById, groupName, session: s, startedAt: at, completedAt: at,
    setup: { ...setup, scaleMode: 'perStep', startReading: 0 },
    ...(groups?.length ? { groups } : groupId && groupId !== ration.groupId ? { groups: [{ groupId, animalCount: setup.animalCount, refusalAllowance: setup.refusalAllowance }] } : {}),
  });
  return { ...payload, manual: true };
}

/**
 * Prüft eine nachgetragene oder korrigierte Fütterung. Leere Liste = in Ordnung.
 * @param {{ration: Ration, amounts: Record<string, any>, completedAt: string, now: string, setup: {animalCount:number, hours:number},
 *   correction?: boolean, reason?: string}} input
 * @returns {string[]}
 */
export function validateManualFeeding({ ration, amounts, completedAt, now, setup, correction = false, reason = '' }) {
  const problems = [];
  if (correction && !reason.trim()) problems.push('Bitte einen Grund für die Korrektur angeben.');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(completedAt ?? '')) problems.push('Bitte Datum und Uhrzeit (Zeitpunkt) angeben.');
  else if (completedAt > now) problems.push('Fütterungen in der Zukunft sind nicht möglich.');
  if (!(Number.isInteger(setup.animalCount) && setup.animalCount >= 1)) problems.push('Die Tierzahl muss eine ganze Zahl ab 1 sein.');
  if (!(setup.hours > 0 && setup.hours <= 240)) problems.push('Die Stunden müssen zwischen 0 und 240 liegen.');
  let any = false;
  ration.sequence.steps.forEach((step, i) => {
    if (step.kind !== 'load') return;
    const a = amounts[step.id];
    const values = typeof a === 'number' ? [a] : a && typeof a === 'object' ? Object.values(a) : [];
    if (values.some((v) => !(Number.isFinite(v) && v >= 0))) problems.push(`Schritt ${i + 1}: Die Menge darf nicht negativ sein.`);
    if (values.some((v) => v > 0)) any = true;
  });
  if (!any) problems.push('Bitte mindestens eine Menge eintragen.');
  return problems;
}
