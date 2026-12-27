// Grenzen der Ration: gesetzliche Höchstgehalte an Spurenelementen (nur als Hinweis) und der Höchstanteil, den ein Hersteller für sein Mischfutter nennt.

/** @typedef {import('./rationnutrients.js').NutritionPart} NutritionPart */
/** @typedef {'cu'|'zn'|'mn'|'se'} TraceKey */

/**
 * Gesetzlicher Höchstgehalt in mg je kg Alleinfutter mit 88 % TS, also für die ganze Tagesration, Gehalt des Futters und Zusätze zusammen, für wiederkäuende Rinder:
 * Kupfer VO (EU) 2018/1039, Zink VO (EU) 2016/1095, Mangan VO (EU) 2017/1490, Selen VO (EU) 2019/49.
 * @type {Readonly<Record<TraceKey, number>>}
 */
export const LEGAL_TRACE_MAX = Object.freeze({ cu: 30, zn: 120, mn: 150, se: 0.5 });
/** Versorgungsempfehlung für Milchkühe in mg je kg TM (Gruber Tabelle 2026, Tab. 21) @type {Readonly<Record<TraceKey, number>>} */
export const TRACE_NEED = Object.freeze({ cu: 10, zn: 50, mn: 50, se: 0.2 });
/** Reihenfolge in der Anzeige */
export const TRACE_KEYS = /** @type {readonly TraceKey[]} */ (Object.freeze(['cu', 'zn', 'mn', 'se']));
const REFERENCE_DM = 0.88;

/** Spurenelement je kg TM: Gehalt des Futters plus Zusätze vom Lieferschein @param {NutritionPart} part @param {TraceKey} key */
function traceOf(part, key) {
  const native = part.nutrients?.values[key];
  const own = part.nutrients?.own?.analysis;
  // Ein Lieferschein ohne eingetragene Zusätze sagt nichts über den ganzen Gehalt
  const additive = own?.source === 'label' ? own.additives?.[key] ?? (own.additives ? 0 : undefined) : 0;
  return { mg: (native ?? 0) + (additive ?? 0), added: additive ?? 0, known: native !== undefined && additive !== undefined };
}

/**
 * Ration prüfen: Spurenelemente nur als Hinweis, denn Tabellen- und Laborwerte treffen das gefütterte Futter nur ungefähr. Der Höchstgehalt gilt für die ganze Tagesration und
 * hängt an der Zulassung der Zusätze: `high` ist `added`, wenn das Element zugesetzt ist, sonst `natural`. Fehlen Angaben, ist der Gehalt eine Untergrenze. Unter der Empfehlung
 * (`low`) nur, wenn alle Angaben da sind. Höchstanteil (`shares`) und Höchstmenge (`amounts`) laut Hersteller bleiben Grenzen.
 * @param {NutritionPart[]} parts Futter je Tier und Tag, mit Zufütterung und Weide @param {Readonly<Record<TraceKey, number>>} [need] Empfehlung, mg je kg TM
 * @returns {{trace:{key:TraceKey, mgPerKg:number, addedPerKg:number, min:number, max:number, low:boolean, high?:'added'|'natural', missing:string[]}[], shares:{name:string, percent:number, max:number, over:boolean}[], amounts:{name:string, fmKg:number, max:number, over:boolean}[]}}
 */
export function rationLimits(parts, need = TRACE_NEED) {
  const list = parts.filter((p) => p.dmKg > 0);
  const dmKg = list.reduce((s, p) => s + p.dmKg, 0);
  if (!(dmKg > 0)) return { trace: [], shares: [], amounts: [] };
  const trace = TRACE_KEYS.map((key) => {
    let mg = 0;
    let added = 0;
    /** @type {string[]} */
    const missing = [];
    for (const p of list) { const x = traceOf(p, key); mg += x.mg * p.dmKg; added += x.added * p.dmKg; if (!x.known) missing.push(p.name); }
    const mgPerKg = (mg / dmKg) * REFERENCE_DM;
    const max = LEGAL_TRACE_MAX[key];
    const high = mgPerKg > max + 1e-9 ? /** @type {'added'|'natural'} */ (added > 0 ? 'added' : 'natural') : undefined;
    return { key, mgPerKg, addedPerKg: (added / dmKg) * REFERENCE_DM, min: need[key] * REFERENCE_DM, max, low: !missing.length && mgPerKg < need[key] * REFERENCE_DM * 0.98, high, missing };
  }).filter((x) => x.mgPerKg > 0);
  const shares = list.flatMap((p) => {
    const max = p.nutrients?.maker?.maxPercent;
    if (max === undefined) return [];
    const percent = (p.dmKg / dmKg) * 100;
    return [{ name: p.name, percent, max, over: percent > max + 1e-9 }];
  });
  const amounts = list.flatMap((p) => {
    const { maxFmKg, maxDmKg } = p.nutrients?.maker ?? {};
    if (!maxFmKg || !maxDmKg) return [];
    const fmKg = (p.dmKg / maxDmKg) * maxFmKg;
    return [{ name: p.name, fmKg, max: maxFmKg, over: fmKg > maxFmKg + 1e-9 }];
  });
  return { trace, shares, amounts };
}
