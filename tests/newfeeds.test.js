// Neue Futtermittel aus der Tabelle: Höchstpreis, Richtwerte, Tagesmengen, Eintragen (erfundene Futterwerte)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderNewFeeds } from '../src/app/newfeed-view.js';
import { renderCompareBody } from '../src/app/ration-compare.js';
import { DEFAULT_GUIDE, healthEffect, healthIndex, applyNewFeed, applyTroughAmounts, bestCombination, checkFeed, compareRations, effectiveNutrients, FOOD_LIMITS, rankNewFeeds, rationHints, rationNutrition, rationResult, roughFeeds, syncSequence, tradeFeeds } from '../src/core/index.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} statt ${b}`);
const M = { ca: 7, p: 4.5, mg: 3, na: 3, k: 20, cl: 8, s: 3 };
const V = {
  gras: { ash: 95, cp: 135, ge: 18.6, omd: 74, me: 10.5, sidP: 80, rmd: 1, fat: 32, starch: 0, sugar: 40, resistantStarch: 0, andfom: 470, passageRate: 2.6, ...M },
  alt: { ash: 80, cp: 180, ge: 18.4, omd: 84, me: 12.4, sidP: 120, rmd: -1, fat: 35, starch: 330, sugar: 60, resistantStarch: 60, andfom: 220, passageRate: 3.5, ...M },
  mlf: { ash: 70, cp: 200, ge: 18.5, omd: 85, me: 12.8, sidP: 135, rmd: 1, fat: 38, starch: 260, sugar: 70, resistantStarch: 50, andfom: 250, passageRate: 3.5, ...M },
};
const eff = (values) => effectiveNutrients(/** @type {any} */ ({ source: 'table', table: 'T', entryId: '1', name: 'X', values }), []);
const cow = { bodyMassKg: 650, fatPercent: 4.2, proteinPercent: 3.5, assumed: false };
const make = (dm, price) => Object.entries(dm).map(([id, dmKg]) => /** @type {any} */ ({ id, name: id, place: id === 'mlf' ? 'station' : 'mix', dmKg, eurPerKg: price[id] ?? null, parts: [{ key: id, name: id, dmKg, nutrients: eff(V[id]) }] }));
// Silage ohne Preis: Für den Höchstpreis zählt nur das ersetzte Futter
const positions = make({ gras: 14, alt: 3, mlf: 4 }, { alt: 0.35, mlf: 0.38 });
const entry = (id, name, values = {}, dmFraction = 0.88) => ({ id, name, dmFraction, values: { ...V.alt, ...values } });
const run = (entries, more = {}) => /** @type {any} */ (rankNewFeeds({ positions, replaces: 'alt', dmKg: 1, entries, cow, milkCt: 45, feeds: {}, ...more }));
const milk = (parts) => /** @type {any} */ (rationNutrition(parts, { cow, lactating: true }));

test('Gleiches Futter darf genau so viel kosten wie das ersetzte, umgerechnet auf seinen TS-Gehalt', () => {
  const r = run([entry('a', 'Gleich'), entry('b', 'Gleich feucht', {}, 0.25)]);
  for (const f of r.feeds) { near(f.milkKg, 0, 1e-9); near(f.maxEurPerKg, 0.35 * f.dmFraction, 1e-9); assert.deepEqual(f.worse, []); }
});

test('Zum Höchstpreis bleibt der IOFC gleich', () => {
  const e = entry('a', 'Reicher', { me: 13.6, omd: 90, sidP: 130 });
  const [f] = run([e]).feeds;
  const parts = [...positions.flatMap((p) => p.parts.map((q) => (p.id === 'alt' ? { ...q, dmKg: 2 } : q))), { key: 'n', name: 'n', dmKg: 1, nutrients: eff(e.values) }];
  const before = milk(positions.flatMap((p) => p.parts)).milk.kg * 0.45 - 3 * 0.35;
  near(milk(parts).milk.kg * 0.45 - 2 * 0.35 - f.maxEurPerKg / 0.88, before, 1e-9);
  assert.ok(f.milkKg > 0 && f.maxEurPerKg > 0.35 * 0.88);
  assert.equal(run([e], { milkCt: null }).feeds[0].maxEurPerKg, null);
  assert.equal(run([e], { replaces: 'gras' }).feeds[0].maxEurPerKg, null, 'Silage ohne Preis');
});

