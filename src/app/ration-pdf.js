// Ration als PDF, zum Beispiel für die Fütterungsberatung. Nur Darstellung: Alle Werte kommen fertig gerechnet herein.

import { PDF_DISCLAIMER } from './disclaimer.js';
import { healthIndex, perMilkedCow, POINTS_AT_LIMIT } from '../core/index.js';
import { formatDate, formatEuro, formatPercent } from './format.js';
import { AREA_NAMES, areaJudgement, areaReason, HEALTH_NOTE, shownPoints, untestedNote } from './health-view.js';
import { herdNote, uncorrectedNote } from './intake-milk-view.js';
import { analysisTitle, entryTitle, FEED_VALUE_ROWS } from './nutrient-view.js';
import { createPdf } from './pdf-write.js';
import { equalShareNote, LAB_ADVICE, nutrientRows, TRACE_NAMES } from './ration-nutrition.js';

const n = (/** @type {number} */ x, /** @type {number} */ d) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }).format(x);
const plain = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(x);
const kg = (/** @type {number} */ x) => n(x, x < 0.1 && x > 0 ? 3 : 2);
const meanOf = (/** @type {number} */ days) => (days === 1 ? '1 Tag' : `Mittel aus ${days} Tagen`);
const KIND = { low: 'zu niedrig', high: 'zu hoch' };

/**
 * @typedef {Object} RationPdfData
 * @property {string} rationName @property {string} groupName @property {number} animalCount @property {string} validFrom @property {string} statusText z. B. „gilt heute“
 * @property {boolean} changed Entwurf weicht von der gespeicherten Ration ab
 * @property {boolean} demo @property {string} createdOn @property {string} appVersion
 * @property {number} refusalAllowance 0–1
 * @property {NonNullable<ReturnType<typeof import('../core/rationoverview.js').rationOverview>>} overview mit den gemessenen Mengen der Zufütterung
 * @property {(row:{feedId?:string, categoryId?:string}) => string} nameOf
 * @property {number} pastureDmKg
 * @property {import('./ration-nutrition.js').Nutrition|null} nutrition
 * @property {Parameters<typeof import('./ration-nutrition.js').renderRationNutrition>[1]} info
 * @property {import('../core/rationnutrients.js').NutritionPart[]} feedParts Futtermittel mit ihren Nährstoffen
 * @property {{eur:number|null, iofcEur:number|null, milkCt:number|null, provisional:boolean}} [costs] nur, wenn sie mit ins PDF sollen
 */

/** Herkunft eines Werts, wenn er nicht direkt aus der genannten Quelle stammt */
const MARK = { table: '¹', mix: '²', calculated: '³' };
const MARK_TEXT = { table: '¹ aus der Futterwerttabelle ergänzt', mix: '² aus der Zusammensetzung gerechnet', calculated: '³ aus den Angaben der Quelle gerechnet (GfE 2023)' };
/** So viele Futtermittel passen lesbar nebeneinander */
const FEEDS_PER_TABLE = 5;

/** @param {NonNullable<import('../core/rationnutrients.js').NutritionPart['nutrients']>} e */
const markOf = (e, /** @type {keyof import('../core/feedtable.js').FeedValues} */ key) => { const from = e.own ? e.origin[key] : undefined; return from && from !== 'own' ? from : undefined; };

