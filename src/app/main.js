// Einstieg der Oberfläche: Start einer Beladung und Erfassung je Schaufel.
// Rechnet nichts selbst, sondern ruft den Rechenkern auf. Der Zustand einer laufenden Beladung liegt in
// IndexedDB und übersteht Neuladen und Neustart.

import {
  feedingTargets,
  startLoading,
  addReading,
  correctReading,
  undoLastReading,
  completeStep,
  reopenStep,
  startTimer,
  stopTimer,
  reassignToNextStep,
  evaluateLoading,
  readingAmounts,
} from '../core/index.js';
import { demoFeeds, demoRation } from './demo-data.js';
import { formatKg, formatKgRange, formatPercent, formatTarget, parseInput } from './format.js';
import { uuidv7 } from './ids.js';
import * as store from './store.js';
import { keepScreenOn } from './wakelock.js';

const ACTIVE_KEY = 'omr-activeLoading';
const SETUP_KEY = 'omr-lastSetup';
const SCALE_STEP = 5;

const app = /** @type {HTMLElement} */ (document.getElementById('app'));
const ration = demoRation;
const feeds = demoFeeds;

/**
 * @typedef {Object} Setup
 * @property {number} animalCount
 * @property {number} refusalAllowance
 * @property {number} feedingsPerDay
 * @property {'cumulative'|'perStep'} scaleMode
 * @property {number} startReading
 */

/**
 * @typedef {Object} Active
 * @property {Setup} setup
 * @property {import('../core/loading.js').LoadingSession} session
 * @property {{input:string, viewStepId?:string, editingReadingId?:string, selectedFeedId?:string}} ui
 */

/** @type {{active: Active|null, setup: Setup, message: string}} */
const state = {
  active: null,
  setup: { animalCount: 60, refusalAllowance: 0.06, feedingsPerDay: 1, scaleMode: 'cumulative', startReading: 0 },
  message: '',
};

/** @param {string} text */
const esc = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
const now = () => new Date().toISOString();

/** @param {string} itemId @param {string} [feedId] */
function itemLabel(itemId, feedId) {
  const item = ration.items.find((i) => i.id === itemId);
  if (!item) return itemId;
  if (item.kind === 'feed') return feeds[item.feedId].name;
  if (feedId) return feeds[feedId]?.name ?? feedId;
  return 'Kategorie';
}

/** @param {Setup} setup */
function targetsFor(setup) {
  return feedingTargets(ration, feeds, {
    animalCount: setup.animalCount,
    refusalAllowance: setup.refusalAllowance,
    feedingsPerDay: setup.feedingsPerDay,
  });
}

// Die laufende Beladung wird doppelt gesichert: sofort und synchron im localStorage, damit auch die letzte
// Eingabe erhalten bleibt, wenn die App direkt danach beendet wird, und zusätzlich in IndexedDB.
// Beim Start gilt der Stand mit der höheren Revision.
let revision = 0;

function persist() {
  revision += 1;
  const record = { rev: revision, active: state.active };
  try {
    localStorage.setItem(ACTIVE_KEY, JSON.stringify(record));
    localStorage.setItem(SETUP_KEY, JSON.stringify(state.setup));
  } catch {
    // z. B. privater Modus: dann nur IndexedDB
  }
  Promise.all([store.set(ACTIVE_KEY, record), store.set(SETUP_KEY, state.setup)]).catch((err) => {
    state.message = `Speichern fehlgeschlagen: ${err}`;
    render();
  });
}

