// Vorschlag für die Mengen einer Ration laktierender Kühe nach einem Ziel. Bei fester Futteraufnahme hat jedes Futter feste Werte je kg TM, alle Bedingungen sind dann linear.
// Ob der Vorschlag wirklich besser ist, prüft der Aufrufer mit derselben Rechnung wie die Ration (`compareRations`).

import { allowedLoss, HEALTH_GUIDE, healthEffect, healthIndex, healthLines, STRUCTURE_MIN } from './healthindex.js';
import { dailyCaps } from './mixrules.js';
import { maximize } from './linprog.js';
import { cowRequirement, forageShareOf, intakeLevel, mineralBasis, rationGuideOf, rationHints, rationNutrition, valuesAtIntake } from './rationnutrients.js';
import { shrinkSteps } from './rationmix.js';
import { rationSupplements } from './supplements.js';

/** @typedef {import('./rationnutrients.js').NutritionPart} NutritionPart */
/** @typedef {'iofc'|'milk'|'healthy'|'both'} PlanGoal günstiger, mehr Milch, gesünder, günstiger und gesünder */
export const PLAN_GOALS = /** @type {const} */ (['iofc', 'milk', 'healthy', 'both']);

/**
 * Ein kg TM mehr Kraftfutter an der Station verdrängt etwa ein halbes kg TM am Trog (Gruber Tabelle 2026: Gesamtaufnahme +0,65 kg zu Beginn, +0,4 kg gegen Ende der Laktation)
 */
export const STATION_INTAKE_GAIN = 0.5;
/** Kleinere Anteile an der TM (Mineralfutter, Konservierer) bleiben, wie sie sind */
const FIXED_SHARE = 0.01;
/** So viel Milch darf „gesünder“ kosten */
export const HEALTHY_MILK_LOSS = 0.01;
/** Abstand zu den Richtwerten, damit gerundete Mengen sie nicht reißen */
const MARGIN = 0.002;
/** Verschiebt die Punkte des Gesundheitsindex im Simplex, der nur Größen ab 0 kennt */
const SHIFT = 500;
/** So viel IOFC ist ein Punkt wert, wenn zwei gleich gute Kraftfutterstufen zur Wahl stehen, € */
const POINT_VALUE = 0.01;
/** Ab hier gibt es am Index nichts mehr zu verbessern */
const TOP_SCORE = 99.5;
/** Dasselbe für Vorratsziele: gut ein Tag auf vier Monate */
const STOCK_MARGIN = 0.01;

/**
 * @typedef {Object} PlanPosition Futter der Ration in kg TM je Tier und Tag
 * @property {string} id Futtermittel @property {string} name
 * @property {'mix'|'station'} place am Trog oder als Zufütterung
 * @property {number} dmKg @property {number|null} eurPerKg je kg TM
 * @property {boolean} [fixed] nicht änderbar, z. B. Kategorien
 * @property {NutritionPart[]} parts Futter mit Nährstoffen; mehrere bei einem Mischlager
 */
/**
 * @typedef {{type:'step'|'limit'|'maker'|'stock'|'share'|'daily', name:string, kind:'low'|'high'}|{type:'health'}|{type:'guide', key:string, kind:'low'|'high'}} Binding was einen besseren Vorschlag aufhält
 * @typedef {{status:'ok', amounts:Record<string, number>, binding:Binding[], stationChanged:boolean}
 *   |{status:'nutrients', names:string[]}|{status:'price', names:string[]}|{status:'milkPrice'}|{status:'healthy'}|{status:'none'}} Plan
 */

/** Zeile „Σ aᵢ·xᵢ + m·Milch ≤ b“ mit Verweis, wofür sie steht @typedef {{x:number[], m?:number, b:number, eq?:boolean, slack?:number, max?:number, scale?:number, about?:Binding}} Row */

/**
 * @param {{positions:PlanPosition[], pasture?:NutritionPart, cow:import('./rationnutrients.js').Cow, milkCt:number|null, goal:PlanGoal, step:number,
 *   stock?:{name:string, feedIds:string[], maxShare:number}[], limits?:import('./amountlimits.js').FeedLimits, daily?:readonly import('./mixrules.js').FoodLimit[], feeds:Record<string, any>}} input daily: übliche Höchstmengen; step: größte Änderung je Futtermittel, 0,1 = 10 %; stock: Vorratsziele aus `stockCaps`, sie gehen dem Ziel vor
 * @returns {Plan}
 */
export const planRation = (input) => optimizeRation(input);

/**
 * Gemeinsamer Kern für Mengen und Mischfutter. Mit `swap` werden nicht die Futter der Ration verändert, sondern neue gesucht (`mixplan.js`): `positions` ist dann nur die
 * Ration zum Vergleich, `vars` sind die neuen Futter (1 kg TM je Einheit), `keep` bleibt unverändert, `rows` begrenzt die neuen Mengen.
 * Mit `relax` dürfen Richtwerte verletzt werden, aber zuerst so wenig wie möglich; danach zählt das Ziel.
 * @param {Parameters<typeof planRation>[0] & {swap?:{vars:PlanPosition[], keep:NutritionPart[], keepCostEur:number, rows:(intake:number) => Row[], relax?:boolean}, maxLoss?:number}} input maxLoss: so viele Punkte darf der Gesundheitsindex sinken, ohne Angabe wie eingestellt
 * @returns {Plan}
 */
