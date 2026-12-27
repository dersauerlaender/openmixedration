// Nährstoffe der ganzen Ration und Schätzung der Milchleistung nach GfE 2023. Bei hoher Futteraufnahme sinken Verdaulichkeit, Methan und Abbau im
// Pansen; deshalb zählt nicht der Tabellenwert (Erhaltungsniveau), sondern der Wert beim Futteraufnahmeniveau (FAN) der Ration.
// Formeln: DLG-Merkblätter 503 und 504, DLG-Information 1/2025. Belege im Projektdokument und in docs/konzept.md.

import { degradationOf, degradationScales, mixDegradationScales, mixValues } from './feedmix.js';
import { gfe2023Values, PASTURE_ID } from './nutrients.js';
import { groupAnimalsOn, animalTimelines, milkByDay } from './milk.js';
import { ecmFactor, milkEnergyMj } from './milkcontents.js';
import { voidedIds } from './stock.js';
import { shiftDate } from './weatherdays.js';

/** @typedef {import('./feedtable.js').FeedValues} FeedValues */
/** @typedef {NonNullable<ReturnType<typeof import('./nutrients.js').effectiveNutrients>>} Effective */

/**
 * @typedef {{bodyMassKg:number, fatPercent:number, proteinPercent:number, assumed:boolean, recorded?:boolean, guide?:import('./nutrientguide.js').NutrientGuide}} Cow assumed: mindestens ein Wert ist die Vorgabe;
 *   recorded: Fett und Eiweiß stammen aus den Milch-Einträgen; guide: Nährstoff-Richtwerte des Betriebs, ohne Angabe die Vorgaben
 * @typedef {{key:string, name:string, dmKg:number, nutrients?:Effective}} NutritionPart Futter mit seiner Menge je Tier und Tag
 */

/** Vorgabe ohne eigene Angaben: 700 kg wie in den DLG-Unterlagen, Milch mit 4,0 % Fett und 3,4 % Eiweiß (Standardmilch) */
export const DEFAULT_COW = Object.freeze({ bodyMassKg: 700, fatPercent: 4, proteinPercent: 3.4 });
/** Fehlen Werte für mehr als diesen Anteil der TM, gibt es keine Schätzung */
export const MAX_UNKNOWN_SHARE = 0.05;

/**
 * Kuhdaten einer Gruppe. Eingetragene Milchinhaltsstoffe gehen vor den festen Werten der Gruppe.
 * @param {any} group @param {import('./milkcontents.js').MilkContents} [contents] @returns {Cow}
 */
export function cowOf(group, contents) {
  const own = { bodyMassKg: group?.bodyMassKg, fatPercent: contents?.fatPercent ?? group?.milkFatPercent, proteinPercent: contents?.proteinPercent ?? group?.milkProteinPercent };
  return { bodyMassKg: own.bodyMassKg ?? DEFAULT_COW.bodyMassKg, fatPercent: own.fatPercent ?? DEFAULT_COW.fatPercent, proteinPercent: own.proteinPercent ?? DEFAULT_COW.proteinPercent,
    assumed: Object.values(own).some((x) => x === undefined), ...(contents ? { recorded: true } : {}) };
}

/** Prüft die Kuhdaten einer Gruppe, alle freiwillig @param {any} group @returns {string[]} */
export function validateCow(group) {
  const problems = [];
  const outside = (/** @type {any} */ x, /** @type {number} */ min, /** @type {number} */ max) => x !== undefined && !(Number.isFinite(x) && x >= min && x <= max);
  if (outside(group.bodyMassKg, 30, 1200)) problems.push('Das Gewicht je Tier muss zwischen 30 und 1200 kg liegen.');
  if (outside(group.milkFatPercent, 1, 10)) problems.push('Der Fettgehalt der Milch muss zwischen 1 und 10 % liegen.');
  if (outside(group.milkProteinPercent, 1, 8)) problems.push('Der Eiweißgehalt der Milch muss zwischen 1 und 8 % liegen.');
  return problems;
}

