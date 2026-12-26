// Geteilte Dateien: PDF-Text ohne Zusatzbibliothek, Laborbericht deuten, Dateiart erkennen (alle Werte erfunden)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBackup, feedsForSample, parseLabReport, pdfKind, ROBOT_TEMPLATE, textKind } from '../src/core/index.js';
import { pdfRows, pdfText, readPdfItems } from '../src/app/pdf.js';
import { renderReportFeed, renderShared } from '../src/app/shared-view.js';
import { buildPdf, LAB_ROWS, table } from './pdf-build.js';

const VALUES = { ash: 40, cp: 80, starch: 320, andfom: 391, me: 11.2, rmd: -6.5, sidP: 77.5 };

test('PDF: gepackt, ungepackt, falsche Fenstergröße und Zeichen als Nummern ergeben denselben Text', async () => {
  const pages = [table(LAB_ROWS.slice(0, 9)), table(LAB_ROWS.slice(9))];
  const texts = [];
  for (const o of [{ pack: false }, {}, { window: 0 }, { cid: true }]) texts.push(JSON.stringify(pdfRows(await readPdfItems(buildPdf(pages, o))).map((r) => r.map((c) => c.text))));
  assert.ok(texts[0].includes('"Stärke","g","104","320"'));
  for (const t of texts) assert.equal(t, texts[0]);
  // Kopf nennt 512 Byte Fenster, gepackt wurde mit 32 kB: das übliche Entpacken bräche ab
  const long = table(Array.from({ length: 400 }, (_, i) => [`Zeile ${i % 97} mit einigem Text`, String(i)]), 7000);
  assert.equal((await readPdfItems(buildPdf([long], { window: 1 }))).length, 800);
});

test('PDF: Klammern, Zeilenfolge und Spalten; kein PDF und geschützte PDF melden sich', async () => {
  const items = await readPdfItems(buildPdf([[{ x: 40, y: 700, text: '17,5 % Rohprotein (XP), 3,4 %' }, { x: 40, y: 688, text: 'Rohfett' }, { x: 300, y: 700, text: 'Zusammensetzung:' }]]));
  assert.equal(pdfText(items), '17,5 % Rohprotein (XP), 3,4 %\nRohfett\nZusammensetzung:');
  assert.equal(pdfRows(items)[0].length, 2);
  await assert.rejects(readPdfItems(new TextEncoder().encode('hallo').buffer), /kein PDF/);
  const locked = Buffer.concat([Buffer.from(buildPdf([[{ x: 1, y: 1, text: 'x' }]])), Buffer.from('\ntrailer << /Encrypt 9 0 R >>')]);
  await assert.rejects(readPdfItems(new Uint8Array(locked).buffer), /geschützt/);
});

test('Laborbericht: Spalte je kg TS, TS-Gehalt aus der Originalsubstanz, ME nur nach GfE 2023', async () => {
  const lab = parseLabReport(pdfRows(await readPdfItems(buildPdf([table(LAB_ROWS)]))));
  assert.deepEqual(lab.values, VALUES);
  assert.equal(lab.dmPercent, 32.5);
  assert.deepEqual([lab.date, lab.sample, lab.number, lab.oldMe], ['2026-09-03', 'Maissilage Test', '4711-1', false]);
  const old = parseLabReport(pdfRows(await readPdfItems(buildPdf([table(LAB_ROWS.filter((r) => !/GfE_2023/.test(r[0])))]))));
  assert.equal(old.values.me, undefined);
  assert.equal(old.oldMe, true);
});

