// Milch speichern: Eintrag für einen Zeitraum, Roboter-Tabelle einlesen, Storno. Verteilung und Prüfung rechnet der Kern.

import { tr } from './i18n.js';
import { EVENT_TYPES, makeEvent, parseMilkContents, parseRobotTable, planMilkContents, planRobotFeed, planRobotImport, robotCowChange, ROBOT_TEMPLATE, suggestRobotFeeds, validateMilk, validateMilkContents, validateMilkPrice } from '../core/index.js';
import { voidReasonDialog } from './dialog.js';
import { uuidv7 } from './ids.js';
import { now, occurredOn, openView, recordEvent, reloadEvents, replaceView, state, todayLocal, trackDraft, update, goBack } from './runtime.js';
import * as store from './store.js';
import { stationFeedIds } from './dm-actions.js';
import { localKey } from './settings.js';

/** Gestern als Standard: die Milchwagen-Abrechnung kommt für den Vortag @returns {string} */
const yesterday = () => new Date(Date.parse(`${todayLocal()}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** Vormonat als Standard: der Milchpreis kommt erst nach Monatsende @returns {string} */
const lastMonth = () => new Date(Date.parse(`${todayLocal().slice(0, 7)}-01T12:00:00Z`) - 86_400_000).toISOString().slice(0, 7);

export function openMilk() {
  const d = yesterday();
  update(() => openView({ kind: 'milk', draft: { from: d, to: d, groupId: '', mode: 'total', source: 'tanker', priceMonth: lastMonth() }, problems: [] }));
}

export async function saveMilk() {
  const v = state.view;
  if (v?.kind !== 'milk') return;
  const d = v.draft;
  const number = (/** @type {any} */ x) => (Number.isFinite(x) ? x : undefined);
  const amount = number(d.amount), fatPercent = number(d.fatPercent), proteinPercent = number(d.proteinPercent);
  const base = { from: d.from, to: d.to, groupId: d.groupId || undefined, source: d.source ?? 'tanker' };
  const context = { groups: state.master.feedGroup, today: todayLocal() };
  // Menge und Inhaltsstoffe sind getrennte Einträge: Die Werte der Molkerei kommen oft erst später
  const hasContents = fatPercent !== undefined || proteinPercent !== undefined;
  const milk = amount !== undefined || !hasContents ? { ...base, ...((d.mode ?? 'total') === 'total' ? { totalKg: amount } : { perCowKg: amount }) } : null;
  const contents = hasContents ? { ...base, fatPercent, proteinPercent } : null;
  const problems = [...new Set([...(milk ? validateMilk(milk, context) : []), ...(contents ? validateMilkContents(contents, context) : [])])];
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  if (milk) await recordEvent(EVENT_TYPES.milkRecorded, milk, occurredOn(milk.to));
  if (contents) await recordEvent(EVENT_TYPES.milkAnalysed, contents, occurredOn(contents.to));
  state.message = !milk ? tr('Fett und Eiweiß eingetragen.') : contents ? tr('Milch, Fett und Eiweiß eingetragen.') : tr('Milch eingetragen.');
  goBack();
}

export async function saveMilkPrice() {
  const v = state.view;
  if (v?.kind !== 'milk') return;
  const price = { month: v.draft.priceMonth, ctPerKg: Number.isFinite(v.draft.priceCt) ? v.draft.priceCt : undefined };
  const problems = validateMilkPrice(price, { today: todayLocal() });
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  await recordEvent(EVENT_TYPES.milkPriceSet, price);
  update(() => { v.problems = []; v.draft.priceCt = undefined; if (![v.draft.amount, v.draft.fatPercent, v.draft.proteinPercent].some(Number.isFinite)) trackDraft(v); state.message = tr('Milchpreis eingetragen.'); });
}

/** Datei lesen (UTF-8, sonst Windows-Zeichensatz wie bei Excel) und die Vorschau öffnen @param {File} file */
export async function loadRobotFile(file) {
  if (state.view?.kind !== 'milk') return;
  try {
    const bytes = await file.arrayBuffer();
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { text = new TextDecoder('windows-1252').decode(bytes); }
    openRobotText(file.name, text);
  } catch (err) {
    update(() => { state.message = tr('Datei konnte nicht gelesen werden: {error}', { error: err instanceof Error ? err.message : String(err) }); });
  }
}

/** Vorschau öffnen @param {string} fileName @param {string} text @param {boolean} [replace] an die Stelle der jetzigen Ansicht (geteilte Datei) */
export function openRobotText(fileName, text, replace = false) {
  const table = parseRobotTable(text), contents = parseMilkContents(text);
  // Datei nur mit Fett und Eiweiß (z. B. Herdenübersicht): fehlende Milchspalten sind dann kein Fehler
  if (contents.days.length && table.problems.length) table.problems = [];
  update(() => (replace ? replaceView : openView)({ kind: 'robot-import', fileName, table, contents, feedOfColumn: suggestRobotFeeds(table.feedColumns, state.events, stationFeedIds()) }));
}

export function downloadRobotTemplate() {
  const url = URL.createObjectURL(new Blob([`\ufeff${ROBOT_TEMPLATE}`], { type: 'text/csv' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: 'openmixedration-vorlage-roboter.csv' });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// „Passt so“ zur Kuhzahl gilt je Gerät, bis sich die Zahl laut Roboter wieder ändert
const COWS_KEY = localKey('robotCows');

/** Hinweis zur geänderten Kuhzahl laut Roboter oder null */
export function cowChange() {
  let confirmed = null;
  try { confirmed = JSON.parse(localStorage.getItem(COWS_KEY) ?? 'null'); } catch { /* ohne Speicher erscheint der Hinweis wieder */ }
  return robotCowChange(state.events, state.master.feedGroup, confirmed);
}

export function confirmCows() {
  const c = cowChange();
  update(() => { try { if (c) localStorage.setItem(COWS_KEY, JSON.stringify({ date: c.date, cows: c.cows })); } catch { /* egal */ } });
}

let importing = false;

export async function saveRobotImport() {
  const v = state.view;
  if (v?.kind !== 'robot-import' || importing) return;
  importing = true;
  try {
    const today = todayLocal();
    const plan = planRobotImport(v.table.days, state.events, { today });
    const feed = planRobotFeed(v.table.days, state.events, { today, feedOfColumn: v.feedOfColumn, replaceManual: v.replaceManual });
    const contents = planMilkContents(v.contents.days, state.events, { today, perCow: v.contents.perCow });
    const add = (/** @type {string} */ type, /** @type {any} */ payload, /** @type {string} */ occurredAt) => store.addEvent(makeEvent({ id: uuidv7(), type, deviceId: state.deviceId, occurredAt, recordedAt: now(), payload }));
    // Erst der neue Wert, dann das Storno: bricht es dazwischen ab, gilt schon der neue, erneutes Einlesen räumt auf
    for (const x of [...plan.create, ...plan.replace]) await add(EVENT_TYPES.milkRecorded, x.payload, occurredOn(x.date));
    for (const x of [...feed.create, ...feed.replace]) await add(EVENT_TYPES.supplementConsumed, x.payload, now());
    for (const x of [...contents.create, ...contents.replace]) await add(EVENT_TYPES.milkAnalysed, x.payload, occurredOn(x.date));
    // Ein Handeintrag über mehrere Tage steht bei jedem Tag, storniert wird er einmal
    for (const eventId of new Set([...plan.replace, ...feed.replace, ...contents.replace].flatMap((x) => x.eventIds))) await add(EVENT_TYPES.entryVoided, { eventId, reason: 'Roboter-Tabelle eingelesen' }, now());
    await reloadEvents();
    const count = (/** @type {{create:any[], replace:any[]}} */ p) => { const n = new Set([...p.create, ...p.replace].map((x) => x.date)).size; return n === 0 ? '' : n === 1 ? tr('1 Tag') : tr('{count} Tage', { count: n }); };
    state.message = tr('Aus der Roboter-Tabelle eingelesen: {list}.', { list: [count(plan) && tr('Milch für {days}', { days: count(plan) }), count(feed) && tr('Kraftfutter für {days}', { days: count(feed) }), count(contents) && tr('Fett und Eiweiß für {days}', { days: count(contents) })].filter(Boolean).join(', ') });
    goBack();
  } catch (err) {
    await reloadEvents();
    update(() => { state.message = tr('Einlesen abgebrochen, bitte wiederholen: {error}', { error: err instanceof Error ? err.message : String(err) }); });
  } finally {
    importing = false;
  }
}

/** @param {string} id */
export async function voidMilk(id) {
  const reason = await voidReasonDialog(tr('Milch-Eintrag stornieren?'));
  if (reason === null) return;
  await recordEvent(EVENT_TYPES.entryVoided, { eventId: id, reason: reason.trim() || undefined });
  update(() => { state.message = tr('Eintrag storniert.'); });
}
