// Eigene Nährstoffwerte: Umrechnung, Prüfung, Vorrang vor der Tabelle, Rechnung nach GfE 2023. Alle Werte erfunden.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analysesByFeed, batchLineage, canVoidEntry, dcabOf, effectiveNutrients, EVENT_TYPES, gfe2023Values, inputFromAnalysis, journalEntries, makeEvent, validateFeedAnalysis, valuesFromInput } from '../src/core/index.js';
import { renderAnalysisForm, renderFeedNutrients, renderNutrientRow } from '../src/app/nutrient-view.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} statt ${b}`);
const today = '2026-12-25';
let n = 0;
const analysed = (analysis, recordedAt = `2026-12-20T08:00:${String(n).padStart(2, '0')}.000Z`) => makeEvent({ id: `e${String(++n).padStart(3, '0')}`, type: EVENT_TYPES.feedAnalysed, deviceId: 'd', occurredAt: `${analysis.date}T12:00:00.000Z`, recordedAt, payload: { source: 'lab', ...analysis } });
const voids = (id) => makeEvent({ id: `v${id}`, type: EVENT_TYPES.entryVoided, deviceId: 'd', occurredAt: '2026-12-21T08:00:00.000Z', recordedAt: '2026-12-21T08:00:00.000Z', payload: { eventId: id } });
/** Tabelleneintrag mit Abbauwerten */
const table = { source: 'table', table: 'T', entryId: '1', name: 'Gras', values: { me: 8, sidP: 60, rmd: 1, ge: 18, cp: 120, ash: 100, fat: 30, starch: 0, sugar: 50, omd: 70, k: 20, na: 1, cl: 5, s: 2, degA: 50, degB: 40, degC: 10, passageRate: 2.5, siDUdp: 80 } };
const list = (...events) => analysesByFeed(events).get('f');

test('Lieferschein: % und je kg Futter werden mit dem TS-Gehalt auf TM umgerechnet und zurück', () => {
  const values = valuesFromInput('label', { cp: 20, ca: 0.8, nel: 6.4, nxp: 160, cu: 15, omd: 80, fat: NaN }, 0.8);
  near(values.cp, 250); near(values.ca, 10); near(values.nel, 8); near(values.nxp, 200);
  assert.deepEqual(Object.keys(values).sort(), ['ca', 'cp', 'nel', 'nxp'], 'Spurenelemente (nur Zusätze), Unpassendes und Leeres entfallen');
  assert.deepEqual(inputFromAnalysis({ feedId: 'f', source: 'label', date: today, dmFraction: 0.8, values }), { cp: 20, ca: 0.8, nel: 6.4, nxp: 160 });
});

test('Laborbericht: Werte je kg TS bleiben unverändert', () => {
  assert.deepEqual(valuesFromInput('lab', { cp: 150, me: 10.5, cu: 8, rmd: -2 }), { cp: 150, me: 10.5, cu: 8, rmd: -2 });
  assert.deepEqual(inputFromAnalysis({ feedId: 'f', source: 'lab', date: today, values: { cp: 150, rmd: -2 } }), { cp: 150, rmd: -2 });
});

test('Prüfung vor dem Speichern', () => {
  const ok = (/** @type {any} */ a) => validateFeedAnalysis({ feedId: 'f', source: 'lab', date: today, values: { cp: 150 }, ...a }, { today });
  assert.deepEqual(ok({}), []);
  assert.deepEqual(ok({ source: 'label', dmFraction: 0.88 }), []);
  assert.match(ok({ values: {} })[0], /mindestens einen Wert/);
  assert.match(ok({ date: '' })[0], /Datum/);
  assert.match(ok({ date: '2026-12-26' })[0], /Zukunft/);
  assert.match(ok({ source: 'label' })[0], /TS-Gehalt/);
  assert.match(ok({ dmFraction: NaN })[0], /TS-Gehalt/);
  assert.match(ok({ values: { cp: -1 } })[0], /Negative/);
  assert.deepEqual(ok({ values: { rmd: -5, rnb: -3, dcab: -100 } }), []);
  assert.match(ok({ values: { cp: 500, ash: 300, andfom: 400 } })[0], /mehr als 1000 g/);
  assert.deepEqual(ok({ values: { cp: 2875 } }), [], 'Harnstoff');
  assert.match(ok({ values: { andfom: 300, adfom: 400 } })[0], /ADFom/);
  assert.match(ok({ values: { omd: 120 } })[0], /100 %/);
  assert.match(ok({ values: { me: 105 } })[0], /Energie/);
  assert.match(ok({ values: { me: 6, nel: 10 } })[0], /NEL/);
});