/** Futteraufnahmeniveau: Vielfaches von 50 g TM je kg Körpermasse^0,75 @param {number} dmKg @param {number} bodyMassKg */
export const intakeLevel = (dmKg, bodyMassKg) => dmKg / (0.05 * bodyMassKg ** 0.75);
/** Verdaulichkeit der organischen Masse beim FAN @param {number} omd @param {number} fan */
export const omdAt = (omd, fan) => omd - (1.5 + 0.05 * (omd - 65)) * (fan - 1);
/** Methanenergie, MJ je kg OM; `omd` ist die Verdaulichkeit beim FAN 1 @param {number} omd @param {number} fan */
export const methaneAt = (omd, fan) => (0.7 + 0.014 * omd + 0.9 * (fan - 1)) / fan;
/** Mikrobielles Rohprotein, g je kg verdauliche OM @param {number} fan */
export const microbialYield = (fan) => (fan <= 3.4 ? 150 : Math.min(180, Math.max(150, -11 + 47.1 * fan)));

/**
 * Energie und Eiweiß eines Futters je kg TM beim Futteraufnahmeniveau der Ration.
 * @param {Effective} n @param {number} fan mindestens 1
 * @returns {{me?:number, sidP?:number, rmd?:number, microbial?:number}}
 */
export function valuesAtIntake(n, fan) {
  const v = n.values;
  // Futterkalk, Salz: keine organische Masse
  if (v.ash !== undefined && v.ash >= 999) return { me: 0, sidP: 0, rmd: 0, microbial: 0 };
  /** @type {{me?:number, sidP?:number, rmd?:number, microbial?:number}} */
  const out = { me: v.me, sidP: v.sidP, rmd: v.rmd };
  if (v.omd === undefined || v.ash === undefined) return out;
  const organic = 1000 - v.ash;
  const omd = omdAt(v.omd, fan);
  const ge = v.ge ?? gfe2023Values(v).ge;
  // Vom bekannten ME ausgehen und nur den Unterschied durch die Futteraufnahme rechnen: gemessene Werte bleiben maßgeblich
  if (v.me !== undefined && ge !== undefined) out.me = v.me + (ge * (omd - v.omd)) / 100 - ((methaneAt(v.omd, fan) - methaneAt(v.omd, 1)) * organic) / 1000;
  // Mischfutter: Jeder Bestandteil wird unterschiedlich schnell abgebaut
  const mix = n.mix?.values && n.own?.analysis.components ? mixValues(n.own.analysis.components, fan).values : undefined;
  const degradation = mix ? mix.edg : degradationOf(v, fan);
  const siDUdp = mix ? mix.siDUdp : v.siDUdp;
  if (v.cp === undefined || degradation === undefined) return out;
  const microbial = ((organic * omd) / 100) * (microbialYield(fan) / 1000);
  const degraded = (v.cp * degradation) / 100;
  out.microbial = microbial;
  out.rmd = (degraded - microbial) / 6.25;
  if (siDUdp !== undefined) out.sidP = microbial * 0.78 * 0.85 + ((v.cp - degraded) * siDUdp) / 100;
  return out;
}

/** @typedef {'me'|'sidP'|'rmd'} IntakeValue */
/** @typedef {'omd'|'ash'|'cp'|'fat'|'starch'|'sugar'|'ge'|'degradation'|'siDUdp'} IntakeInput degradation: Abbauwerte (a, b, c, Passagerate) */

/**
 * Bekannte Werte, die `valuesAtIntake` nicht oder nur zum Teil aufs Futteraufnahmeniveau umrechnen kann, mit den fehlenden Angaben. Sie gelten dann noch für das
 * Erhaltungsniveau. Leer = alles umgerechnet.
 * @param {Effective} n @param {number} fan @returns {Partial<Record<IntakeValue, IntakeInput[]>>}
 */
