// Beladen und Entladen anzeigen. Aufbau des Ladebildschirms: oben Schritt, Ziel und Balken; unten fest verankert das Dock mit Waagenanzeige,
// zwei festen Knöpfen und dem Ziffernblock. Vorschläge erscheinen als Überlagerung genau über dem Ziffernblock, damit nichts springt.

import {
  compensationOffer, currentUnloadGroupId, dmEstimate, evaluateLoading, evaluateUnloading, feedsInOpenSteps, fifoBatch, groupTargets,
  isLastOpenUnloadGroup, loadItemIds, loadingTargets, mixIndex, possibleMixIndex, withPossible, openBatches, perAnimalDay, readingAmounts, restGroupOf, restLots, summarizeLoading, timerProgress,
  toleranceAbove, unloadAmounts, unloadedShare,
} from '../core/index.js';
import { currentStock, feeds, limits, now, ration, scaleStep, state } from './runtime.js';
import { esc } from './home.js';
import { renderMixIndex } from './mix-index-view.js';
import { renderUnload, renderUnloadSummary, wrongWayOverlay } from './unload-view.js';
import { bar } from './bar.js';
import { simpleViewPref } from './settings.js';
import { inUnloadOrder, itemLabel, targetsFor, unloadOrderRows } from './feeding-start.js';
import { devBadge, fmDevBadge, formatDate, formatKg, formatPercent, formatReading, formatStock, formatTarget } from './format.js';
import { feedMenuButton, renderFeedMenu } from './feed-menu-view.js';
import { actionBar } from './form.js';
import { tr, trMessage } from './i18n.js';
import { renderTransition } from './transition-view.js';
import { renderPastureNote } from './pasture-view.js';

/** @typedef {import('./runtime.js').Active} Active */
/** @typedef {import('./runtime.js').Setup} Setup */

/**
 * Anteil der Hauptgruppe am Soll der Beladung (1 ohne mitgefütterte Gruppen).
 * @param {{groupId:string, animalCount:number, refusalAllowance:number}[] | undefined} groups @param {number} hours
 */
function mainGroupShare(groups, hours) {
  if (!groups || groups.length < 2 || !ration) return 1;
  const gt = groupTargets(ration, feeds, groups, hours);
  return gt.total.totalFmKg > 0 ? gt.groups[0].targetFmKg / gt.total.totalFmKg : 1;
}

/** Entladen anzeigen: Chips je Gruppe wie die Ladeschritte, danach Σ */
function renderUnloadPhase() {
  const a = /** @type {Active} */ (state.active);
  const u = /** @type {import('../core/unloading.js').UnloadSession} */ (a.unload);
  const evAll = evaluateUnloading(u, limits().unload, scaleStep());
  // Reserven (Rest für andere Gruppen) werden nicht entladen: keine Chips, nur der Hinweis
  const ev = { ...evAll, groups: evAll.groups.filter((g) => !g.reserve) };
  const reserves = evAll.groups.filter((g) => g.reserve);
  const info = Object.fromEntries((a.groups ?? []).map((g) => [g.groupId, { groupName: g.groupName || state.master.feedGroup[g.groupId]?.name || '?', animalCount: g.animalCount }]));
  const names = { ...Object.fromEntries(Object.entries(info).map(([k, v]) => [k, v.groupName])), '@extra': tr('den Rest (Ausgleich)') };
  const current = currentUnloadGroupId(u);
  const shownId = a.ui.viewUnloadId ?? current;
  const summary = a.phase === 'unloadDone' || shownId === 'Σ' || !shownId;
  const chips = ev.groups.map((g, i) => `<button class="chip ${!summary && g.groupId === shownId ? 'current' : ''} ${g.done ? 'done' : ''}" data-action="view-unload" data-group="${esc(g.groupId)}" aria-label="${esc(names[g.groupId] ?? '')}">${g.done ? '✓' : i + 1}</button>`).join('');
  const nav = `<nav class="chips"><button class="chip" data-action="back-to-load" aria-label="${tr('Zurück zur Beladung')}">←</button>${chips}
    <button class="chip ${summary ? 'current' : ''}" data-action="view-unload" data-group="Σ" aria-label="${tr('Übersicht Entladen')}">Σ</button></nav>`;
  const msg = state.message ? `<p class="message">${esc(trMessage(state.message))}</p>` : '';
  if (summary) {
    document.body.classList.remove('with-dock');
    const sum = summarizeLoading(evaluate(a).e, loadTargets(a));
    const dmFraction = sum.total.actualFmKg > 0 ? sum.total.actualDmKg / sum.total.actualFmKg : 0;
    const share = u.readings.length ? unloadedShare(evAll, a.groups?.[0]?.groupId ?? '') ?? undefined : undefined;
    const loadSummary = renderSummary(evaluate(a).e, loadTargets(a), { buttons: false, share, title: tr('Beladen') });
    return nav + msg + loadSummary + renderUnloadSummary(ev, { groups: info, scaleStep: scaleStep(), dmFraction, hours: a.setup.hours, open: !!current, reserves: reserves.map((g) => ({ name: names[g.groupId] ?? '', fmKg: g.targetFmKg })) });
  }
  document.body.classList.add('with-dock');
  const { body, dock } = renderUnload(ev, { names, shownId, input: a.ui.input, editingId: a.ui.editingUnloadId, dismissedId: a.ui.dismissedUnloadId,
    scaleMode: u.scaleMode, readings: u.readings, amounts: unloadAmounts(u), bar, scaleStep: scaleStep(), reserves: reserves.map((g) => ({ name: names[g.groupId] ?? '', fmKg: g.targetFmKg })), lastOpen: !!shownId && isLastOpenUnloadGroup(u, shownId), simple: simpleViewPref(), wrongWay: a.ui.wrongWay });
  return nav + msg + body + dock;
}