test('GfE 2023: Rechenweg von Hand nachvollzogen', () => {
  const v = { ash: 100, cp: 150, fat: 40, starch: 0, sugar: 60, omd: 75, degA: 50, degB: 40, degC: 10, passageRate: 2.5, siDUdp: 80 };
  const r = gfe2023Values(v);
  const ge = 0.0236 * 150 + 0.0398 * 40 + 0.016 * 60 + 0.0189 * 650;
  near(r.ge, ge);
  near(r.me, ge * 0.717 - 0.9 * (0.7 + 1.05) - 0.0037 * 150);
  // Abbau 50 + 40·10/12,5 = 82 %, mikrobielles Eiweiß 675 g · 0,15 = 101,25 g
  near(r.rmd, (123 - 101.25) / 6.25);
  near(r.sidP, 101.25 * 0.663 + 27 * 0.8);
  assert.deepEqual(Object.keys(gfe2023Values({ ...v, starch: undefined })).sort(), ['rmd', 'sidP'], 'ohne Stärke keine Energie');
  assert.deepEqual(Object.keys(gfe2023Values({ ...v, omd: undefined })), ['ge']);
  assert.deepEqual(gfe2023Values({ ...v, cp: undefined }), {});
  assert.deepEqual(gfe2023Values({ ...v, ash: 0, cp: 2875 }), {}, 'Harnstoff');
});

test('Eigene Werte gehen vor, Lücken aus der Tabelle, Energie und Eiweiß neu gerechnet statt aus der Tabelle', () => {
  const e = effectiveNutrients(table, list(analysed({ feedId: 'f', date: '2026-12-01', values: { cp: 150, ash: 90, omd: 75, cl: 9 } })));
  assert.equal(e?.values.cp, 150);
  assert.equal(e?.origin.cp, 'own');
  assert.deepEqual([e?.values.fat, e?.origin.fat], [30, 'table']);
  assert.equal(e?.origin.me, 'calculated');
  assert.ok(Number(e?.values.me) > 9.5, 'nicht die 8 aus der Tabelle');
  assert.equal(e?.origin.sidP, 'calculated');
  assert.equal(e?.origin.dcab, 'calculated');
  near(e?.values.dcab, Number(dcabOf({ na: 1, k: 20, cl: 9, s: 2 })));
});

test('Werte aus dem Bericht werden nicht überschrieben; nur Mineralstoffe lassen die Energie der Tabelle stehen', () => {
  const own = effectiveNutrients(table, list(analysed({ feedId: 'f', date: '2026-12-01', values: { me: 11, sidP: 90, cp: 150, ash: 90, omd: 75 } })));
  assert.deepEqual([own?.values.me, own?.origin.me, own?.values.sidP], [11, 'own', 90]);
  const minerals = effectiveNutrients(table, list(analysed({ feedId: 'f', date: '2026-12-01', values: { ca: 7 } })));
  assert.deepEqual([minerals?.values.me, minerals?.origin.me], [8, 'table']);
  assert.equal(minerals?.origin.dcab, undefined);
});

