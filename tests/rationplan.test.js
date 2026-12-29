// Rationsvorschläge: lineare Optimierung, Grenzen und Richtwerte (erfundene Futterwerte)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPlan, DEFAULT_GUIDE, effectiveNutrients, guideDistance, healthEffect, healthIndex, planRation, rationHints, rationNutrition, rationPerAnimal } from '../src/core/index.js';
import { maximize } from '../src/core/linprog.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} statt ${b}`);

test('Simplex: bekannte Aufgaben, Gleichung, negative Grenze, unlösbar, unbeschränkt', () => {
  near(maximize([3, 5], [{ a: [1, 0], b: 4 }, { a: [0, 2], b: 12 }, { a: [3, 2], b: 18 }])?.value, 36);
  assert.deepEqual(maximize([-1, -2], [{ a: [1, 1], b: 10, eq: true }, { a: [-1, 0], b: -3 }, { a: [1, 0], b: 6 }])?.x.map((x) => Math.round(x * 1e6) / 1e6), [6, 4]);
  assert.equal(maximize([1], [{ a: [1], b: 1 }, { a: [-1], b: -2 }]), null);
  assert.equal(maximize([1, 0], [{ a: [0, 1], b: 1 }]), null);
  near(maximize([1, 1], [{ a: [1, 1], b: 2, eq: true }, { a: [2, 2], b: 4, eq: true }])?.value, 2);
});

const M = { ca: 8, p: 4.5, mg: 3, na: 3, k: 20, cl: 8, s: 3, cu: 8, zn: 40, mn: 60, se: 0.05 };
const V = {
  gras: { ash: 95, cp: 150, ge: 18.6, omd: 74, me: 10.5, sidP: 82, rmd: 3, fat: 32, starch: 0, sugar: 40, resistantStarch: 0, andfom: 470, passageRate: 2.6, ...M },
  schnitzel: { ash: 70, cp: 90, ge: 17.2, omd: 86, me: 12.2, sidP: 105, rmd: -7, fat: 8, starch: 0, sugar: 60, resistantStarch: 0, andfom: 420, passageRate: 2.9, ...M },
  ausgleich: { ash: 80, cp: 200, ge: 18.4, omd: 84, me: 12.6, sidP: 125, rmd: 1, fat: 35, starch: 330, sugar: 60, resistantStarch: 60, andfom: 220, passageRate: 3.5, ...M },
  mlf: { ash: 70, cp: 215, ge: 18.5, omd: 85, me: 12.8, sidP: 135, rmd: 3, fat: 38, starch: 260, sugar: 70, resistantStarch: 50, andfom: 250, passageRate: 3.5, ...M },
};
const eff = (values) => effectiveNutrients(/** @type {any} */ ({ source: 'table', table: 'T', entryId: '1', name: 'X', values }), []);
const feeds = Object.fromEntries(Object.keys(V).map((id) => [id, { id, name: id, dmFraction: id === 'gras' ? 0.3 : id === 'schnitzel' ? 0.25 : 0.88 }]));
const cow = { bodyMassKg: 650, fatPercent: 4.4, proteinPercent: 3.6, assumed: false };
const PRICE = { gras: 0.16, schnitzel: 0.19, ausgleich: 0.42, mlf: 0.40 };
const base = { gras: 11.5, schnitzel: 3.2, ausgleich: 3.2, mlf: 4 };
const positions = (dm = base, values = V, price = PRICE) => Object.entries(dm).map(([id, dmKg]) => /** @type {any} */ ({ id, name: id, place: id === 'mlf' ? 'station' : 'mix', dmKg, eurPerKg: price[id] ?? null, parts: [{ key: id, name: id, dmKg, nutrients: values[id] && eff(values[id]) }] }));
const plan = (goal, more = {}, pos = positions()) => /** @type {any} */ (planRation({ positions: pos, cow, milkCt: 45, goal, step: 0.1, feeds, ...more }));
const evaluate = (amounts, values = V) => /** @type {any} */ (rationNutrition(Object.entries(amounts).map(([key, dmKg]) => ({ key, name: key, dmKg, nutrients: eff(values[key]) })), { cow, lactating: true }));
const dmOf = (p) => Object.fromEntries(Object.entries(p.amounts).map(([k, x]) => [k.split(':')[1], x]));
const iofc = (dm, values = V) => evaluate(dm, values).milk.kg * 0.45 - Object.entries(dm).reduce((s, [k, x]) => s + x * PRICE[k], 0);
const sum = (dm) => Object.values(dm).reduce((s, x) => s + x, 0);