export function intakeGaps(n, fan) {
  const v = n.values;
  if (fan <= 1 || (v.ash ?? 0) >= 999 || (!v.me && !v.sidP)) return {};
  const lacking = (/** @type {('omd'|'ash'|'cp'|'fat'|'starch'|'sugar')[]} */ keys) => keys.filter((k) => v[k] === undefined);
  const base = lacking(['omd', 'ash']);
  /** @type {IntakeInput[]} */
  const energy = [...base];
  if (v.ge === undefined && gfe2023Values(v).ge === undefined) {
    const inputs = lacking(['cp', 'fat', 'starch', 'sugar']);
    energy.push(...(inputs.length || base.includes('ash') ? inputs : /** @type {IntakeInput[]} */ (['ge'])));
  }
  const components = n.mix?.values && n.own?.analysis.components;
  const scales = components ? mixDegradationScales(components) : degradationScales(v);
  /** @type {IntakeInput[]} */
  const degraded = [...base, ...lacking(['cp']), ...(scales ? [] : /** @type {IntakeInput[]} */ (['degradation']))];
  const protein = [...degraded, ...((components ? n.mix?.values?.siDUdp : v.siDUdp) === undefined ? /** @type {IntakeInput[]} */ (['siDUdp']) : [])];
  return { ...(v.me && energy.length ? { me: energy } : {}), ...(v.sidP && protein.length ? { sidP: protein } : {}), ...(v.rmd !== undefined && degraded.length ? { rmd: degraded } : {}) };
}

/** Futter, dessen Werte zum Teil noch für das Erhaltungsniveau gelten @typedef {{key:string, name:string, dmKg:number, values:IntakeValue[], missing:IntakeInput[]}} Uncorrected */

/** Bedarf einer Kuh je Tag ohne Milch und Bedarf je kg Milch; ohne Trächtigkeit und Zunahme @param {Cow} cow @param {number} dmKg */
export function cowRequirement(cow, dmKg) {
  const metabolic = cow.bodyMassKg ** 0.75;
  return {
    me: 0.64 * metabolic,
    sidP: (3 * dmKg * 6.25 * 0.72) / 0.7 + 0.05 * cow.bodyMassKg * 6.25 * 0.78 + (0.02 * metabolic * 6.25) / 0.7,
    mePerKgMilk: milkEnergyMj(cow) / 0.66,
    sidPPerKgMilk: (((cow.proteinPercent * 10) / 6.38) * 0.95 * 6.25) / 0.7,
    ecmPerKgMilk: ecmFactor(cow),
  };
}

/** @typedef {'ca'|'p'|'mg'|'na'|'k'|'cl'|'s'} MineralKey */
/** Bedarf laktierender Kühe an Mengenelementen: g je kg TM-Aufnahme und g je kg Milch (GfE 2023, Gruber Tabelle 2026, Tab. 17) @type {Readonly<Record<MineralKey, readonly [number, number]>>} */
export const MINERAL_NEED = Object.freeze({ ca: [2, 2.5], p: [1.25, 1.24], mg: [1, 0.55], na: [1.1, 0.4], k: [10.5, 1.7], cl: [2.1, 1.4], s: [1.5, 0.5] });
const MINERAL_KEYS = /** @type {MineralKey[]} */ (Object.keys(MINERAL_NEED));

/** @typedef {{guide?:import('./nutrientguide.js').NutrientGuide}} WithGuide Ration oder Kuh mit den Richtwerten des Betriebs */
/** Bedarf an Mengenelementen, der gilt @param {WithGuide} x */
export const mineralBasis = (x) => x.guide?.mineral ?? MINERAL_NEED;
/** Richtwerte für laktierende Kühe, die gelten @param {WithGuide} x */
export const rationGuideOf = (x) => x.guide?.ration ?? RATION_GUIDE;

/** Nötiger Gehalt je kg TM für die Milch, die die Ration hergibt; ohne Milchschätzung unbekannt @param {{dmKg:number, milk?:{kg:number}} & WithGuide} r @returns {Record<MineralKey, number>|undefined} */
export const mineralNeed = (r) => (r.milk ? /** @type {Record<MineralKey, number>} */ (Object.fromEntries(MINERAL_KEYS.map((k) => [k, mineralBasis(r)[k][0] + (mineralBasis(r)[k][1] * /** @type {{kg:number}} */ (r.milk).kg) / r.dmKg]))) : undefined);

const SUMMED = /** @type {const} */ (['cp', 'fat', 'ash', 'starch', 'resistantStarch', 'sugar', 'andfom', 'adfom', 'ca', 'p', 'mg', 'na', 'k', 'cl', 's', 'dcab', 'nel']);