test('Reihenfolge: passende nach Wert, danach die mit verletzten Richtwerten oder zu großer Tagesmenge', () => {
  const rows = [entry('z', 'Zucker', { sugar: 900, starch: 0, me: 14 }), entry('m', 'Mager', { me: 10, omd: 68 }), entry('g', 'Gut', { me: 13.5, omd: 90 }), entry('w', 'Weizen', { me: 13.9, omd: 91 })];
  const r = run(rows, { dmKg: 3, daily: [{ .../** @type {any} */ (FOOD_LIMITS.find((l) => l.id === 'wheat')), maxFmKg: 3 }] });
  assert.deepEqual(r.feeds.slice(0, 2).map((f) => f.name), ['Gut', 'Mager']);
  const by = Object.fromEntries(r.feeds.map((f) => [f.name, f]));
  assert.ok(by.Zucker.worse.some((h) => h.key === 'sugar'));
  assert.equal(by.Weizen.over, 'Weizen');
  assert.equal(by.Gut.over, undefined);
});

test('Menge höchstens so groß wie das ersetzte Futter; ohne Nährstoffe wird gefragt', () => {
  assert.equal(run([entry('a', 'A')], { dmKg: 9 }).dmKg, 3);
  assert.equal(run([], { replaces: 'mlf' }).status, 'none', 'Futter an der Station');
  const blind = positions.map((p) => (p.id === 'gras' ? { ...p, parts: [{ ...p.parts[0], nutrients: undefined }] } : p));
  assert.deepEqual(run([entry('a', 'A')], { positions: blind }), { status: 'nutrients', names: ['gras'] });
});

test('Handelsfutter: ohne Grobfutter, Harnstoff, Öl, Lücken und Spielarten der Stabilität', () => {
  const list = [entry('1', 'Gerste'), entry('2', 'Biertreber', { passageRate: 2.9 }, 0.25), entry('3', 'Heu', { passageRate: 2.6 }), entry('4', 'Futterharnstoff', { cp: 2800 }), entry('5', 'Rapsöl', { fat: 999 }),
    entry('6', 'Kartoffelprotein', { sidP: undefined }), entry('7', 'Rapsextraktionsschrot unbehandelt, hoch pansenstabil'), entry('8', 'Rapsextraktionsschrot, gezielt therm. beh., sehr stabil'), entry('10', 'Glycerin', { cp: 0 }), entry('11', 'Sojaschrot, höhere Pansenstabilität'), entry('9', 'Sojaschrot, gezielt behandelt, pansenstabil')];
  assert.deepEqual(tradeFeeds(list).map((e) => e.id), ['1', '2', '9']);
});

test('Eintragen: altes Futter kleiner, neues dahinter mit Ladeschritt; ganz ersetzt entfällt es', () => {
  const ration = { items: [{ id: 'a', kind: 'feed', feedId: 'alt', amount: { value: 200, basis: 'fm', per: 'group', referenceAnimalCount: 60 } }, { id: 'g', kind: 'feed', feedId: 'gras', amount: { value: 14, basis: 'dm', per: 'animal' } }],
    sequence: { steps: [{ kind: 'load', id: 's1', itemId: 'a', quantity: { type: 'fixed' } }, { kind: 'load', id: 's2', itemId: 'g', quantity: { type: 'fixed' } }] } };
  let n = 0;
  const part = syncSequence(applyNewFeed(ration, 'alt', 1, 3, { id: 'neu', dmFraction: 0.88 }, 'x'), () => `n${++n}`);
  assert.deepEqual(part.items.map((i) => [i.feedId, i.amount.value]), [['alt', 133], ['neu', 1.14], ['gras', 14]]);
  assert.deepEqual(part.sequence.steps.map((s) => s.itemId), ['a', 'g', 'x']);
  const all = syncSequence(applyNewFeed(ration, 'alt', 3, 3, { id: 'neu', dmFraction: 0.88 }, 'x'), () => `n${++n}`);
  assert.deepEqual(all.items.map((i) => i.feedId), ['neu', 'gras']);
  assert.deepEqual(all.sequence.steps.map((s) => s.itemId), ['g', 'x']);
});

