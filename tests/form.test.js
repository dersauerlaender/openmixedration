// Formular-Bausteine: Aufbau der Knöpfe, Escaping, Zuklappen
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actionBar, moreFields, pageActions } from '../src/app/form.js';

test('actionBar: Abbrechen links, Hauptaktion rechts, Daten escaped', () => {
  const h = actionBar({ ok: 'Einlagern', okAction: 'save-batch', okData: { id: 'a"b' }, cancelAction: 'cancel-batch' });
  assert.ok(h.indexOf('Abbrechen') < h.indexOf('Einlagern'));
  assert.match(h, /class="secondary big" data-action="cancel-batch">Abbrechen/);
  assert.match(h, /class="primary big" data-action="save-batch" data-id="a&quot;b">Einlagern/);
});

test('actionBar: Abbrechen geht standardmäßig zurück (nicht „cancel“ der Beladung)', () => {
  assert.match(actionBar({ ok: 'Speichern', okAction: 'save-feed', cancel: 'Abbrechen' }), /data-action="back">Abbrechen/);
});

test('actionBar: ohne Abbrechen nur die Hauptaktion, danger färbt sie', () => {
  const h = actionBar({ ok: 'Verwurf buchen', okAction: 'discard', danger: true });
  assert.ok(!h.includes('Abbrechen'));
  assert.match(h, /primary big danger/);
});

test('moreFields: zu, offen und ohne Inhalt', () => {
  assert.match(moreFields('<p>x</p>'), /<details class="extras more-fields"><summary>Weitere Angaben<\/summary><p>x<\/p>/);
  assert.match(moreFields('<p>x</p>', { open: true }), /<details [^>]*open>/);
  assert.equal(moreFields('  '), '');
});