test('Laborbericht mit einer Spalte „in der TS“ und TS in %', () => {
  const cell = (/** @type {number} */ x, /** @type {string} */ text) => ({ x, x2: x + text.length * 5, text });
  const lab = parseLabReport([[cell(40, 'Parameter'), cell(200, 'Einheit'), cell(300, 'in der TS')], [cell(40, 'Trockenmasse'), cell(200, '%'), cell(310, '41,5')], [cell(40, 'Rohprotein'), cell(200, '%'), cell(310, '16,2')], [cell(40, 'Rohfaser'), cell(200, 'g/kg'), cell(310, '240')]]);
  assert.equal(lab.dmPercent, 41.5);
  assert.deepEqual(lab.values, { cp: 162, crudeFibre: 240 });
});

test('Dateiart am Inhalt', async () => {
  assert.equal(textKind(JSON.stringify(createBackup({ events: [], deviceId: 'd', createdAt: '2026-01-01T00:00:00.000Z' }))), 'backup');
  assert.equal(textKind(`${ROBOT_TEMPLATE}10.12.2026;1000;50;40;180;4,3;3,5\n`), 'robot');
  assert.equal(textKind('Gruppenname;Datum;Milchproduktion;Fett;Eiweiß\nA;2026-12-10;100;4;3,4\n'), 'robot');
  assert.equal(textKind('Analytische Bestandteile: 18 % Rohprotein, 3 % Rohfett, 7 % Rohfaser'), 'label');
  assert.equal(textKind('Zusammensetzung: 50 % Mais, 30 % Gerste, 20 % Weizen'), 'label');
  for (const t of ['', 'Hallo, 50 % Rabatt', '{"a":1}', '{kaputt']) assert.equal(textKind(t), undefined, t);
  const rows = pdfRows(await readPdfItems(buildPdf([table(LAB_ROWS)])));
  assert.equal(pdfKind(rows, '')?.kind, 'lab');
  assert.equal(pdfKind([], '18 % Rohprotein, 3 % Rohfett, 7 % Rohfaser')?.kind, 'label');
  assert.equal(pdfKind([], 'Rechnung'), undefined);
});

test('Futtermittel zum Bericht: gemeinsame Wörter zuerst, „Schnitt“ allein reicht nicht', () => {
  const feeds = ['Heu 2. Schnitt', 'Grassilage 1. Schnitt', 'Grassilage 2. Schnitt', 'Mais'].map((name) => ({ name }));
  const r = feedsForSample(feeds, 'Grassilage 2. Schnitt');
  assert.deepEqual(r.likely.map((f) => f.name), ['Grassilage 2. Schnitt', 'Grassilage 1. Schnitt']);
  assert.deepEqual(r.other.map((f) => f.name), ['Heu 2. Schnitt', 'Mais']);
  assert.equal(feedsForSample(feeds).likely.length, 0);
  assert.deepEqual(feedsForSample([{ name: 'Heu' }, { name: 'Gras 1. Schnitt' }, { name: 'Gras 2. Schnitt' }], 'Grassilage 2. Schnitt').likely.map((f) => f.name), ['Gras 2. Schnitt', 'Gras 1. Schnitt']);
});

test('Ansichten: Vorschlag, Auswahl bei unbekannter Datei, Namen maskiert', () => {
  const file = /** @type {any} */ (null);
  const known = renderShared({ items: [{ file, name: '<b>a', kind: 'robot' }] });
  assert.match(known, /primary big[^>]*data-kind="robot"/);
  assert.match(known, /Etwas anderes damit machen/);
  assert.doesNotMatch(known, /<b>a/);
  const unknown = renderShared({ items: [{ file, name: 'x', problem: 'Nicht erkannt' }] });
  for (const k of ['robot', 'lab', 'backup', 'feedtable']) assert.match(unknown, new RegExp(`data-kind="${k}"`));
  const html = renderReportFeed({ name: 'b.pdf', report: { kind: 'lab', lab: { values: VALUES, dmPercent: 32.5, sample: 'Mais <i>', date: '2026-09-03', oldMe: false } } }, { likely: [{ id: 'm', name: 'Mais' }], other: [] });
  assert.match(html, /TS 32,5/);
  assert.doesNotMatch(html, /<i>/);
});