const cand = (id, values, eurPerKg = null, dmFraction = 0.88) => ({ id, name: id, dmFraction, nutrients: eff({ ...V.alt, ...values }), eurPerKg });
const base = { cow, milkCt: 45, feeds: { gras: { name: 'gras', dmFraction: 0.35 }, alt: { name: 'alt', dmFraction: 0.88 }, mlf: { name: 'mlf', dmFraction: 0.88 } } };

test('Ersatz für Futter ohne Preis: Vergleich mit dem besten Ersatz, der einen Preis hat', () => {
  // 10 % der Silage ersetzen, die Silage hat keinen Preis
  const candidates = [cand('teuer', {}, 0.4), cand('billig', {}, 0.3), cand('offen', { me: 12.6 })];
  const r = /** @type {any} */ (rankNewFeeds({ ...base, positions, replaces: 'gras', dmKg: 1.4, candidates }));
  assert.deepEqual(r.reference, { id: 'billig', name: 'billig' });
  const by = Object.fromEntries(r.feeds.map((f) => [f.id, f]));
  near(by.billig.gainEur, 0); near(by.teuer.gainEur, -1.4 * 0.1);
  near(by.billig.maxEurPerKg, 0.3 * 0.88); near(by.teuer.maxEurPerKg, 0.3 * 0.88);
  // Zum Höchstpreis gleich gut wie das beste mit Preis
  near(by.offen.milkKg * 0.45 - (1.4 * by.offen.maxEurPerKg) / 0.88, by.billig.milkKg * 0.45 - 1.4 * 0.3);
  assert.equal(by.offen.gainEur, null);
});

test('Futter, das schon in der Ration ist, kann auch der Ersatz sein; das weichende selbst nicht', () => {
  const own = positions.map((p) => ({ id: p.id, name: p.name, dmFraction: 0.88, nutrients: p.parts[0].nutrients, eurPerKg: p.eurPerKg }));
  const r = /** @type {any} */ (rankNewFeeds({ ...base, positions, replaces: 'gras', dmKg: 1, candidates: own }));
  assert.deepEqual(r.feeds.map((f) => f.id).sort(), ['alt', 'mlf']);
  // Eigene Höchstmenge zählt das Futter an der Station mit
  const limited = /** @type {any} */ (rankNewFeeds({ ...base, positions, replaces: 'gras', dmKg: 1, candidates: own, limits: { mlf: { unit: 'dm', max: 4.5 } } }));
  assert.equal(limited.feeds.find((f) => f.id === 'mlf').over, 'mlf');
});