/**
 * Nährstoffe der Ration je kg TM und geschätzte Milch.
 * @param {NutritionPart[]} parts @param {{cow:Cow, lactating:boolean}} info
 *   untested: Grobfutter ab 5 % der TM ohne Laborbericht
 * @returns {{dmKg:number, fan:number, perKg:FeedValues & {fibreFeedNdf?:number, rumenStarchSugar?:number, forage?:number, forageNdf?:number}, meMj?:number, sidPG?:number, rmdMin?:number, unknown:{key:string, name:string, dmKg:number}[], uncorrected:Uncorrected[],
 *   guide?:import('./nutrientguide.js').NutrientGuide, missing:Partial<Record<MineralKey, string[]>>, untested:string[], milk?:{fromEnergy:number, fromProtein:number, kg:number, ecmKg:number, limitedBy:'energy'|'protein'}}|null} null = kein Futter mit Menge
 */
export function rationNutrition(parts, { cow, lactating }) {
  const list = parts.filter((p) => p.dmKg > 0);
  const dmKg = list.reduce((s, p) => s + p.dmKg, 0);
  if (!(dmKg > 0)) return null;
  const fan = Math.max(1, intakeLevel(dmKg, cow.bodyMassKg));
  const rows = list.map((p) => ({ ...p, at: p.nutrients ? valuesAtIntake(p.nutrients, fan) : {}, v: p.nutrients?.values ?? {} }));
  /** Mittel je kg TM; fehlt der Wert bei zu viel Futter, bleibt er offen. Kleine Mengen ohne Wert zählen wie das Mittel. @param {(r: typeof rows[number]) => number|undefined} of */
  const mean = (of) => {
    let known = 0;
    let sum = 0;
    for (const r of rows) { const x = of(r); if (x !== undefined) { known += r.dmKg; sum += r.dmKg * x; } }
    return known >= dmKg * (1 - MAX_UNKNOWN_SHARE) ? sum / known : undefined;
  };
  /** @type {FeedValues & {fibreFeedNdf?:number, rumenStarchSugar?:number, forage?:number, forageNdf?:number}} */
  const perKg = {};
  const put = (/** @type {keyof typeof perKg} */ key, /** @type {number|undefined} */ x) => { if (x !== undefined) perKg[key] = x; };
  put('me', mean((r) => r.at.me));
  put('sidP', mean((r) => r.at.sidP));
  put('rmd', mean((r) => r.at.rmd));
  for (const key of SUMMED) put(key, mean((r) => (r.v[key] === undefined && key === 'nel' && (r.v.ash ?? 0) >= 999 ? 0 : r.v[key])));
  put('fibreFeedNdf', mean((r) => (r.v.andfom === undefined ? undefined : isFibreFeed(r.v) ? r.v.andfom : 0)));
  put('forage', mean((r) => forageShareOf(r.nutrients)));
  put('forageNdf', mean((r) => { const share = forageShareOf(r.nutrients); return r.v.andfom === undefined || share === undefined ? undefined : (r.v.andfom * share) / 100; }));
  if (perKg.starch !== undefined && perKg.sugar !== undefined) perKg.rumenStarchSugar = perKg.starch + perKg.sugar - (perKg.resistantStarch ?? 0);
  const microbial = mean((r) => r.at.microbial);
  const unknown = rows.filter((r) => r.at.me === undefined || r.at.sidP === undefined).map(({ key, name, dmKg: kg }) => ({ key, name, dmKg: kg }));
  const uncorrected = rows.flatMap((r) => {
    const gaps = r.nutrients ? intakeGaps(r.nutrients, fan) : {};
    const keys = /** @type {IntakeValue[]} */ (Object.keys(gaps)).filter((k) => perKg[k] !== undefined);
    return keys.length ? [{ key: r.key, name: r.name, dmKg: r.dmKg, values: keys, missing: [...new Set(keys.flatMap((k) => gaps[k] ?? []))] }] : [];
  });
  // Ein paar Gramm Mineralfutter ohne Werte ändern viel: Futter ohne Angabe wird genannt, auch bei kleiner Menge
  /** @type {Partial<Record<MineralKey, string[]>>} */
  const missing = {};
  for (const key of MINERAL_KEYS) { const names = rows.filter((r) => r.v[key] === undefined).map((r) => r.name); if (names.length) missing[key] = names; }
  // Grobfutter schwankt am meisten: ohne Laborbericht hängt die Bewertung an Mittelwerten der Tabelle
  const untested = rows.filter((r) => forageShareOf(r.nutrients) === 100 && r.dmKg >= dmKg * MAX_UNKNOWN_SHARE && r.nutrients?.own?.analysis.source !== 'lab').map((r) => r.name);
  const out = { dmKg, fan, perKg, unknown, uncorrected, missing, untested, ...(cow.guide ? { guide: cow.guide } : {}), ...(perKg.me !== undefined ? { meMj: perKg.me * dmKg } : {}), ...(perKg.sidP !== undefined ? { sidPG: perKg.sidP * dmKg } : {}),
    // Bis 10 % (Vorgabe) weniger abgebautes Protein, als die Mikroben nutzen könnten, gilt als unbedenklich
    ...(microbial !== undefined ? { rmdMin: ((-rationGuideOf(cow).rmdLowPercent / 100) * microbial) / 6.25 } : {}) };
  if (!lactating || out.meMj === undefined || out.sidPG === undefined) return out;
  const need = cowRequirement(cow, dmKg);
  const fromEnergy = Math.max(0, (out.meMj - need.me) / need.mePerKgMilk);
  const fromProtein = Math.max(0, (out.sidPG - need.sidP) / need.sidPPerKgMilk);
  const kg = Math.min(fromEnergy, fromProtein);
  return { ...out, milk: { fromEnergy, fromProtein, kg, ecmKg: kg * need.ecmPerKgMilk, limitedBy: fromEnergy <= fromProtein ? 'energy' : 'protein' } };
}

