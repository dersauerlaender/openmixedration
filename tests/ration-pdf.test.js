// Ration als PDF: Zeichen, Umbruch, Seiten und Inhalt. Gelesen wird mit dem eigenen PDF-Leser der App.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPdf, encodeText, textWidth, wrapText } from '../src/app/pdf-write.js';
import { pdfText, readPdfItems } from '../src/app/pdf.js';
import { rationPdf, sourceText } from '../src/app/ration-pdf.js';
import { rationTopbarActions } from '../src/app/ration-view.js';
import { effectiveNutrients, rationNutrition, rationOverview } from '../src/core/index.js';
import { feeds } from './fixtures.js';

const read = async (/** @type {Uint8Array} */ bytes) => pdfText(await readPdfItems(/** @type {any} */ (bytes.buffer))).replace(/\u00a0/g, ' ');
const ascii = (/** @type {Uint8Array} */ bytes) => new TextDecoder('latin1').decode(bytes);

test('Zeichen: Umlaute, €, Anführungszeichen; Minus wird Strich, Fremdes wird Fragezeichen', () => {
  assert.deepEqual(encodeText('ä€„−\u202f漢'), [0xe4, 0x80, 0x84, 0x96, 0xa0, 63]);
  assert.deepEqual(encodeText('a\nb'), [97, 32, 98]);
});

test('Lesen: Zeichen 128 bis 159 hängen nicht an der Laufzeit', async () => {
  const text = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ äß';
  const doc = createPdf({ title: 'T', footer: 'F' });
  doc.text(text);
  // Wie Node 22.16: „windows-1252“ liefert dort Steuerzeichen statt € und Anführungszeichen
  const Native = globalThis.TextDecoder;
  globalThis.TextDecoder = /** @type {any} */ (class extends Native { decode(/** @type {any} */ x) { return this.encoding === 'windows-1252' ? String.fromCharCode(...x) : super.decode(x); } });
  try { assert.ok((await read(doc.bytes())).includes(text)); } finally { globalThis.TextDecoder = Native; }
});

test('Umbruch: jede Zeile passt, nichts geht verloren, geschützte Leerzeichen halten zusammen', () => {
  const text = 'Rapsextraktionsschrotmischungsfuttermittelbezeichnung mit 4\u00a0kg am Tag';
  const lines = wrapText(text, 80, 10);
  assert.ok(lines.length > 2 && lines.every((l) => textWidth(l, 10) <= 80));
  assert.equal(lines.join('').replace(/[ -]/g, ''), text.replace(/ /g, ''));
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
    info: { cow, lactating: true, groupId: 'g', groupName: 'Kühe', bodyMassKnown: true, recent: { kg: 31.4, days: 7 } }, feedParts: [], ...extra };
};