test('Grenze laut Hersteller: beim Ersetzen, Prüfen und in der Kombination', () => {
  const labelled = (values, more) => effectiveNutrients(/** @type {any} */ ({ source: 'table', table: 'T', entryId: '1', name: 'X', values: { ...V.alt, ...values } }), [{ id: 'l', analysis: /** @type {any} */ ({ feedId: 'neu', source: 'label', date: '2026-12-01', dmFraction: 0.88, values: {}, ...more }) }]);
  const neu = (more, eurPerKg = 0.2) => ({ ...cand('neu', {}, eurPerKg), nutrients: labelled({}, more) });
  const rank = (more, dmKg) => /** @type {any} */ (rankNewFeeds({ ...base, positions, replaces: 'gras', dmKg, candidates: [neu(more)] })).feeds[0];
  // 21 kg TM: 5 % sind 1,05 kg TM; 1 kg FM sind 0,88 kg TM
  assert.equal(rank({ maxPercent: 5 }, 1).over, undefined);
  assert.deepEqual([rank({ maxPercent: 5 }, 1.2).over, rank({ maxPercent: 5 }, 1.2).overMaker], ['neu', true]);
  assert.equal(rank({ maxFmKg: 1 }, 1).overMaker, true);
  assert.equal(rank({}, 3).over, undefined);
  const r = /** @type {any} */ (checkFeed({ ...base, positions: make({ gras: 12, alt: 3, mlf: 4 }, { gras: 0.18, alt: 0.35, mlf: 0.38 }), candidate: neu({ maxFmKg: 1 }), step: 0.2 }));
  assert.deepEqual(r.stop, { type: 'amount', name: 'neu', maker: true });
  assert.ok(r.rows.at(-1).dmKg <= 0.88);
  const candidates = [neu({ maxFmKg: 0.5 }, 0.01), cand('anderes', { me: 12.2 }, 0.3)];
  const c = /** @type {any} */ (bestCombination({ ...base, positions, replaces: 'alt', dmKg: 1, candidates }));
  near(c.components.find((x) => x.id === 'neu').dmKg, 0.44);
});

test('Beste Kombination: so gut wie das feinste Raster aus zwei Futtern, keine Kleinstmengen', () => {
  // Das bessere allein verletzt die RMD, deshalb braucht es das andere dazu
  const candidates = [cand('eiweiss', { me: 13.8, omd: 91, sidP: 190, rmd: 60, cp: 400 }, 0.28), cand('energie', { me: 12.4, sidP: 95, rmd: -10, cp: 95 }, 0.34), cand('teuer', {}, 0.9)];
  // Hier zählt nur das Geld, ohne Grenze beim Gesundheitsindex
  const input = { ...base, cow: { ...cow, guide: { ...DEFAULT_GUIDE, health: { maxLoss: 100 } } }, positions, replaces: 'gras', dmKg: 2, candidates };
  const c = /** @type {any} */ (bestCombination(input));
  near(c.components.reduce((s, x) => s + x.dmKg, 0), 2);
  assert.ok(c.components.every((x) => x.dmKg >= 0.2));
  const before = milk(positions.flatMap((p) => p.parts)).milk.kg;
  let best = -Infinity;
  for (let k = 0; k <= 200; k += 1) {
    const e = (2 * k) / 200;
    const r = milk([...positions.flatMap((p) => p.parts.map((q) => (p.id === 'gras' ? { ...q, dmKg: 12 } : q))), { key: 'e', name: 'e', dmKg: e, nutrients: candidates[0].nutrients }, { key: 'p', name: 'p', dmKg: 2 - e, nutrients: candidates[1].nutrients }]);
    if (!rationHints(r).length) best = Math.max(best, (r.milk.kg - before) * 0.45 - e * 0.28 - (2 - e) * 0.34);
  }
  assert.ok(best > -Infinity);
  assert.deepEqual(c.components.map((x) => x.id).sort(), ['eiweiss', 'energie']);
  assert.ok(c.netEur >= best - 0.01, `${c.netEur} gegen ${best}`);
  assert.equal(bestCombination({ ...input, milkCt: null }), null);
  // Mit der Grenze sucht die App die beste Kombination, die sie einhält
  const today = healthIndex(milk(positions.flatMap((p) => p.parts)));
  const healthy = /** @type {any} */ (bestCombination({ ...input, cow }));
  const swapped = (/** @type {any[]} */ added) => milk([...positions.flatMap((p) => p.parts.map((q) => (p.id === 'gras' ? { ...q, dmKg: 12 } : q))), ...added]);
  const change = (/** @type {any[]} */ added) => Number(healthEffect(healthIndex(swapped(added)), today)?.change);
  const partsOf = (/** @type {number} */ e) => [{ key: 'e', name: 'e', dmKg: e, nutrients: candidates[0].nutrients }, { key: 'p', name: 'p', dmKg: 2 - e, nutrients: candidates[1].nutrients }];
  assert.ok(change(healthy.components.map((x) => ({ key: x.id, name: x.id, dmKg: x.dmKg, nutrients: candidates.find((y) => y.id === x.id)?.nutrients }))) >= -3.5);
  let limited = -Infinity;
  for (let k = 0; k <= 200; k += 1) { const e = (2 * k) / 200, r = swapped(partsOf(e)); if (!rationHints(r).length && change(partsOf(e)) >= -3) limited = Math.max(limited, (r.milk.kg - before) * 0.45 - e * 0.28 - (2 - e) * 0.34); }
  assert.ok(limited < best && healthy.netEur >= limited - 0.01, `${healthy.netEur} gegen ${limited}`);
});