/** Alle Mengen im Raster durchprobieren, mit derselben Rechnung wie die Ration: Richtwerte halten, Gesundheitsindex sinkt höchstens so weit wie erlaubt */
function grid(score, values = V, step = 0.1) {
  let best = -Infinity;
  const today = healthIndex(evaluate(base, values));
  const allowed = Number(today.score) < 70 ? 0 : 3;
  const before = new Set(rationHints(evaluate(base, values)).map((h) => `${h.key}:${h.kind}`));
  for (let s = -10; s <= 10; s += 2.5) for (let a = -10; a <= 10; a += 1) for (let b = -10; b <= 10; b += 1) {
    const dm = { gras: 0, schnitzel: 3.2 * (1 + (a / 10) * step), ausgleich: 3.2 * (1 + (b / 10) * step), mlf: 4 * (1 + (s / 10) * step) };
    dm.gras = sum(base) - 4 - (dm.mlf - 4) * 0.5 - dm.schnitzel - dm.ausgleich;
    if (Math.abs(dm.gras / 11.5 - 1) > step) continue;
    const r = evaluate(dm, values);
    if (rationHints(r).some((h) => !before.has(`${h.key}:${h.kind}`))) continue;
    if (Number(healthEffect(healthIndex(r), today)?.change) < -allowed) continue;
    best = Math.max(best, score(dm, r));
  }
  return best;
}

test('Günstiger und mehr Milch: so gut wie das beste Raster, Schritt und Futtermenge eingehalten', () => {
  for (const [goal, score] of /** @type {[string, any][]} */ ([['iofc', (dm) => iofc(dm)], ['milk', (_, r) => r.milk.kg]])) {
    const p = plan(goal);
    assert.equal(p.status, 'ok');
    const dm = dmOf(p);
    const r = evaluate(dm);
    assert.ok(score(dm, r) >= grid(score) - 0.02, `${goal}: ${score(dm, r)} gegen Raster ${grid(score)}`);
    assert.ok(score(dm, r) > score(base, evaluate(base)));
    for (const k of Object.keys(base)) assert.ok(Math.abs(dm[k] / base[k] - 1) <= 0.1 + 1e-9, k);
    near(sum(dm), sum(base) + 0.5 * (dm.mlf - 4), 1e-6);
    assert.deepEqual(rationHints(r).filter((h) => !rationHints(evaluate(base)).some((x) => x.key === h.key)), []);
    assert.ok(p.binding.length > 0);
  }
});