/** Grobfutter (Passagerate 2,6) und Saftfutter wie Pressschnitzel und Biertreber (2,9); Kraftfutter hat 3,5 @param {FeedValues} v */
const isFibreFeed = (v) => v.passageRate !== undefined && v.passageRate < 3.2;
/** Grobfutter allein, ohne Saftfutter @param {FeedValues} v */
export const isForage = (v) => v.passageRate !== undefined && v.passageRate < 2.75;
/** Beitrag eines Futters zum Grobfutteranteil in %, ohne Passagerate unbekannt. Mischfutter aus der Zusammensetzung hat keine eigene und zählt als Kraftfutter, wie bei der Faserregel. @param {Effective|undefined} n */
export const forageShareOf = (n) => (n?.values.passageRate === undefined ? (n?.mix?.values ? 0 : undefined) : isForage(n.values) ? 100 : 0);

/**
 * Richtwerte für laktierende Kühe je kg TM (DLG-Information 1/2025): Faser aus Grob- und Saftfutter ab 280 g bei höchstens 250 g abbaubarer Stärke und Zucker,
 * bei höchstens 210 g reichen 200 g Faser. Grobfutter ohne Saftfutter mindestens 50 % der TM (Kap. 8.1; die DLG empfiehlt 55 bis 65 %, 50 % nur bei hoher Leistung und viel faserreichen Co-Produkten). RMD-Obergrenze nach Gruber Tabelle 2026 (Altmelker). Rohfett ohne geschütztes Fett höchstens 45 g (Gruber Tabelle 2026: 4 bis 4,5 %).
 */
export const RATION_GUIDE = Object.freeze({ forageMin: 50, fibreMin: 280, starchSugarMax: 250, fibreMinLowStarch: 200, starchSugarLow: 210, sugarMax: 75, fatMax: 45, rmdMax: 2, rmdLowPercent: 10 });