test('Futter prüfen: Mengen steigen, Höchstpreis macht es so gut wie die beste Ration ohne das Futter', () => {
  const pos = make({ gras: 12, alt: 3, mlf: 4 }, { gras: 0.18, alt: 0.35, mlf: 0.38 });
  const treber = cand('treber', { me: 11.4, omd: 76, sidP: 160, rmd: 6, cp: 260, starch: 30, resistantStarch: 0, sugar: 10, passageRate: 2.9 }, null, 0.25);
  const r = /** @type {any} */ (checkFeed({ ...base, positions: pos, candidate: treber, step: 0.2 }));
  assert.equal(r.status, 'ok');
  assert.deepEqual(r.rows.map((x) => x.dmKg), r.rows.map((_, i) => (i + 1) * 0.5));
  assert.ok(r.rows.at(-1).dmKg <= 3 + 1e-9 && r.stop);
  const net = (amounts, extra) => { const parts = [...pos.flatMap((p) => p.parts.map((q) => ({ ...q, dmKg: amounts[p.id] ?? q.dmKg }))), ...extra]; const m = milk(parts); assert.deepEqual(rationHints(m), []); return m.milk.kg * 0.45 - (amounts.gras ?? 12) * 0.18 - (amounts.alt ?? 3) * 0.35; };
  for (const x of r.rows) {
    near(x.amounts.gras + x.amounts.alt + x.amounts.treber, 15);
    assert.ok(x.amounts.gras >= 12 * 0.8 - 1e-6 && x.amounts.alt <= 3 * 1.2 + 1e-6);
    // Beste Ration ohne das Futter: Raster über den Spielraum
    let plain = -Infinity;
    for (let k = -60; k <= 60; k += 1) { const d = k / 100; try { plain = Math.max(plain, net({ gras: 12 - d, alt: 3 + d }, [])); } catch { /* Richtwert verletzt */ } }
    const own = net(x.amounts, [{ key: 'treber', name: 'treber', dmKg: x.dmKg, nutrients: treber.nutrients }]);
    near(own - (x.dmKg * x.maxEurPerKg) / 0.25, plain, 0.01);
  }
  // Mit Preis: der größte Vorteil; zu teuer: keine Empfehlung
  const top = Math.max(...r.rows.map((x) => x.maxEurPerKg / 0.25));
  const cheap = /** @type {any} */ (checkFeed({ ...base, positions: pos, candidate: { ...treber, eurPerKg: top - 0.05 }, step: 0.2 }));
  assert.equal(cheap.best, cheap.rows.reduce((b, x, i) => (x.gainEur > cheap.rows[b].gainEur + 1e-9 ? i : b), 0));
  assert.equal(/** @type {any} */ (checkFeed({ ...base, positions: pos, candidate: { ...treber, eurPerKg: top + 0.05 }, step: 0.2 })).best, -1);
});