test('Eigene Grenzen und Höchstanteil des Herstellers halten, von außerhalb wird zurückgeführt', () => {
  const p = dmOf(plan('milk', { limits: { mlf: { unit: 'fm', max: 4.6 }, schnitzel: { unit: 'percent', max: 14.8 } } }));
  assert.ok(p.mlf <= 4.6 * 0.88 + 1e-6);
  assert.ok((p.schnitzel / sum(p)) * 100 <= 14.8 + 1e-6);
  // 4 kg TM bei höchstens 3 kg FM: 10 % zurück, mehr erlaubt die Schrittweite nicht
  near(dmOf(plan('milk', { limits: { mlf: { unit: 'fm', max: 3 } } })).mlf, 3.6);
  const labelled = positions();
  labelled[2].parts[0].nutrients = effectiveNutrients(/** @type {any} */ ({ source: 'table', table: 'T', entryId: '1', name: 'X', values: V.ausgleich }), [{ id: 'l', analysis: /** @type {any} */ ({ feedId: 'ausgleich', source: 'label', date: '2026-12-01', values: {}, maxPercent: 14 }) }]);
  assert.ok((dmOf(plan('milk', {}, labelled)).ausgleich / sum(base)) * 100 <= 14 + 0.2);
  // Höchstmenge des Herstellers: 3,5 kg FM mit 88 % TS
  const capped = positions();
  capped[2].parts[0].nutrients = effectiveNutrients(/** @type {any} */ ({ source: 'table', table: 'T', entryId: '1', name: 'X', values: V.ausgleich }), [{ id: 'l', analysis: /** @type {any} */ ({ feedId: 'ausgleich', source: 'label', date: '2026-12-01', dmFraction: 0.88, values: {}, maxFmKg: 3.5 }) }]);
  assert.ok(dmOf(plan('milk', {}, capped)).ausgleich <= 3.5 * 0.88 + 1e-6);
  assert.ok(dmOf(plan('milk')).ausgleich > 3.5 * 0.88);
});

test('Gesünder: Abstand zu den Richtwerten sinkt, Milch höchstens 1 % weniger; ohne Verstoß nichts zu tun', () => {
  const sweet = { ...V, gras: { ...V.gras, sugar: 95 } };
  const now = evaluate(base, sweet);
  assert.ok(rationHints(now).some((h) => h.key === 'sugar'));
  const p = plan('healthy', {}, positions(base, sweet));
  const r = evaluate(dmOf(p), sweet);
  assert.ok(guideDistance(r) < guideDistance(now));
  assert.ok(r.milk.kg >= now.milk.kg * 0.99 - 1e-6);
  const both = plan('both', {}, positions(base, sweet));
  const b = evaluate(dmOf(both), sweet);
  assert.ok(guideDistance(b) < guideDistance(now));
  assert.ok(iofc(dmOf(both), sweet) >= iofc(base, sweet) - 1e-6);
  const fine = { ...V, gras: { ...V.gras, rmd: 1.5 } };
  assert.deepEqual(rationHints(evaluate(base, fine)), []);
  // Ohne Verstoß geht es noch gesünder, solange der Abstand fehlt
  const more = plan('healthy', {}, positions(base, fine));
  assert.ok(Number(healthIndex(evaluate(dmOf(more), fine)).score) > Number(healthIndex(evaluate(base, fine)).score) + 0.5);
  // Alles mit Abstand eingehalten: nichts zu tun
  const top = { ...base, gras: 14.5, ausgleich: 1.7, mlf: 2.5 };
  const calm = { ...V, gras: { ...V.gras, rmd: 0 }, mlf: { ...V.mlf, rmd: 0 }, ausgleich: { ...V.ausgleich, rmd: 0 }, schnitzel: { ...V.schnitzel, rmd: 0 } };
  assert.ok(Number(healthIndex(evaluate(top, calm)).score) > 99.5, String(healthIndex(evaluate(top, calm)).score));
  assert.deepEqual(plan('healthy', {}, positions(top, calm)), { status: 'healthy' });
});

test('Spurenelemente halten keinen Vorschlag auf', () => {
  const pos = positions();
  const added = positions();
  for (const p of added) p.parts[0].nutrients = effectiveNutrients(/** @type {any} */ ({ source: 'table', table: 'T', entryId: '1', name: 'X', values: V[p.id] }),
    p.id === 'schnitzel' ? /** @type {any} */ ([{ id: 'l', analysis: { feedId: p.id, source: 'label', date: '2026-12-01', values: {}, additives: { cu: 300 } } }]) : []);
  assert.deepEqual(plan('iofc', {}, added).amounts, plan('iofc', {}, pos).amounts);
});