/** Soll der laufenden Beladung, mit angenommenem Ausgleich einer Fehlbeladung @param {Active} a */
export function loadTargets(a) {
  return loadingTargets(a.session, ration, feeds, targetsFor(a.setup, a.groups));
}

/** Angebot, die Fehlbeladung dieses Schritts auszugleichen (nicht, wenn „Ohne Ausgleich“ gewählt) @param {Active} a @param {string} stepId */
export function stepCompensationOffer(a, stepId) {
  if (a.ui.dismissedCompensation === stepId) return null;
  return compensationOffer(a.session, ration, feeds, targetsFor(a.setup, a.groups), stepId);
}

/** Name eines Schritts der Beladereihenfolge @param {string} stepId */
const stepName = (stepId) => itemLabel(/** @type {any} */ (ration.sequence.steps.find((x) => x.id === stepId)).itemId);

/**
 * Angenommener Ausgleich mit „Zurücknehmen“; nur in der Übersicht und im Ausgleich-Schritt
 * @param {any} targets @param {string} [stepId] gezeigter Schritt, ohne: Übersicht
 */
function compensationBox(targets, stepId) {
  const adj = targets.adjustment;
  if (!adj || (stepId !== undefined && stepId !== adj.stepId)) return '';
  return `<div class="message small compensation"><span>${tr('Ausgleich nach {name}: folgende Futtermittel {percent} ({kg} gesamt).', { name: esc(stepName(adj.stepId)), percent: formatPercent(adj.factor - 1, true), kg: `${adj.extraFmKg >= 0 ? '+' : ''}${formatKg(adj.extraFmKg)}` })}</span>
      <button class="link small" data-action="undo-compensation">${tr('Zurücknehmen')}</button></div>`;
}

/** Frage beim Abschließen: Fehlbeladung ausgleichen? Überlagerung über dem Ziffernblock @param {any} offer */
function compensationOverlay(offer) {
  const more = offer.deviation > 0;
  const name = esc(stepName(offer.stepId));
  const percent = formatPercent(Math.abs(offer.deviation));
  const kg = formatKg(Math.abs(offer.extraFmKg));
  return `<div class="overlay compensation"><p>${more ? tr('{name}: {percent} zu viel geladen', { name, percent }) : tr('{name}: {percent} zu wenig geladen', { name, percent })}</p>
      <p class="next-preview">${more ? tr('Folgende Futtermittel um {percent} erhöhen? Dann entsteht dieselbe Mischung mit {kg} mehr.', { percent, kg }) : tr('Folgende Futtermittel um {percent} verringern? Dann entsteht dieselbe Mischung mit {kg} weniger.', { percent, kg })}</p>
      <button class="primary" data-action="accept-compensation-next" data-step="${esc(offer.stepId)}">${tr('Ausgleichen und weiter')}</button>
      <button class="secondary" data-action="complete-without-compensation" data-step="${esc(offer.stepId)}">${tr('Ohne Ausgleich weiter')}</button>
      <button class="secondary" data-action="back-to-loading">${tr('Zurück zum Laden')}</button></div>`;
}

/** @param {Active} a */
export function evaluate(a) {
  const targets = loadTargets(a);
  const e = evaluateLoading(a.session, ration, feeds, targets);
  const summary = a.ui.viewStepId === 'Σ' || (a.ui.viewStepId === undefined && e.currentStepId === undefined);
  const shownId = summary ? undefined : a.ui.viewStepId ?? e.currentStepId;
  const shown = shownId === undefined ? undefined : /** @type {any} */ (e.steps.find((s) => s.stepId === shownId));
  return { targets, e, summary, shown };
}

let lastShownStep = '';

/** Seit wann der gezeigte Schritt offen ist (Einfachansicht: Name nur am Anfang groß) */
let stepShownAt = 0;

/** Wie lange der Name in der Einfachansicht groß steht */
const NAME_INTRO_MS = 4000;

export function renderLoading() {
  const a = /** @type {Active} */ (state.active);
  if (a.phase === 'unload' || a.phase === 'unloadDone') return renderUnloadPhase();
  const { targets, e, summary, shown } = evaluate(a);
  document.body.classList.toggle('with-dock', !!shown);
  // Neuer Schritt: oben anfangen, damit Chips und Ziel nicht unter der Kopfleiste liegen
  const shownKey = shown?.stepId ?? 'Σ';
  if (shownKey !== lastShownStep) { lastShownStep = shownKey; stepShownAt = Date.now(); window.scrollTo(0, 0); }

  const chips = e.steps
    .map((s, i) => {
      const cls = [s.stepId === shown?.stepId ? 'current' : '', s.done ? 'done' : ''].join(' ');
      return `<button class="chip ${cls}" data-action="view-step" data-step="${s.stepId}" aria-label="${tr('Schritt {no}', { no: i + 1 })}">${s.done ? '✓' : i + 1}</button>`;
    })
    .join('');
  const summaryChip = `<button class="chip ${summary ? 'current' : ''}" data-action="view-step" data-step="Σ" aria-label="${tr('Übersicht')}">Σ</button>`;

  let body = '';
  let dock = '';
  if (!shown) body = e.currentStepId === undefined && !a.unloadDeclined ? renderUnloadQuestion(e, targets) : renderSummary(e, targets);
  else if (shown.kind === 'instruction') ({ body, dock } = renderInstruction(shown));
  else if (shown.kind === 'timer') ({ body, dock } = renderTimer(shown));
  else ({ body, dock } = renderLoadStep(e, shown, a));

  return `
    <nav class="chips">${chips}${summaryChip}</nav>
    ${state.message ? `<p class="message">${esc(trMessage(state.message))}</p>` : ''}
    ${body}
    ${dock}`;
}

