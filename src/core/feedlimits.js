// Harte Grenzen der Ration: gesetzliche Höchstgehalte an Spurenelementen und der Höchstanteil, den ein Hersteller für sein Mischfutter nennt.

/** @typedef {import('./rationnutrients.js').NutritionPart} NutritionPart */
/** @typedef {'cu'|'zn'|'mn'|'se'} TraceKey */

/**
 * Gesetzlicher Höchstgehalt in mg je kg Alleinfutter mit 88 % TS, Gehalt des Futters und Zusätze zusammen, für wiederkäuende Rinder:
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
  // Tabellenwerte sind Mittel und schwanken je nach Herkunft stark (Selen in Raps etwa um das Fünffache); sicher sind nur Zusätze und eigene Laborwerte
  const sure = (additive ?? 0) + (own?.source === 'lab' && own.values[key] !== undefined ? own.values[key] : 0);
  return { mg: (native ?? 0) + (additive ?? 0), sure, known: native !== undefined && additive !== undefined };
}

/**
 * Ration gegen die harten Grenzen prüfen. Überschritten (`over`) ist ein Höchstgehalt nur, wenn Zusätze und Laborwerte allein schon darüber liegen. Kommt er erst mit
 * Tabellenwerten zustande, ist er möglich (`maybe`). Fehlen Angaben, ist der Gehalt eine Untergrenze. Unter der Empfehlung (`low`) nur, wenn alle Angaben da sind.
 * @param {NutritionPart[]} parts Futter je Tier und Tag, mit Zufütterung und Weide @param {Readonly<Record<TraceKey, number>>} [need] Empfehlung, mg je kg TM
 * @returns {{trace:{key:TraceKey, mgPerKg:number, surePerKg:number, min:number, max:number, low:boolean, over:boolean, maybe:boolean, missing:string[]}[], shares:{name:string, percent:number, max:number, over:boolean}[]}}
 */
export function rationLimits(parts, need = TRACE_NEED) {
  const list = parts.filter((p) => p.dmKg > 0);
  const dmKg = list.reduce((s, p) => s + p.dmKg, 0);
  if (!(dmKg > 0)) return { trace: [], shares: [] };
  const trace = TRACE_KEYS.map((key) => {
    let mg = 0;
    let sure = 0;
    /** @type {string[]} */
    const missing = [];
    for (const p of list) { const x = traceOf(p, key); mg += x.mg * p.dmKg; sure += x.sure * p.dmKg; if (!x.known) missing.push(p.name); }
    const mgPerKg = (mg / dmKg) * REFERENCE_DM;
    const surePerKg = (sure / dmKg) * REFERENCE_DM;
    const max = LEGAL_TRACE_MAX[key];
    const over = surePerKg > max + 1e-9;
    return { key, mgPerKg, surePerKg, min: need[key] * REFERENCE_DM, max, low: !missing.length && mgPerKg < need[key] * REFERENCE_DM * 0.98, over, maybe: !over && mgPerKg > max + 1e-9, missing };
  }).filter((x) => x.mgPerKg > 0);
  const shares = list.flatMap((p) => {
    const max = p.nutrients?.own?.analysis.maxPercent;
    if (max === undefined) return [];
    const percent = (p.dmKg / dmKg) * 100;
    return [{ name: p.name, percent, max, over: percent > max + 1e-9 }];
  });
  return { trace, shares };
}