test('Inhalt: Mengen, Milch und Nährstoffe; Kosten nur auf Wunsch', async () => {
  const text = await read(rationPdf(data()));
  assert.match(text.replace(/\s+/g, ' '), /ohne Gewähr, keine Fütterungsberatung\. Vor dem Füttern bitte von einer Fachperson prüfen lassen\./);
  for (const x of [/Winter \(Test\)/, /Kühe · 60 Tiere · gültig ab 01\.11\./, /Mischung/, /14,00/, /Milch geschätzt/, /31,4 kg/, /Energie \(ME\)/, /mit Annahmen/, /6 % Zuschlag/]) assert.match(text, x);
  assert.doesNotMatch(text, /€|IOFC|Kosten|Milchpreis|NaN|undefined|Entwurf|Demo/);
  const priced = await read(rationPdf(data({ costs: { eur: 4.5, iofcEur: 9.25, milkCt: 48.5, provisional: true } })));
  for (const x of [/4,50 €/, /IOFC/, /9,25 €/, /48,50 ct je kg \(vorläufig/]) assert.match(priced, x);
});

test('Entwurf und Demo stehen im PDF, ohne Nährstoffe gibt es keine Schätzung, Trockensteher ohne Milch', async () => {
  const base = data();
  assert.match((await read(rationPdf({ ...base, info: { ...base.info, equalShares: ['Grassilage'] } }))).replace(/\s+/g, ' '), /Grassilage: Das Verhältnis der Futtermittel ist frei/);
  const partial = await read(rationPdf(data({ nutrition: rationNutrition([{ key: 'g', name: 'Gras', dmKg: 20, nutrients: /** @type {any} */ ({ values: { ...values, omd: undefined } }) }], { cow, lactating: true }) })));
  assert.match(partial.replace(/\s+/g, ' '), /nicht eingerechnet.*Gras \(20,0 kg TM\).*Verdaulichkeit \(OMD\)/);
  const text = await read(rationPdf(data({ changed: true, demo: true, nutrition: rationNutrition([{ key: 'g', name: 'Gras', dmKg: 20 }], { cow, lactating: true }) })));
  for (const x of [/Entwurf mit Änderungen/, /Demo-Daten/, /Nicht berechenbar/, /Ohne Werte für Energie oder Eiweiß: Gras/]) assert.match(text, x);
  const dry = await read(rationPdf(data({ nutrition: rationNutrition([{ key: 'g', name: 'Gras', dmKg: 12, nutrients: /** @type {any} */ ({ values }) }], { cow, lactating: false }), info: { cow, lactating: false, dryPhase: 'single', groupId: 'g', groupName: 'T', bodyMassKnown: true } })));
  assert.doesNotMatch(dry, /Milch geschätzt|Milch aus dem Futter|NaN/);
  assert.match(dry, /Richtwert/);
});

test('Teilen in der Kopfzeile: nur in einer gespeicherten Ration, nicht bei „Ballen frei“ und voller Weide', () => {
  const view = { kind: 'ration', id: 'r', draft: {} };
  assert.match(rationTopbarActions(view), /data-action="ration-pdf" aria-label="Als PDF teilen"/);
  assert.equal(rationTopbarActions({ ...view, draft: { mode: 'bales' } }), '');
  assert.equal(rationTopbarActions({ ...view, fullPasture: true }), '');
  assert.equal(rationTopbarActions({ ...view, id: undefined }), '');
  assert.equal(rationTopbarActions({ kind: 'feed', id: 'f', draft: {} }), '');
});

test('Inhaltsstoffe je Futtermittel mit Quelle: Bericht, Lücken aus Tabelle oder Zusammensetzung, ohne Werte', async () => {
  const table = /** @type {any} */ ({ source: 'table', table: 'Testtabelle', entryId: '1', name: 'Gras jung', conservation: 'Silage', values: { ...values, k: 28.4 } });
  const own = (/** @type {any} */ a) => [{ id: 'e', analysis: { feedId: 'x', date: '2026-08-10', ...a } }];
  const lab = effectiveNutrients(table, /** @type {any} */ (own({ source: 'lab', values: { cp: 145, me: 10.7, sidP: 83, rmd: 4 } })));
  const label = effectiveNutrients(undefined, /** @type {any} */ (own({ source: 'label', values: { cp: 215 }, additives: { cu: 104 }, components: [{ percent: 60, name: 'Mais', entry: { id: '2', name: 'Mais', dmFraction: 0.88, values } }, { percent: 40, name: 'Raps', entry: { id: '3', name: 'Raps', dmFraction: 0.88, values } }] })));
  assert.equal(sourceText(effectiveNutrients(table, undefined)), 'Testtabelle, Eintrag „Gras jung (Silage)“');
  assert.match(sourceText(lab), /^Laborbericht vom 10\.08\.26\. Ergänzt aus Testtabelle/);
  assert.match(sourceText(label), /^Lieferschein vom 10\.08\.26\. Zusammensetzung laut Lieferschein: 60 % Mais, 40 % Raps; .*Kupfer 104 mg/);
  const text = await read(rationPdf(data({ feedParts: [{ key: 'a', name: 'Grassilage', dmKg: 12, nutrients: lab }, { key: 'b', name: 'Ausgleich', dmKg: 3, nutrients: label }, { key: 'c', name: 'Unbekannt', dmKg: 1 }] })));
  for (const x of [/Inhaltsstoffe der Futtermittel/, /Rohprotein, g\s+145\s+215/, /28,4¹/, /¹ aus der Futterwerttabelle/, /² aus der Zusammensetzung/, /Unbekannt\s+keine Werte hinterlegt\./]) assert.match(text, x);
  assert.doesNotMatch(text, /NaN|undefined/);
});

test('Viele Futtermittel: mehrere Tabellen, keines fehlt', async () => {
  const nutrients = effectiveNutrients(/** @type {any} */ ({ source: 'table', table: 'T', entryId: '1', name: 'E', values }), undefined);
  const text = await read(rationPdf(data({ feedParts: Array.from({ length: 7 }, (_, i) => ({ key: `${i}`, name: `Futter${i}`, dmKg: 1, nutrients })) })));
  for (let i = 0; i < 7; i++) assert.equal(text.match(new RegExp(`Futter${i}`, 'g'))?.length, 2);
  assert.doesNotMatch(text, /Ohne Zeichen/);
});

test('Gesundheitsindex steht im PDF der Laktierenden mit Bereichen und Hinweis', async () => {
  const text = await read(rationPdf(data()));
  assert.match(text, /Gesundheitsindex der Ration[\s\S]*Pansen und Struktur[\s\S]*Grobfutter[\s\S]*nicht den Zustand der Kühe/);
});