/** Was außerhalb der Richtwerte liegt @param {NonNullable<ReturnType<typeof rationNutrition>>} r @returns {{key:'forage'|'fibre'|'starch'|'sugar'|'rmd'|'fat'|MineralKey, kind:'low'|'high'}[]} */
export function rationHints(r) {
  const g = rationGuideOf(r);
  const { fibreFeedNdf: fibre, rumenStarchSugar: starch, sugar, rmd, fat } = r.perKg;
  /** @type {ReturnType<typeof rationHints>} */
  const out = [];
  if (r.perKg.forage !== undefined && r.perKg.forage < g.forageMin) out.push({ key: 'forage', kind: 'low' });
  if (fibre !== undefined && fibre < (starch !== undefined && starch <= g.starchSugarLow ? g.fibreMinLowStarch : g.fibreMin)) out.push({ key: 'fibre', kind: 'low' });
  if (starch !== undefined && starch > g.starchSugarMax) out.push({ key: 'starch', kind: 'high' });
  if (sugar !== undefined && sugar > g.sugarMax) out.push({ key: 'sugar', kind: 'high' });
  if (rmd !== undefined && r.rmdMin !== undefined && rmd < r.rmdMin) out.push({ key: 'rmd', kind: 'low' });
  if (rmd !== undefined && rmd > g.rmdMax) out.push({ key: 'rmd', kind: 'high' });
  if (fat !== undefined && fat > g.fatMax) out.push({ key: 'fat', kind: 'high' });
  // Zu wenig nur melden, wenn jedes Futter einen Wert hat; 2 % Spielraum, weil der Bedarf an der geschätzten Milch hängt
  const need = mineralNeed(r);
  if (need) for (const key of MINERAL_KEYS) { const x = r.perKg[key]; if (x !== undefined && !r.missing[key] && x < need[key] * 0.98) out.push({ key, kind: 'low' }); }
  return out;
}

/**
 * Futter der Ration mit Nährstoffen. Kategorien und Lager als Mischung werden auf ihre Futtermittel aufgeteilt; die Weide hat die Kennung `PASTURE_ID`.
 * @param {NonNullable<ReturnType<typeof import('./rationoverview.js').rationOverview>>} overview
 * @param {Record<string, any>} feeds einschließlich der Lager als Mischung @param {(feedId:string) => Effective|undefined} nutrientsOf
 * @param {number} [pastureDmKg] Weideaufnahme je Tier und Tag
 * @returns {NutritionPart[]}
 */
export function nutritionParts(overview, feeds, nutrientsOf, pastureDmKg = 0) {
  /** @type {Map<string, NutritionPart>} */
  const out = new Map();
  const add = (/** @type {string} */ feedId, /** @type {number} */ dmKg, depth = 0) => {
    const f = feeds[feedId];
    const comps = /** @type {any[]} */ (f?.components ?? []).filter((c) => c.feedId && c.share * c.dmFraction > 0);
    const total = comps.reduce((s, c) => s + c.share * c.dmFraction, 0);
    if (total > 0 && depth < 5) { for (const c of comps) add(c.feedId, (dmKg * c.share * c.dmFraction) / total, depth + 1); return; }
    const have = out.get(feedId);
    if (have) have.dmKg += dmKg; else out.set(feedId, { key: feedId, name: f?.name ?? 'Unbekanntes Futter', dmKg, nutrients: nutrientsOf(feedId) });
  };
  for (const r of [...overview.rows, ...overview.supplements]) for (const id of r.feedIds) add(id, r.dmKg / r.feedIds.length);
  if (pastureDmKg > 0) out.set(PASTURE_ID, { key: PASTURE_ID, name: 'Weide', dmKg: pastureDmKg, nutrients: nutrientsOf(PASTURE_ID) });
  return [...out.values()];
}

/**
 * Kategorien mit freiem Verhältnis: `nutritionParts` nimmt für jedes erlaubte Futtermittel den gleichen TM-Anteil an.
 * @param {Pick<NonNullable<ReturnType<typeof import('./rationoverview.js').rationOverview>>, 'rows'>} overview @returns {string[]} Kennungen der Kategorien
 */
export const equalShareCategories = (overview) => [...new Set(overview.rows.flatMap((r) => (r.categoryId && r.feedIds.length > 1 ? [r.categoryId] : [])))];

/** @typedef {{animals:number, cows:number}} Herd Tiere der Gruppe und gemolkene Kühe: In der Gruppe laufen auch Tiere ohne Milch mit, z. B. Rinder vor dem Kalben */

/** Mittel mehrerer Tage @param {(Herd|undefined)[]} list @returns {Herd|undefined} */
export function meanHerd(list) {
  const known = /** @type {Herd[]} */ (list.filter(Boolean));
  return known.length ? { animals: known.reduce((s, h) => s + h.animals, 0) / known.length, cows: known.reduce((s, h) => s + h.cows, 0) / known.length } : undefined;
}