export function optimizeRation({ positions, pasture, cow, milkCt, goal, step, limits = {}, daily = [], stock = [], feeds, swap, maxLoss = cow.guide?.health.maxLoss ?? HEALTH_GUIDE.maxLoss }) {
  const vars = swap?.vars ?? positions;
  const pastureParts = pasture && pasture.dmKg > 0 ? [pasture] : [];
  const all = [...positions.flatMap((p) => p.parts), ...pastureParts];
  /** Futter mit fester Menge */
  const constant = swap?.keep ?? pastureParts;
  const now = rationNutrition(all, { cow, lactating: true });
  if (!now) return { status: 'none' };
  if (!now.milk) return { status: 'nutrients', names: [...new Set(now.unknown.map((u) => u.name))] };
  const total = now.dmKg;
  const isFixed = (/** @type {PlanPosition} */ p) => !!p.fixed || p.dmKg < total * FIXED_SHARE;
  const costly = goal === 'iofc' || goal === 'both';
  if (costly) {
    const names = vars.filter((p) => p.eurPerKg === null && !isFixed(p)).map((p) => p.name);
    if (names.length) return { status: 'price', names: [...new Set(names)] };
    if (milkCt === null) return { status: 'milkPrice' };
  }
  const violated = new Set(rationHints(now).map((h) => `${h.key}:${h.kind}`));
  // Vorratsziele: Menge jetzt und höchstens erlaubt, je Futter (austauschbare zusammen)
  const caps = (swap ? [] : stock).map(({ name, feedIds, maxShare }) => {
    const share = positions.map((p) => p.parts.reduce((s, q) => s + (feedIds.includes(q.key) ? q.dmKg : 0), 0) / p.dmKg);
    const amount = positions.reduce((s, p, i) => s + p.dmKg * share[i], 0);
    return { name, share, amount, target: amount * maxShare * (1 - STOCK_MARGIN) };
  }).filter((c) => c.amount > 0);
  const short = caps.some((c) => c.amount > c.target);
  // Gesundheitsindex: Grenze für jeden Vorschlag, bei „gesünder“ das Ziel. Lässt er sich nicht rechnen, zählen wie früher die Abstände zu den Richtwerten
  const index = healthIndex(now);
  const hasIndex = index.score !== null;
  if (goal === 'healthy' && !violated.size && !short && !swap?.relax && !(hasIndex && Number(index.score) < TOP_SCORE)) return { status: 'healthy' };

  const station0 = positions.reduce((s, p) => s + (p.place === 'station' ? p.dmKg : 0), 0);
  const range = swap ? 0 : positions.filter((p) => p.place === 'station' && !isFixed(p)).reduce((s, p) => s + p.dmKg * step, 0);
  // Bei großer Schrittweite nahe an heute feiner: Schon wenig Kraftfutter weniger kann die ganze erlaubte Milch kosten
  const levels = range > 0 ? [0, -1, -0.75, -0.5, -0.25, 0.25, 0.5, 0.75, 1, ...(step > 0.1 ? [-0.125, -0.0625, 0.0625, 0.125] : [])].map((f) => station0 + f * range) : [station0];
  const n = vars.length;
  const milkValue = (milkCt ?? 0) / 100;
  const cost = vars.map((p) => p.eurPerKg ?? 0);
  const costNow = positions.reduce((s, p) => s + p.dmKg * (p.eurPerKg ?? 0), 0) - (swap?.keepCostEur ?? 0);
  const iofcNow = now.milk.kg * milkValue - costNow;

  /** Faser aus Grobfutter und umgeformte Kohlenhydrate in kg je Tier und Tag, siehe `structureIndex` @param {NonNullable<typeof now>} r */
  const structureOf = (r) => { const f = (Number(r.perKg.forageNdf) * r.dmKg) / 1000, u = Math.max(0, ((Number(r.perKg.rumenStarchSugar) * r.dmKg) / 1000 - 2.8) / 0.36); return { surplus: f - u, sum: Math.max(0.1, f + u) }; };
  // Der Strukturindex ist ein Verhältnis. Im Simplex steht unter dem Bruch die Summe der heutigen Ration; stimmt das Ergebnis danach nicht genau, mit der Summe der gefundenen neu
  const tune = { sum: hasIndex ? structureOf(now).sum : 1, milkKg: now.milk.kg, extra: 0, floor: false };
  // Bereiche mit 0 Punkten: Die Geraden gehen darunter weiter. Eine Verbesserung, die im Index noch nichts bringt, dürfte sonst echte Verluste anderswo aufwiegen
  const zero = new Set(index.areas.filter((a) => a.points !== null && a.points <= 0).map((a) => a.key));
  const worstZero = [...zero].some((k) => k !== 'minerals');
  const limited = hasIndex && maxLoss < 100;
  // Zwei Fälle der Faserregel. Ist sie heute verletzt, kann der Index seine Punkte aus dem anderen Fall haben als dem, an dem der Richtwert gemessen wird: Dann zählen auch die gemischten,
  // sonst wäre schon die heutige Ration nicht zulässig
  const mixed = hasIndex && (violated.has('fibre:low') || violated.has('starch:high'));
  // Ohne Wert für Stärke und Zucker ist „wenig Stärke“ nicht belegt, es gilt die höhere Faser wie in `rationHints`
  const starchKnown = !!swap || now.perKg.rumenStarchSugar !== undefined;
  const fibreCases = /** @type {[boolean, boolean][]} */ (starchKnown ? [[false, false], [true, true], ...(mixed ? [[false, true], [true, false]] : [])] : [[false, false]]);
  /** @type {ReturnType<typeof search>} */
  let best = null;
  let healthBound = false;
  for (let round = 0; round < 8; round += 1) {
    best = search();
    if (!best || !hasIndex) break;
    const found = best;
    const next = rationNutrition([...vars.flatMap((p, i) => p.parts.map((q) => ({ ...q, dmKg: (q.dmKg * found.x[i]) / p.dmKg }))), ...constant], { cow, lactating: true });
    // Beim Sparen und bei nicht erfüllbaren Richtwerten gilt nur „so gut wie möglich“
    const effect = limited && !short && !swap?.relax && next ? healthEffect(healthIndex(next), index, maxLoss) : undefined;
    healthBound = !!effect && goal !== 'healthy' && effect.change < 0.3 - allowedLoss(Number(index.score), maxLoss);
    if (!effect?.tooMuch || !next?.milk) break;
    tune.sum = next.perKg.forageNdf === undefined ? tune.sum : structureOf(next).sum;
    tune.milkKg = next.milk.kg;
    if (zero.size && !tune.floor) { tune.floor = true; tune.extra = 0; } else tune.extra += -effect.change - allowedLoss(Number(index.score), maxLoss) + 0.1;
    best = null;
  }
  if (!best) return { status: 'none' };
  const { x, rows, m, station } = best;

  /** Beste Lösung über alle Kraftfutterstufen @returns {{score:number, x:number[], rows:Row[], m:number, station:number}|null} */
  function search() {
    /** @type {ReturnType<typeof search>} */
    let best = null;
    // Zuerst müssen die eigenen Grenzen eingehalten oder so weit wie möglich angesteuert werden; geht das nicht auf, darf nur nichts schlechter werden
    for (const strict of [true, false]) {
      const cases = levels.flatMap((station) => fibreCases.map(([lowFibre, healthLow]) => problem(station, lowFibre, healthLow, strict)));
      let { milk: milkRef, iofc: iofcRef } = { milk: now.milk.kg, iofc: iofcNow };
      // Grenze beim Gesundheitsindex. Vorratsziele und nicht erfüllbare Richtwerte gehen vor: dann so gut, wie es dabei geht
      let least = healthNow() - allowedLoss(Number(index.score), maxLoss) + tune.extra;
      const keepHealth = () => {
        if (!limited) return;
        if (short || swap?.relax) least = Math.min(least, Math.max(...cases.map((c) => maximize(c.health, c.base)?.value ?? -Infinity)) - SHIFT - 1e-3);
        // Nur echte Punkte zählen: Bereiche mit 0 Punkten bleiben außen vor. Die heutige Ration erfüllt das immer
        if (tune.floor) for (const c of cases) c.base.push({ a: c.floor.map((v) => -v), b: 1e-6 - (healthNow(true) - allowedLoss(Number(index.score), maxLoss) + tune.extra) - SHIFT * c.floor.reduce((s, v) => s + v, 0), eq: undefined });
        else if (Number.isFinite(least)) for (const c of cases) c.base.push({ a: c.health.map((v) => -v), b: 1e-6 - least - SHIFT, eq: undefined });
      };
      // Fehlt Vorrat, zuerst so weit sparen wie möglich. „Ohne Verlust“ heißt dann: gegenüber dem Besten, was beim Sparen geht
      if (short) {
        const top = (/** @type {(c:ReturnType<typeof problem>) => number[]} */ of) => Math.max(...cases.map((c) => maximize(of(c), c.base)?.value ?? -Infinity));
        const excess = -top((c) => c.saving);
        if (!Number.isFinite(excess)) continue;
        for (const c of cases) c.base.push({ a: c.saving.map((v) => -v), b: excess + 1e-3, eq: undefined });
        keepHealth();
        milkRef = Math.min(milkRef, top((c) => c.onlyMilk));
        iofcRef = Math.min(iofcRef, top((c) => c.iofc));
      }
      if (swap?.relax) {
        const least = Math.max(...cases.map((c) => maximize(c.weights.map((w) => -w), c.base)?.value ?? -Infinity));
        if (!Number.isFinite(least)) continue;
        for (const c of cases) c.base.push({ a: c.weights, b: 1e-6 - least, eq: undefined });
      }
      if (!short) keepHealth();
      let halfway = 0;
      if (goal === 'both' && hasIndex) {
        const top = Math.max(...cases.map((c) => maximize(c.health, [...c.base, { a: c.iofc.map((v) => -v), b: -iofcRef + 1e-6 }])?.value ?? -Infinity));
        if (!Number.isFinite(top)) continue;
        halfway = Math.min(top, (healthNow() + SHIFT + top) / 2);
      }
      for (const { base, weights, iofc, milk, rows, station, size, health } of cases) {
        const violationNow = rows.reduce((s, r) => s + (r.slack === undefined ? 0 : weights[n + 1 + r.slack] * Number(r.max)), 0);
        const less = weights.map((w) => -w);
        let solution = null;
        let score = -Infinity;
        if (goal === 'milk') { solution = maximize(milk, base); score = solution?.value ?? score; }
        if (goal === 'iofc' || (goal === 'both' && !violated.size && !hasIndex)) { solution = maximize(iofc, base); score = solution?.value ?? score; }
        if (goal === 'healthy') {
          const keep = new Array(size).fill(0); keep[n] = -1;
          const second = milkCt !== null && vars.every((p) => p.eurPerKg !== null || isFixed(p)) ? iofc : milk;
          solution = maximize((hasIndex ? health.map((w) => w * 100) : less.map((w) => w * 1000)).map((w, j) => w + second[j]), [...base, { a: keep, b: -milkRef * (1 - HEALTHY_MILK_LOSS) }]);
          score = solution?.value ?? score;
        }
        if (goal === 'both' && hasIndex) {
          // Halber Weg zum gesündesten Vorschlag, der nichts kostet, dann der beste IOFC
          const earn = { a: iofc.map((v) => -v), b: -iofcRef + 1e-6 };
          solution = maximize(iofc, [...base, earn, { a: health.map((v) => -v), b: 1e-6 - halfway }]);
          if (solution) score = solution.value + POINT_VALUE * solution.x.reduce((s, v, j) => s + v * health[j], 0);
        } else if (goal === 'both' && violated.size) {
          // Halber Weg zum gesündesten Vorschlag, der nichts kostet, dann der beste IOFC
          const earn = { a: iofc.map((v) => -v), b: -iofcRef + (short ? 1e-6 : 0) };
          const healthiest = maximize(less, [...base, earn]);
          if (healthiest) {
            solution = maximize(iofc, [...base, earn, { a: weights, b: (violationNow - healthiest.value) / 2 + 1e-9 }]);
            // Vorschläge verschiedener Kraftfutterstufen vergleichen: ein Zehntel eines Richtwerts zählt so viel wie 10 ct
            if (solution) score = solution.value - weights.reduce((s, w, j) => s + w * (solution?.x[j] ?? 0), 0);
          }
        }
        if (solution && score > (best?.score ?? -Infinity) + 1e-9) best = { score, x: solution.x.slice(0, n), rows, m: solution.x[n], station };
      }
      if (best) break;
    }
    return best;
  }

  /** @type {Binding[]} */
  const binding = [];
  for (const r of rows) {
    if (!r.about || r.eq || r.slack !== undefined && Number(r.max) > 0) continue;
    if (Math.abs(r.x.reduce((s, v, i) => s + v * x[i], 0) + (r.m ?? 0) * m - r.b) < 1e-6 * Math.max(1, Math.abs(r.b)) && !binding.some((b) => JSON.stringify(b) === JSON.stringify(r.about))) binding.push(r.about);
  }
  if (healthBound) binding.push({ type: 'health' });
  return { status: 'ok', amounts: Object.fromEntries(vars.map((p, i) => [`${p.place}:${p.id}`, x[i]])), binding, stationChanged: Math.abs(station - station0) > 1e-6 };

  /** Index der heutigen Ration, gerechnet mit den Geraden des Optimierers @param {boolean} [floor] ohne die Bereiche mit 0 Punkten */
  function healthNow(floor = false) {
    if (!hasIndex || !now?.milk) return 0;
    const current = now;
    const { surplus, sum } = structureOf(current);
    const valueOf = (/** @type {string} */ key) => (key === 'structure' ? STRUCTURE_MIN + (50 * surplus) / sum : Number(/** @type {any} */ (current.perKg)[key === 'fibre' ? 'fibreFeedNdf' : key === 'starch' ? 'rumenStarchSugar' : key]));
    return Math.max(...[false, true].map((lowFibre) => {
      const areas = (healthLines(current, { intake: total, milkKg: Number(current.milk?.kg), lowFibre }) ?? []).map((a) => ({ ...a, points: Math.min(100, ...a.lines.map((l) => l.c0 + l.c1 * valueOf(l.key) + (l.perMilk ?? 0) * Number(current.milk?.kg))) }));
      const worst = floor && worstZero ? 0 : Math.min(...areas.filter((a) => a.key !== 'minerals').map((a) => a.points));
      return (worst + areas.reduce((s, a) => s + (floor && zero.has(a.key) ? 0 : a.weight * a.points), 0)) / 2;
    }));
  }

  /** Aufgabe für eine Kraftfutterstufe und einen Fall der Faserregel @param {number} station @param {boolean} lowFibre Fall bei den Richtwerten @param {boolean} healthLow Fall beim Gesundheitsindex @param {boolean} strict */
  function problem(station, lowFibre, healthLow, strict) {
    const intake = total + STATION_INTAKE_GAIN * (station - station0);
    const { rows, contents } = constraints(intake, station, lowFibre, strict);
    const slackCount = rows.filter((r) => r.slack !== undefined).length;
    const areas = (hasIndex && healthLines(/** @type {NonNullable<typeof now>} */ (now), { intake, milkKg: tune.milkKg, lowFibre: healthLow })) || [];
    // Nach den Spielräumen: umgeformte Kohlenhydrate, Punkte je Bereich, schlechtester Bereich
    const first = n + 1 + slackCount;
    const size = first + (areas.length ? areas.length + 2 : 0);
    const health = new Array(size).fill(0);
    const floor = new Array(size).fill(0);
    const base = rows.map((r) => { const a = new Array(size).fill(0); r.x.forEach((v, i) => { a[i] = v; }); a[n] = r.m ?? 0; if (r.slack !== undefined) a[n + 1 + r.slack] = -1; return { a, b: r.b, eq: r.eq }; });
    for (const r of rows) if (r.slack !== undefined && !swap?.relax) { const a = new Array(size).fill(0); a[n + 1 + r.slack] = 1; base.push({ a, b: r.max ?? 0, eq: undefined }); }
    if (areas.length) {
      const worst = size - 1;
      const line = (/** @type {number[]} */ x, /** @type {Record<number, number>} */ more, /** @type {number} */ b) => { const a = new Array(size).fill(0); x.forEach((v, i) => { a[i] = v; }); for (const [j, v] of Object.entries(more)) a[Number(j)] = v; base.push({ a, b, eq: undefined }); };
      const { forageNdf, starch } = contents;
      line(starch.x.map((v) => v / 1000 / 0.36), { [first]: -1 }, (2.8 - starch.c / 1000) / 0.36);
      areas.forEach((area, k) => {
        const own = first + 1 + k;
        line([], { [own]: 1 }, SHIFT + 100);
        if (area.key !== 'minerals') line([], { [worst]: 1, [own]: -1 }, 0);
        for (const l of area.lines) {
          if (l.key === 'structure') {
            const f = (l.c1 * 50) / tune.sum;
            line(forageNdf.x.map((v) => (-f * v) / 1000), { [first]: f, [own]: 1 }, SHIFT + l.c0 + l.c1 * STRUCTURE_MIN + (f * forageNdf.c) / 1000);
          } else {
            const { x, c } = contents[l.key];
            line(x.map((v) => (-l.c1 * v) / intake), { [n]: -(l.perMilk ?? 0), [own]: 1 }, SHIFT + l.c0 + (l.c1 * c) / intake);
          }
        }
        health[own] = area.weight / 2;
        if (!zero.has(area.key)) floor[own] = area.weight / 2;
      });
      health[worst] = 0.5;
      if (!worstZero) floor[worst] = 0.5;
    }
    // Gewicht je Überschreitung, bezogen auf den Richtwert
    const weights = new Array(size).fill(0);
    const saving = new Array(size).fill(0);
    for (const r of rows) {
      if (r.slack === undefined) continue;
      if (r.about?.type === 'guide' && (swap?.relax || violated.has(`${r.about.key}:${r.about.kind}`))) weights[n + 1 + r.slack] = 1 / Math.max(1e-6, Number(r.scale) * intake);
      if (r.about?.type === 'stock') saving[n + 1 + r.slack] = -1 / Number(r.scale);
    }
    const rest = new Array(size - n - 1).fill(0);
    return { rows, base, size, station, health, floor, weights, saving, iofc: [...cost.map((c) => -c), milkValue, ...rest], milk: [...cost.map((c) => -c * 1e-3), 1, ...rest], onlyMilk: [...cost.map(() => 0), 1, ...rest] };
  }

  /** @param {number} intake @param {number} station @param {boolean} lowFibre @param {boolean} strict @returns {{rows:Row[], contents:Record<string, {x:number[], c:number}>}} contents: Gehalt je kg TM je Position und Menge aus dem festen Futter, für den Gesundheitsindex */
  function constraints(intake, station, lowFibre, strict) {
    const current = /** @type {NonNullable<typeof now>} */ (now);
    const milkNow = /** @type {{kg:number}} */ (current.milk).kg;
    const fan = Math.max(1, intakeLevel(intake, cow.bodyMassKg));
    /** @type {Row[]} */
    const rows = [];
    let slack = 0;
    const unit = (/** @type {number} */ i, sign = 1) => vars.map((_, j) => (i === j ? sign : 0));
    const at = new Map([...all, ...constant, ...vars.flatMap((p) => p.parts)].map((p) => [p, p.nutrients ? valuesAtIntake(p.nutrients, fan) : {}]));
    /** Wert je kg TM je Position; Futter ohne Angabe zählt wie das Mittel der Ration, wie dort. @param {(p:NutritionPart) => number|undefined} of @param {number} mean */
    const perPosition = (of, mean) => vars.map((p) => p.parts.reduce((s, q) => s + (of(q) ?? mean) * q.dmKg, 0) / p.dmKg);
    const fromConstant = (/** @type {(p:NutritionPart) => number|undefined} */ of, /** @type {number} */ mean) => constant.reduce((s, q) => s + (of(q) ?? mean) * q.dmKg, 0);
    if (swap) rows.push(...swap.rows(intake)); else amountRows();
    // Milch aus Energie und Eiweiß
    const need = cowRequirement(cow, intake);
    for (const [key, base, perKg] of /** @type {['me'|'sidP', number, number][]} */ ([['me', need.me, need.mePerKgMilk], ['sidP', need.sidP, need.sidPPerKgMilk]])) {
      const of = (/** @type {NutritionPart} */ p) => /** @type {any} */ (at.get(p))[key];
      const mean = Number(current.perKg[key]);
      rows.push({ x: perPosition(of, mean).map((v) => -v), m: perKg, b: fromConstant(of, mean) - base });
    }
    // Richtwerte: eingehaltene bleiben eingehalten, verletzte werden nicht schlechter
    /** @param {string} key @param {'low'|'high'} kind @param {(p:NutritionPart) => number|undefined} of @param {number|undefined} mean Mittel der Ration jetzt @param {number} limit je kg TM @param {number} [scale] @param {number} [perMilk] zusätzlicher Bedarf je kg Milch */
    const guide = (key, kind, of, mean, limit, scale = Math.abs(limit), perMilk = 0) => {
      if (mean === undefined) { if (!swap) return; mean = limit; }
      const typical = mean;
      const sign = kind === 'high' ? 1 : -1;
      const wanted = limit - sign * MARGIN * scale;
      const beyond = (/** @type {number} */ x) => Math.max(0, sign * (typical - x) + (perMilk * milkNow) / total);
      // Spielraum nur, wo die Ration jetzt schon daneben liegt; die strengere Hälfte der Faserregel gilt dagegen ganz
      const allowed = beyond(limit) <= 1e-9 || violated.has(`${key}:${kind}`);
      // Neues Futter ohne Angabe deckt keinen Bedarf
      rows.push({ x: perPosition(of, swap && kind === 'low' && key !== 'rmd' ? 0 : typical).map((v) => sign * v), m: perMilk, b: sign * wanted * intake - sign * fromConstant(of, typical), slack: slack++, max: allowed ? beyond(wanted) * Math.max(intake, total) : 0, scale, about: { type: 'guide', key, kind } });
    };
    const g = rationGuideOf(cow);
    const minerals = mineralBasis(cow);
    // Ein Richtwert um 0 taugt nicht als Maßstab
    const rmdScale = Math.max(1, g.rmdMax);
    const v = current.perKg;
    const value = (/** @type {string} */ key) => (/** @type {NutritionPart} */ p) => /** @type {any} */ (p.nutrients?.values)?.[key];
    const starch = (/** @type {NutritionPart} */ p) => { const n = p.nutrients?.values; return n?.starch === undefined || n.sugar === undefined ? undefined : n.starch + n.sugar - (n.resistantStarch ?? 0); };
    const fibre = (/** @type {NutritionPart} */ p) => { const n = p.nutrients?.values; return n?.andfom === undefined ? undefined : n.passageRate !== undefined && n.passageRate < 3.2 ? n.andfom : 0; };
    if (v.forage !== undefined) guide('forage', 'low', (p) => forageShareOf(p.nutrients), v.forage, g.forageMin);
    guide('fibre', 'low', fibre, v.fibreFeedNdf, lowFibre ? g.fibreMinLowStarch : g.fibreMin);
    guide('starch', 'high', starch, v.rumenStarchSugar, lowFibre ? g.starchSugarLow : g.starchSugarMax);
    guide('sugar', 'high', value('sugar'), v.sugar, g.sugarMax);
    guide('fat', 'high', value('fat'), v.fat, g.fatMax);
    const rmd = (/** @type {NutritionPart} */ p) => /** @type {any} */ (at.get(p)).rmd;
    guide('rmd', 'high', rmd, v.rmd, g.rmdMax, rmdScale);
    if (current.rmdMin !== undefined) guide('rmd', 'low', rmd, v.rmd, current.rmdMin, rmdScale);
    for (const key of /** @type {import('./rationnutrients.js').MineralKey[]} */ (Object.keys(minerals))) {
      if (swap ? constant.every((p) => value(key)(p) !== undefined) : !current.missing[key]) guide(key, 'low', value(key), v[key], minerals[key][0] * 0.98, Math.max(0.1, minerals[key][0]), minerals[key][1] * 0.98);
    }
    /** @type {[string, (p:NutritionPart) => number|undefined, number|undefined][]} */
    const list = [['forage', (p) => forageShareOf(p.nutrients), v.forage], ['forageNdf', (p) => { const share = forageShareOf(p.nutrients), x = value('andfom')(p); return share === undefined || x === undefined ? undefined : (x * share) / 100; }, v.forageNdf],
      ['fibre', fibre, v.fibreFeedNdf], ['starch', starch, v.rumenStarchSugar], ['sugar', value('sugar'), v.sugar], ['fat', value('fat'), v.fat], ['rmd', rmd, v.rmd], ...Object.keys(minerals).map((key) => /** @type {[string, (p:NutritionPart) => number|undefined, number|undefined]} */ ([key, value(key), /** @type {any} */ (v)[key]]))];
    return { rows, contents: Object.fromEntries(list.filter(([, , mean]) => mean !== undefined).map(([key, of, mean]) => [key, { x: perPosition(of, Number(mean)), c: fromConstant(of, Number(mean)) }])) };

    /** Mengen der vorhandenen Futter: Trog und Station, Schrittweite, eigene Grenzen, Vorrat */
    function amountRows() {
      rows.push({ x: positions.map((p) => (p.place === 'station' ? 1 : 0)), b: station, eq: true });
      rows.push({ x: positions.map((p) => (p.place === 'mix' ? 1 : 0)), b: intake - station - pastureParts.reduce((s, q) => s + q.dmKg, 0), eq: true });
      positions.forEach((p, i) => {
        const s = isFixed(p) ? 0 : step;
        if (s === 0) { rows.push({ x: unit(i), b: p.dmKg, eq: true }); return; }
        rows.push({ x: unit(i), b: p.dmKg * (1 + s), about: { type: 'step', name: p.name, kind: 'high' } });
        rows.push({ x: unit(i, -1), b: -p.dmKg * (1 - s), about: { type: 'step', name: p.name, kind: 'low' } });
      });
      // Eigene Grenzen und die des Herstellers, je Futtermittel über alle Positionen
      const bound = (/** @type {string} */ feedId, /** @type {'fm'|'dm'|'percent'} */ kindOf, /** @type {number} */ limit, /** @type {'low'|'high'} */ kind, /** @type {Binding} */ about) => {
        const share = positions.map((p) => p.parts.reduce((s, q) => s + (q.key === feedId ? q.dmKg : 0), 0) / p.dmKg);
        const amount = positions.reduce((s, p, i) => s + p.dmKg * share[i], 0);
        const ts = feeds[feedId]?.dmFraction;
        if (!(amount > 0) || (kindOf === 'fm' && !(ts > 0))) return;
        const target = kindOf === 'percent' ? (limit / 100) * intake : kindOf === 'fm' ? limit * ts : limit;
        const outside = kind === 'high' ? amount > target : amount < target;
        // Schon außerhalb: so weit zurück, wie die Schrittweite erlaubt
        const b = !outside ? target : kind === 'high' ? (strict ? Math.max(target, amount * (1 - step)) : amount) : strict ? Math.min(target, amount * (1 + step)) : amount;
        rows.push({ x: share.map((v) => (kind === 'high' ? v : -v)), b: kind === 'high' ? b : -b, about });
      };
      for (const c of caps) rows.push({ x: c.share, b: c.target, slack: slack++, max: Math.max(0, c.amount - c.target), scale: c.amount, about: { type: 'stock', name: c.name, kind: 'high' } });
      // Übliche Höchstmengen: Was heute schon darüber liegt, wird nicht mehr
      for (const { limit, max, amount } of dailyCaps(daily, feeds, intake)) {
        const x = positions.map((p) => amount(p.parts) / p.dmKg);
        const today = positions.reduce((s, p, i) => s + p.dmKg * x[i], 0);
        if (today > 0) rows.push({ x, b: Math.max(max, today), about: { type: 'daily', name: limit.name, kind: 'high' } });
      }
      for (const [feedId, l] of Object.entries(limits)) {
        const name = feeds[feedId]?.name ?? '';
        if (l.max !== undefined) bound(feedId, l.unit, l.max, 'high', { type: 'limit', name, kind: 'high' });
        if (l.min !== undefined) bound(feedId, l.unit, l.min, 'low', { type: 'limit', name, kind: 'low' });
      }
      for (const q of all) {
        const { maxPercent, maxDmKg } = q.nutrients?.maker ?? {};
        if (maxPercent !== undefined) bound(q.key, 'percent', maxPercent, 'high', { type: 'maker', name: q.name, kind: 'high' });
        if (maxDmKg !== undefined) bound(q.key, 'dm', maxDmKg, 'high', { type: 'maker', name: q.name, kind: 'high' });
      }
    }
  }
}