/** Quelle der Werte eines Futtermittels in Worten @param {import('../core/rationnutrients.js').NutritionPart['nutrients']} e */
export function sourceText(e) {
  if (!e) return 'keine Werte hinterlegt';
  const table = e.table ? `${e.table.table}, Eintrag „${entryTitle(e.table)}“` : '';
  if (!e.own) return table;
  const a = e.own.analysis;
  const used = new Set(FEED_VALUE_ROWS.map(([, key]) => markOf(e, key)));
  const parts = [`${analysisTitle(a)}${a.batchId ? ' für die Charge, die als Nächstes gefüttert wird' : ''}`];
  if (used.has('mix') && a.components?.length) parts.push(`Zusammensetzung laut Lieferschein: ${a.components.map((c) => `${plain(c.percent)} % ${c.name}${c.entry ? '' : ' (ohne Werte)'}`).join(', ')}; Werte der Bestandteile aus der Futterwerttabelle`);
  if (used.has('table') && table) parts.push(`Ergänzt aus ${table}`);
  const added = /** @type {(keyof typeof TRACE_NAMES)[]} */ (Object.keys(TRACE_NAMES)).filter((k) => a.additives?.[k] !== undefined).map((k) => `${TRACE_NAMES[k]} ${n(Number(a.additives?.[k]), k === 'se' ? 2 : 0)} mg`);
  if (added.length) parts.push(`Dazu Zusätze laut Lieferschein je kg TM (nicht in der Tabelle): ${added.join(', ')}`);
  return parts.join('. ');
}

/** Inhaltsstoffe je Futtermittel mit Quelle, auf eigenen Blättern @param {ReturnType<typeof createPdf>} doc @param {import('../core/rationnutrients.js').NutritionPart[]} list */
function feedPages(doc, list) {
  if (!list.length) return;
  doc.pageBreak();
  doc.heading('Inhaltsstoffe der Futtermittel je kg TM');
  const known = list.filter((p) => p.nutrients);
  const marks = new Set();
  for (let i = 0; i < known.length; i += FEEDS_PER_TABLE) {
    const some = known.slice(i, i + FEEDS_PER_TABLE);
    const rows = FEED_VALUE_ROWS.filter(([, key]) => some.some((p) => p.nutrients?.values[key] !== undefined));
    doc.table([{ width: 28 }, ...some.map(() => ({ width: 72 / Math.max(3, some.length), right: true }))], ['', ...some.map((p) => p.name)], rows.map(([label, key, unit, digits]) => ({ cells: [`${label}, ${unit.replace(' ', '\u00a0')}`, ...some.map((p) => {
      const e = /** @type {NonNullable<typeof p.nutrients>} */ (p.nutrients);
      const x = e.values[key];
      if (x === undefined) return '–';
      const mark = markOf(e, key);
      if (mark) marks.add(mark);
      return `${n(x, digits)}${mark ? MARK[mark] : ''}`;
    })] })), true);
  }
  if (known.length) doc.text(`${marks.size ? `Ohne Zeichen: direkt aus der genannten Quelle. ${/** @type {(keyof typeof MARK)[]} */ (Object.keys(MARK)).filter((k) => marks.has(k)).map((k) => MARK_TEXT[k]).join(', ')}. ` : ''}„–“ heißt: kein Wert bekannt. Energie, sidP und RMD gelten hier für das einzelne Futter bei niedriger Futteraufnahme (FAN 1), in der Ration bei der tatsächlichen.`, { size: 9, grey: true });
  doc.heading('Quellen der Inhaltsstoffe');
  for (const p of list) { doc.keep(p.nutrients?.own ? 60 : 30); doc.text(p.name, { size: 9.5, bold: true, gap: 0 }); doc.text(`${sourceText(p.nutrients)}.`, { size: 9, gap: 5 }); }
}