/** @param {string} key */
function readLocal(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

/** Zustand ändern, speichern, neu zeichnen */
function update(fn) {
  try {
    fn();
    state.message = state.message || '';
  } catch (err) {
    state.message = err instanceof Error ? err.message : String(err);
  }
  render();
  persist();
}

// ---------- Start ----------

function renderSetup() {
  const s = state.setup;
  const t = targetsFor(s);
  return `
    <section class="card">
      <h2>Neue Beladung</h2>
      <p class="muted">${esc(ration.name)}</p>
      ${stepper('Tierzahl', String(s.animalCount), 'animals')}
      ${stepper('Restfutter', formatPercent(s.refusalAllowance), 'refusal')}
      ${stepper('Fütterungen pro Tag', String(s.feedingsPerDay), 'fpd')}
      <div class="field">
        <span class="label">Waage</span>
        <div class="segmented">
          <button data-action="mode" data-value="cumulative" class="${s.scaleMode === 'cumulative' ? 'on' : ''}">Zeigt Gesamtgewicht</button>
          <button data-action="mode" data-value="perStep" class="${s.scaleMode === 'perStep' ? 'on' : ''}">Startet je Futtermittel bei 0</button>
        </div>
      </div>
      <p class="sum">Soll gesamt: <strong>${formatTarget(t.totalFmKg, SCALE_STEP)}</strong> FM · ${formatTarget(t.totalDmKg, SCALE_STEP)} TM</p>
      <button class="primary big" data-action="start">Beladung starten</button>
    </section>
    <p class="muted small">Test-Version mit einer Beispielration. Stammdaten und Speichern in der Historie folgen.</p>`;
}

/** @param {string} label @param {string} value @param {string} key */
function stepper(label, value, key) {
  return `
    <div class="field stepper">
      <span class="label">${label}</span>
      <button data-action="${key}-dec" aria-label="${label} verringern">−</button>
      <output>${esc(value)}</output>
      <button data-action="${key}-inc" aria-label="${label} erhöhen">+</button>
    </div>`;
}

// ---------- Beladung ----------

function renderLoading() {
  const a = /** @type {Active} */ (state.active);
  const targets = targetsFor(a.setup);
  const e = evaluateLoading(a.session, ration, feeds, targets);
  const summary = a.ui.viewStepId === 'Σ' || (a.ui.viewStepId === undefined && e.currentStepId === undefined);
  const shownId = summary ? undefined : a.ui.viewStepId ?? e.currentStepId;

  const chips = e.steps
    .map((s, i) => {
      const cls = [s.stepId === shownId ? 'current' : '', s.done ? 'done' : ''].join(' ');
      const name = s.kind === 'load' ? itemLabel(s.itemId) : s.kind === 'instruction' ? 'Anweisung' : s.label;
      const sub = s.kind === 'load' ? (s.readingIds.length ? formatTarget(s.actualFmKg, SCALE_STEP) : planText(s)) : '';
      return `<button class="chip ${cls}" data-action="view-step" data-step="${s.stepId}">
        <span class="chip-n">${s.done ? '✓' : i + 1}</span><span class="chip-name">${esc(name)}</span><span class="chip-sub">${esc(sub)}</span></button>`;
    })
    .join('');
  const summaryChip = `<button class="chip ${summary ? 'current' : ''}" data-action="view-step" data-step="Σ">
    <span class="chip-n">Σ</span><span class="chip-name">Übersicht</span><span class="chip-sub">${formatTarget(e.totalFmKg, SCALE_STEP)}</span></button>`;

  const shown = summary ? undefined : e.steps.find((s) => s.stepId === shownId);
  let body;
  if (!shown) body = renderSummary(e, targets);
  else if (shown.kind === 'instruction') body = renderInstruction(shown);
  else if (shown.kind === 'timer') body = renderTimer(shown);
  else body = renderLoadStep(e, shown, a);

  return `
    <div class="loadbar">
      <span>${esc(ration.name)} · ${a.setup.animalCount} Tiere</span>
      <button class="link" data-action="cancel">Abbrechen</button>
    </div>
    <nav class="chips">${chips}${summaryChip}</nav>
    ${state.message ? `<p class="message">${esc(state.message)}</p>` : ''}
    ${body}`;
}

/** @param {any} s */
function planText(s) {
  if (s.target.type === 'range') return formatKgRange(s.target.minFmKg, s.target.maxFmKg);
  return formatTarget(s.target.fmKg ?? 0, SCALE_STEP);
}

/**
 * @param {any} e Auswertung
 * @param {any} s Schritt
 * @param {Active} a
 */
function renderLoadStep(e, s, a) {
  const item = ration.items.find((i) => i.id === s.itemId);
  const isCategory = item?.kind === 'category';
  const lastFeed = [...a.session.readings].reverse().find((r) => r.stepId === s.stepId)?.feedId;
  const selectedFeedId = isCategory ? a.ui.selectedFeedId ?? lastFeed ?? item.feeds[0].feedId : undefined;
  const cumulative = a.setup.scaleMode === 'cumulative';
  const fine = s.fineScale;

  // Ziel
  let goal;
  let goalLabel;
  let remainingText = '';
  if (fine) {
    goalLabel = 'Feinwaage';
    goal = formatKg(s.target.fmKg ?? 0);
    remainingText = 'Separat abwiegen und die Menge eintippen.';
  } else if (isCategory) {
    const until = s.loadUntil.byFeed[/** @type {string} */ (selectedFeedId)];
    goalLabel = cumulative ? 'Laden bis' : 'Waage bis';
    goal = formatTarget(until, SCALE_STEP);
    remainingText = `Noch ${formatKg(s.category.remainingDmKg)} TM, als ${esc(feeds[/** @type {string} */ (selectedFeedId)].name)} ${formatTarget(s.category.remainingFmByFeed[/** @type {string} */ (selectedFeedId)], SCALE_STEP)}`;
  } else if (s.target.type === 'range') {
    goalLabel = cumulative ? 'Laden bis höchstens' : 'Waage bis höchstens';
    goal = formatTarget(s.loadUntil.maxFmKg, SCALE_STEP);
    const minReached = s.actualFmKg >= (s.target.minFmKg ?? 0);
    remainingText = `Bereich ${formatKgRange(s.target.minFmKg, s.target.maxFmKg)}${minReached ? '' : ` · mindestens bis ${formatTarget(s.loadUntil.minFmKg, SCALE_STEP)}`}`;
  } else {
    goalLabel = cumulative ? 'Laden bis' : 'Waage bis';
    goal = formatTarget(s.loadUntil.fmKg, SCALE_STEP);
    const rest = Math.max(0, (s.target.fmKg ?? 0) - s.actualFmKg);
    remainingText = `${s.target.type === 'remainder' ? 'Rest bis Gesamtziel' : 'Soll'} ${formatTarget(s.target.fmKg ?? 0, SCALE_STEP)}${s.readingIds.length && rest >= SCALE_STEP ? ` · noch ${formatTarget(rest, SCALE_STEP)}` : ''}`;
  }

  const feedPicker = isCategory
    ? `<div class="segmented feeds">${item.feeds
        .map((f) => `<button data-action="select-feed" data-feed="${f.feedId}" class="${f.feedId === selectedFeedId ? 'on' : ''}">${esc(feeds[f.feedId].name)}</button>`)
        .join('')}</div>`
    : '';

  const byId = Object.fromEntries(a.session.readings.map((r) => [r.id, r]));
  const deltas = readingAmounts(a.session);
  const readingsList = s.readingIds.length
    ? `<ol class="readings">${s.readingIds
        .map((rid, i) => {
          const r = byId[rid];
          const editing = a.ui.editingReadingId === rid;
          const feedNote = isCategory ? ` · ${esc(feeds[r.feedId].name)}` : '';
          const amount = deltas.get(rid) ?? 0;
          const main = r.kind === 'direct' ? `Feinwaage ${formatKg(r.value)}` : `Schaufel ${i + 1}: ${amount >= 0 ? '+' : ''}${formatKg(amount)}`;
          const sub = r.kind === 'direct' ? 'direkt eingegeben' : `Waage ${formatKg(r.value)}`;
          return `<li class="${editing ? 'editing' : ''}"><button class="reading" data-action="edit-reading" data-reading="${rid}">
            <span class="r-main">${main}${feedNote}</span><span class="edit">${editing ? 'wird korrigiert' : 'ändern'}</span>
            <span class="r-sub">${sub}</span></button></li>`;
        })
        .join('')}</ol>`
    : '';

  const warning = e.warnings.find((w) => s.readingIds.includes(w.readingId))
    ? '<p class="message">Die Waage zeigt weniger als vorher. Bitte die Eingabe prüfen.</p>'
    : '';

  const input = a.ui.input;
  const inputLabel = a.ui.editingReadingId ? 'Korrektur' : fine ? 'Menge (Feinwaage)' : 'Waage zeigt';

  return `
    <section class="step">
      <h2 class="feed">${esc(itemLabel(s.itemId, selectedFeedId))}</h2>
      ${feedPicker}
      <div class="goal"><span class="label">${goalLabel}</span><span class="goal-value">${goal}</span></div>
      <p class="muted">${remainingText}</p>
      ${s.readingIds.length ? `<p class="ist">Geladen: <strong>${formatKg(s.actualFmKg)}</strong>${s.deviation !== null && s.readingIds.length ? ` (${formatPercent(s.deviation, true)})` : ''}</p>` : ''}
      ${warning}
      ${categoryNotes(s)}
      ${suggestionBox(s)}
      ${readingsList}
      ${s.done
        ? '<button class="secondary" data-action="reopen-step">Schritt wieder öffnen</button>'
        : `
      <div class="display"><span class="label">${inputLabel}</span><span class="display-value">${input ? esc(input) : '&nbsp;'}</span><span class="unit">kg</span></div>
      <div class="keypad">
        ${['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', '⌫'].map((k) => `<button data-action="key" data-key="${k}">${k}</button>`).join('')}
        <button class="ok" data-action="ok" ${input ? '' : 'disabled'}>OK</button>
      </div>
      <div class="row">
        ${s.readingIds.length ? '<button class="secondary" data-action="undo">Letzte Eingabe löschen</button>' : ''}
        ${['completeOrTopUp', 'nextOrCorrect', 'overload'].includes(s.suggestion) && s.readingIds.length ? '' : '<button class="secondary" data-action="complete-step">Schritt abschließen</button>'}
      </div>`}
    </section>`;
}

/** @param {any} s */
function categoryNotes(s) {
  if (!s.category?.notes.length) return '';
  const text = { maxExceeded: 'Höchstmenge überschritten', maxReached: 'Höchstmenge erreicht', minMissing: 'Mindestmenge fehlt noch' };
  return `<ul class="notes">${s.category.notes
    .map((n) => `<li>${esc(feeds[n.feedId].name)}: ${text[n.code]} (${formatKg(n.limitDmKg)} TM)</li>`)
    .join('')}</ul>`;
}

/** @param {any} s */
function suggestionBox(s) {
  if (!s.readingIds.length || s.done) return '';
  switch (s.suggestion) {
    case 'continue':
      return '';
    case 'completeOrTopUp':
      return `<div class="suggest near"><p>Fast am Ziel. Abschließen oder nachladen?</p>
        <button class="primary" data-action="complete-step">Schritt abschließen</button></div>`;
    case 'nextOrCorrect':
      return `<div class="suggest good"><p>Ziel erreicht.</p>
        <button class="primary" data-action="complete-step">Weiter</button>
        <button class="secondary" data-action="edit-last">Korrigieren</button></div>`;
    case 'overload':
      return `<div class="suggest over"><p>Mehr als 5 % über Soll${s.deviation !== null ? ` (${formatPercent(s.deviation, true)})` : ''}.</p>
        ${s.canReassign ? '<button class="primary" data-action="reassign">Letzte Schaufel dem nächsten Schritt zuordnen</button>' : ''}
        <button class="secondary" data-action="edit-last">Korrigieren</button>
        <button class="secondary" data-action="complete-step">Übernehmen und weiter</button></div>`;
    default:
      return '';
  }
}

/** @param {any} s */
function renderInstruction(s) {
  return `
    <section class="step">
      <p class="label">Anweisung</p>
      <h2 class="instruction">${esc(s.text)}</h2>
      ${s.done ? '<p class="muted">Bestätigt.</p>' : '<button class="primary big" data-action="confirm-instruction">Erledigt</button>'}
    </section>`;
}

/** @param {any} s */
function renderTimer(s) {
  const st = /** @type {Active} */ (state.active).session.steps[s.stepId] ?? {};
  const running = st.startedAt && !st.stoppedAt;
  const elapsed = st.startedAt ? ((st.stoppedAt ? Date.parse(st.stoppedAt) : Date.now()) - Date.parse(st.startedAt)) / 1000 : 0;
  const mmss = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
  const timingText = { ok: 'Zeit eingehalten.', tooShort: 'Kürzer als die Mindestzeit.', tooLong: 'Länger als die Höchstzeit.' };
  return `
    <section class="step">
      <h2 class="feed">${esc(s.label)}</h2>
      ${s.targetSeconds ? `<p class="muted">Ziel ${mmss(s.targetSeconds)} min</p>` : ''}
      <div class="goal"><span class="label">Zeit</span><span class="goal-value" id="timer">${mmss(elapsed)}</span></div>
      ${!st.startedAt ? '<button class="primary big" data-action="timer-start">Start</button>' : ''}
      ${running ? '<button class="primary big" data-action="timer-stop">Fertig</button>' : ''}
      ${s.done ? `<p class="muted">${timingText[s.timing] ?? ''}</p>` : ''}
    </section>`;
}

/** @param {any} e @param {any} targets */
function renderSummary(e, targets) {
  const rows = targets.items
    .map((t) => {
      const steps = e.steps.filter((s) => s.kind === 'load' && s.itemId === t.itemId);
      const istFm = steps.reduce((sum, s) => sum + s.actualFmKg, 0);
      const istDm = steps.reduce((sum, s) => sum + s.actualDmKg, 0);
      const dev = t.fmKg > 0 ? istFm / t.fmKg - 1 : 0;
      const devDm = t.dmKg > 0 ? istDm / t.dmKg - 1 : 0;
      return `<tr><td>${esc(itemLabel(t.itemId))}<br><span class="muted small">Soll ${formatKg(t.fmKg)}</span></td><td class="num">${formatKg(istFm)}</td>
        <td class="num">${formatPercent(dev, true)}</td><td class="num">${formatPercent(devDm, true)}</td></tr>`;
    })
    .join('');
  const devTotal = targets.totalFmKg > 0 ? e.totalFmKg / targets.totalFmKg - 1 : 0;
  const devTotalDm = targets.totalDmKg > 0 ? e.totalDmKg / targets.totalDmKg - 1 : 0;
  const open = e.currentStepId !== undefined;
  return `
    <section class="card">
      <h2>Übersicht</h2>
      <table class="summary">
        <thead><tr><th>Futtermittel</th><th class="num">Ist FM</th><th class="num">FM</th><th class="num">TM</th></tr></thead>
        <tbody>${rows}
          <tr class="total"><td>Gesamt<br><span class="muted small">Soll ${formatKg(targets.totalFmKg)}</span></td><td class="num">${formatKg(e.totalFmKg)}</td>
          <td class="num">${formatPercent(devTotal, true)}</td><td class="num">${formatPercent(devTotalDm, true)}</td></tr>
        </tbody>
      </table>
      <p class="muted">Abweichung vom Soll in FM und TM. Ist TM gesamt ${formatKg(e.totalDmKg)} von ${formatKg(targets.totalDmKg)}.</p>
      ${open
        ? '<p class="message">Es sind noch Schritte offen.</p><button class="secondary" data-action="view-step" data-step="__current">Zum offenen Schritt</button>'
        : '<button class="primary big" data-action="finish">Beladung beenden</button><p class="muted small">Speichern in der Fütterungshistorie folgt im nächsten Schritt.</p>'}
    </section>`;
}

// ---------- Aktionen ----------

/** @param {HTMLElement} el */
function handle(el) {
  const action = el.dataset.action;
  const s = state.setup;
  const a = state.active;
  state.message = '';

  switch (action) {
    case 'animals-dec': return update(() => { s.animalCount = Math.max(0, s.animalCount - 1); });
    case 'animals-inc': return update(() => { s.animalCount += 1; });
    case 'refusal-dec': return update(() => { s.refusalAllowance = Math.max(-0.5, Math.round((s.refusalAllowance - 0.01) * 100) / 100); });
    case 'refusal-inc': return update(() => { s.refusalAllowance = Math.round((s.refusalAllowance + 0.01) * 100) / 100; });
    case 'fpd-dec': return update(() => { s.feedingsPerDay = Math.max(1, s.feedingsPerDay - 1); });
    case 'fpd-inc': return update(() => { s.feedingsPerDay += 1; });
    case 'mode': return update(() => { s.scaleMode = /** @type {any} */ (el.dataset.value); });
    case 'start':
      return update(() => {
        state.active = { setup: { ...s }, session: startLoading({ scaleMode: s.scaleMode, startReading: s.startReading }), ui: { input: '' } };
        keepScreenOn(true);
      });
  }
  if (!a) return;

  const targets = targetsFor(a.setup);
  const e = evaluateLoading(a.session, ration, feeds, targets);
  const shownId = a.ui.viewStepId === 'Σ' ? undefined : a.ui.viewStepId ?? e.currentStepId;
  const shown = shownId === undefined ? undefined : e.steps.find((x) => x.stepId === shownId);

  switch (action) {
    case 'key':
      return update(() => {
        const k = el.dataset.key ?? '';
        if (k === '⌫') a.ui.input = a.ui.input.slice(0, -1);
        else if (k === ',') { if (!a.ui.input.includes(',')) a.ui.input = (a.ui.input || '0') + ','; }
        else if (a.ui.input.length < 8) a.ui.input = a.ui.input === '0' ? k : a.ui.input + k;
      });
    case 'ok':
      return update(() => {
        const value = parseInput(a.ui.input);
        if (!Number.isFinite(value)) throw new Error('Bitte eine Zahl eingeben');
        if (a.ui.editingReadingId) {
          a.session = correctReading(a.session, a.ui.editingReadingId, value);
          a.ui.editingReadingId = undefined;
        } else {
          if (!shown || shown.kind !== 'load') throw new Error('Kein Ladeschritt ausgewählt');
          const item = ration.items.find((i) => i.id === shown.itemId);
          const feedId = item?.kind === 'category' ? a.ui.selectedFeedId : undefined;
          a.session = addReading(a.session, ration, {
            id: uuidv7(), value, at: now(), stepId: shown.stepId, kind: shown.fineScale ? 'direct' : 'scale', ...(feedId ? { feedId } : {}),
          });
        }
        a.ui.input = '';
      });
    case 'view-step':
      return update(() => {
        const target = el.dataset.step;
        a.ui.viewStepId = target === '__current' || target === e.currentStepId ? undefined : target;
        a.ui.editingReadingId = undefined;
        a.ui.input = '';
      });
    case 'select-feed': return update(() => { a.ui.selectedFeedId = el.dataset.feed; });
    case 'complete-step':
      return update(() => {
        if (!shown) return;
        a.session = completeStep(a.session, ration, shown.stepId, now());
        a.ui = { input: '' };
      });
    case 'reopen-step':
      return update(() => {
        if (!shown) return;
        a.session = reopenStep(a.session, shown.stepId);
        a.ui = { input: '' };
      });
    case 'reassign':
      return update(() => {
        const last = shown?.readingIds?.at(-1);
        if (!last) return;
        a.session = reassignToNextStep(a.session, ration, last, now());
        a.ui = { input: '' };
      });
    case 'edit-last':
      return update(() => {
        const last = shown?.readingIds?.at(-1);
        const r = a.session.readings.find((x) => x.id === last);
        if (!r) return;
        a.ui.editingReadingId = r.id;
        a.ui.input = String(r.value).replace('.', ',');
      });
    case 'edit-reading':
      return update(() => {
        const r = a.session.readings.find((x) => x.id === el.dataset.reading);
        if (!r) return;
        if (a.ui.editingReadingId === r.id) { a.ui.editingReadingId = undefined; a.ui.input = ''; return; }
        a.ui.editingReadingId = r.id;
        a.ui.input = String(r.value).replace('.', ',');
      });
    case 'undo': return update(() => { a.session = undoLastReading(a.session); a.ui.editingReadingId = undefined; });
    case 'confirm-instruction': return update(() => { if (shown) a.session = completeStep(a.session, ration, shown.stepId, now()); a.ui = { input: '' }; });
    case 'timer-start': return update(() => { if (shown) a.session = startTimer(a.session, ration, shown.stepId, now()); });
    case 'timer-stop': return update(() => { if (shown) a.session = stopTimer(a.session, ration, shown.stepId, now()); a.ui = { input: '' }; });
    case 'cancel':
      if (!confirm('Beladung abbrechen? Die Eingaben dieser Beladung gehen verloren.')) return;
      return update(() => { state.active = null; keepScreenOn(false); });
    case 'finish':
      return update(() => { state.active = null; keepScreenOn(false); state.message = ''; });
  }
}

app.addEventListener('click', (ev) => {
  const el = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (ev.target).closest('[data-action]'));
  if (el && !el.hasAttribute('disabled')) handle(el);
});