/** Umschalter Einfach/Details beim Beladen und Entladen @param {boolean} simple */
function viewToggle(simple) {
  return `<button class="link view-toggle" data-action="toggle-simple-view">${simple ? tr('Details') : tr('Einfach')}</button>`;
}

/**
 * Einfachansicht: Name zu Beginn des Schritts groß, dann klappt er weg (bleibt klein in der Kopfzeile).
 * Die Animation läuft über Neuzeichnen hinweg weiter (negative Verzögerung = schon vergangene Zeit).
 * @param {string} name
 */
function nameIntro(name) {
  const elapsed = Date.now() - stepShownAt;
  if (elapsed >= NAME_INTRO_MS) return '';
  return `<h2 class="feed name-intro" style="animation-delay:-${elapsed}ms">${esc(name)}</h2>`;
}

/**
 * Einfachansicht: Fehlmenge bis zum Soll in kg FM, darüber „Zu viel“.
 * @param {any} s Schritt @param {boolean} isCategory @param {string|undefined} selectedFeedId
 */
function shortfallRow(s, isCategory, selectedFeedId) {
  const fmt = (/** @type {number} */ kg) => (s.fineScale ? formatKg(kg) : formatReading(kg, scaleStep()));
  let label = tr('Fehlt:');
  let value;
  let warn = false;
  if (isCategory) {
    const over = s.category.overFmByFeed[/** @type {string} */ (selectedFeedId)] ?? 0;
    if (over > 0.5) { label = tr('Zu viel'); value = `+${fmt(over)}`; warn = true; }
    else value = s.category.remainingDmKg > 0 ? fmt(s.category.remainingFmByFeed[/** @type {string} */ (selectedFeedId)] ?? 0) : tr('erreicht');
  } else {
    const limit = s.target.type === 'range' ? s.target.maxFmKg : s.target.fmKg ?? 0;
    const over = s.actualFmKg - limit;
    // Bis zum halben Waagenschritt gilt das Soll als erreicht (classify im Kern)
    if (over > (s.fineScale ? 0.5 : Math.max(0.5, scaleStep() / 2))) { label = tr('Zu viel'); value = `+${fmt(over)}`; warn = true; }
    else if (s.target.type === 'range' && !(s.remaining.toMinFmKg > 0)) { label = tr('Noch möglich'); value = fmt(s.remaining.toMaxFmKg); }
    else value = fmt(s.target.type === 'range' ? s.remaining.toMinFmKg : s.remaining.fmKg);
  }
  return `<div class="goal shortfall ${warn ? 'warn' : ''}" style="--label:${label.length}"><span class="label">${label}</span><span class="goal-value" style="--chars:${goalChars(value)}">${value}</span></div>`;
}

