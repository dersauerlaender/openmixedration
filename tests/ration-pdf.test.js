// Ration als PDF: Zeichen, Umbruch, Seiten und Inhalt. Gelesen wird mit dem eigenen PDF-Leser der App.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPdf, encodeText, textWidth, wrapText } from '../src/app/pdf-write.js';
import { pdfText, readPdfItems } from '../src/app/pdf.js';
import { rationPdf } from '../src/app/ration-pdf.js';
import { rationPageActions } from '../src/app/ration-view.js';
import { rationNutrition, rationOverview } from '../src/core/index.js';
import { feeds } from './fixtures.js';

const read = async (/** @type {Uint8Array} */ bytes) => pdfText(await readPdfItems(/** @type {any} */ (bytes.buffer))).replace(/\u00a0/g, ' ');
const ascii = (/** @type {Uint8Array} */ bytes) => new TextDecoder('latin1').decode(bytes);

test('Zeichen: Umlaute, €, Anführungszeichen; Minus wird Strich, Fremdes wird Fragezeichen', () => {
  assert.deepEqual(encodeText('ä€„−\u202f漢'), [0xe4, 0x80, 0x84, 0x96, 0xa0, 63]);
  assert.deepEqual(encodeText('a\nb'), [97, 32, 98]);
});

test('Umbruch: jede Zeile passt, nichts geht verloren, geschützte Leerzeichen halten zusammen', () => {
  const text = 'Rapsextraktionsschrotmischungsfuttermittelbezeichnung mit 4\u00a0kg am Tag';
  const lines = wrapText(text, 80, 10);
  assert.ok(lines.length > 2 && lines.every((l) => textWidth(l, 10) <= 80));
  assert.equal(lines.join('').replace(/ /g, ''), text.replace(/ /g, ''));
  assert.ok(lines.some((l) => l.includes('4\u00a0kg')));
});

test('Aufbau: Verweise zeigen auf die Objekte, lange Tabellen gehen mit Kopf auf der nächsten Seite weiter', async () => {
  const doc = createPdf({ title: 'Prüfung', footer: 'Fuß' });
  doc.table([{ width: 1 }, { width: 1, right: true }], ['Kopfzeile', 'Wert'], Array.from({ length: 90 }, (_, i) => ({ cells: [`Zeile ${i}`, String(i)] })));
  const bytes = doc.bytes(), raw = ascii(bytes);
  const offsets = [...raw.matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
  offsets.forEach((at, i) => assert.ok(raw.startsWith(`${i + 1} 0 obj`, at), `Objekt ${i + 1}`));
  assert.ok(raw.startsWith('xref', Number(raw.match(/startxref\n(\d+)/)?.[1])));
  for (const m of raw.matchAll(/\/Length (\d+) >>\nstream\n/g)) assert.ok(raw.startsWith('\nendstream', m.index + m[0].length + Number(m[1])));
  const text = await read(bytes);
  const pages = Number(raw.match(/\/Count (\d+)/)?.[1]);
  assert.ok(pages > 1);
  assert.equal(text.match(/Kopfzeile/g)?.length, pages);
  assert.match(text, /Zeile 89/);
  assert.match(text, new RegExp(`Seite ${pages} von ${pages}`));
});

const cow = { bodyMassKg: 650, fatPercent: 4.4, proteinPercent: 3.6, assumed: true };
const values = { ash: 90, cp: 160, fat: 35, andfom: 420, starch: 60, sugar: 50, omd: 75, me: 10.8, sidP: 85, rmd: 1, passageRate: 2.6 };
const item = (/** @type {string} */ id, /** @type {string} */ feedId, /** @type {number} */ value) => ({ kind: 'feed', id, feedId, amount: { value, basis: 'dm', per: 'animal' } });
const ration = { id: 'r', groupId: 'g', name: 'Winter (Test)', validFrom: '2026-11-01', refusalAllowance: 0.06, items: [item('a', 'gras2', 14), item('b', 'af', 6)], sequence: { free: false, timing: false, steps: [] } };
const data = (/** @type {any} */ extra = {}) => {
  const overview = /** @type {any} */ (rationOverview(ration, feeds, { gras2: 150, af: 400 }));
  return { rationName: ration.name, groupName: 'Kühe', animalCount: 60, validFrom: ration.validFrom, statusText: 'gilt heute', changed: false, demo: false, createdOn: '2026-12-27', appVersion: '1.2.3', refusalAllowance: 0.06,
    overview, nameOf: (/** @type {any} */ x) => feeds[x.feedId].name, pastureDmKg: 0,
    nutrition: rationNutrition([{ key: 'g', name: 'Gras', dmKg: 20, nutrients: /** @type {any} */ ({ values }) }], { cow, lactating: true }),
    info: { cow, lactating: true, groupId: 'g', groupName: 'Kühe', bodyMassKnown: true, recent: { kg: 31.4, days: 7 } }, ...extra };
};

test('Inhalt: Mengen, Milch und Nährstoffe; Kosten nur auf Wunsch', async () => {
  const text = await read(rationPdf(data()));
  for (const x of [/Winter \(Test\)/, /Kühe · 60 Tiere · gültig ab 01\.11\./, /Mischung/, /14,00/, /Milch geschätzt/, /31,4 kg/, /Energie \(ME\)/, /mit Annahmen/, /6 % Zuschlag/]) assert.match(text, x);
  assert.doesNotMatch(text, /€|IOFC|Kosten|Milchpreis|NaN|undefined|Entwurf|Demo/);
  const priced = await read(rationPdf(data({ costs: { eur: 4.5, iofcEur: 9.25, milkCt: 48.5, provisional: true } })));
  for (const x of [/4,50 €/, /IOFC/, /9,25 €/, /48,50 ct je kg \(vorläufig/]) assert.match(priced, x);
});

test('Entwurf und Demo stehen im PDF, ohne Nährstoffe gibt es keine Schätzung, Trockensteher ohne Milch', async () => {
  const text = await read(rationPdf(data({ changed: true, demo: true, nutrition: rationNutrition([{ key: 'g', name: 'Gras', dmKg: 20 }], { cow, lactating: true }) })));
  for (const x of [/Entwurf mit Änderungen/, /Demo-Daten/, /Nicht berechenbar/, /Ohne Werte für Energie oder Eiweiß: Gras/]) assert.match(text, x);
  const dry = await read(rationPdf(data({ nutrition: rationNutrition([{ key: 'g', name: 'Gras', dmKg: 12, nutrients: /** @type {any} */ ({ values }) }], { cow, lactating: false }), info: { cow, lactating: false, dryPhase: 'single', groupId: 'g', groupName: 'T', bodyMassKnown: true } })));
  assert.doesNotMatch(dry, /Milch geschätzt|Milch aus dem Futter|NaN/);
  assert.match(dry, /Richtwert/);
});

test('Knöpfe: nicht bei „Ballen frei“', () => {
  assert.match(rationPageActions({}), /data-action="ration-pdf"[\s\S]*data-value="costs"/);
  assert.doesNotMatch(rationPageActions({ mode: 'bales' }), /ration-pdf/);
});