test('Vorratsziel geht vor: Menge hält die Grenze, sonst wird so viel gespart wie möglich', () => {
  const cap = (maxShare) => ({ stock: [{ name: 'gras', feedIds: ['gras'], maxShare }] });
  for (const goal of ['iofc', 'milk', 'healthy', 'both']) {
    const p = plan(goal, cap(0.97));
    assert.equal(p.status, 'ok', goal);
    assert.ok(dmOf(p).gras <= 11.5 * 0.97 + 1e-6, `${goal}: ${dmOf(p).gras}`);
  }
  // Mehr als erlaubt sparen geht nicht: Vergleich mit der kleinsten Grasmenge im Raster
  const free = plan('milk', cap(0.5));
  const before = new Set(rationHints(evaluate(base)).map((h) => `${h.key}:${h.kind}`));
  let least = Infinity;
  for (let s = -10; s <= 10; s += 2.5) for (let a = -10; a <= 10; a += 1) for (let b = -10; b <= 10; b += 1) {
    const dm = { gras: 0, schnitzel: 3.2 * (1 + a / 100), ausgleich: 3.2 * (1 + b / 100), mlf: 4 * (1 + s / 100) };
    dm.gras = sum(base) - 4 - (dm.mlf - 4) * 0.5 - dm.schnitzel - dm.ausgleich;
    if (Math.abs(dm.gras / 11.5 - 1) <= 0.1 && !rationHints(evaluate(dm)).some((h) => !before.has(`${h.key}:${h.kind}`))) least = Math.min(least, dm.gras);
  }
  assert.ok(least < 11.5 && dmOf(free).gras <= least + 0.03, `${dmOf(free).gras} gegen ${least}`);
  // Reicht der Vorrat, begrenzt er nur nach oben und ändert sonst nichts
  assert.deepEqual(plan('iofc', cap(2)).amounts, plan('iofc').amounts);
  // Austauschbare Futtermittel zählen zusammen
  const both = dmOf(plan('milk', { stock: [{ name: 'S', feedIds: ['gras', 'schnitzel'], maxShare: 0.98 }] }));
  assert.ok(both.gras + both.schnitzel <= 14.7 * 0.98 + 1e-6);
});

test('Fehlende Angaben werden genannt', () => {
  assert.deepEqual(plan('iofc', {}, positions(base, V, { ...PRICE, gras: undefined })), { status: 'price', names: ['gras'] });
  assert.equal(plan('milk', {}, positions(base, V, { ...PRICE, gras: undefined })).status, 'ok');
  assert.deepEqual(plan('iofc', { milkCt: null }), { status: 'milkPrice' });
  assert.deepEqual(plan('milk', {}, positions(base, { ...V, gras: undefined })), { status: 'nutrients', names: ['gras'] });
  // Kleinmengen bleiben
  const small = plan('milk', {}, [...positions(), { id: 'min', name: 'min', place: 'mix', dmKg: 0.1, eurPerKg: null, parts: [{ key: 'min', name: 'min', dmKg: 0.1, nutrients: undefined }] }]);
  near(small.amounts['mix:min'], 0.1);
});

