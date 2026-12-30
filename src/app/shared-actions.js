// Geteilte Dateien (Teilen-Menü am Handy) und PDF-Berichte: Art am Inhalt erkennen, passende Aktion vorschlagen, Berichte einem Futtermittel zuordnen.
// Alles bleibt auf diesem Gerät; gespeichert wird erst, was der Nutzer danach bestätigt.

import { tr } from './i18n.js';
import { activeEntities, backupSummary, feedsForSample, matchComponent, PASTURE_FEED, pdfKind, textKind } from '../core/index.js';
import { openRobotText } from './milk-actions.js';
import { feedOf, feedTableReady, loadFeedTable } from './nutrient-actions.js';
import { pdfRows, pdfText, readPdfItems } from './pdf.js';
import { goBack, openView, replaceView, state, todayLocal, update } from './runtime.js';
import { loadBackup } from './sync-actions.js';

const INBOX = 'omr-share-inbox';

/** @typedef {import('../core/filekind.js').FileKind} FileKind */
/** @typedef {NonNullable<ReturnType<typeof pdfKind>>} Report */
/** @typedef {{file:File, name:string, kind?:FileKind, detail?:string, problem?:string, report?:Report, text?:string, done?:boolean}} SharedItem */

/** UTF-8, sonst Windows-Zeichensatz wie bei Excel @param {ArrayBuffer} bytes */
const decode = (bytes) => { try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); } };

/** Laborbericht oder Lieferschein aus einem PDF; Fehler nennt den Grund @param {ArrayBuffer} buffer @returns {Promise<Report>} */
async function readReport(buffer) {
  const items = await readPdfItems(buffer);
  if (!items.length) throw new Error(tr('In dem PDF steckt kein Text, vermutlich ist es gescannt oder ein Foto. Die Werte bitte abtippen oder den Text mit Google Lens kopieren.'));
  const report = pdfKind(pdfRows(items), pdfText(items));
  if (!report) throw new Error(tr('Im PDF wurden weder Laborwerte (Spalte „pro kg TS“) noch Angaben eines Lieferscheins gefunden.'));
  return report;
}