test('pageActions: höchstens 3 sichtbar, Rest und Warnaktionen unter „Weitere Aktionen“', () => {
  const a = (label, danger) => ({ label, action: label, danger });
  const h = pageActions({ main: [a('A'), a('B'), a('C'), a('D')], more: [a('Leer melden', true)] });
  const [visible, hidden] = h.split('<details');
  assert.equal((visible.match(/<button/g) ?? []).length, 3);
  assert.equal((hidden.match(/<button/g) ?? []).length, 2);
  assert.match(hidden, /secondary danger" data-action="Leer melden"/);
  assert.equal(pageActions({ main: [] }), '');
});

import { renderFeedForm } from '../src/app/masterdata-view.js';

test('Futtermittel-Formular: Seltenes zugeklappt, öffnet sich bei vorhandenem Wert, Abbrechen vorhanden', () => {
  const info = { isNew: true, problems: [], usedIn: [] };
  const neu = renderFeedForm({ stockTracked: true }, info);
  assert.match(neu, /<details class="extras more-fields" data-more="feed"><summary>Weitere Angaben/);
  assert.match(neu, /data-action="back">Abbrechen/);
  assert.match(neu, /if-consumption/);
  assert.doesNotMatch(neu, /name="homeGrown" type="checkbox" checked/);
  assert.match(renderFeedForm({ homeGrown: true }, info), /name="homeGrown" type="checkbox" checked/);
  const mit = renderFeedForm({ rangeGroup: 'Ballen' }, { ...info, isNew: false });
  assert.match(mit, /<details class="extras more-fields" data-more="feed" open>/);
});

import { renderBatchForm } from '../src/app/stock-view.js';

test('Charge einlagern: Ballenfelder nur bei Ballenlager oder Ballen-Futtermittel im Hauptteil, Optionales zugeklappt', () => {
  const master = {
    feed: { f1: { id: 'f1', name: 'Heu', dmFraction: 0.86, stockTracked: true }, f2: { id: 'f2', name: 'Silage', dmFraction: 0.35, stockTracked: true } },
    storage: { s1: { id: 's1', name: 'Ballenlager', kind: 'bales' }, s2: { id: 's2', name: 'Fahrsilo', kind: 'bunker' } },
  };
  const info = { master, problems: [] };
  const mainPart = (h) => h.split('<details')[0];
  const bales = renderBatchForm({ feedId: 'f2', storageId: 's1' }, info);
  assert.ok(mainPart(bales).includes('data-bind="count"'));
  const silo = renderBatchForm({ feedId: 'f2', storageId: 's2' }, info);
  assert.ok(!mainPart(silo).includes('data-bind="count"'));
  assert.ok(silo.includes('data-bind="count"')); // bleibt unter „Weitere Angaben“ erreichbar
  assert.match(silo, /<details class="extras more-fields" data-more="batch"><summary>/);
  assert.match(silo, /data-action="back">Abbrechen/);
  assert.match(renderBatchForm({ feedId: 'f2', storageId: 's2', pricePerT: 30 }, info), /<details class="extras more-fields" data-more="batch" open>/);
  // TS-Gehalt steht im Hauptteil, nicht unter „Weitere Angaben“
  assert.ok(mainPart(silo).includes('data-bind="dmPercent"'));
  // Preis je t FM eingegeben: TM-Feld zeigt den berechneten Wert (grau), das FM-Feld nicht
  const priced = renderBatchForm({ feedId: 'f1', storageId: 's2', pricePerT: 86 }, info);
  assert.match(priced, /data-bind="pricePerTDm"[^>]*value="100" class="computed"/);
  assert.match(priced, /data-bind="pricePerT"[^>]*value="86" class=""/);
});

import { renderBatchDetail } from '../src/app/stock-view.js';

test('Charge-Detail: drei Aktionen sichtbar, Rest und Warnaktionen unter „Weitere Aktionen“, Formulare mit Aktionszeile', () => {
  const master = { feed: { f1: { id: 'f1', name: 'Heu', dmFraction: 0.86 } }, storage: { s1: { id: 's1', name: 'Halle', kind: 'hall' } } };
  const b = { id: 'b1', feedId: 'f1', storageId: 's1', storedAt: '2026-10-01T10:00:00Z', storedFmKg: 1000, remainingFmKg: 800, remainingDmKg: 688, fedFmKg: 200, discardedFmKg: 0, movedFmKg: 0 };
  const h = renderBatchDetail(b, master, {});
  const [visible, hidden] = h.split('<details');
  for (const a of ['batch-feed', 'new-discard']) assert.ok(visible.includes(`data-action="${a}"`), a);
  assert.ok(visible.includes('data-mode="move"'));
  assert.ok(!visible.includes('batch-empty') && !visible.includes('void-batch'));
  assert.match(hidden, /secondary danger" data-action="batch-empty"/);
  assert.match(hidden, /secondary danger" data-action="void-batch"/);
  const price = renderBatchDetail(b, master, { mode: 'price' });
  assert.match(price, /class="form-actions"><button class="secondary big" data-action="batch-mode">Abbrechen<\/button><button class="primary big" data-action="save-price">Speichern/);
  assert.ok(!price.includes('data-action="batch-feed"')); // im Formular keine Seitenaktionen
});

import { renderDiscardForm, renderLevelForm, renderStorageForm } from '../src/app/stock-view.js';
import { renderSiloCheck } from '../src/app/silo-view.js';

test('Verwurf, Stand, Lagerort und Silo-Prüfung: Aktionszeile mit Abbrechen links', () => {
  const master = { feed: { f1: { id: 'f1', name: 'Heu', dmFraction: 0.86 } }, storage: {} };
  const barOf = (h, ok, action) => assert.match(h, new RegExp(`data-action="back">Abbrechen</button><button class="primary big" data-action="${action}">${ok}`), action);
  barOf(renderDiscardForm({}, { master, stock: { batches: {} }, problems: [] }), 'Verwurf buchen', 'save-discard');
  barOf(renderLevelForm({ feedId: 'f1', mode: 'amount' }, { master, batches: [], problems: [] }), 'Speichern', 'save-level');
  const st = renderStorageForm({ kind: 'hall' }, { isNew: true, problems: [] });
  barOf(st, 'Speichern', 'save-storage');
  assert.match(st, /<details class="extras more-fields" data-more="storage"><summary>Weitere Angaben/);
  assert.match(renderStorageForm({ kind: 'hall', capacityFmKg: 5000 }, { isNew: true, problems: [] }), /<details class="extras more-fields" data-more="storage" open>/);
  barOf(renderSiloCheck({}, { storageName: 'Silo', problems: [], measurements: [], density: null, today: '2026-12-15', lengthM: 20 }), 'Speichern', 'silo-measure');
});

import { renderFeedList, renderGroupList, renderGroupForm, renderCategoryList, renderCategoryForm } from '../src/app/masterdata-view.js';
import { renderStorageList } from '../src/app/stock-view.js';

test('Listenseiten: „＋ Neu …“ oben als secondary big; Gruppe und Kategorie mit Aktionszeile, Archivieren in Warnfarbe', () => {
  const master = { feed: {}, feedGroup: {}, feedCategory: {}, storage: {}, ration: {} };
  const topButton = (h, action) => assert.match(h, new RegExp(`<h2>[^<]*</h2>\\s*<button class="secondary big" data-action="${action}">＋ `), action);
  topButton(renderFeedList(master, false), 'new-feed');
  topButton(renderGroupList(master, {}), 'new-group');
  topButton(renderCategoryList(master), 'new-category');
  topButton(renderStorageList(master, { storages: {} }), 'new-storage');
  const g = renderGroupForm({ id: 'g1', name: 'Kühe' }, { isNew: false, problems: [] });
  assert.match(g, /data-action="back">Abbrechen<\/button><button class="primary big" data-action="save-group">Speichern/);
  assert.match(g, /<details class="extras more-actions"><summary>Weitere Aktionen<\/summary><div class="actions-row page-actions"><button class="secondary danger" data-action="archive-group" data-value="1">Archivieren/);
  assert.match(renderGroupForm({ id: 'g1', name: 'Kühe', archived: true }, { isNew: false, problems: [] }), /page-actions"><button class="secondary" data-action="archive-group" data-value="0">Wiederherstellen/);
  const c = renderCategoryForm({ id: 'c1', name: 'Silage' }, { isNew: false, problems: [], master });
  assert.match(c, /data-action="back">Abbrechen<\/button><button class="primary big" data-action="save-category">Speichern/);
  assert.match(c, /more-actions[\s\S]*danger" data-action="archive-category"/);
});

import { rememberMore, openStorageKeys } from '../src/app/form.js';
import { renderRationList, renderRationForm } from '../src/app/ration-view.js';
import { effectiveNutrients, rationLimits, rationNutrition } from '../src/core/index.js';
import { renderNutritionRows } from '../src/app/ration-nutrition.js';
import { rationRowTexts, renderRationFigures, renderRationTabs, setupDifference, tabOfProblem } from '../src/app/ration-tabs.js';

test('Weitere Angaben: vom Nutzer geöffneter Bereich bleibt mit Schlüssel offen', () => {
  assert.ok(!moreFields('<p>x</p>', { key: 'k1' }).includes(' open'));
  rememberMore('k1', true);
  assert.match(moreFields('<p>x</p>', { key: 'k1' }), /data-more="k1" open>/);
  rememberMore('k1', false);
  assert.ok(!moreFields('<p>x</p>', { key: 'k1' }).includes(' open'));
});

test('Aufgeklappte Lagerorte werden dauerhaft gemerkt, Bereiche in Formularen nicht', () => {
  rememberMore('storage:s1', true);
  rememberMore('storage:s2', true);
  rememberMore('batch', true);
  rememberMore('storage:s2', false);
  assert.deepEqual(openStorageKeys(), ['storage:s1']);
  rememberMore('storage:s1', false);
  rememberMore('batch', false);
});

test('Ration: „＋ Neue Ration“ oben, Aktionszeile, Kopieren sichtbar, Archivieren rot unter „Weitere Aktionen“', () => {
  const group = { id: 'g1', name: 'Kühe', animalCount: 60 };
  const master = { feed: {}, feedGroup: { g1: group }, feedCategory: {}, storage: {}, ration: {} };
  assert.match(renderRationList(master, '2026-12-15'), /<div class="group-head"><h3>Kühe<\/h3><button class="secondary" data-action="new-ration" data-group="g1"[^>]*>＋ Neue Ration/);
  const draft = { id: 'r1', name: 'Winter', groupId: 'g1', validFrom: '2026-12-01', items: [], sequence: { steps: [] }, refusalAllowance: 0.06 };
  const h = renderRationForm(draft, { isNew: false, problems: [], master, batches: [] });
  assert.match(h, /data-action="back">Abbrechen<\/button><button class="primary big" data-action="save-ration">Speichern/);
  const [visible, hidden] = h.split('<details class="extras more-actions"');
  assert.ok(visible.includes('data-action="copy-ration"'));
  assert.match(hidden, /secondary danger" data-action="archive-ration" data-value="1">Archivieren/);
});

test('Ration am Handy: nur der gewählte Bereich, Kennzahlen darüber, Meldungen führen zum Bereich', () => {
  const master = { feed: {}, feedGroup: { g1: { id: 'g1', name: 'Kühe', animalCount: 60 } }, feedCategory: {}, storage: {}, ration: {} };
  const draft = { id: 'r1', name: 'Winter', groupId: 'g1', validFrom: '2026-12-01', items: [], sequence: { steps: [] }, refusalAllowance: 0.06 };
  const html = (tab) => renderRationTabs(draft, { isNew: false, problems: [], master, batches: [], tab, figuresHtml: renderRationFigures({ dmKg: 21.72, milkKg: 30.9, eur: null, iofcEur: null, lactating: true }) });
  const has = { feed: 'data-entry-animals', load: 'refusalAllowance', rating: 'id="ration-nutrition"', base: 'data-bind="name"' };
  for (const tab of Object.keys(has)) for (const [other, mark] of Object.entries(has)) assert.equal(html(tab).includes(mark), tab === other, `${tab}: ${mark}`);
  assert.match(html('feed'), /21,7\u00a0kg<\/strong><small>TM je Tier[\s\S]*–<\/strong><small>IOFC/);
  assert.ok(html('rating').includes('data-action="save-ration"'));
  assert.deepEqual([{ section: 'items', text: '' }, { section: 'duration', text: '' }, { section: 'extras', text: 'Weide: x' }, { section: 'extras', text: 'Kälber: x' }, { section: 'base', text: '' }].map(tabOfProblem), ['feed', 'load', 'feed', 'base', 'base']);
});

test('Ration am Handy: kurze Zeilen mit TM je Tier und Zielgewicht, nur die angetippte ist offen', () => {
  const master = { feed: { g: { id: 'g', name: 'Gras', dmFraction: 0.3 }, k: { id: 'k', name: 'Schrot', dmFraction: 0.88 } }, feedGroup: { g1: { id: 'g1', name: 'Kühe', animalCount: 50 } }, feedCategory: {}, storage: {}, ration: {} };
  const draft = { id: 'r1', name: 'W', groupId: 'g1', validFrom: '2026-12-01', refusalAllowance: 0.1, items: [{ id: 'i1', kind: 'feed', feedId: 'g', amount: { value: 2000, basis: 'fm', per: 'group', referenceAnimalCount: 50 } }],
    sequence: { steps: [{ id: 's1', kind: 'load', itemId: 'i1', quantity: { type: 'range', minFmKg: 500, maxFmKg: 700 } }, { id: 's2', kind: 'load', itemId: 'i1', quantity: { type: 'remainder' } }] },
    supplements: [{ id: 'z1', groupId: 'g1', feedId: 'k', mode: 'station', stationName: 'Roboter', amount: { value: 4, basis: 'fm', per: 'animal' } }] };
  assert.deepEqual(rationRowTexts(draft, master), { i1: '12,00\u00a0kg TM je Tier', 'day:i1': '≈ 2.000\u00a0kg FM am Tag für 50 Tiere, ohne Restfutter-Zuschlag', 'day:z1': '≈ 200\u00a0kg FM am Tag für 50 Tiere', s1: '500 bis 700 kg', s2: 'Rest, 1.600 kg', total: '2.200 kg' });
  const html = (tab, openRow) => renderRationTabs(draft, { isNew: false, problems: [], master, batches: [], tab, openRow });
  assert.equal(html('feed').includes('class="row-open"'), false);
  assert.match(html('feed'), /data-bind="items\.0\.amount\.value"[\s\S]*Roboter[\s\S]*data-bind="supplements\.0\.amount\.value"/);
  assert.equal(html('feed', 'i1').split('class="row-open"').length, 2);
  assert.equal(html('feed', 'i1').split('data-bind="items.0.amount.value"').length, 2);
  assert.match(html('feed', 'i1'), /≈ 2\.000\u00a0kg FM am Tag[^<]*<\/p><\/div><button/);
  assert.equal(html('feed').includes('am Tag für'), false);
  assert.match(html('load', 's1'), /class="row-open"[\s\S]*quantity\.minFmKg/);
});

test('Bewertung am Handy: Ergebnis je Zeile, Spurenelemente nur als Hinweis', () => {
  const values = { ash: 95, cp: 150, ge: 18.6, omd: 74, me: 10.5, sidP: 82, rmd: 1, fat: 32, starch: 0, sugar: 90, resistantStarch: 0, andfom: 470, passageRate: 2.6 };
  const of = (additives) => [{ key: 'a', name: 'A', dmKg: 20, nutrients: effectiveNutrients({ source: 'table', table: 'T', entryId: '1', name: 'X', values }, [{ id: 'l', analysis: { feedId: 'a', source: 'label', date: '2026-12-01', values: {}, additives } }]) }];
  const rows = (parts) => { const cow = { bodyMassKg: 650, fatPercent: 4.4, proteinPercent: 3.6, assumed: false }; return renderNutritionRows(rationNutrition(parts, { cow, lactating: true }), { cow, lactating: true, groupId: 'g', groupName: 'G', bodyMassKnown: true, limits: rationLimits(parts) }); };
  const fine = rows(of({ cu: 5 })), over = rows(of({ cu: 80 }));
  assert.match(fine.guide, /row-sub nutrition-warn">[^<]*Zucker zu hoch/);
  assert.match(fine.milk, /reicht für [\d,]+\u00a0kg, knapp: /);
  assert.equal(fine.alerts, '');
  assert.equal(over.alerts, '');
  assert.match(over.limits, /Hinweis: Kupfer rechnerisch hoch/);
  assert.ok(!over.limits.includes('nutrition-warn'));
  assert.equal(rows([{ ...of({})[0], nutrients: undefined }]), null);
});

import { renderQuickStart, renderRangeOverview, renderTroughLevels } from '../src/app/home-view.js';

test('Startseite: feste Zeilenform, höchstens 5 Zeilen je Karte, eine Unterzeile', () => {
  const ranges = Array.from({ length: 7 }, (_, i) => ({ feedId: `f${i}`, name: `Futter ${i}`, daysLeft: i + 1, remainingFmKg: 1000 * (i + 1), ...(i === 0 ? { emptyOn: '2026-12-16' } : {}) }));
  const r = renderRangeOverview(ranges, {});
  assert.equal((r.match(/class="mini-row/g) ?? []).length, 5);
  assert.match(r, /Alle 7 Futtermittel ›/);
  assert.match(r, /<span class="row-name">Futter 0<\/span><span class="row-sub">Bestand [^<]+<\/span><\/span><span class="num">1 Tag ›<small>leer 16\.12\.26<\/small><\/span>/);
  assert.ok(!renderRangeOverview(ranges.slice(0, 3), {}).includes('Alle '));
  // Ein Tipp öffnet die Rechnung des Futtermittels, bei zusammengefassten die der Gruppe
  assert.match(r, /data-action="range-detail" data-feed="f0"/);
  assert.match(renderRangeOverview([{ ...ranges[0], name: 'Grassilage', members: [ranges[0], ranges[1]] }], {}), /data-action="range-detail" data-group="Grassilage"/);

  const quick = renderQuickStart({ groups: [{ id: 'g1', name: 'Kühe', rationName: 'Winterration', status: { at: '2026-12-15T05:00:00Z', dueAt: '2026-12-16T05:00:00Z' } }, { id: 'g2', name: 'Jungvieh', status: undefined }], onDemand: [], nowMs: Date.parse('2026-12-15T12:00:00Z') });
  assert.ok(!quick.includes('Winterration')); // Ration gehört auf die Zielseite
  assert.match(quick, /<strong class="row-name">Kühe<\/strong><span class="row-sub">zuletzt /);
  assert.match(quick, /<span class="row-sub">keine gültige Ration<\/span>/);

  // Futter vorlegen: je Gruppen-Kombination eine Zeile, die ihre Gruppen mitgibt
  // „fällig“ nur, wenn das Futter wahrscheinlich aufgebraucht ist
  const due = renderQuickStart({ groups: [], onDemand: [{ groupIds: ['g3'], names: 'Rinder', sinceText: 'seit 73 h', due: true }, { groupIds: ['g5'], names: 'Bulle', sinceText: 'seit 2 h', due: false }], nowMs: 0 });
  assert.match(due, /class="quick-row due" data-action="start-bales" data-groups="g3"/);
  assert.match(due, /data-due="fällig">Rinder/);
  assert.doesNotMatch(due, /data-due="fällig">Bulle/);
  const demand = renderQuickStart({ groups: [], onDemand: [{ groupIds: ['g3', 'g4'], names: 'Rinder, Färsen', sinceText: 'seit 40 h' }, { groupIds: ['g5'], names: 'Bulle', sinceText: 'seit 2 h' }], nowMs: 0 });
  assert.equal((demand.match(/data-action="start-bales"/g) ?? []).length, 2);
  assert.match(demand, /data-groups="g3,g4">[\s\S]*?<strong class="row-name">Rinder, Färsen<\/strong><span class="row-sub">Futter vorlegen · seit 40 h/);

  const troughs = renderTroughLevels(Array.from({ length: 8 }, (_, i) => ({ name: `Gruppe ${i}`, text: 'ca. 3.624,8 kg FM · leer ca. Mi., 19:16', empty: false })));
  // die ersten 5 sichtbar, alle weiteren aufklappbar
  assert.equal((troughs.split('<details')[0].match(/class="mini-row/g) ?? []).length, 5);
  assert.equal((troughs.match(/class="mini-row/g) ?? []).length, 8);
  assert.match(troughs, /<summary>Alle 8 Gruppen anzeigen<\/summary>/);
  assert.ok(!renderTroughLevels([{ name: 'A', text: 'x', empty: false }]).includes('<details'));
  // langer Text steht als Unterzeile, der Name bleibt lesbar
  assert.match(troughs, /<span class="row-name">Gruppe 0<\/span><span class="row-sub">ca\. 3\.624,8 kg FM/);
});

import { renderTroughQuestion, renderAllowancePage } from '../src/app/trough-view.js';
import { renderBaleCountForm, renderBaleFeedingForm } from '../src/app/bale-view.js';

test('Reste-Abfrage, Zuschlag, Ballen zählen: eine Hauptaktion, Abbrechen links', () => {
  const q = renderTroughQuestion({}, { groupName: 'Kühe', previousAt: '2026-12-14T05:00:00Z', leftLastTime: false, temporaryStorages: [], targets: [], problems: [] });
  // Ablauf Fütterung: links „Keine Reste“, rechts weiter – an derselben Stelle wie „Beladung starten“ und das Dock
  assert.match(q, /class="form-actions action-bar"><button class="secondary big" data-action="trough-none">Keine Reste<\/button><button class="primary big" data-action="trough-confirm">Weiter mit Resten/);
  assert.equal((q.match(/class="primary big"/g) ?? []).length, 1);
  const a = renderAllowancePage([{ groupId: 'g1', groupName: 'Kühe', main: true, allowance: 0.06, adjusted: false }], 3500);
  assert.match(a, /class="form-actions action-bar"><button class="primary big" data-action="allowance-start">Beladung starten/);
  const c = renderBaleCountForm({ lines: [{ batchId: 'b1', fmKg: 500, fed: 2, disc: 0, discardedKg: 0 }] }, { batches: { b1: { name: 'Ballen', remainingCount: 10 } }, problems: [] });
  assert.match(c, /data-action="back">Überspringen<\/button><button class="primary big" data-action="bale-count-save">Speichern/);
  assert.match(c, /<strong>Ballen<\/strong><span class="row-sub wrap">/);
});

test('actionBar fixed: fest am unteren Rand (Klasse action-bar)', () => {
  assert.match(actionBar({ ok: 'Weiter', okAction: 'x', fixed: true }), /^<div class="form-actions action-bar">/);
  assert.match(actionBar({ ok: 'Weiter', okAction: 'x' }), /^<div class="form-actions">/);
});

import { renderHistory } from '../src/app/home.js';

test('Verlauf: Ration als Kopf, Zeitpunkt in der Unterzeile', () => {
  const p = { rationName: 'Winterration', groupName: 'Kühe', animalCount: 60, hours: 24, totals: { actualFmKg: 3500, actualDmKg: 1100, deviationFm: 0.01, deviationDm: 0.01 }, items: [] };
  const h = renderHistory([{ event: { id: 'e1', payload: p }, voided: false, payload: p, occurredAt: '2026-12-14T05:45:00Z', corrections: [] }]);
  assert.match(h, /<span class="h-main">Winterration<\/span>/);
  assert.match(h, /<span class="h-sub">[^<]*14\.12\.26/);
});

test('Erklärungen sind als Hilfetext markiert (erscheinen erst nach Tipp auf „?“), Werte bleiben sichtbar', () => {
  const feed = renderFeedForm({ stockTracked: true }, { isNew: true, problems: [], usedIn: [] });
  assert.match(feed, /<span class="muted small help-text">Für Heu, Einstreu, Lockfutter\./);
  const q = renderTroughQuestion({}, { groupName: 'Kühe', previousAt: '2026-12-14T05:00:00Z', fedFmKg: 3645, leftLastTime: false, temporaryStorages: [], targets: [], problems: [] });
  assert.match(q, /help-text">Stunden ohne Futter/);
  assert.match(q, /<p class="muted small">Gefüttert /); // Wert mit Grenze bleibt sichtbar
});

test('Reste-Abfrage: „Trog leer seit“ zugeklappt unter Weitere Angaben, nur ohne Reste', () => {
  const info = { groupName: 'Kälber', previousAt: '2026-12-16T07:28:00Z', fedFmKg: 110, leftLastTime: false, temporaryStorages: [], targets: [], problems: [] };
  const none = renderTroughQuestion({}, info);
  assert.match(none, /<details class="extras more-fields" data-more="trough-empty"><summary>Weitere Angaben<\/summary><div class="input"><span class="label">Trog leer seit/);
  assert.ok(none.indexOf('Reste im Trog') < none.indexOf('Trog leer seit'));
  // unter 1 % zählt als keine Reste: Frage bleibt
  assert.match(renderTroughQuestion({ fmKg: 1 }, info), /Trog leer seit/);
  // Reste über der Schwelle: Frage entfällt
  assert.doesNotMatch(renderTroughQuestion({ fmKg: 50 }, info), /Trog leer seit/);
  // schon gewählt: aufgeklappt
  assert.match(renderTroughQuestion({ emptyHours: 4 }, info), /data-more="trough-empty" open>/);
});

test('Futter vorlegen: vorbelegte Gruppen, Zeitpunkt und Gewicht als eine Zeile, mit „Ändern“ aufgeklappt', () => {
  const info = { groups: [{ id: 'g1', name: 'Jungvieh', animalCount: 20, onDemand: true }, { id: 'g2', name: 'Kälber', animalCount: 10, onDemand: true }],
    batches: [{ batchId: 'b1', name: 'Heulage', storageName: 'Ballenlager', remainingCount: 9, kgPerBale: 600, basis: 'weighed' }], problems: [] };
  const draft = { groupIds: ['g1'], animals: { g1: 22 }, date: '2026-12-22', time: '20:24', counts: { b1: 1 }, weights: {}, discards: { b1: 40 }, amounts: {} };
  const c = renderBaleFeedingForm(draft, info);
  assert.match(c, /<strong>Jungvieh<\/strong> · 22 Tiere/);
  assert.match(c, /Di\., 22\.12\., 20:24/);
  assert.match(c, /600,0 kg je Ballen · 40,0 kg Verwurf/);
  assert.ok(!/data-bale-group|data-bind="date"|data-bale-weight/.test(c));
  const open = renderBaleFeedingForm({ ...draft, open: { groups: true, time: true, 'weight:b1': true } }, info);
  assert.match(open, /data-bale-group="g2"/);
  assert.match(open, /data-bind="date"/);
  assert.match(open, /data-bale-weight="b1"/);
  // Ohne gewählte Gruppe bzw. ohne gültigen Zeitpunkt gleich aufgeklappt
  const empty = renderBaleFeedingForm({ ...draft, groupIds: [], time: '' }, info);
  assert.match(empty, /data-bale-group="g1"/);
  assert.match(empty, /data-bind="time"/);
});

test('Ration aus der Beladung geöffnet: Hinweis, warum dort andere Mengen stehen', () => {
  assert.match(setupDifference({ refusalAllowance: 0.06, coGroups: [] }), /^Mengen ohne Restfutter-Zuschlag \(6 %\)\./);
  assert.match(setupDifference({ refusalAllowance: -0.04, coGroups: ['jung'] }), /Restfutter-Zuschlag \([-−]4 %\) und mitgefütterte Gruppen/);
  assert.equal(setupDifference({ refusalAllowance: 0, coGroups: [] }), '');
  assert.equal(setupDifference({}), '');
});

test('Fütterung mit freier Kategorie: Name der Kategorie und geladene Futtermittel stehen dabei', async () => {
  const { renderFeedingDetail } = await import('../src/app/home.js');
  const { buildDemoEvents } = await import('../src/app/demo-data.js');
  let n = 0;
  const event = /** @type {any} */ (buildDemoEvents({ today: '2026-12-29', newId: () => `i${++n}`, deviceId: 'd' }).filter((e) => e.type === 'feeding.completed' && e.payload.items?.some((/** @type {any} */ i) => i.basis === 'dm')).at(-1));
  const entry = { event, payload: event.payload, occurredAt: event.occurredAt, corrections: [] };
  const id = event.payload.items.find((/** @type {any} */ i) => i.basis === 'dm').itemId;
  const html = renderFeedingDetail(/** @type {any} */ (entry), { categoryNames: { [id]: 'Grassilage' } });
  assert.match(html, /Grassilage \(frei\)<br><span class="small">Gras 2\. Schnitt 917,0 kg, [^<]+ 115,0 kg<\/span>/);
  // Ration gelöscht oder umgebaut: Futter bleibt lesbar
  assert.match(renderFeedingDetail(/** @type {any} */ (entry)), /Freie Kategorie<br><span class="small">Gras 2\. Schnitt/);
});

test('Diagramme am Handy: Das Diagramm steht vor den Einstellungen, gespeicherte Ansichten davor', async () => {
  const { renderAnalysis } = await import('../src/app/analysis-view.js');
  const a = { from: '2026-12-01', to: '2026-12-02', preset: '7d', groupId: '', granularity: 'day', chart: 'line', series: [{ metric: 'fm' }] };
  const result = { granularity: 'day', x: [{ key: '2026-12-01', date: '2026-12-01' }, { key: '2026-12-02', date: '2026-12-02' }], series: [{ label: 'FM', unit: 'kg', values: [1, 2] }] };
  const info = (/** @type {any[]} */ views, /** @type {any} */ r) => /** @type {any} */ ({ metrics: [{ key: 'fm', label: 'FM' }], feeds: [], groups: [], views, problems: [], result: r, stats: { feedings: 0, count: 0 } });
  const at = (/** @type {string} */ html, /** @type {string} */ h) => html.indexOf(`<h2>${h}</h2>`);
  const none = renderAnalysis(/** @type {any} */ (a), info([], result));
  assert.ok(at(none, 'Verlauf') >= 0 && at(none, 'Verlauf') < at(none, 'Werte') && at(none, 'Werte') < at(none, 'Ansichten'));
  const saved = renderAnalysis(/** @type {any} */ (a), info([{ id: 'v', name: 'Meine' }], result));
  assert.ok(at(saved, 'Ansichten') < at(saved, 'Verlauf'));
  // Ohne Diagramm (Eingaben fehlen) kommen die Einstellungen zuerst
  const empty = renderAnalysis(/** @type {any} */ (a), info([], null));
  assert.equal(at(empty, 'Verlauf'), -1);
  assert.ok(at(empty, 'Werte') >= 0);
});