test('Futter prüfen: ohne Silagepreis bleibt die Silage, ohne Milchpreis zählt die Milch, Tagesmenge begrenzt', () => {
  const korn = cand('korn', { me: 13.2, omd: 89 });
  const r = /** @type {any} */ (checkFeed({ ...base, positions, candidate: korn, step: 0.5 }));
  assert.deepEqual(r.fixed, ['gras']);
  assert.ok(r.rows.every((x) => x.amounts.gras === undefined && x.dmKg <= 1.5));
  assert.deepEqual(r.stop, { type: 'step' });
  const blind = /** @type {any} */ (checkFeed({ ...base, positions, candidate: korn, step: 0.1, milkCt: null }));
  assert.equal(blind.rows[0].maxEurPerKg, null);
  assert.ok(blind.rows[0].amounts.gras < 14.001);
  const daily = [/** @type {any} */ ({ id: 'k', name: 'Korn', re: /^Korn$/, maxFmKg: 0.7, source: '' })];
  const named = { ...korn, nutrients: { ...korn.nutrients, table: { .../** @type {any} */ (korn.nutrients).table, name: 'Korn' } } };
  const capped = /** @type {any} */ (checkFeed({ ...base, positions, candidate: named, step: 0.5, daily }));
  assert.deepEqual([capped.rows.map((x) => x.dmKg), capped.stop], [[0.25, 0.5], { type: 'amount', name: 'Korn' }]);
  // Heute schon über der Tagesmenge: rechnet weiter, aber nichts davon kommt dazu
  const above = [/** @type {any} */ ({ id: 'x', name: 'Alles', re: /^X$/, maxFmKg: 0.7, source: '' })];
  assert.equal(/** @type {any} */ (checkFeed({ ...base, positions, candidate: named, step: 0.5, daily: above })).status, 'ok');
  assert.deepEqual(checkFeed({ ...base, positions, candidate: { ...korn, nutrients: undefined }, step: 0.5 }), { status: 'nutrients', names: ['korn'] });
});

test('Futter prüfen: passt schon wenig nicht, sagt die App warum', () => {
  const pos = make({ gras: 14, alt: 3, mlf: 4 }, { gras: 0.18, alt: 0.35, mlf: 0.38 });
  const r = /** @type {any} */ (checkFeed({ ...base, positions: pos, candidate: cand('fett', { fat: 800, me: 20 }), step: 0.5 }));
  assert.equal(r.status, 'unfit');
  assert.ok(r.stop.hints.some((h) => h.key === 'fat'));
});

test('Mengen eintragen: mehrere Futter auf einmal, vorhandenes wird größer statt doppelt', () => {
  const item = (id, feedId, value) => ({ id, kind: 'feed', feedId, amount: { value, basis: 'dm', per: 'animal' } });
  const ration = { items: [item('g', 'gras', 14), item('a', 'alt', 3)], sequence: { steps: [{ kind: 'load', id: 's1', itemId: 'g', quantity: { type: 'fixed' } }, { kind: 'load', id: 's2', itemId: 'a', quantity: { type: 'fixed', fmKg: 100 } }] } };
  let n = 0;
  const next = applyTroughAmounts(ration, { gras: 14, alt: 3 }, { gras: 12, alt: 4, neu: 1 }, { neu: { dmFraction: 0.5 } }, () => `n${++n}`, 'gras');
  assert.deepEqual(next.items.map((i) => [i.feedId, i.amount.value]), [['gras', 12], ['neu', 2], ['alt', 4]]);
  near(next.sequence.steps[1].quantity.fmKg, 400 / 3);
  assert.equal(ration.items[0].amount.value, 14);
});

test('Grobfutter der Tabelle: siliert oder trocken, kein Frischfutter', () => {
  const e = (id, conservation, passageRate) => ({ ...entry(id, id, { passageRate }), conservation });
  assert.deepEqual(roughFeeds([e('silage', 'siliert', 2.6), e('gras', 'frisch', 2.6), e('stroh', 'trocken', 2.6), e('korn', 'trocken', 3.5)]).map((x) => x.id), ['silage', 'stroh']);
});

