// Ablauf der Eingabehilfen „Charge einlagern“ und „Silomaße“ (die für Rationen hat mit ration-actions.js einen eigenen): Schritt weiter,
// von der Prüfseite ändern, Wechsel zur Maske und zurück. Jeder Schritt ist eine Ansicht, alle zeigen denselben Entwurf.

import { BATCH_STEPS } from './batch-wizard.js';
import { afterPop, goBack, goBackTimes, isWizardView, openView, state, update, wizardDepth } from './runtime.js';
import { localKey, RATION_AS_FORM } from './settings.js';
import { SILO_STEPS } from './silo-wizard.js';
import { batchDraftProblems, siloDimsProblems, siloDimsView } from './stock-actions.js';

/** @type {Record<string, {steps:string[], problems:(v:any) => {section:string, text:string}[], prefKey:string}>} */
const WIZARDS = {
  'batch-new': { steps: BATCH_STEPS, problems: (v) => batchDraftProblems(v.draft), prefKey: 'batchAsForm' },
  'silo-dims': { steps: SILO_STEPS, problems: siloDimsProblems, prefKey: 'siloAsForm' },
};

/** Dieses Gerät nimmt lieber die Maske; ohne eigene Wahl gilt die bei Rationen @param {string} kind */
function prefersForm(kind) {
  try { return (localStorage.getItem(localKey(WIZARDS[kind].prefKey)) ?? localStorage.getItem(localKey(RATION_AS_FORM))) === '1'; } catch { return false; }
}
/** @param {string} kind @param {boolean} on */
function setPrefersForm(kind, on) {
  try { localStorage.setItem(localKey(WIZARDS[kind].prefKey), on ? '1' : '0'); } catch { /* privater Modus */ }
}

/** Neue Eingabe öffnen: Eingabehilfe, oder die Maske, wenn dieses Gerät sie bevorzugt @param {any} v Ansicht ohne Schritt */
export function openWithWizard(v) {
  openView(prefersForm(v.kind) ? v : { ...v, step: WIZARDS[v.kind].steps[0] });
}

/** Silomaße: die ersten mit der Eingabehilfe, bestehende immer in der Maske @param {string} storageId */
export function startSiloDims(storageId) {
  const v = siloDimsView(storageId);
  update(() => { if (v.isNew) openWithWizard(v); else openView(v); });
}

/** Weiter: nur den gezeigten Schritt prüfen */
export function nextWizard() {
  const v = /** @type {any} */ (state.view);
  if (!isWizardView(v)) return;
  const { steps, problems } = WIZARDS[v.kind];
  const found = problems(v).filter((p) => p.section === v.step).map((p) => p.text);
  if (found.length) { update(() => { v.problems = found; }); window.scrollTo(0, 0); return; }
  v.problems = [];
  if (v.fromReview) return goBack();
  openWizardStep(steps[Math.min(steps.indexOf(v.step) + 1, steps.length - 1)]);
}

/** @param {string} step @param {boolean} [fromReview] danach zurück zum Prüfen */
export function openWizardStep(step, fromReview = false) {
  const v = /** @type {any} */ (state.view);
  if (!isWizardView(v)) return;
  update(() => openView({ ...v, step, fromReview, problems: [] }));
}

/** „Alles auf einer Seite“: gleicher Entwurf in der Maske; das Gerät merkt sich die Wahl */
export function wizardAsForm() {
  const from = /** @type {any} */ (state.view);
  if (!isWizardView(from)) return;
  setPrefersForm(from.kind, true);
  const toForm = () => { update(() => { const v = /** @type {any} */ (state.view); if (isWizardView(v)) { delete v.step; delete v.fromReview; } }); window.scrollTo(0, 0); };
  const depth = wizardDepth();
  if (depth === 1) return toForm();
  afterPop(toForm);
  goBackTimes(depth - 1);
}

/** „Schritt für Schritt“: aus der Maske in die Eingabehilfe */
export function formAsWizard() {
  const v = /** @type {any} */ (state.view);
  const wizard = WIZARDS[v?.kind];
  if (!wizard) return;
  setPrefersForm(v.kind, false);
  update(() => { v.step = wizard.steps[0]; v.problems = []; });
  window.scrollTo(0, 0);
}