/** @param {RationPdfData} d @returns {Uint8Array} */
export function rationPdf(d) {
  const { overview: o, nutrition: r, info, costs } = d;
  const doc = createPdf({ title: `Ration ${d.rationName}`, footer: `Erstellt am ${formatDate(d.createdOn)} mit OpenMixedRation ${d.appVersion}` });
  doc.text(d.rationName, { size: 18, bold: true, gap: 2 });
  doc.text(`${d.groupName} · ${d.animalCount} Tiere · gültig ab ${formatDate(d.validFrom)} (${d.statusText})`, { grey: true });
  if (d.demo) doc.text('Demo-Daten, kein echter Betrieb', { bold: true, warn: true });
  if (d.changed) doc.text('Entwurf mit Änderungen, die noch nicht gespeichert sind', { bold: true, warn: true });

  doc.text(PDF_DISCLAIMER, { size: 9, bold: true });

  // ---------- Futter ----------
  const total = o.dmKg + o.supplementDmKg + d.pastureDmKg;
  doc.heading('Futter je Tier und Tag');
  const line = (/** @type {string} */ name, /** @type {number|null} */ fm, /** @type {number} */ dm, /** @type {number|null} */ eur, sub = '') => [{ text: name, sub }, fm === null ? '' : kg(fm), kg(dm), fm ? formatPercent(dm / fm) : '', total > 0 ? formatPercent(dm / total) : '', ...(costs ? [eur === null ? '–' : formatEuro(eur)] : [])];
  const rows = o.rows.map((x) => ({ cells: line(d.nameOf(x), x.fmKg, x.dmKg, x.eur) }));
  /** @type {{cells:any[], total?:boolean}[]} */
  const table = [...rows, { cells: line('Mischung', o.fmKg, o.dmKg, o.rows.some((x) => x.eur !== null) ? o.eur : null), total: true }, ...o.supplements.map((x) => ({ cells: line(d.nameOf(x), x.fmKg, x.dmKg, x.eur, 'Zufütterung, nicht in der Mischung') }))];
  if (d.pastureDmKg > 0) table.push({ cells: line('Weide', null, d.pastureDmKg, null) });
  if (table.length > rows.length + 1) table.push({ cells: line('Gesamt', null, total, o.rows.some((x) => x.eur !== null) ? o.eur + o.supplementEur : null), total: true });
  doc.table([{ width: 36 }, ...['FM', 'TM', 'TS', 'Anteil'].map(() => ({ width: 13, right: true })), ...(costs ? [{ width: 14, right: true }] : [])], ['Futtermittel', 'kg FM', 'kg TM', 'TS-Gehalt', 'Anteil an TM', ...(costs ? ['Kosten'] : [])], table);
  for (const m of (info.measured ?? []).filter((x) => Math.abs(x.fmKg - x.plannedFmKg) >= 0.05)) doc.text(`${m.name}: gerechnet mit ${n(m.fmKg, 1)} kg FM, so viel wurde zuletzt gefressen (${meanOf(m.days)}). Geplant sind ${n(m.plannedFmKg, 1)} kg.`, { size: 9, gap: 1 });
  doc.text(`Mengen ohne Restfutter-Zuschlag, gefüttert wird mit ${plain(d.refusalAllowance * 100)} % Zuschlag.`, { size: 9, grey: true, gap: 1 });
  if (o.open) doc.text(`${o.open === 1 ? 'Eine Position ist' : `${o.open} Positionen sind`} noch unvollständig und nicht mitgerechnet.`, { size: 9, warn: true, gap: 1 });

  if (costs && o.unpriced) doc.text(`Für ${o.unpriced === 1 ? 'ein Futtermittel' : `${o.unpriced} Futtermittel`} fehlt der Preis, die Kosten in der Tabelle sind deshalb zu niedrig.`, { size: 9, warn: true, gap: 1 });
  if (costs) {
    doc.heading('Kosten je Tier und Tag');
    if (costs.eur === null) doc.text('Nicht vollständig berechenbar, weil Preise fehlen.');
    else {
      doc.table([{ width: 70 }, { width: 30, right: true }], ['', 'je Tier und Tag'], [{ cells: ['Futterkosten', { text: formatEuro(costs.eur), bold: true }] },
        ...(info.lactating ? [{ cells: [{ text: 'IOFC, geschätzt', sub: 'Erlös der geschätzten Milch minus Futterkosten' }, { text: costs.iofcEur === null ? '–' : formatEuro(costs.iofcEur), bold: true }] }] : [])]);
      if (info.lactating && costs.milkCt !== null) doc.text(`Milchpreis: ${n(costs.milkCt, 2)} ct je kg${costs.provisional ? ' (vorläufig, letzter bekannter Preis)' : ''}.`, { size: 9, grey: true, gap: 1 });
    }
  }

  // ---------- Milch ----------
  const m = r?.milk && perMilkedCow(r.milk, info.recent?.herd);
  if (info.lactating) {
    doc.heading('Milch aus dem Futter');
    if (!m) doc.text('Nicht berechenbar, weil für zu viel Futter Nährstoffe fehlen.');
    else {
      const recent = info.recent;
      doc.table([{ width: 70 }, { width: 30, right: true }], ['', 'je Kuh und Tag'], [
        { cells: [{ text: 'Milch geschätzt', bold: true, sub: `knapp ist ${m.limitedBy === 'energy' ? 'die Energie' : 'das Eiweiß'}` }, { text: `${n(m.kg, 1)} kg`, bold: true, sub: info.cow.assumed && !info.cow.recorded ? '' : `${n(m.ecmKg, 1)} kg ECM` }] },
        { cells: ['Energie reicht für', `${n(m.fromEnergy, 1)} kg`] }, { cells: ['Eiweiß reicht für', `${n(m.fromProtein, 1)} kg`] },
        ...(recent ? [{ cells: [{ text: recent.delivered ? 'Zuletzt abgeliefert' : 'Zuletzt gemolken', sub: `${meanOf(recent.days)}${recent.delivered ? ', ohne separierte Milch' : ''}` }, `${n(recent.kg, 1)} kg`] }] : [])]);
    }
  }
  if (info.eaten) doc.text(`Zuletzt gefressen: ${n(info.eaten.dmKg, 1)} kg TM je Tier und Tag (${meanOf(info.eaten.days)}, ohne Futterreste). Geplant sind in dieser Ration ${n(info.planDmKg ?? total, 1)} kg.`, { size: 9, gap: 1 });
  if (m && herdNote(info.recent?.herd)) doc.text(herdNote(info.recent?.herd), { size: 9, gap: 1 });

  const partial = r && uncorrectedNote(r);
  if (partial) {
    doc.text(`${partial.title}:`, { size: 9, bold: true, warn: partial.major, gap: 1 });
    for (const x of partial.lines) doc.text(`${x}.`, { size: 9, gap: 1 });
    doc.text(partial.note, { size: 9, gap: 1 });
  }

  if (r && info.equalShares?.length) doc.text(equalShareNote(info.equalShares), { size: 9, gap: 1 });

  // ---------- Gesundheitsindex ----------
  const health = info.lactating && r ? healthIndex(r) : null;
  if (health && health.areas.some((x) => x.points !== null)) {
    doc.heading('Gesundheitsindex der Ration');
    doc.table([{ width: 34 }, { width: 14, right: true }, { width: 52 }], ['Bereich', 'Punkte', 'Entscheidender Wert'], [
      ...health.areas.map((x) => ({ cells: [AREA_NAMES[x.key], x.points === null ? '–' : { text: String(shownPoints(x.points)), warn: x.points < POINTS_AT_LIMIT }, areaJudgement(x) ? { text: areaReason(x), sub: areaJudgement(x) } : areaReason(x)] })),
      { cells: ['Gesundheitsindex', health.score === null ? '–' : String(shownPoints(health.score)), health.complete ? 'von 100' : 'von 100, unvollständig, weil Werte fehlen'], total: true }]);
    if (health.untested.length) doc.text(untestedNote(health), { size: 9, bold: true, gap: 1 });
    doc.text(`70 Punkte heißt: genau am Richtwert. ${HEALTH_NOTE}`, { size: 9, gap: 1 });
  }

  // ---------- Nährstoffe ----------
  doc.heading('Nährstoffe je kg TM');
  if (!r || Object.keys(r.perKg).length === 0) doc.text('Nicht berechenbar, weil für zu viel Futter Nährstoffe fehlen.');
  else {
    const judged = info.lactating || !!info.dryPhase;
    const list = nutrientRows(r, info).rows;
    doc.table([{ width: judged ? 46 : 70 }, { width: judged ? 16 : 30, right: true }, ...(judged ? [{ width: 22, right: true }, { width: 16, right: true }] : [])], ['Nährstoff', 'Ration', ...(judged ? ['Richtwert', 'Bewertung'] : [])],
      list.map((x) => ({ cells: [x.label, x.value, ...(judged ? [x.guide || (x.note ?? ''), x.kind ? { text: KIND[x.kind], warn: true } : ''] : [])] })));
  }
  if (r?.unknown.length) doc.text(`Ohne Werte für Energie oder Eiweiß: ${r.unknown.map((x) => `${x.name} (${kg(x.dmKg)} kg TM)`).join(', ')}.`, { size: 9, gap: 1 });
  const missing = r ? [...new Set(Object.values(r.missing).flat())] : [];
  if (missing.length) doc.text(`Ohne vollständige Mineralstoffwerte: ${missing.join(', ')}. Bei diesen Stoffen wird kein „zu niedrig“ gemeldet.`, { size: 9, gap: 1 });

  // ---------- Grenzen ----------
  const { trace = [], shares = [], amounts = [] } = info.limits ?? {};
  if (trace.length) {
    doc.heading('Spurenelemente je kg Futter (88 % TS)');
    doc.table([{ width: 28 }, { width: 18, right: true }, { width: 18, right: true }, { width: 18, right: true }, { width: 24, right: true }], ['', 'Ration', info.lactating ? 'empfohlen ab' : '', 'Höchstgehalt', 'Hinweis'], trace.map((t) => {
      const mg = (/** @type {number} */ x) => `${n(x, t.key === 'se' ? 2 : 0)} mg`;
      return { cells: [TRACE_NAMES[t.key], `${t.missing.length ? 'ab ' : ''}${mg(t.mgPerKg)}`, info.lactating ? mg(t.min) : '', mg(t.max), t.high ? (t.high === 'added' ? 'eher hoch' : 'von Natur aus hoch') : t.low && info.lactating ? 'eher niedrig' : ''] };
    }));
    const gaps = [...new Set(trace.flatMap((t) => t.missing))];
    if (gaps.length) doc.text(`„ab“ heißt: Es kann mehr sein, es fehlen Angaben für ${gaps.join(', ')}.`, { size: 9, gap: 1 });
  }
  for (const s of shares.filter((x) => x.over)) doc.text(`${s.name}: ${n(s.percent, 1)} % der Ration, laut Hersteller höchstens ${plain(s.max)} %.`, { warn: true, bold: true, size: 9 });
  for (const s of amounts.filter((x) => x.over)) doc.text(`${s.name}: ${n(s.fmKg, 2)} kg FM je Tier und Tag, laut Hersteller höchstens ${plain(s.max)} kg.`, { warn: true, bold: true, size: 9 });

  if (trace.length || (r && Object.keys(r.perKg).length)) doc.text(LAB_ADVICE, { size: 9, gap: 1 });

  // ---------- Grundlage ----------
  doc.heading('So wurde gerechnet');
  const { cow } = info;
  if (info.lactating || info.bodyMassKnown) doc.text(`${info.lactating ? `${plain(cow.bodyMassKg)} kg je Kuh, Milch mit ${plain(cow.fatPercent)} % Fett und ${plain(cow.proteinPercent)} % Eiweiß` : `${plain(cow.bodyMassKg)} kg je Tier`}${info.lactating && cow.assumed ? ' (mit Annahmen, weil Angaben fehlen)' : ''}.`, { size: 9, gap: 2 });
  doc.text(`Nährstoffe nach GfE 2023 beim Futteraufnahmeniveau der Ration.${info.lactating ? ' Die Milch ist eine Schätzung mit gleichbleibendem Gewicht, ohne Trächtigkeit und Wachstum. Es zählt der kleinere Wert aus Energie und Eiweiß.' : ''}`, { size: 9 });
  feedPages(doc, d.feedParts);
  return doc.bytes();
}