/** Name des nächsten Schritts nach dem gezeigten */
function nextStepText(e, stepId) {
  const i = e.steps.findIndex((s) => s.stepId === stepId);
  const next = e.steps[i + 1];
  if (!next) return tr('Danach: Übersicht');
  return tr('Danach: {name}', { name: next.kind === 'load' ? itemLabel(next.itemId) : next.kind === 'instruction' ? tr('Anweisung') : next.label });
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
  const index = e.steps.findIndex((x) => x.stepId === s.stepId) + 1;
  const simple = simpleViewPref();

  // Ziel
  let goalLabel = cumulative ? tr('Laden bis') : tr('Waage bis');
  let goal;
  let barHtml;
  if (fine) {
    goalLabel = tr('Feinwaage');
    goal = formatKg(s.target.fmKg ?? 0);
    barHtml = bar({ ist: s.actualFmKg, soll: s.target.fmKg ?? 0, rest: s.remaining.fmKg, unit: 'FM', fine: true });
  } else if (isCategory) {
    goal = formatReading(s.loadUntil.byFeed[/** @type {string} */ (selectedFeedId)], scaleStep());
    barHtml = bar({ ist: s.actualDmKg, soll: s.category.targetDmKg, rest: s.category.remainingDmKg, unit: 'TM' });
  } else if (s.target.type === 'range') {
    goalLabel = simple ? (cumulative ? tr('Laden bis max.') : tr('Waage bis max.')) : cumulative ? tr('Laden bis höchstens') : tr('Waage bis höchstens');
    goal = formatReading(s.loadUntil.maxFmKg, scaleStep());
    barHtml = bar({ ist: s.actualFmKg, soll: s.target.maxFmKg, rest: s.remaining.toMinFmKg > 0 ? s.remaining.toMinFmKg : s.remaining.toMaxFmKg, min: s.target.minFmKg, max: s.target.maxFmKg, unit: 'FM' });
  } else {
    goal = formatReading(s.loadUntil.fmKg, scaleStep());
    barHtml = bar({ ist: s.actualFmKg, soll: s.target.fmKg ?? 0, rest: s.remaining.fmKg, unit: 'FM' });
  }

  const feedPicker = isCategory
    ? `<div class="segmented feeds">${item.feeds
        .map((f) => `<button data-action="select-feed" data-feed="${f.feedId}" class="${f.feedId === selectedFeedId ? 'on' : ''}">${esc(feeds[f.feedId].name)}<small>${formatTarget(s.category.remainingFmByFeed[f.feedId], scaleStep())}${simple ? categoryLimitText(s, f.feedId) : ''}</small></button>`)
        .join('')}</div>`
    : '';

  // Schaufeln: die letzte groß, ältere klein und scrollbar
  const byId = Object.fromEntries(a.session.readings.map((r) => [r.id, r]));
  const deltas = readingAmounts(a.session);
  const line = (rid, i) => {
    const r = byId[rid];
    const amount = deltas.get(rid) ?? 0;
    const feedNote = isCategory ? ` · ${esc(feeds[r.feedId].name)}` : '';
    const main = r.kind === 'direct' ? tr('Feinwaage {kg}', { kg: formatKg(r.value) }) : tr('{no}. Schaufel {kg}', { no: i + 1, kg: `${amount >= 0 ? '+' : ''}${formatKg(amount)}` });
    const sub = r.kind === 'direct' ? tr('direkt eingegeben') : tr('Waage {kg}', { kg: formatKg(r.value) });
    const editing = a.ui.editingReadingId === rid;
    return `<button class="reading ${editing ? 'editing' : ''}" data-action="edit-reading" data-reading="${rid}">
      <span class="r-main">${main}${feedNote}</span><span class="r-sub">${sub}</span><span class="edit">${editing ? tr('wird korrigiert') : tr('ändern')}</span></button>`;
  };
  const ids = s.readingIds;
  const lastHtml = ids.length ? `<div class="last">${line(ids.at(-1), ids.length - 1)}</div>` : `<div class="last empty muted">${tr('Noch keine Schaufel')}</div>`;
  const olderHtml = ids.length > 1
    ? `<div class="older">${ids.slice(0, -1).map((rid, i) => line(rid, i)).reverse().join('')}</div>`
    : '';

  // TS-Gehalt des (gewählten) Futtermittels, änderbar solange es offene Schritte hat
  const dmFeedId = isCategory ? selectedFeedId : item?.kind === 'feed' ? item.feedId : undefined;
  const dmEditable = !!dmFeedId && feedsInOpenSteps(a.session, ration).includes(dmFeedId);
  const dmFeed = dmFeedId ? feeds[dmFeedId] : undefined;
  // Schätzung nur für echte Futtermittel, nicht für Reste oder Mischsilos
  const estimate = dmFeed && dmFeedId && state.master.feed[dmFeedId] ? dmEstimate(state.events, dmFeed, loadingBatch(dmFeedId, a)) : null;
  const dmButton = dmFeed && dmFeedId ? feedMenuButton({ feedId: dmFeedId, dmFraction: dmFeed.dmFraction, estimate, editable: dmEditable, short: simple }) : '';
  const menu = a.ui.feedMenu;
  const menuHtml = menu && dmFeedId === menu.feedId && dmEditable
    ? renderFeedMenu({ name: itemLabel(s.itemId, selectedFeedId), input: menu.input, problem: menu.problem, estimate, batchHtml: batchLine(dmFeedId, a) })
    : '';

  const warning = e.warnings.find((w) => ids.includes(w.readingId)) ? `<p class="message">${tr('Die Waage zeigt weniger als vorher. Bitte die Eingabe prüfen.')}</p>` : '';

  const body = `
    <section class="step ${simple ? 'simple' : ''}">
      <div class="step-head">
        <span class="step-no">${simple ? `<span class="feed">${esc(isCategory ? itemLabel(s.itemId) : itemLabel(s.itemId, selectedFeedId))}</span>${s.done ? ` · ${tr('abgeschlossen')}` : ''}` : `${tr('Schritt {no}/{count}', { no: index, count: e.steps.length })}${s.done ? ` · ${tr('abgeschlossen')}` : ''}`}</span>
        ${simple ? '' : `<span class="step-next">${esc(nextStepText(e, s.stepId))}</span>`}
        ${simple ? dmButton : ''}
        ${viewToggle(simple)}
      </div>
      ${simple ? (isCategory || ids.length ? '' : nameIntro(itemLabel(s.itemId, selectedFeedId))) : `<div class="feed-row">
        <h2 class="feed">${esc(itemLabel(s.itemId, selectedFeedId))}</h2>
        ${dmButton}
      </div>`}
      ${feedPicker}
      ${simple ? shortfallRow(s, isCategory, selectedFeedId) : ''}
      <div class="goal" style="--label:${goalLabel.length}"><span class="label">${goalLabel}</span><span class="goal-value" style="--chars:${goalChars(goal)}">${goal}</span></div>
      ${simple ? '' : barHtml}
      ${warning}
      ${simple ? '' : compensationBox(loadTargets(a), s.stepId)}
      ${simple ? '' : categoryNotes(s)}
      ${lastHtml}
      ${simple ? '' : olderHtml}
    </section>
    ${menuHtml}`;

  // Dock
  const input = a.ui.input;
  const base = s.scaleBase;
  const displayLabel = a.ui.editingReadingId ? tr('Korrektur') : fine ? tr('Menge Feinwaage') : tr('Waage');
  const displayValue = input
    ? `<span class="display-value">${esc(input)}</span>`
    : `<span class="display-value placeholder">${fine ? '0' : esc(formatKg(base).replace(' kg', ''))}</span>`;
  const lastId = ids.at(-1);
  const overlayOpen = !s.done && lastId && lastId !== a.ui.dismissedReadingId && !a.ui.editingReadingId
    && ['completeOrTopUp', 'nextOrCorrect', 'overload'].includes(s.suggestion);
  const confirmOffer = !s.done && a.ui.confirmCompensation === s.stepId ? stepCompensationOffer(a, s.stepId) : null;

  const dock = s.done
    ? `<div class="dock"><div class="dock-actions"><button class="primary big" data-action="reopen-step">${tr('Schritt wieder öffnen')}</button>
        <button class="secondary big" data-action="view-step" data-step="__current">${tr('Zum aktuellen Schritt')}</button></div></div>`
    : `<div class="dock">
      <div class="display"><span class="label">${displayLabel}</span>${displayValue}<span class="unit">kg</span></div>
      <div class="dock-body">
        <div class="dockrow">
          <button class="secondary" data-action="undo" ${ids.length ? '' : 'disabled'}>${tr('↶ Letzte löschen')}</button>
          <button class="secondary" data-action="complete-step">${tr('Schritt abschließen')}</button>
        </div>
        <div class="keypad">
          ${['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0'].map((k) => `<button data-action="key" data-key="${k}">${k}</button>`).join('')}
          <button data-action="key" data-key="⌫" aria-label="${tr('Zeichen löschen')}">⌫</button>
          <button class="ok" data-action="ok" ${input ? '' : 'disabled'}>OK</button>
        </div>
        ${a.ui.wrongWay !== undefined ? wrongWayOverlay('weniger', a.ui.input, a.ui.wrongWay) : confirmOffer ? compensationOverlay(confirmOffer) : overlayOpen ? overlay(s, e) : ''}
      </div>
    </div>`;
  return { body, dock };
}