// ---------- Zeichnen ----------

/** @type {ReturnType<typeof setInterval>|undefined} */
let ticker;

function render() {
  app.innerHTML = state.active ? renderLoading() : renderSetup();
  document.querySelector('.chip.current')?.scrollIntoView({ inline: 'center', block: 'nearest' });

  // Laufende Zeitschritte jede Sekunde aktualisieren
  const running = state.active && Object.values(state.active.session.steps).some((x) => x.startedAt && !x.stoppedAt);
  if (running && !ticker) ticker = setInterval(() => render(), 1000);
  if (!running && ticker) { clearInterval(ticker); ticker = undefined; }
}

async function init() {
  /** @type {{rev:number, active:Active|null}[]} */
  const candidates = [];
  let setup = readLocal(SETUP_KEY);
  const local = readLocal(ACTIVE_KEY);
  if (local?.rev) candidates.push(local);
  try {
    const [stored, storedSetup] = await Promise.all([store.get(ACTIVE_KEY), store.get(SETUP_KEY)]);
    if (stored?.rev) candidates.push(stored);
    setup ??= storedSetup;
  } catch (err) {
    state.message = `Gespeicherte Daten konnten nicht gelesen werden: ${err}`;
  }
  const newest = candidates.sort((x, y) => y.rev - x.rev)[0];
  if (setup) state.setup = { ...state.setup, ...setup };
  if (newest) {
    revision = newest.rev;
    state.active = newest.active;
    if (state.active) keepScreenOn(true);
  }
  render();
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((err) => console.warn('Service Worker:', err));
}

init();
