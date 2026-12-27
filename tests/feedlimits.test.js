// Spurenelemente (Hinweise zum gesetzlichen Höchstgehalt) und Höchstanteil laut Hersteller (erfundene Werte)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { effectiveNutrients, LEGAL_TRACE_MAX, parseLabelText, rationLimits, rationNutrition, scaleAdditives, validateFeedAnalysis } from '../src/core/index.js';
import { renderRationNutrition } from '../src/app/ration-nutrition.js';
import { renderAnalysisForm } from '../src/app/nutrient-view.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} statt ${b}`);
const table = (values) => /** @type {any} */ ({ source: 'table', table: 'T', entryId: '1', name: 'X', values });
const gras = effectiveNutrients(table({ me: 10, sidP: 80, cu: 8, zn: 30, mn: 80, se: 0.05 }), []);
/** Mischfutter: Gehalt aus der Tabelle, Zusätze vom Lieferschein */
const mix = (analysis) => effectiveNutrients(table({ me: 12, sidP: 120, cu: 10, zn: 50, mn: 40, se: 0.1 }), [{ id: 'a', analysis: { feedId: 'k', source: 'label', date: '2026-12-01', dmFraction: 0.88, values: {}, ...analysis } }]);
const part = (key, dmKg, nutrients) => ({ key, name: key, dmKg, nutrients });
const of = (r, key) => r.trace.find((t) => t.key === key);

test('Gehalt und Zusätze zusammen, je kg Futter mit 88 % TS', () => {
  const r = rationLimits([part('Gras', 15, gras), part('Mix', 5, mix({ additives: { cu: 100, se: 2 }, maxPercent: 20 }))]);
  near(of(r, 'cu').mgPerKg, ((15 * 8 + 5 * 110) / 20) * 0.88);
  assert.deepEqual([of(r, 'cu').high, of(r, 'cu').max, of(r, 'cu').missing], [undefined, 30, []]);
  near(of(r, 'se').mgPerKg, ((15 * 0.05 + 5 * 2.1) / 20) * 0.88);
  assert.equal(of(r, 'se').high, undefined);
  near(of(r, 'zn').mgPerKg, ((15 * 30 + 5 * 50) / 20) * 0.88);
  assert.deepEqual(r.shares, [{ name: 'Mix', percent: 25, max: 20, over: true }]);
  const over = of(rationLimits([part('Gras', 15, gras), part('Mix', 5, mix({ additives: { se: 2.4 } }))]), 'se');
  near(over.addedPerKg, ((5 * 2.4) / 20) * 0.88);
  assert.equal(over.high, 'added');
});

test('Hoher Gehalt ohne Zusatz ist natürlich, erst mit Zusatz desselben Elements zählt der Höchstgehalt', () => {
  const lab = effectiveNutrients(undefined, [{ id: 'l', analysis: { feedId: 'g', source: 'lab', date: '2026-12-01', values: { cu: 9, mn: 300 } } }]);
  const mn = (additives) => of(rationLimits([part('Silage', 15, lab), part('Mix', 5, mix({ additives }))]), 'mn');
  assert.deepEqual([mn({ cu: 50 }).high, mn({ cu: 50 }).addedPerKg], ['natural', 0]);
  assert.equal(mn({ mn: 60 }).high, 'added');
  const parts = [part('Silage', 15, lab), part('Mix', 5, mix({ additives: { cu: 50 } }))];
  const cow = { bodyMassKg: 650, fatPercent: 4, proteinPercent: 3.4, assumed: false };
  const html = renderRationNutrition(rationNutrition([...parts, part('Gras', 1, gras)], { cow, lactating: true }), { cow, lactating: true, groupId: 'g', groupName: 'Kühe', bodyMassKnown: true, limits: rationLimits(parts) });
  assert.match(html, /Mangan: rechnerisch[^<]*Ein Zusatz ist nicht eingetragen/);
  assert.match(html, /von Natur aus hoch/);
  assert.match(html, /im Labor untersuchen/);
});