/**
 * Charge, von der dieses Futtermittel abgebucht wird. Mit mehreren Chargen als Auswahl, Standard FIFO.
 * @param {string} feedId @param {Active} a
 */
function batchLine(feedId, a) {
  const restGroup = restGroupOf(feedId);
  if (restGroup) return restLine(feedId, restGroup, a);
  if (feeds[feedId]?.stockTracked === false) return '';
  // Mischsilo: Zusammensetzung zeigen (Abbuchung nach diesen Anteilen)
  const mix = /** @type {any} */ (feeds[feedId])?.components;
  if (mix?.length) return `<p class="batch-line muted small">📦 ${esc(mix.map((c) => `${formatPercent(c.share)} ${c.name}`).join(' + '))}</p>`;
  const stock = currentStock();
  const open = openBatches(stock, feedId, /** @type {any} */ (ration).excludedBatchIds);
  if (!open.length) return '';
  const label = (b) => `${state.master.storage[b.storageId]?.name ?? '?'} · ${formatDate(b.storedAt)}`;
  if (open.length === 1) return `<p class="batch-line muted small">📦 ${esc(label(open[0]))}</p>`;
  const chosen = a.session.batchChoice?.[feedId] ?? '';
  return `<label class="batch-line"><span aria-hidden="true">📦</span>
    <select data-batch-feed="${esc(feedId)}" aria-label="${tr('Charge')}">
      <option value="">${tr('automatisch: {name}', { name: esc(label(open[0])) })}</option>
      ${open.map((b) => `<option value="${esc(b.id)}" ${b.id === chosen ? 'selected' : ''}>${esc(label(b))} (${formatStock(b.remainingFmKg)})</option>`).join('')}
    </select></label>`;
}

/**
 * Restbeladung: wo der Rest liegt (Wagen, Zwischenlager); bei mehreren Orten wählbar, Standard Wagen zuerst.
 * @param {string} feedId @param {string} groupId @param {Active} a
 */
function restLine(feedId, groupId, a) {
  const lots = restLots(state.events).filter((l) => l.groupId === groupId);
  if (!lots.length) return `<p class="batch-line muted small">📦 ${tr('Kein Rest vorhanden')}</p>`;
  /** @type {Map<string, number>} */
  const byPlace = new Map();
  for (const l of lots) byPlace.set(l.storageId ?? 'wagon', (byPlace.get(l.storageId ?? 'wagon') ?? 0) + l.fmKg);
  const label = (/** @type {string} */ k) => (k === 'wagon' ? tr('im Wagen') : state.master.storage[k]?.name ?? tr('Zwischenlager'));
  if (byPlace.size === 1) { const [k, kg] = [...byPlace.entries()][0]; return `<p class="batch-line muted small">📦 ${esc(label(k))}: ${formatKg(kg)}</p>`; }
  const chosen = a.session.batchChoice?.[feedId] ?? '';
  return `<label class="batch-line"><span aria-hidden="true">📦</span>
    <select data-batch-feed="${esc(feedId)}" aria-label="${tr('Herkunft des Rests')}">
      <option value="">${tr('automatisch: zuerst im Wagen')}</option>
      ${[...byPlace.entries()].map(([k, kg]) => `<option value="${esc(k)}" ${k === chosen ? 'selected' : ''}>${esc(label(k))} (${formatKg(kg)})</option>`).join('')}
    </select></label>`;
}

/** Einfachansicht: Höchst- oder Mindestmenge kurz am Auswahlknopf des Futtermittels @param {any} s @param {string} feedId */
function categoryLimitText(s, feedId) {
  const code = s.category.notes.find((/** @type {any} */ n) => n.feedId === feedId)?.code;
  return code ? ` <span class="limit ${code}">${{ maxExceeded: tr('über max.'), maxReached: tr('max. erreicht'), minMissing: tr('min. fehlt') }[/** @type {'maxExceeded'|'maxReached'|'minMissing'} */ (code)]}</span>` : '';
}

