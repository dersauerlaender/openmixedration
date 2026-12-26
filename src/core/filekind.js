// Was steckt in einer Datei? Für geteilte Dateien: Die App erkennt die Art am Inhalt, nicht am Namen, und schlägt vor, was damit geschehen soll.

import { BACKUP_FORMAT, parseBackup } from './backup.js';
import { parseLabelText } from './feedmix.js';
import { parseFeedTable } from './feedtable.js';
import { parseLabReport } from './labreport.js';
import { parseMilkContents, parseRobotTable } from './robotimport.js';

/** @typedef {'backup'|'robot'|'feedtable'|'lab'|'label'} FileKind */

/** So viele Werte muss ein Bericht oder Lieferschein mindestens haben, damit er als erkannt gilt */
const MIN_VALUES = 3;

/**
 * Text einer Datei einordnen; undefined, wenn nichts passt.
 * @param {string} text @returns {FileKind|undefined}
 */
export function textKind(text) {
  const t = text.replace(/^\ufeff/, '').trimStart();
  if (t.startsWith('{') || t.startsWith('[')) {
    try { if (JSON.parse(t)?.format === BACKUP_FORMAT) return 'backup'; } catch { return undefined; }
    try { return parseFeedTable(t).entries.length ? 'feedtable' : undefined; } catch { return undefined; }
  }
  if (parseRobotTable(text).days.length || parseMilkContents(text).days.length) return 'robot';
  return isLabel(parseLabelText(text)) ? 'label' : undefined;
}

/** @param {ReturnType<typeof parseLabelText>} l */
const isLabel = (l) => Object.keys(l.values).length >= MIN_VALUES || (l.components.length >= MIN_VALUES && l.components.reduce((s, c) => s + c.percent, 0) >= 80);

/**
 * PDF einordnen: Laborbericht (Tabelle mit Spalte je kg TS) vor Lieferschein.
 * @param {import('./labreport.js').Cell[][]} rows @param {string} text Fließtext
 * @returns {{kind:'lab', lab:ReturnType<typeof parseLabReport>}|{kind:'label', label:ReturnType<typeof parseLabelText>}|undefined}
 */
export function pdfKind(rows, text) {
  const lab = parseLabReport(rows);
  if (Object.keys(lab.values).length >= MIN_VALUES) return { kind: 'lab', lab };
  const label = parseLabelText(text);
  return isLabel(label) ? { kind: 'label', label } : undefined;
}

/** Kurze Angaben zu einer Sicherung, ohne sie einzulesen @param {string} text @returns {{events:number, createdAt?:string, deviceId?:string}} */
export function backupSummary(text) {
  const b = parseBackup(text);
  return { events: b.events.length, createdAt: b.createdAt, deviceId: b.deviceId };
}

/**
 * Futtermittel nach Ähnlichkeit mit der Bezeichnung im Bericht ordnen („Grassilage 2. Schnitt“ → „Grassilage 1.+2. Schnitt 26“). Ohne Bezeichnung oder Treffer bleibt die
 * Reihenfolge; `likely` sind die mit mindestens einem gemeinsamen Wort.
 * @template {{name:string}} F @param {F[]} feeds @param {string} [sample] @returns {{likely:F[], other:F[]}}
 */
export function feedsForSample(feeds, sample = '') {
  const words = (/** @type {string} */ s) => new Set(s.toLocaleLowerCase('de').split(/[^a-zäöüß0-9]+/).filter(Boolean));
  const want = words(sample);
  const long = (/** @type {string} */ w) => /^[a-zäöüß]{4}/.test(w) && w !== 'schnitt';
  // „Gras“ passt auch zu „Grassilage“
  const same = (/** @type {string} */ a) => want.has(a) || (long(a) && [...want].some((b) => long(b) && (b.startsWith(a) || a.startsWith(b))));
  const scored = feeds.map((f, i) => { const have = [...words(f.name)].filter(same); return { f, i, hit: have.some(long), n: have.length }; });
  scored.sort((a, b) => b.n - a.n || a.i - b.i);
  return { likely: scored.filter((x) => x.hit).map((x) => x.f), other: scored.filter((x) => !x.hit).sort((a, b) => a.i - b.i).map((x) => x.f) };
}