test('Fehlende Angaben: Untergrenze mit Namen, Hinweis schon, wenn sie zu hoch ist', () => {
  const r = rationLimits([part('Gras', 15, gras), part('Ohne Zusätze', 3, mix({})), part('Unbekannt', 2, undefined)]);
  near(of(r, 'cu').mgPerKg, ((15 * 8 + 3 * 10) / 20) * 0.88);
  assert.deepEqual(of(r, 'cu').missing, ['Ohne Zusätze', 'Unbekannt']);
  assert.equal(of(r, 'cu').high, undefined);
  const high = of(rationLimits([part('Unbekannt', 10, undefined), part('Mix', 10, mix({ additives: { cu: 100 } }))]), 'cu');
  assert.deepEqual([high.high, high.missing], ['added', ['Unbekannt']]);
  // Ein Laborwert ist der ganze Gehalt
  const lab = effectiveNutrients(undefined, [{ id: 'l', analysis: { feedId: 'g', source: 'lab', date: '2026-12-01', values: { cu: 9 } } }]);
  assert.deepEqual(of(rationLimits([part('Labor', 10, lab)]), 'cu').missing, []);
  near(of(rationLimits([part('Labor', 10, lab)]), 'cu').mgPerKg, 9 * 0.88);
  assert.deepEqual(rationLimits([]), { trace: [], shares: [], amounts: [] });
  assert.deepEqual(rationLimits([part('Unbekannt', 5, undefined)]).trace, []);
  assert.deepEqual(LEGAL_TRACE_MAX, { cu: 30, zn: 120, mn: 150, se: 0.5 });
});

test('Herstellergrenze bleibt, wenn ein neuerer Eintrag keine nennt', () => {
  const entry = (id, more) => ({ id, analysis: /** @type {any} */ ({ feedId: 'k', source: 'label', date: '2026-08-20', dmFraction: 0.88, values: { cp: 200 }, ...more }) });
  const old = entry('alt', { maxPercent: 20 });
  const lab = entry('labor', { source: 'lab', date: '2026-12-01', dmFraction: undefined });
  const kept = effectiveNutrients(undefined, [lab, old]);
  assert.equal(kept?.own?.id, 'labor');
  assert.deepEqual(kept?.maker, { id: 'alt', date: '2026-08-20', maxPercent: 20 });
  assert.deepEqual(rationLimits([part('Gras', 7, gras), part('K', 3, kept)]).shares, [{ name: 'K', percent: 30, max: 20, over: true }]);
  // Eine neuere Grenze ersetzt die alte, die der eigenen Charge geht vor, die einer fremden zählt nicht
  assert.equal(effectiveNutrients(undefined, [entry('neu', { date: '2026-12-02', maxPercent: 25 }), old])?.maker?.maxPercent, 25);
  const batch = entry('charge', { batchId: 'b1', maxPercent: 15 });
  assert.equal(effectiveNutrients(undefined, [lab, old, batch], ['b1'])?.maker?.maxPercent, 15);
  assert.equal(effectiveNutrients(undefined, [batch, lab], ['b2'])?.maker, undefined);
});

test('Empfehlung: zu niedrig nur, wenn alle Angaben da sind', () => {
  const poor = effectiveNutrients(table({ me: 10, cu: 6, zn: 30, mn: 80, se: 0.05 }), []);
  const r = rationLimits([part('Gras', 20, poor)]);
  assert.deepEqual(r.trace.filter((t) => t.low).map((t) => t.key), ['cu', 'zn', 'se']);
  near(of(r, 'cu').min, 8.8);
  assert.deepEqual(rationLimits([part('Gras', 20, poor), part('Mineral', 0.1, undefined)]).trace.filter((t) => t.low), []);
});