test('Fehlen Angaben zur Höhe der Futteraufnahme, steht es beim Futter und beim Vorschlag', () => {
  const more = { degA: 40, degB: 45, degC: 8, siDUdp: 85 };
  const r = run([entry('voll', 'Vollständig', more), entry('ohne', 'Ohne OMD', { ...more, omd: undefined })]);
  const flag = Object.fromEntries(r.feeds.map((/** @type {any} */ f) => [f.name, f.uncorrected]));
  assert.deepEqual(flag, { Vollständig: undefined, 'Ohne OMD': true });
  const html = renderNewFeeds({ mode: 'replace', q: '', need: null, table: true, options: [{ id: 'alt', name: 'alt', dmKg: 3 }], replaces: 'alt', dmKg: 1, milkFactor: 1, reference: null, combination: null, missing: null,
    result: { ...r, feeds: r.feeds.map((/** @type {any} */ f) => ({ ...f, title: f.name, own: true, rough: false })) } });
  assert.equal(html.match(/<br>ungenauer gerechnet/g)?.length, 1);

  const result = (/** @type {any} */ values) => /** @type {any} */ (rationResult({ parts: [{ key: 'g', name: '<i>', dmKg: 20, nutrients: eff({ ...V.gras, ...more, ...values }) }], costs: [], cow, lactating: true, milkCt: null }));
  const body = (/** @type {any} */ now, /** @type {any} */ extra) => renderCompareBody({ now, before: now, diff: compareRations(now, now) }, { lactating: true, milkCt: null, provisional: false, milkFactor: 1, ...extra });
  const words = { words: ['jetzt', 'neu'] };
  assert.match(body(result({ omd: undefined }), words), /class="message small"[^]*nicht eingerechnet[^]*&lt;i&gt;[^]*Verdaulichkeit \(OMD\)/);
  assert.ok(!body(result({}), words).includes('nicht eingerechnet'));
  assert.ok(!body(result({ omd: undefined }), {}).includes('nicht eingerechnet'), 'im Rationsformular nicht doppelt');
});

test('Grobfutter ersetzen: Kraftfutter passt nicht, wenn der Grobfutteranteil unter 50 % fällt, anderes Grobfutter schon', () => {
  const candidates = [entry('korn', 'Korn'), entry('heu', 'Heu', { ...V.gras, me: 9.6, omd: 68 })];
  const r = run(candidates, { replaces: 'gras', dmKg: 4 });
  const by = Object.fromEntries(r.feeds.map((f) => [f.name, f]));
  assert.ok(by.Korn.worse.some((h) => h.key === 'forage' && h.kind === 'low'));
  assert.ok(!by.Heu.worse.some((h) => h.key === 'forage'));
  assert.equal(r.feeds[0].name, 'Heu');
  // Kleine Menge: Der Anteil bleibt über 50 %
  assert.ok(!run(candidates, { replaces: 'gras', dmKg: 1 }).feeds.some((f) => f.worse.some((h) => h.key === 'forage')));
});

const grain = { ash: 20, cp: 100, me: 13.6, omd: 89, sidP: 104, rmd: 1, fat: 35, starch: 680, sugar: 25, resistantStarch: 60, andfom: 120 };
const lossGuide = (maxLoss) => ({ ...cow, guide: { ...DEFAULT_GUIDE, health: { maxLoss } } });

