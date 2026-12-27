// Ration als PDF, zum Beispiel für die Fütterungsberatung. Nur Darstellung: Alle Werte kommen fertig gerechnet herein.

import { perMilkedCow } from '../core/index.js';
import { formatDate, formatEuro, formatPercent } from './format.js';
import { herdNote } from './intake-milk-view.js';
import { createPdf } from './pdf-write.js';
import { nutrientRows, TRACE_NAMES } from './ration-nutrition.js';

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
 * @property {{eur:number|null, iofcEur:number|null, milkCt:number|null, provisional:boolean}} [costs] nur, wenn sie mit ins PDF sollen
 */

/** @param {RationPdfData} d @returns {Uint8Array} */
export function rationPdf(d) {
  const { overview: o, nutrition: r, info, costs } = d;
  const doc = createPdf({ title: `Ration ${d.rationName}`, footer: `Erstellt am ${formatDate(d.createdOn)} mit OpenMixedRation ${d.appVersion}` });
  doc.text(d.rationName, { size: 18, bold: true, gap: 2 });
  doc.text(`${d.groupName} · ${d.animalCount} Tiere · gültig ab ${formatDate(d.validFrom)} (${d.statusText})`, { grey: true });
  if (d.demo) doc.text('Demo-Daten, kein echter Betrieb', { bold: true, warn: true });
  if (d.changed) doc.text('Entwurf mit Änderungen, die noch nicht gespeichert sind', { bold: true, warn: true });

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
  const { trace = [], shares = [] } = info.limits ?? {};
  if (trace.length) {
    doc.heading('Spurenelemente je kg Futter (88 % TS)');
    doc.table([{ width: 28 }, { width: 18, right: true }, { width: 18, right: true }, { width: 18, right: true }, { width: 24, right: true }], ['', 'Ration', info.lactating ? 'empfohlen ab' : '', 'erlaubt bis', 'Bewertung'], trace.map((t) => {
      const mg = (/** @type {number} */ x) => `${n(x, t.key === 'se' ? 2 : 0)} mg`;
      return { cells: [TRACE_NAMES[t.key], `${t.missing.length ? 'ab ' : ''}${mg(t.mgPerKg)}`, info.lactating ? mg(t.min) : '', mg(t.max), t.over ? { text: 'zu hoch', warn: true } : t.maybe ? { text: 'möglicherweise zu hoch', bold: true } : t.low && info.lactating ? { text: 'zu niedrig', warn: true } : ''] };
    }));
    const gaps = [...new Set(trace.flatMap((t) => t.missing))];
    if (gaps.length) doc.text(`„ab“ heißt: Es kann mehr sein, es fehlen Angaben für ${gaps.join(', ')}.`, { size: 9, gap: 1 });
  }
  for (const s of shares.filter((x) => x.over)) doc.text(`${s.name}: ${n(s.percent, 1)} % der Ration, laut Hersteller höchstens ${plain(s.max)} %.`, { warn: true, bold: true, size: 9 });

  // ---------- Grundlage ----------
  doc.heading('So wurde gerechnet');
  const { cow } = info;
  if (info.lactating || info.bodyMassKnown) doc.text(`${info.lactating ? `${plain(cow.bodyMassKg)} kg je Kuh, Milch mit ${plain(cow.fatPercent)} % Fett und ${plain(cow.proteinPercent)} % Eiweiß` : `${plain(cow.bodyMassKg)} kg je Tier`}${info.lactating && cow.assumed ? ' (mit Annahmen, weil Angaben fehlen)' : ''}.`, { size: 9, gap: 2 });
  doc.text(`Nährstoffe nach GfE 2023 beim Futteraufnahmeniveau der Ration.${info.lactating ? ' Die Milch ist eine Schätzung mit gleichbleibendem Gewicht, ohne Trächtigkeit und Wachstum. Es zählt der kleinere Wert aus Energie und Eiweiß.' : ''}`, { size: 9 });
  return doc.bytes();
}