test('Lieferschein: Zusätze je Element zusammengezählt, Höchstanteil aus dem Fütterungshinweis', () => {
  const text = `18,0 % Rohprotein, 3,0 % Rohfett. Zusatzstoffe: 5000 I.E. Vitamin A (3a672a), 300 mg Vitamin E, 5 mg Jod als Calciumjodat (3b202),
50 mg Kupfer als Kupfer(II)-sulfat-Pentahydrat (3b405), 30 mg
Kupfer als Kupfer(II)-Glycinchelat-Hydrat (3b413), 1.200 mg Mangan als Mangan-(II)-oxid (3b502), 60 mg
Glycin-Manganchelat, Hydrat, 200 mg Zink als Zinkoxid (3b603), 100 mg Glycin-Zinkchel.-Hydr.(3b607), 2.25 mg Selen als Natriumselenit (3b801).
Zusammensetzung: 60 % Mais, 40 % Gerste. Fütterungshinweis: Gehalte an Zusatzstoffen nur bis 15 %
der Ration füttern.`;
  const l = parseLabelText(text);
  assert.deepEqual(l.additives, { cu: 80, mn: 1260, zn: 300, se: 2.25 });
  assert.equal(l.maxPercent, 15);
  assert.equal(l.components.length, 2);
  assert.equal(parseLabelText('Fütterungshinweis: höchstens 7,5 % der Tagesration').maxPercent, 7.5);
  const none = parseLabelText('18,0 % Rohprotein. Mais 60 %, der Rest zur Ration');
  assert.deepEqual([none.additives, none.maxPercent], [{}, undefined]);
});

test('Lieferschein: Höchstmenge je Tier und Tag, nur mit Obergrenze und eindeutig', () => {
  const read = (hint) => parseLabelText(`18,0 % Rohprotein. Fütterungshinweis: ${hint}`);
  for (const [hint, kg] of /** @type {[string, number|undefined][]} */ ([['max. 5 kg je Tier und Tag', 5], ['höchstens 3,5 kg pro Kuh und\nTag füttern', 3.5], ['nicht mehr als 200 g je Kuh/Tag', 0.2], ['bis zu 250 g pro Tier täglich', 0.25], ['maximal 4 kg täglich je Tier', 4],
    ['150 g je Tier und Tag', undefined], ['100 bis 200 g je Kuh und Tag', undefined], ['max. 1 kg je Kalb und Tag', undefined], ['max. 5 kg je Tier und Tag, tragende Rinder max. 2 kg je Tier und Tag', undefined], ['max. 0,3 kg je 100 kg Lebendgewicht', undefined]])) assert.equal(read(hint).maxFmKg, kg, hint);
  assert.equal(read('maximal 25 % der Trockenmasse der Ration').maxPercent, 25);
  assert.equal(read('max. 5 kg je Tier und Tag').maxPercent, undefined);
});

test('Höchstmenge laut Hersteller: mit dem TS-Gehalt des Eintrags, über der Grenze mit Warnung', () => {
  const r = rationLimits([part('Gras', 15, gras), part('Mix', 4.4, mix({ maxFmKg: 4 }))]);
  near(r.amounts[0].fmKg, 5);
  assert.deepEqual([r.amounts[0].max, r.amounts[0].over, r.shares], [4, true, []]);
  assert.equal(rationLimits([part('Mix', 3.52, mix({ maxFmKg: 4 }))]).amounts[0].over, false);
  const parts = [part('Gras', 15, gras), part('Mix', 4.4, mix({ maxFmKg: 4 }))];
  const cow = { bodyMassKg: 650, fatPercent: 4, proteinPercent: 3.4, assumed: false };
  assert.match(renderRationNutrition(rationNutrition(parts, { cow, lactating: true }), { cow, lactating: true, groupId: 'g', groupName: 'Kühe', bodyMassKnown: true, limits: rationLimits(parts) }), /Höchstgrenze überschritten.*Mix: 5,00\u00a0kg FM je Tier und Tag, laut Hersteller höchstens 4\u00a0kg/s);
  assert.match(validateFeedAnalysis(/** @type {any} */ ({ feedId: 'k', source: 'label', date: '2026-12-01', dmFraction: 0.88, values: { cp: 200 }, maxFmKg: 0 }), { today: '2026-12-26' }).join(), /Höchstmenge/);
});