/** @param {any} s */
function categoryNotes(s) {
  if (!s.category?.notes.length) return '';
  const text = { maxExceeded: tr('Höchstmenge überschritten'), maxReached: tr('Höchstmenge erreicht'), minMissing: tr('Mindestmenge fehlt noch') };
  return `<ul class="notes">${s.category.notes.map((n) => `<li>${esc(feeds[n.feedId].name)}: ${text[n.code]} (${tr('{kg} TM', { kg: formatKg(n.limitDmKg) })})</li>`).join('')}</ul>`;
}

/** Vorschau auf den nächsten Schritt in der Vorschlagsbox: Name und Ziel, damit man ohne Weitertippen weiß, was kommt */
/** @param {any} e @param {any} s */
function nextPreview(e, s) {
  const i = e.steps.findIndex((x) => x.stepId === s.stepId);
  const n = e.steps[i + 1];
  if (!n) return `<p class="next-preview">${tr('Danach: Übersicht')}</p>`;
  if (n.kind !== 'load') return `<p class="next-preview">${tr('Danach: {name}', { name: `<strong>${esc(n.kind === 'instruction' ? n.text : n.label)}</strong>` })}</p>`;
  const cumulative = state.active?.setup.scaleMode === 'cumulative';
  const goal = n.fineScale ? tr('Feinwaage {kg}', { kg: formatKg(n.target.fmKg ?? 0) })
    : n.loadUntil?.fmKg !== undefined ? `${cumulative ? tr('Laden bis') : tr('Waage bis')} ${formatReading(n.loadUntil.fmKg, scaleStep())}`
      : n.loadUntil?.maxFmKg !== undefined ? `${cumulative ? tr('Laden bis höchstens') : tr('Waage bis höchstens')} ${formatReading(n.loadUntil.maxFmKg, scaleStep())}` : '';
  return `<p class="next-preview">${tr('Danach: {name}', { name: `<strong>${esc(itemLabel(n.itemId))}</strong>` })}${goal ? `<br>${goal}` : ''}</p>`;
}

/** Vorschlag als Überlagerung genau über dem Ziffernblock @param {any} s @param {any} e Auswertung der Beladung */
function overlay(s, e) {
  const dev = s.deviation !== null ? ` (${formatPercent(s.deviation, true)})` : '';
  let title = '';
  let buttons = '';
  if (s.suggestion === 'completeOrTopUp') {
    title = s.inRange ? tr('Im Zielbereich') : `${tr('Fast am Ziel')}${dev}`;
    buttons = `${nextPreview(e, s)}<button class="primary" data-action="complete-step">${tr('Schritt abschließen')}</button>
      <button class="secondary" data-action="dismiss">${tr('Nachladen')}</button>`;
  } else if (s.suggestion === 'nextOrCorrect') {
    title = `${tr('Ziel erreicht')}${dev}`;
    buttons = `${nextPreview(e, s)}<button class="primary" data-action="complete-step">${tr('Weiter')}</button>
      <button class="secondary" data-action="edit-last">${tr('Eingabe korrigieren')}</button>`;
  } else {
    title = `${tr('Mehr als {percent} über Soll', { percent: formatPercent(toleranceAbove(state.active?.session?.tolerance ?? limits().load)) })}${dev}`;
    // Mit Ausgleich fragt „Übernehmen und weiter“ wie beim Zu-wenig erst nach (Überlagerung zum Ausgleich)
    buttons = `${s.canReassign ? `<button class="primary" data-action="reassign">${tr('Letzte Schaufel zum nächsten Schritt')}</button>` : ''}
      <button class="secondary" data-action="edit-last">${tr('Eingabe korrigieren')}</button>
      <button class="secondary" data-action="complete-step">${tr('Übernehmen und weiter')}</button>`;
  }
  return `<div class="overlay ${s.suggestion}"><p>${title}</p>${buttons}</div>`;
}

/** Zeichenzahl der großen Zahl, damit lange Werte (z. B. „+1.746,5 kg“) kleiner gesetzt werden und in die Karte passen @param {string} html */
const goalChars = (html) => String(html).replace(/<[^>]*>/g, '').replace(/&[a-z]+;/g, ' ').trim().length;

/** @param {any} s */
function renderInstruction(s) {
  return {
    body: `<section class="step"><span class="step-no">${tr('Anweisung')}</span><h2 class="instruction">${esc(s.text)}</h2>
      ${s.done ? `<p class="muted">${tr('Bestätigt.')}</p>` : ''}</section>`,
    dock: s.done ? '' : `<div class="dock"><div class="dock-actions"><button class="primary huge" data-action="confirm-instruction">${tr('Erledigt')}</button></div></div>`,
  };
}

/** @param {number} sec */
const mmss = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