test('Eintragen: Einheiten bleiben, gerundet, Teilmengen wachsen mit, Zufütterung als feste Menge', () => {
  const ration = { id: 'r', groupId: 'a', items: [{ id: 'i1', kind: 'feed', feedId: 'gras', amount: { value: 2300, basis: 'fm', per: 'group', referenceAnimalCount: 60 } }, { id: 'i2', kind: 'feed', feedId: 'schnitzel', amount: { value: 3.2, basis: 'dm', per: 'animal' } }],
    sequence: { steps: [{ id: 's1', kind: 'load', itemId: 'i1', quantity: { type: 'fixed', fmKg: 1000 } }, { id: 's2', kind: 'load', itemId: 'i2', quantity: { type: 'fixed' } }] },
    supplements: [{ id: 'z', groupId: 'a', feedId: 'mlf', mode: 'station', amount: { value: 4.5, basis: 'fm', per: 'animal' } }] };
  const pos = positions({ gras: 11.5, schnitzel: 3.2, mlf: 4.224 });
  const next = applyPlan(ration, pos, { 'mix:gras': 12.65, 'mix:schnitzel': 3.2, 'station:mlf': 4.4 }, feeds);
  assert.deepEqual(next.items[0].amount, { value: 2530, basis: 'fm', per: 'group', referenceAnimalCount: 60 });
  assert.equal(next.items[1], ration.items[1]);
  near(next.sequence.steps[0].quantity.fmKg, 1100, 1e-6);
  assert.deepEqual(next.supplements[0].amount, { value: 5, basis: 'fm', per: 'animal' });
  near(rationPerAnimal(next, feeds)[0].dmKg, (2530 / 60) * 0.3);
  assert.equal(ration.items[0].amount.value, 2300);
});

test('Vorschlagsseite: Ergebnis, Gründe und fehlende Angaben, Namen maskiert', async () => {
  const { renderPlan } = await import('../src/app/plan-view.js');
  const info = { rationName: 'A & B', milkCt: 45, provisional: false, milkFactor: 1 };
  assert.match(renderPlan({ status: 'price', goal: 'iofc', step: 0.1, names: ['<b>'] }, info), /A &amp; B[\s\S]*&lt;b&gt; fehlt der Preis/);
  const none = renderPlan({ status: 'none', goal: 'milk', step: 0.1, binding: [{ type: 'step', name: 'Gras', kind: 'low' }, { type: 'limit', name: 'Schrot', kind: 'high' }, { type: 'guide', key: 'fibre', kind: 'low' }] }, info);
  assert.match(none, /nichts Besseres[\s\S]*Gras ist schon 10\u00a0% weniger[\s\S]*deine Höchstmenge bei Schrot[\s\S]*Richtwert für/);
  assert.doesNotMatch(none, /plan-apply/);
});

test('Vorschlag hält übliche Tagesmengen ein; wer schon darüber liegt, bekommt nichts davon mehr', () => {
  const named = (id, name) => (p) => (p.id === id ? { ...p, parts: [{ ...p.parts[0], nutrients: { ...p.parts[0].nutrients, table: { ...p.parts[0].nutrients.table, name } } }] } : p);
  const pos = positions().map(named('schnitzel', 'Rübenpressschnitzel'));
  // Hier geht es nur um die Tagesmengen, sonst begrenzt vorher der Grobfutteranteil
  const open = { ...cow, guide: { ...DEFAULT_GUIDE, ration: { ...DEFAULT_GUIDE.ration, forageMin: 0 } } };
  const free = dmOf(plan('milk', { step: 0.5, cow: open }, pos));
  assert.ok(free.schnitzel > base.schnitzel * 1.2, 'ohne Grenze deutlich mehr');
  const daily = (maxDmPercent) => [{ id: 'p', name: 'Pressschnitzel', re: /schnitzel/i, maxDmPercent, source: '' }];
  const capped = plan('milk', { step: 0.5, daily: daily(16), cow: open }, pos);
  const total = Object.values(dmOf(capped)).reduce((s, x) => s + x, 0);
  assert.ok(dmOf(capped).schnitzel <= 0.16 * total + 1e-6);
  assert.ok(capped.binding.some((b) => b.type === 'daily' && b.name === 'Pressschnitzel'));
  assert.ok(dmOf(plan('milk', { step: 0.5, daily: daily(5), cow: open }, pos)).schnitzel <= base.schnitzel + 1e-6);
});