test('Mischfutter mit Zusammensetzung: Gehalt der Bestandteile zählt mit', () => {
  const entry = (values) => ({ id: 'x', name: 'x', dmFraction: 0.88, values: { me: 12, ...values } });
  const n = effectiveNutrients(undefined, [{ id: 'a', analysis: /** @type {any} */ ({ feedId: 'k', source: 'label', date: '2026-12-01', dmFraction: 0.88, values: {}, additives: { cu: 20 },
    components: [{ percent: 60, name: 'Mais', entry: entry({ cu: 4 }) }, { percent: 40, name: 'Raps', entry: entry({ cu: 9 }) }] }) }]);
  const cu = of(rationLimits([part('Mix', 10, n)]), 'cu');
  near(cu.mgPerKg, (6 + 20) * 0.88);
  assert.deepEqual(cu.missing, []);
});

test('Eintrag: Umrechnung auf TM und zurück, Prüfung', () => {
  const dm = scaleAdditives({ cu: 88, zn: undefined }, 1 / 0.88);
  assert.deepEqual(dm, { cu: 100 });
  assert.deepEqual(scaleAdditives(dm, 0.88), { cu: 88 });
  assert.equal(scaleAdditives({}, 1), undefined);
  const a = { feedId: 'k', source: /** @type {const} */ ('label'), date: '2026-12-01', dmFraction: 0.88, values: {}, additives: { cu: 100 } };
  const today = { today: '2026-12-26' };
  assert.deepEqual(validateFeedAnalysis(a, today), []);
  assert.match(validateFeedAnalysis({ ...a, additives: { cu: -1 } }, today).join(), /Zusätze/);
  assert.match(validateFeedAnalysis({ ...a, maxPercent: 120 }, today).join(), /Höchstanteil/);
});

test('Anzeige: Spurenelemente als Hinweis, Höchstanteil als Grenze, Namen maskiert, Felder nur beim Lieferschein', () => {
  const parts = [part('Gras', 15, gras), part('<b>', 5, mix({ additives: { se: 2.4 }, maxPercent: 20 })), part('Heu', 0.5, undefined)];
  const cow = { bodyMassKg: 650, fatPercent: 4, proteinPercent: 3.4, assumed: false };
  const html = renderRationNutrition(rationNutrition(parts, { cow, lactating: true }), { cow, lactating: true, groupId: 'g', groupName: 'Kühe', bodyMassKnown: true, limits: rationLimits(parts) });
  assert.match(html, /Höchstgrenze überschritten.*Hinweis: Spurenelemente rechnerisch hoch.*Selen: rechnerisch mindestens 0,\d+\u00a0mg je kg Futter[^<]*0,50\u00a0mg\. Davon sind 0,5\d\u00a0mg zugesetzt/s);
  assert.match(html, /&lt;b&gt;: 24,4\u00a0% der Ration, laut Hersteller höchstens 20\u00a0%/);
  assert.ok(!html.includes('<b>:'));
  const soft = [part('Gras', 15, gras), part('Mix', 5, mix({ additives: { se: 2.2 } }))];
  const softHtml = renderRationNutrition(rationNutrition(soft, { cow, lactating: true }), { cow, lactating: true, groupId: 'g', groupName: 'Kühe', bodyMassKnown: true, limits: rationLimits(soft) });
  assert.match(softHtml, /Hinweis: Spurenelemente rechnerisch hoch.*Davon sind 0,48/s);
  assert.ok(!softHtml.includes('Höchstgrenze überschritten'));
  const form = (source) => renderAnalysisForm({ source, date: '2026-12-01', values: {}, components: [], additives: { cu: 80 }, maxPercent: 15, text: '', note: '' }, { feed: { name: 'K' }, batches: [], problems: [], isNew: true });
  assert.match(form('label'), /additives\.cu"[^>]*value="80"/);
  assert.match(form('label'), /maxPercent"[^>]*value="15"/);
  assert.ok(!form('lab').includes('additives.cu'));
});