test('Gesundheit beim Ersetzen: Getreide statt Gras senkt den Index zu stark und passt nicht, Heu schon; Höchstpreis bleibt gleich', () => {
  const candidates = [entry('mais', 'Körnermais', grain), entry('heu', 'Heu', { ...V.gras, me: 9.6, omd: 68 })];
  // 14 statt 11,7 kg Gras: Der Grobfutteranteil bleibt über 50 %
  const more = { replaces: 'gras', dmKg: 2.5 };
  const r = run(candidates, more);
  const by = Object.fromEntries(r.feeds.map((f) => [f.name, f]));
  assert.deepEqual(by.Körnermais.worse, []);
  assert.ok(by.Körnermais.unhealthy && by.Körnermais.health < -3, String(by.Körnermais.health));
  assert.ok(!by.Heu.unhealthy && by.Heu.health > -3);
  assert.equal(r.feeds[0].name, 'Heu');
  // Ausgeschaltet zählt nur die Milch, am Ergebnis selbst ändert sich nichts
  const off = run(candidates, { ...more, cow: lossGuide(100) });
  assert.equal(off.feeds[0].name, 'Körnermais');
  assert.ok(!off.feeds[0].unhealthy);
  near(off.feeds[0].health, by.Körnermais.health);
  const priced = (c) => run(candidates, { ...more, cow: c, positions: make({ gras: 14, alt: 3, mlf: 4 }, { gras: 0.16, alt: 0.35, mlf: 0.38 }) }).feeds.find((f) => f.name === 'Körnermais').maxEurPerKg;
  near(priced(lossGuide(3)), priced(lossGuide(100)));
});

test('Wirkung auf den Index: höchstens 3 Punkte, unter 70 gar nicht; verglichen wird nur, was beide Seiten haben', () => {
  const of = (forage, more = {}) => healthIndex(/** @type {any} */ ({ dmKg: 20, rmdMin: -4, missing: {}, untested: [], milk: { kg: 30 }, perKg: { forageNdf: 300, fibreFeedNdf: 308, rumenStarchSugar: 150, sugar: 50, forage, rmd: 0, fat: 40, ca: 9, p: 6, mg: 4, na: 4, k: 30, cl: 9, s: 5 }, ...more }));
  assert.equal(healthEffect(of(59), of(60))?.tooMuch, false);
  assert.equal(healthEffect(of(57), of(60))?.tooMuch, true);
  assert.equal(healthEffect(of(57), of(60), 10)?.tooMuch, false);
  assert.ok(Number(of(40).score) < 70);
  assert.equal(healthEffect(of(39), of(40), 10)?.tooMuch, true);
  assert.equal(healthEffect(of(41), of(40), 0)?.tooMuch, false);
  assert.equal(healthEffect(of(20), of(60), 100)?.tooMuch, false);
  const open = healthEffect(of(60, { missing: { ca: ['X'] } }), of(60));
  near(/** @type {any} */ (open).change, 0);
});

test('Prüfen: Schluss, sobald der Index zu stark sinkt; Anzeige und Reihenfolge nach Gesundheit', () => {
  const c = { id: 'mais', name: 'Körnermais', dmFraction: 0.88, nutrients: eff({ ...V.alt, ...grain }), eurPerKg: null };
  const check = (cow2) => /** @type {any} */ (checkFeed({ positions: make({ gras: 14, alt: 3, mlf: 4 }, { gras: 0.16, alt: 0.35, mlf: 0.38 }), candidate: c, step: 0.5, cow: cow2, milkCt: 45, feeds: {} }));
  const free = check(lossGuide(100)), strict = check(lossGuide(3));
  assert.equal(strict.stop.type, 'health');
  assert.ok((strict.rows ?? []).length < free.rows.length);
  const r = run([entry('mais', 'Körnermais', grain), entry('heu', 'Heu', { ...V.gras, me: 9.6, omd: 68 })], { replaces: 'gras', dmKg: 2.5, cow: lossGuide(100) });
  const html = (sort) => renderNewFeeds({ mode: 'replace', sort, maxLoss: 3, q: '', need: null, table: true, options: [{ id: 'gras', name: 'gras', dmKg: 14 }], replaces: 'gras', dmKg: 2.5, milkFactor: 1, reference: null, combination: null, missing: null,
    result: { ...r, feeds: r.feeds.map((f) => ({ ...f, title: f.name, own: false, rough: false })) } });
  const first = (h) => h.match(/data-action="table-feed"[^]*?<span>([^<]+)/)?.[1];
  assert.deepEqual([first(html('money')), first(html('health'))], ['Körnermais', 'Heu']);
  assert.match(html('health'), /Gesundheit −\d+\u00a0Punkte/);
});
