// Kennzahlen neben dem Rations-Formular am PC: was die Ration je Tier bringt und kostet, im Vergleich zur bisherigen. Nur Darstellung.

import { esc } from './home.js';
import { formatEuro, formatPercent } from './format.js';

/** @typedef {NonNullable<ReturnType<typeof import('../core/rationoverview.js').rationOverview>>} Overview */

const n = (/** @type {number} */ x, /** @type {number} */ d) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }).format(x);
const kg = (/** @type {number} */ x) => n(x, x < 0.1 && x > 0 ? 3 : 2);
/** Unterschied zum bisherigen Wert, leer ohne Unterschied @param {number} now @param {number|undefined} before @param {number} d @param {string} unit */
const change = (now, before, d, unit) => {
  if (before === undefined) return '';
  const diff = now - before;
  return `<span class="muted small">${Math.abs(diff) < 0.5 * 10 ** -d ? 'wie bisher' : `${diff > 0 ? '+' : '−'}${n(Math.abs(diff), d)}${unit} zu bisher`}</span>`;
};

/** Gleiche Futtermittel mit gleichen Mengen: Dann wäre die Spalte „bisher“ nur eine Wiederholung @param {Overview} a @param {Overview} b */
const same = (a, b) => [[a.rows, b.rows], [a.supplements, b.supplements]].every(([x, y]) => x.length === y.length && x.every((r, i) => r.key === y[i].key && Math.abs(r.dmKg - y[i].dmKg) < 1e-6));

/**
 * @param {Overview|null} o @param {Overview|null} saved bisherige Ration, null = keine
 * @param {import('../core/masterdata.js').MasterData} master @param {string} [beforeName]
 * @param {{name:string, fmKg:number, plannedFmKg:number}[]} [measured] Zufütterung mit der zuletzt gefressenen statt der geplanten Menge
 */
export function renderRationOverview(o, saved, master, beforeName, measured = []) {
  if (!o) return '<p class="muted">Sobald ein Futtermittel mit Menge eingetragen ist, stehen hier die Werte je Tier und Tag.</p>';
  const before = saved && !same(o, saved) ? saved : null;
  const name = (/** @type {any} */ x) => (x.feedId ? master.feed[x.feedId]?.name : `${master.feedCategory[x.categoryId]?.name ?? 'Kategorie'} (frei)`) ?? '?';
  /** TM je Futtermittel in der bisherigen Ration @type {Map<string, number>} */
  const old = new Map();
  for (const x of before?.rows ?? []) old.set(x.key, (old.get(x.key) ?? 0) + x.dmKg);
  /** @type {Map<string, number>} */
  const oldExtra = new Map();
  for (const x of before?.supplements ?? []) oldExtra.set(x.key, (oldExtra.get(x.key) ?? 0) + x.dmKg);
  const total = o.dmKg + o.supplementDmKg;
  const eur = o.eur + o.supplementEur;
  // Ein Vergleich in € nur, wenn auf beiden Seiten alle Preise da sind
  const comparable = !!before && !before.unpriced && !o.unpriced;
  const tile = (/** @type {string} */ label, /** @type {string} */ value, /** @type {string} */ note) => `<div class="tile"><span class="label">${label}</span><strong>${value}</strong>${note}</div>`;
  const cells = (/** @type {any} */ x, /** @type {string} */ was) => `<td class="num">${kg(x.dmKg)}</td>${before ? `<td class="num muted">${was}</td>` : ''}<td class="num">${kg(x.fmKg)}</td><td class="num">${x.dmShare > 0 ? formatPercent(x.dmShare) : ''}</td><td class="num">${x.eur === null ? '–' : formatEuro(x.eur)}</td>`;
  const seen = new Set();
  const rows = o.rows.map((x) => {
    const was = seen.has(x.key) ? '' : old.has(x.key) ? kg(/** @type {number} */ (old.get(x.key))) : '–';
    seen.add(x.key);
    return `<tr><td>${esc(name(x))}</td>${cells(x, was)}</tr>`;
  });
  const gone = (before?.rows ?? []).filter((x, i, all) => !seen.has(x.key) && all.findIndex((y) => y.key === x.key) === i)
    .map((x) => `<tr class="muted"><td>${esc(name(x))}<br><span class="small">nicht mehr dabei</span></td><td class="num">0</td><td class="num">${kg(/** @type {number} */ (old.get(x.key)))}</td><td class="num"></td><td class="num"></td><td class="num"></td></tr>`);
  const cols = before ? 6 : 5;
  const supplements = o.supplements.length ? `<tr class="gap"><td colspan="${cols}" class="muted small">Zufütterung</td></tr>${o.supplements.map((x) => `<tr><td>${esc(name(x))}</td>${cells(x, oldExtra.has(x.key) ? kg(/** @type {number} */ (oldExtra.get(x.key))) : '–')}</tr>`).join('')}` : '';
  return `<div class="tiles">
      ${tile(o.supplementDmKg > 0 ? 'TM je Tier mit Zufütterung' : 'TM je Tier und Tag', `${n(total, 1)} kg`, change(total, before ? before.dmKg + before.supplementDmKg : undefined, 1, ' kg'))}
      ${tile('Futterkosten je Tier', eur > 0 ? formatEuro(eur) : '–', comparable ? change(eur, before ? before.eur + before.supplementEur : undefined, 2, ' €') : '')}
      ${tile('TS der Mischung', o.dmFraction === null ? '–' : formatPercent(o.dmFraction), '')}
    </div>
    <table class="summary ration-table">
      <thead><tr><th>Je Tier und Tag</th><th class="num">kg TM</th>${before ? '<th class="num">bisher</th>' : ''}<th class="num">kg FM</th><th class="num">Anteil</th><th class="num">Kosten</th></tr></thead>
      <tbody>${rows.join('')}${gone.join('')}
        <tr class="total"><td>Mischung</td><td class="num">${kg(o.dmKg)}</td>${before ? `<td class="num">${kg(before.dmKg)}</td>` : ''}<td class="num">${kg(o.fmKg)}</td><td></td><td class="num">${o.eur > 0 ? formatEuro(o.eur) : '–'}</td></tr>
        ${supplements}</tbody></table>
    ${o.open ? `<p class="muted small">${o.open === 1 ? 'Eine Position ist' : `${o.open} Positionen sind`} noch unvollständig und nicht mitgerechnet.</p>` : ''}
    ${o.unpriced ? `<p class="message small">Für ${o.unpriced === 1 ? 'ein Futtermittel' : `${o.unpriced} Futtermittel`} fehlt der Preis, die Kosten sind deshalb zu niedrig.</p>` : ''}
    ${o.pasture && !o.pasture.failed ? '<p class="muted small">Mischung schon um die Weide gekürzt.</p>' : ''}
    ${measured.filter((m) => Math.abs(m.fmKg - m.plannedFmKg) >= 0.05).map((m) => `<p class="muted small">${esc(m.name)}: zuletzt gefressen ${n(m.fmKg, 1)}\u00a0kg FM, in der Ration stehen ${n(m.plannedFmKg, 1)}\u00a0kg.</p>`).join('')}
    ${before && beforeName ? `<p class="muted small">Bisher: gespeicherte Ration „${esc(beforeName)}“.</p>` : ''}
    <p class="muted small help-text">Für die Hauptgruppe, ohne Restfutter-Zuschlag. Preis: von der Charge, die als Nächstes gefüttert wird, sonst von der letzten mit Preis. Weide zählt nicht mit.</p>`;
}