test('Grobfutteranteil: Vorschläge bleiben über der Grenze, auch mit großem Spielraum; 0 schaltet sie aus', () => {
  const share = (dm) => (dm.gras / sum(dm)) * 100;
  for (const goal of ['milk', 'iofc']) for (const step of [0.2, 0.5]) {
    const p = plan(goal, { step });
    assert.equal(p.status, 'ok');
    assert.ok(share(dmOf(p)) >= 50 - 1e-6, `${goal} ${step}: ${share(dmOf(p))}`);
  }
  // Ohne die Grenze beim Gesundheitsindex hält der Richtwert selbst auf
  assert.ok(plan('milk', { step: 0.5, maxLoss: 100 }).binding.some((b) => b.type === 'guide' && b.key === 'forage'));
  const off = { ...cow, guide: { ...DEFAULT_GUIDE, ration: { ...DEFAULT_GUIDE.ration, forageMin: 0 }, health: { maxLoss: 100 } } };
  assert.ok(share(dmOf(plan('milk', { step: 0.5, cow: off }))) < 45);
  // Schon darunter: nicht noch weniger
  const low = { ...base, gras: 9.5, ausgleich: 5.2 };
  const from = share(low);
  assert.ok(from < 50);
  const p = plan('milk', {}, positions(low));
  if (p.status === 'ok') assert.ok(share(dmOf(p)) >= from - 0.1);
});

test('Gesundheitsindex: Vorschläge halten die Grenze und sind so gut wie das beste Raster, über und unter 70 Punkten', () => {
  const sweet = { ...V, gras: { ...V.gras, sugar: 95 } }, rich = { ...V, gras: { ...V.gras, rmd: 6 } };
  for (const values of [V, sweet, rich]) for (const step of [0.1, 0.5]) {
    const today = healthIndex(evaluate(base, values));
    const run = (goal) => { const p = plan(goal, { step }, positions(base, values)); assert.equal(p.status, 'ok'); return { p, dm: dmOf(p), r: evaluate(dmOf(p), values) }; };
    for (const [goal, score] of /** @type {[string, any][]} */ ([['milk', (_, r) => r.milk.kg], ['iofc', (dm) => iofc(dm, values)]])) {
      const { dm, r } = run(goal);
      assert.equal(healthEffect(healthIndex(r), today)?.tooMuch, false, `${goal} ${step}`);
      assert.ok(score(dm, r) >= grid(score, values, step) - 0.02, `${goal} ${step}: ${score(dm, r)} gegen ${grid(score, values, step)}`);
    }
    const milkNow = evaluate(base, values).milk.kg;
    const points = (_, r) => (r.milk.kg >= milkNow * 0.99 ? Number(healthIndex(r).score) : -Infinity);
    const { dm, r } = run('healthy');
    assert.ok(r.milk.kg >= milkNow * 0.99 - 1e-6);
    assert.ok(Number(healthIndex(r).score) >= grid(points, values, step) - 0.3, `gesünder ${step}: ${healthIndex(r).score} gegen ${grid(points, values, step)}`);
    assert.ok(dm.gras > 0);
    const both = run('both');
    assert.ok(iofc(both.dm, values) >= iofc(base, values) - 1e-6);
    assert.ok(Number(healthIndex(both.r).score) > Number(today.score));
  }
  assert.ok(plan('milk', { step: 0.5 }).binding.some((b) => b.type === 'health'));
  assert.ok(evaluate(dmOf(plan('milk', { step: 0.5, maxLoss: 100 }))).milk.kg > evaluate(dmOf(plan('milk', { step: 0.5 }))).milk.kg);
});

test('Lässt sich der Index nicht rechnen, geht der Vorschlag wie früher', () => {
  const { sugar, ...without } = V.gras;
  assert.ok(sugar);
  const values = { ...V, gras: without };
  assert.equal(healthIndex(evaluate(base, values)).score, null);
  for (const goal of ['milk', 'iofc']) assert.equal(plan(goal, {}, positions(base, values)).status, 'ok');
});