test('Ohne Tabelle nur eigene Werte, ohne beides nichts', () => {
  const e = effectiveNutrients(undefined, list(analysed({ feedId: 'f', source: 'label', date: '2026-12-01', dmFraction: 0.88, values: { cp: 215, nel: 7.9 } })));
  assert.deepEqual(e?.values, { cp: 215, nel: 7.9 });
  assert.equal(effectiveNutrients(undefined, undefined), undefined);
  assert.equal(effectiveNutrients(/** @type {any} */ (table), undefined)?.origin.me, 'table');
});

test('Charge vor allgemein, neuestes Datum zuerst, Storno, umgelagerte Charge erbt', () => {
  const old = analysed({ feedId: 'f', date: '2026-11-01', values: { cp: 1 } });
  const later = analysed({ feedId: 'f', date: '2026-12-01', values: { cp: 2 } }, '2026-12-02T08:00:00.000Z');
  const lateEntered = analysed({ feedId: 'f', date: '2026-10-01', values: { cp: 3 } }, '2026-12-24T08:00:00.000Z');
  const batch = analysed({ feedId: 'f', batchId: 'b1', date: '2026-09-01', values: { cp: 4 } });
  const other = analysed({ feedId: 'g', date: '2026-12-10', values: { cp: 5 } });
  const events = [old, later, lateEntered, batch, other];
  const cp = (/** @type {any[]} */ ev, /** @type {string[]} */ ids = []) => effectiveNutrients(undefined, list(...ev), ids)?.values.cp;
  assert.equal(cp(events), 2, 'eine Charge zählt nicht allgemein');
  assert.equal(cp(events, ['b1']), 4);
  assert.equal(cp(events, ['b2']), 2);
  assert.equal(cp([...events, voids(later.id)]), 1);
  assert.equal(cp([...events, voids(batch.id)], ['b1']), 2);
  const batches = { b1: {}, b3: { movedFrom: 'b1' }, x: { movedFrom: 'x' } };
  assert.deepEqual(batchLineage('b3', batches), ['b3', 'b1']);
  assert.deepEqual(batchLineage('x', batches), ['x'], 'keine Endlosschleife');
  assert.equal(cp(events, batchLineage('b3', batches)), 4);
});

test('Im Protokoll unter Stammdaten, stornierbar', () => {
  const e = analysed({ feedId: 'f', date: '2026-12-01', values: { cp: 150 } });
  assert.equal(journalEntries([e])[0].category, 'masterData');
  assert.equal(canVoidEntry(e, [e]), true);
});

test('Ansichten: Herkunft an der Zeile, Einheiten je Quelle, Namen maskiert', () => {
  const analyses = list(analysed({ feedId: 'f', date: '2026-12-01', values: { cp: 150, ash: 90, omd: 75, nel: 6.1 }, note: '<x>' })) ?? [];
  const feed = { id: 'f', name: '<b>Gras', nutrients: table };
  const html = renderFeedNutrients(feed, { effective: effectiveNutrients(/** @type {any} */ (table), analyses), analyses, batches: [{ id: 'b', label: 'eingelagert' }] });
  assert.match(html, /Laborbericht vom 01\.12\.26/);
  assert.match(html, /Rohfett <span class="muted">· Tabelle/);
  assert.match(html, /Energie \(ME\) <span class="muted">· berechnet/);
  assert.match(html, /<td>Rohprotein<\/td>/);
  assert.match(html, /Älteres System/);
  assert.ok(!html.includes('<b>Gras') && !html.includes('<x>'));
  const form = (/** @type {string} */ source) => renderAnalysisForm({ source, date: today, values: {}, note: '' }, { feed, batches: [], problems: [], isNew: true });
  assert.ok(form('lab').includes('values.cu') && !form('label').includes('values.cu'));
  assert.match(form('label'), /values\.cp"[^]*?class="unit">%/);
  assert.match(form('lab'), /values\.cp"[^]*?class="unit">g</);
  assert.match(renderNutrientRow('f', effectiveNutrients(undefined, list(analysed({ feedId: 'f', source: 'label', date: '2026-12-01', values: { nel: 7.9 } })))), /NEL 7,9/);
});