/** Zeitschritt: mit Ziel als Countdown mit Balken, danach „+m:ss drüber“; ohne Ziel als Stoppuhr @param {any} s */
function renderTimer(s) {
  const st = /** @type {Active} */ (state.active).session.steps[s.stepId] ?? {};
  const running = st.startedAt && !st.stoppedAt;
  const p = timerProgress(st, s.targetSeconds, now());
  const timingText = { ok: tr('Zeit eingehalten.'), tooShort: tr('Kürzer als die Mindestzeit.'), tooLong: tr('Länger als die Höchstzeit.') };
  const countdown = running && p.remainingSeconds !== undefined;
  const value = !countdown ? mmss(p.elapsedSeconds) : p.reached ? `+${mmss(p.overSeconds)}` : mmss(Math.ceil(/** @type {number} */ (p.remainingSeconds)));
  const label = !countdown ? tr('Zeit') : p.reached ? tr('Ziel erreicht') : tr('Noch');
  const sub = s.targetSeconds ? `${tr('Ziel {time} min', { time: mmss(s.targetSeconds) })}${countdown ? ` · ${tr('läuft {time}', { time: mmss(p.elapsedSeconds) })}` : ''}` : '';
  const body = `
    <section class="step${countdown && p.reached ? ' timer-reached' : ''}">
      <h2 class="feed">${esc(s.label)}</h2>
      <div class="goal"><span class="label">${label}</span><span class="goal-value">${value}</span></div>
      ${p.share !== undefined && st.startedAt ? `<div class="bar"><div class="bar-fill" style="width:${(p.share * 100).toFixed(1)}%"></div></div>` : ''}
      ${sub ? `<p class="muted small">${sub}</p>` : ''}
      ${s.done ? `<p class="muted">${timingText[s.timing] ?? ''}</p>` : ''}
    </section>`;
  // Vor dem Ziel „Fertig“ getippt: erst nachfragen
  const early = running && /** @type {Active} */ (state.active).ui.confirmTimerStop === s.stepId && !p.reached;
  const action = !st.startedAt ? `<button class="primary huge" data-action="timer-start">${tr('Start')}</button>`
    : early ? `<p class="timer-early">${tr('Erst {time} von {target} min – trotzdem fertig?', { time: mmss(p.elapsedSeconds), target: mmss(s.targetSeconds) })}</p>
        <button class="primary huge" data-action="timer-continue">${tr('Weiter mischen')}</button>
        <button class="secondary big" data-action="timer-stop-anyway">${tr('Trotzdem fertig')}</button>`
    : running ? `<button class="primary huge" data-action="timer-stop">${tr('Fertig')}</button>` : '';
  return { body, dock: action ? `<div class="dock"><div class="dock-actions">${action}</div></div>` : '' };
}

/** @param {any} e @param {any} targets */
/**
 * Beladung fertig: zuerst fragen, ob jetzt entladen wird. Nein → Übersicht der Beladung wie bisher.
 * @param {any} e @param {any} targets
 */
function renderUnloadQuestion(e, targets) {
  const sum = summarizeLoading(e, targets);
  const a = /** @type {Active} */ (state.active);
  const groups = (a.groups ?? []).filter((g) => !(/** @type {any} */ (g).reserve));
  const multi = groups.length > 1;
  return `
    <section class="card">
      <h2>${tr('Beladung abgeschlossen')}</h2>
      <p>${tr('Im Wagen: {kg}', { kg: `<strong>${formatKg(sum.total.actualFmKg + (a.carriedOver ?? []).reduce((x, c) => x + c.fmKg, 0))}</strong>` })} ${fmDevBadge(sum.total.deviationFm, sum.items)}</p>
      ${(/** @type {any} */ (targets).adjustment?.extraFmKg ?? 0) > 0.5 ? `<p>${tr('Ausgeglichen: {kg} mehr als geplant. Wohin damit?', { kg: `<strong>+${formatKg(/** @type {any} */ (targets).adjustment.extraFmKg)}</strong>` })}</p>
        <div class="segmented"><button data-action="compensation-mode" data-value="main" class="${/** @type {any} */ (a.session).adjust?.unloadMode !== 'rest' ? 'on' : ''}">${tr('an {name}', { name: esc(groups[0]?.groupName ?? a.groupName ?? tr('Hauptgruppe')) })}</button>
        <button data-action="compensation-mode" data-value="rest" class="${/** @type {any} */ (a.session).adjust?.unloadMode === 'rest' ? 'on' : ''}">${tr('als Rest im Wagen')}</button></div>` : ''}
      <p class="muted">${tr('Jetzt entladen? Danach kommt die Übersicht von Beladen und Entladen.')}</p>
      ${multi ? `<div class="field unload-order"><span class="label">${tr('Entladereihenfolge')}</span>
        <ol class="order-list">${unloadOrderRows(inUnloadOrder(groups))}</ol>
        <p class="muted small help-text">${tr('Gilt auch als Standard für {name}. Beim Entladen kann man jederzeit eine andere Gruppe antippen. Weicht eine Gruppe vom Soll ab, passt sich das Soll der folgenden Gruppen anteilig an.', { name: esc(groups[0].groupName) })}</p></div>` : ''}
      ${actionBar({ ok: tr('Entladen'), okAction: 'start-unload', cancel: tr('Nicht entladen'), cancelAction: 'decline-unload', fixed: true })}
    </section>`;
}

/** Mischindex der fertigen Beladung mit dem möglichen @param {ReturnType<typeof summarizeLoading>} sum @param {any} targets @param {Active|undefined} a */
function summaryMixIndex(sum, targets, a) {
  const reached = mixIndex(/** @type {any} */ (sum.items), targets.adjustment);
  if (!reached || !a) return reached;
  return withPossible(reached, possibleMixIndex(targetsFor(a.setup, a.groups).items, loadItemIds(ration), {
    scaleMode: a.setup.scaleMode, startReading: a.setup.startReading, scaleStepKg: scaleStep(), fineScaleLimitKg: a.session.fineScaleLimitKg }));
}

/**
 * @param {any} e @param {any} targets
 * @param {{buttons?: boolean, share?: number, title?: string}} [opts] buttons: false für die gemeinsame Übersicht nach dem Entladen
 */