/**
 * Geschätzte Milch je Tier der Gruppe auf die gemolkenen Kühe umrechnen. Energie und Eiweiß der ganzen Gruppe abzüglich der Erhaltung aller Tiere ergeben die Milch,
 * und die geben nur die gemolkenen. Sonst stünde die gemolkene Milch je Kuh neben dem Futter je Tier.
 * @template {{fromEnergy:number, fromProtein:number, kg:number, ecmKg:number}} M @param {M} milk @param {Herd|undefined} herd @returns {M}
 */
export function perMilkedCow(milk, herd) {
  const f = herd ? herd.animals / herd.cows : 1;
  return { ...milk, fromEnergy: milk.fromEnergy * f, fromProtein: milk.fromProtein * f, kg: milk.kg * f, ecmKg: milk.ecmKg * f };
}

/**
 * Milch je Kuh und Tag, nur Tage mit Eintrag bis gestern. Aus der Roboter-Tabelle zählt alles Gemolkene samt separierter Milch, geteilt durch die
 * gemolkenen Kühe. Ohne sie bleibt die Ablieferung (`delivered`), die um die separierte Milch zu niedrig ist.
 * @param {import('./events.js').OmrEvent[]} events @param {string} groupId @param {{from:string, to:string, today:string, groups:Record<string, any>}} info
 * @returns {{byDay:Record<string, number>, delivered:boolean, herdOn:Record<string, Herd>}} herdOn: Tiere der Gruppe und gemolkene Kühe, nur Tage aus der Roboter-Tabelle; fehlt dort die Kuhzahl, gelten alle Tiere als gemolken
 */
export function milkedPerCowByDay(events, groupId, { from, to, today, groups }) {
  const timelines = animalTimelines(events);
  /** @type {Record<string, number>} */
  const byDay = {};
  /** @type {Record<string, Herd>} */
  const herdOn = {};
  const put = (/** @type {string} */ d, /** @type {number} */ kg, /** @type {number} */ cows) => {
    const animals = groupAnimalsOn(events, groupId, d, timelines);
    const x = kg / (cows > 0 ? cows : animals);
    if (!(d < today && Number.isFinite(x) && x > 0)) return;
    byDay[d] = x;
    if (animals > 0) herdOn[d] = { animals, cows: cows > 0 ? cows : animals };
  };
  // Der Roboter meldet die Summe des Betriebs: nur eindeutig, wenn es eine laktierende Gruppe gibt
  if (Object.values(groups).filter((g) => g.lactating && !g.archived).length === 1) {
    const voided = voidedIds(events);
    for (const { id, type, payload: p } of events) if (type === 'milk.recorded' && p.source === 'robot' && p.robot?.totalKg > 0 && p.from >= from && p.from <= to && !voided.has(id)) put(p.from, p.robot.totalKg, p.robot.cows);
    if (Object.keys(byDay).length) return { byDay, delivered: false, herdOn };
  }
  for (const [d, x] of Object.entries(milkByDay(events, { from, to, today, groups }))) if (x[groupId] && !x[groupId].carried) put(d, x[groupId].kg, 0);
  return { byDay, delivered: true, herdOn: {} };
}

/**
 * Milch je Kuh und Tag im Mittel der letzten Tage mit Eintrag (höchstens 7, nicht älter als 14 Tage).
 * @param {import('./events.js').OmrEvent[]} events @param {string} groupId @param {{today:string, groups:Record<string, any>}} info
 * @returns {{kg:number, days:number, delivered?:true, herd?:Herd}|undefined}
 */
export function recentMilkPerCow(events, groupId, { today, groups }) {
  const { byDay, delivered, herdOn } = milkedPerCowByDay(events, groupId, { from: shiftDate(today, -14), to: shiftDate(today, -1), today, groups });
  const days = Object.keys(byDay).sort().reverse().slice(0, 7);
  const list = days.map((d) => byDay[d]), herd = meanHerd(days.map((d) => herdOn[d]));
  return list.length ? { kg: list.reduce((s, x) => s + x, 0) / list.length, days: list.length, ...(delivered ? { delivered: true } : {}), ...(herd ? { herd } : {}) } : undefined;
}