/** @param {File} file @returns {Promise<SharedItem>} */
async function inspect(file) {
  const item = /** @type {SharedItem} */ ({ file, name: file.name });
  try {
    const buffer = await file.arrayBuffer();
    const head = String.fromCharCode(...new Uint8Array(buffer.slice(0, 5)));
    if (head.startsWith('%PDF')) {
      item.report = await readReport(buffer);
      item.kind = item.report.kind;
    } else if (head.startsWith('PK')) item.kind = 'feedtable';
    else {
      item.text = decode(buffer);
      item.kind = textKind(item.text);
      if (item.kind === 'backup') {
        const b = backupSummary(item.text);
        const from = b.deviceId ? state.master.device[b.deviceId]?.name : undefined;
        item.detail = [from ? tr('von {value}', { value: from }) : '', b.createdAt ? tr('vom {date}', { date: new Date(b.createdAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Berlin' }) }) : '', tr('{value} Einträge', { value: b.events })].filter(Boolean).join(', ');
      }
      if (!item.kind) item.problem = tr('Der Inhalt wurde nicht erkannt.');
    }
  } catch (err) { item.problem = err instanceof Error ? err.message : String(err); }
  return item;
}

/** Dateien aus dem Teilen-Menü, die der Service Worker im Posteingang abgelegt hat. Während einer Fütterung bleiben sie liegen. */
export async function processShareInbox() {
  if (!('caches' in window)) return;
  const shared = new URLSearchParams(location.search).has('share');
  if (shared) history.replaceState(null, '', location.pathname);
  if (!shared && !(await caches.has(INBOX))) return;
  const inbox = await caches.open(INBOX);
  const keys = await inbox.keys();
  if (!keys.length) return;
  if (state.active) return update(() => { state.message = tr('Geteilte Datei liegt bereit. Sie wird nach der Fütterung beim nächsten Öffnen der App angezeigt.'); });
  const files = [];
  for (const req of keys) {
    const res = await inbox.match(req);
    if (res) files.push(new File([await res.blob()], decodeURIComponent(res.headers.get('X-Filename') ?? tr('Geteilte Datei'))));
    await inbox.delete(req);
  }
  const items = [];
  for (const f of files) items.push(await inspect(f));
  if (items.length) update(() => openView({ kind: 'shared', items }));
}

/** Eine geteilte Datei verwenden @param {number} index @param {FileKind} kind vorgeschlagen oder selbst gewählt */
export async function useShared(index, kind) {
  const v = /** @type {any} */ (state.view);
  const item = /** @type {SharedItem|undefined} */ (v?.kind === 'shared' ? v.items[index] : undefined);
  if (!item || v.busy) return;
  v.busy = true;
  try {
    const single = v.items.length === 1;
    item.done = true;
    if (kind === 'backup' || kind === 'feedtable') {
      await (kind === 'backup' ? loadBackup(item.file) : loadFeedTable(item.file));
      if (single && state.view === v) goBack();
      return;
    }
    if (kind === 'robot') return openRobotText(item.name, item.text ?? decode(await item.file.arrayBuffer()), single);
    if (!item.report) {
      const report = item.text === undefined ? undefined : pdfKind([], item.text);
      if (!report) { item.done = false; return update(() => { state.message = item.problem ?? tr('In der Datei wurden keine Nährstoffe gefunden.'); window.scrollTo(0, 0); }); }
      item.report = report;
    }
    openReport(item.report, item.name, single);
  } finally { v.busy = false; }
}

/** Ein PDF aus der App heraus wählen; im Formular füllt es die Felder, sonst folgt die Wahl des Futtermittels @param {File} file */
export async function loadReportFile(file) {
  try {
    const report = await readReport(await file.arrayBuffer());
    if (state.view?.kind === 'nutrient-own') return fillDraft(report);
    openReport(report, file.name, false);
  } catch (err) {
    update(() => { state.message = tr('PDF nicht eingelesen: {value}', { value: err instanceof Error ? err.message : err }); window.scrollTo(0, 0); });
  }
}

/** @param {Report} report @param {string} name @param {boolean} replace */
const openReport = (report, name, replace) => update(() => (replace ? replaceView : openView)({ kind: 'report-feed', report, name }));

/** Futtermittel zur Auswahl, passende zuerst: beim Laborbericht nach der Probenart, beim Lieferschein zugekauftes trockenes Futter @param {Report} report */
export function reportFeeds(report) {
  const feeds = activeEntities(state.master.feed);
  if (report.kind === 'lab') return feedsForSample([...feeds, PASTURE_FEED], report.lab.sample);
  const bought = (/** @type {any} */ f) => !f.homeGrown && f.dmFraction >= 0.8;
  return { likely: feeds.filter(bought), other: feeds.filter((f) => !bought(f)) };
}

/** Entwurf für „Eigene Werte“ aus einem Bericht @param {Report} report @param {any} feed */
async function draftOf(report, feed) {
  const date = (report.kind === 'lab' ? report.lab : report.label).date;
  const base = { date: date && date <= todayLocal() ? date : todayLocal(), text: '', note: '' };
  if (report.kind === 'lab') {
    const { values, dmPercent, sample, number } = report.lab;
    return { ...base, source: 'lab', dmPercent, values: { ...values }, components: [], note: [sample, number && tr('Bericht {value}', { value: number })].filter(Boolean).join(', ') };
  }
  const entries = (await feedTableReady())?.entries ?? [];
  return { ...base, source: 'label', dmPercent: Math.round(feed.dmFraction * 1000) / 10, values: { ...report.label.values }, additives: { ...report.label.additives }, maxPercent: report.label.maxPercent, maxFmKg: report.label.maxFmKg, components: report.label.components.map((c) => ({ ...c, entry: matchComponent(c.name, entries) })) };
}

/** @param {Report} report */
function readMessage(report) {
  const n = Object.keys(report.kind === 'lab' ? report.lab.values : { ...report.label.values, ...report.label.additives }).length;
  return `${tr('Ausgelesen: {count} Werte', { count: n })}${report.kind === 'label' && report.label.components.length ? ` ${tr('und {count} Bestandteile', { count: report.label.components.length })}` : ''}. ${tr('Bitte prüfen und speichern.')}${report.kind === 'lab' && report.lab.oldMe ? ` ${tr('Die Energie (ME) steht dort nur nach dem alten System und wurde nicht übernommen.')}` : ''}`;
}

/** @param {Report} report */
async function fillDraft(report) {
  const v = /** @type {any} */ (state.view);
  const draft = await draftOf(report, feedOf(v.id));
  update(() => { Object.assign(v.draft, draft, { note: v.draft.note || draft.note }); v.problems = []; state.message = readMessage(report); window.scrollTo(0, 0); });
}

/** Bericht gehört zu diesem Futtermittel: Formular ausgefüllt öffnen @param {string} feedId */
export async function assignReport(feedId) {
  const v = /** @type {any} */ (state.view);
  const feed = feedOf(feedId);
  if (v?.kind !== 'report-feed' || !feed) return;
  const draft = await draftOf(v.report, feed);
  update(() => {
    replaceView({ kind: 'nutrient-own', id: feedId, draft: { source: 'lab', date: '', batchId: '', values: {}, components: [], additives: {}, maxPercent: undefined, maxFmKg: undefined, text: '', note: '' }, problems: [] });
    // Erst nach dem Öffnen füllen: So zählen die ausgelesenen Werte als ungespeicherte Eingabe
    Object.assign(/** @type {any} */ (state.view).draft, draft);
    state.message = readMessage(v.report);
  });
}