function renderSummary(e, targets, opts = {}) {
  const sum = summarizeLoading(e, targets);
  const signedKg = (kg) => `${kg > 0.005 ? '+' : ''}${formatKg(kg)}`;
  const pct = (x) => (x === null ? '–' : formatPercent(x, true));
  const rows = sum.items
    .map((i) => `<tr><td>${esc(itemLabel(i.itemId))}<br><span class="muted small">${tr('Soll {kg}', { kg: i.basis === 'dm' ? tr('{kg} TM', { kg: formatKg(i.targetDmKg) }) : formatKg(i.targetFmKg) })}</span></td>
        <td class="num">${formatKg(i.actualFmKg)}</td>
        <td class="num">${i.basis === 'dm' ? tr('{kg} TM', { kg: signedKg(i.deviationDmKg) }) : signedKg(i.deviationFmKg)}<br>${devBadge(i.shownDeviation)}</td></tr>`)
    .join('');
  const t = sum.total;
  const open = e.currentStepId !== undefined;
  const act = state.active;
  // Nach dem Entladen zählt der tatsächlich entladene Anteil der Hauptgruppe, sonst der Anteil am Soll
  const share = opts.share ?? mainGroupShare(act?.groups, (act?.setup ?? state.setup).hours);
  const multi = (act?.groups?.length ?? 0) > 1;
  const shareNote = !multi ? '' : opts.share !== undefined ? ` · ${tr('{name}, wie entladen', { name: esc(act?.groups?.[0]?.groupName ?? '') })}` : ` · ${tr('{name}, wenn nach Soll entladen', { name: esc(act?.groups?.[0]?.groupName ?? '') })}`;
  return `
    <section class="card">
      <h2>${opts.title ?? tr('Übersicht')}</h2>
      ${renderTransition(/** @type {any} */ (ration).transition)}
      ${renderPastureNote(/** @type {any} */ (ration).pastureApplied)}
      <table class="summary">
        <thead><tr><th>${tr('Futtermittel')}</th><th class="num">${tr('Ist FM')}</th><th class="num">${tr('Abweichung')}</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      ${sum.items.some((i) => i.shownDeviation !== i.deviation) ? `<p class="muted small">${tr('Prozent je Futtermittel: gegen das auf die Waage gerundete Ziel. Gesamt genau gerechnet.')}</p>` : ''}
      ${opts.buttons !== false ? compensationBox(targets) : ''}
      ${act?.carriedOver?.length ? `<p class="muted small">${tr('Dazu {list}, nicht in den Zahlen oben.', { list: act.carriedOver.map((c) => tr('{kg} Rest aus dem Wagen ({name})', { kg: formatKg(c.fmKg), name: esc(c.rationName ?? tr('Mischung')) })).join(', ') })}</p>` : ''}
      ${[...(act?.trough ? [{ ...act.trough, groupName: act.groupName }] : []), ...(act?.coTroughs ?? [])].filter((/** @type {any} */ t) => t.fmKg > 0).map((/** @type {any} */ t) => `<p class="muted small">${tr('Futterreste {name}: {kg} {how}, {where}.', { name: esc(t.groupName ?? ''), kg: formatKg(t.fmKg), how: t.weighed ? tr('gewogen') : tr('geschätzt'), where: t.action === 'leave' ? tr('im Trog gelassen; das Soll ist anteilig gekürzt') : t.action === 'store' ? tr('ins Zwischenlager') : t.action === 'transfer' ? tr('an {name}', { name: esc(state.master.feedGroup[t.targetGroupId]?.name ?? tr('andere Gruppe')) }) : tr('verworfen') })}</p>`).join('')}
      <div class="hero"><span class="label">${tr('TM je Tier und Tag')}</span><strong>${formatKg(perAnimalDay(t.actualDmKg * share, state.active?.setup ?? state.setup) ?? 0)}</strong>
        <span class="muted small">${tr('Soll {kg}', { kg: formatKg(perAnimalDay(t.targetDmKg * share, state.active?.setup ?? state.setup) ?? 0) })}${shareNote}</span></div>
      <div class="totals">
        <div class="totals-row"><span class="label">${tr('Gesamt FM')}</span><span class="num">${formatKg(t.actualFmKg)}</span><strong>${fmDevBadge(t.deviationFm, sum.items)}</strong>
          <span class="sub">${tr('Soll {kg}', { kg: formatKg(t.targetFmKg) })} · ${signedKg(t.deviationFmKg)}</span></div>
        <div class="totals-row"><span class="label">${tr('Gesamt TM')}</span><span class="num">${formatKg(t.actualDmKg)}</span><strong>${devBadge(t.deviationDm)}</strong>
          <span class="sub">${tr('Soll {kg}', { kg: formatKg(t.targetDmKg) })} · ${signedKg(t.deviationDmKg)}</span></div>
      </div>
      ${open ? '' : renderMixIndex(summaryMixIndex(sum, targets, act), itemLabel)}
      ${opts.buttons !== false && open ? `<p class="message">${tr('Es sind noch Schritte offen.')}</p>` : ''}
    </section>
    ${opts.buttons === false ? '' : `<div class="action-bar">${open
      ? `<button class="primary big" data-action="view-step" data-step="__current">${tr('Zum offenen Schritt')}</button>`
      : `<button class="secondary big" data-action="start-unload">${tr('Doch entladen')}</button><button class="primary big" data-action="finish">${tr('Fütterung speichern')}</button>`}</div>`}`;
}

/** Charge, von der ein Futtermittel in dieser Beladung abgebucht wird (gewählt oder FIFO) @param {string} feedId @param {Active} a */
export function loadingBatch(feedId, a) {
  const stock = currentStock();
  return stock.batches[a.session.batchChoice?.[feedId] ?? ''] ?? fifoBatch(stock, feedId, /** @type {any} */ (ration).excludedBatchIds);
}