/** Praktisch runden: große Mengen auf ganze kg, kleine auf 10 g @param {number} x */
const rounded = (x) => { const f = x >= 100 ? 1 : x >= 10 ? 10 : 100; return Math.round(x * f) / f; };

/**
 * Vorschlag in die Ration eintragen: Mengen wie eingegeben umgerechnet und gerundet, feste Teilmengen der Beladung im gleichen Verhältnis.
 * @param {any} ration @param {PlanPosition[]} positions @param {Record<string, number>} amounts aus `planRation` @param {Record<string, any>} feeds
 */
export function applyPlan(ration, positions, amounts, feeds) {
  const change = new Map(positions.map((p) => { const key = `${p.place}:${p.id}`; return [key, { factor: amounts[key] / p.dmKg, dmKg: amounts[key] }]; }));
  const changed = (/** @type {string} */ key) => { const c = change.get(key); return c && Math.abs(c.factor - 1) > 1e-4 ? c : undefined; };
  /** @type {Map<string, number>} */
  const ratio = new Map();
  const items = ration.items.map((/** @type {any} */ i) => {
    const c = i.kind === 'feed' && i.amount.per !== 'mix1000' ? changed(`mix:${i.feedId}`) : undefined;
    if (!c) return i;
    const value = rounded(i.amount.value * c.factor);
    ratio.set(i.id, value / i.amount.value);
    return { ...i, amount: { ...i.amount, value } };
  });
  const own = rationSupplements(ration).filter((s) => s.groupId === ration.groupId);
  const supplements = rationSupplements(ration).map((s) => {
    const c = s.groupId === ration.groupId ? changed(`station:${s.feedId}`) : undefined;
    if (!c) return s;
    // Einziger Eintrag des Futtermittels: Menge direkt setzen, weil statt der geplanten die gemessene gelten kann
    const single = own.filter((x) => x.feedId === s.feedId).length === 1;
    return { ...s, amount: single ? { value: rounded(c.dmKg / feeds[s.feedId].dmFraction), basis: 'fm', per: 'animal' } : { ...s.amount, value: rounded(s.amount.value * c.factor) } };
  });
  return { ...ration, items, ...(ration.supplements ? { supplements } : {}), sequence: { ...ration.sequence, steps: shrinkSteps(ration.sequence.steps, ratio, Infinity) } };
}