test('Bereiche mit 0 Punkten: Vorschlag statt „nichts Besseres“, ohne dass der Gesundheitsindex sinkt', () => {
  // Zucker und Stickstoff weit über dem Richtwert: Unter 0 bringt eine Verbesserung keine Punkte, darf also nichts anderes aufwiegen
  const values = { ...V, gras: { ...V.gras, sugar: 120, rmd: 9 }, ausgleich: { ...V.ausgleich, rmd: 12 }, mlf: { ...V.mlf, rmd: 12, sugar: 60 } };
  const before = evaluate(base, values), today = healthIndex(before);
  assert.deepEqual(today.areas.filter((a) => a.points === 0).map((a) => a.key), ['rumen', 'nitrogen']);
  const gain = { iofc: (/** @type {any} */ dm) => iofc(dm, values) - iofc(base, values), milk: (/** @type {any} */ dm) => evaluate(dm, values).milk.kg - before.milk.kg };
  for (const goal of ['iofc', 'milk', 'healthy', 'both']) {
    const p = plan(goal, { step: 0.2 }, positions(base, values));
    assert.equal(p.status, 'ok', goal);
    const dm = dmOf(p);
    assert.ok(Number(healthEffect(healthIndex(evaluate(dm, values)), today)?.change) > -0.5, goal);
    if (goal === 'iofc' || goal === 'milk') assert.ok(gain[goal](dm) > 0.1, goal);
  }
});

test('Faser verletzt, aber wenig Stärke: „mehr Milch“ bringt mehr Milch, ohne dass der Index sinkt', () => {
  // 223 g Faser, 246 g Stärke und Zucker: Gemessen wird an „viel Stärke“ (280 g Faser), seine Punkte hat der Index aus „wenig Stärke“. Damit galt schon die heutige Ration als unzulässig
  const starchy = { resistantStarch: 60, rmd: -2 };
  const values = { ...V, ausgleich: { ...V.ausgleich, ...starchy, starch: 450 }, mlf: { ...V.mlf, ...starchy, starch: 400, resistantStarch: 50 } };
  const dm = { gras: 10, schnitzel: 1, ausgleich: 5, mlf: 7 };
  const before = evaluate(dm, values);
  assert.deepEqual(rationHints(before).map((h) => h.key), ['forage', 'fibre']);
  const after = evaluate(dmOf(plan('milk', {}, positions(dm, values))), values);
  assert.ok(after.milk.kg > before.milk.kg + 0.3, `${after.milk.kg} gegen ${before.milk.kg}`);
  assert.ok(Number(healthEffect(healthIndex(after), healthIndex(before))?.change) > -0.5);
});

test('Stärke und Zucker unbekannt: Der Vorschlag hält die höhere Faser, sonst verwirft ihn die Prüfung', () => {
  const { sugar, ...without } = V.gras;
  assert.ok(sugar);
  const values = { ...V, gras: without };
  const before = evaluate(base, values);
  assert.equal(before.perKg.rumenStarchSugar, undefined);
  assert.deepEqual(rationHints(before).filter((h) => h.key === 'fibre'), []);
  const p = plan('milk', { step: 0.5 }, positions(base, values));
  assert.equal(p.status, 'ok');
  assert.deepEqual(rationHints(evaluate(dmOf(p), values)).filter((h) => h.key === 'fibre'), []);
});

test('Große Schrittweite: „gesünder“ nutzt auch kleine Änderungen beim Kraftfutter am Roboter', () => {
  // Weniger Kraftfutter hilft hier am meisten, aber schon die gröbste Stufe darunter kostet zu viel Milch
  const values = { ...V, gras: { ...V.gras, rmd: 1 } };
  const dm = { gras: 9, schnitzel: 3.2, ausgleich: 2, mlf: 6 };
  const before = evaluate(dm, values), after = evaluate(dmOf(plan('healthy', { step: 0.2 }, positions(dm, values))), values);
  assert.ok(Number(healthEffect(healthIndex(after), healthIndex(before))?.change) > 9);
  assert.ok(after.milk.kg >= before.milk.kg * 0.99 - 0.01);
});