/** Wie weit die Ration neben jedem verletzten Richtwert liegt, bezogen auf den Richtwert @param {NonNullable<ReturnType<typeof rationNutrition>>} r @returns {Record<string, number>} „key:kind“ → Abstand */
export function guideDistances(r) {
  const g = rationGuideOf(r);
  const minerals = mineralBasis(r);
  const v = r.perKg;
  const need = (/** @type {import('./rationnutrients.js').MineralKey} */ key) => minerals[key][0] + (minerals[key][1] * (r.milk?.kg ?? 0)) / r.dmKg;
  return Object.fromEntries(rationHints(r).map(({ key, kind }) => [`${key}:${kind}`, distance(key, kind)]));
  /** @param {string} key @param {string} kind */
  function distance(key, kind) {
    if (key === 'forage') return 1 - Number(v.forage) / g.forageMin;
    if (key === 'fibre') return 1 - Number(v.fibreFeedNdf) / ((v.rumenStarchSugar ?? Infinity) <= g.starchSugarLow ? g.fibreMinLowStarch : g.fibreMin);
    if (key === 'starch') return Number(v.rumenStarchSugar) / g.starchSugarMax - 1;
    if (key === 'rmd') return (kind === 'high' ? Number(v.rmd) - g.rmdMax : Number(r.rmdMin) - Number(v.rmd)) / Math.max(1, g.rmdMax);
    if (key === 'sugar' || key === 'fat') return Number(v[key]) / (key === 'sugar' ? g.sugarMax : g.fatMax) - 1;
    return 1 - Number(v[key]) / need(/** @type {any} */ (key));
  }
}

/** Summe der Abstände @param {NonNullable<ReturnType<typeof rationNutrition>>} r */
export const guideDistance = (r) => Object.values(guideDistances(r)).reduce((s, x) => s + x, 0);

/** Bringt der Vorschlag beim gewählten Ziel wirklich etwas? @param {ReturnType<typeof import('./rationcompare.js').compareRations>} d @param {PlanGoal} goal @param {{now:number, before:number}} violation `guideDistance` beider Rationen @param {boolean} [saves] spart Futter, dessen Vorrat sonst nicht bis zum Ziel reicht: gilt bei jedem Ziel */
export function planHelps(d, goal, violation, saves = false) {
  if (d.same || d.worse.length) return false;
  if (saves) return true;
  // Der Index zählt, wo er sich vergleichen lässt
  const healthier = d.health === undefined ? violation.now < violation.before - 0.005 : d.health >= 0.5;
  const richer = (d.iofcEur ?? -1) >= 0.01;
  return goal === 'milk' ? (d.milkKg ?? 0) >= 0.05 : goal === 'iofc' ? richer : goal === 'healthy' ? healthier : (d.iofcEur ?? -1) >= -0.005 && (healthier || (richer && violation.now <= violation.before + 0.005));
}
