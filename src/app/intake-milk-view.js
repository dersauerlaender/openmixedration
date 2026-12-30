// Auswertung, Karte „Milch aus dem Futter“: was das gefressene Futter an Milch hergibt, daneben die gemolkene Milch. Nur Darstellung.

import { dateLocale, tr } from './i18n.js';
import { MAX_UNKNOWN_SHARE } from '../core/index.js';
import { formatDate } from './format.js';
import { esc } from './home.js';

/** @typedef {import('../core/intakemilk.js').IntakeMilk} IntakeMilk */

const N1 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const N2 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
const kg = (/** @type {number|undefined} */ x) => (x === undefined ? '–' : `${N1.format(x)} kg`);
const shortDay = (/** @type {string} */ d) => new Intl.DateTimeFormat(dateLocale(), { day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));

/**
 * @param {{groupId:string, name:string, result:IntakeMilk}[]} list laktierende Gruppen
 * @param {{wide?:boolean}} [ui]
 */
export function renderIntakeMilk(list, { wide } = {}) {
  // Wer keine Nährstoffe pflegt, sieht die Karte nicht
  const shown = list.filter(({ result: r }) => r.nutrition && r.nutrition.unknown.reduce((s, u) => s + u.dmKg, 0) < r.nutrition.dmKg - 1e-6);
  if (!shown.length) return '';
  return `<section class="card">
      <h2>${tr('Milch aus dem Futter')}</h2>
      ${shown.map((g) => `${shown.length > 1 ? `<h3>${esc(g.name)}</h3>` : ''}${groupHtml(g, !!wide)}`).join('')}
      <p class="muted small help-text">${tr('Geschätzt nach GfE 2023 aus dem, was wirklich geladen und gefressen wurde: mit Zufütterung, ohne erfasste Futterreste. Es zählen vergangene Tage, an denen durchgehend gefüttert war und danach wieder gefüttert wurde. Liegt die gemolkene Milch dauerhaft höher, ist das Futter besser als eingetragen oder die Kühe nehmen ab. Liegt sie dauerhaft niedriger, ist es schlechter als eingetragen, Futterreste sind nicht erfasst oder die Kühe nehmen zu. Trächtigkeit und Wachstum sind nicht eingerechnet. ECM ist die Milch umgerechnet auf 4 % Fett und 3,4 % Eiweiß.')}</p>
    </section>`;
}

/** Hinweis, wenn in der Gruppe auch Tiere ohne Milch laufen @param {import('../core/rationnutrients.js').Herd|undefined} herd */
export function herdNote(herd) {
  if (!herd || Math.abs(herd.animals / herd.cows - 1) < 0.005) return '';
  const n = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }).format(x);
  return herd.animals > herd.cows ? tr('{count} Tiere fressen in der Gruppe, {cows} davon werden gemolken. Die geschätzte Milch ist auf die gemolkenen Kühe umgerechnet.', { count: n(herd.animals), cows: n(herd.cows) }) : tr('Laut Roboter werden {count} Kühe gemolken, in der Gruppe stehen {animals}. Die geschätzte Milch ist auf die gemolkenen Kühe umgerechnet.', { count: n(herd.cows), animals: n(herd.animals) });
}

const intakeValues = () => /** @type {Record<string, string>} */ ({ me: tr('Energie'), sidP: tr('Eiweiß'), rmd: 'RMD' });
const intakeInputs = () => /** @type {Record<string, string>} */ ({ omd: tr('Verdaulichkeit (OMD)'), ash: tr('Rohasche'), cp: tr('Rohprotein'), fat: tr('Rohfett'), starch: tr('Stärke'), sugar: tr('Zucker'), ge: tr('Bruttoenergie'), degradation: tr('Abbauwerte des Proteins'), siDUdp: tr('Verdaulichkeit des UDP') });
const listed = (/** @type {string[]} */ x) => (x.length > 1 ? tr('{list} und {last}', { list: x.slice(0, -1).join(', '), last: x[x.length - 1] }) : x.join(''));

/**
 * Hinweis auf Futter, bei dem die hohe Futteraufnahme nicht eingerechnet ist, für Anzeige und PDF; Namen unmaskiert.
 * @param {Pick<NonNullable<IntakeMilk['nutrition']>, 'uncorrected'|'dmKg'>} r
 * @returns {{title:string, lines:string[], note:string, major:boolean}|null} major: mehr als eine Kleinmenge
 */
export function uncorrectedNote({ uncorrected, dmKg }) {
  if (!uncorrected.length) return null;
  const table = uncorrected.some((u) => u.missing.includes('degradation') || u.missing.includes('siDUdp'));
  return {
    title: tr('Höhe der Futteraufnahme nicht eingerechnet'),
    lines: uncorrected.map((u) => tr('{name} ({kg}\u00a0TM): {values}; fehlende Angaben: {list}', { name: u.name, kg: kg(u.dmKg), values: listed(u.values.map((k) => intakeValues()[k])), list: u.missing.map((k) => intakeInputs()[k]).join(', ') })),
    note: `${uncorrected.some((u) => u.values.includes('me')) ? `${tr('Die Energie ist dort meist etwas zu hoch.')} ` : ''}${tr('Die Werte der Ration sind deshalb ungenauer.')}${table ? ` ${tr('Abbauwerte und Verdaulichkeit des UDP kommen aus einem zugeordneten Eintrag der Futterwerttabelle.')}` : ''}`,
    major: uncorrected.reduce((s, u) => s + u.dmKg, 0) > dmKg * MAX_UNKNOWN_SHARE,
  };
}

/** @param {Parameters<typeof uncorrectedNote>[0]} r */
export function uncorrectedHtml(r) {
  const x = uncorrectedNote(r);
  return x ? `<p class="${x.major ? 'message small' : 'muted small'}"><strong>${x.title}</strong><br>${x.lines.map(esc).join('<br>')}<br>${x.note}</p>` : '';
}

/** @param {{groupId:string, result:IntakeMilk}} g @param {boolean} wide */
function groupHtml({ groupId, result: r }, wide) {
  const { cow } = r;
  const n = /** @type {NonNullable<IntakeMilk['nutrition']>} */ (r.nutrition);
  const m = n.milk;
  const tile = (/** @type {string} */ label, /** @type {string} */ value, /** @type {string} */ note = '') => `<div class="tile"><span class="label">${label}</span><strong>${value}</strong>${note ? `<span class="muted small">${note}</span>` : ''}</div>`;
  const milkName = r.delivered ? tr('Abgeliefert') : tr('Gemolken');
  const missing = n.unknown.map((u) => tr('{name} ({kg}\u00a0TM)', { name: esc(u.name), kg: kg(u.dmKg) })).join(', ');
  if (!m) return `<div class="tiles">${tile(tr('Gefressen'), kg(n.dmKg), tr('TM je Tier und Tag'))}${tile(milkName, kg(r.milked), tr('je Kuh und Tag'))}</div>
      <p class="message small">${tr('Keine Schätzung: Für {list} fehlen Nährstoffe. Geschätzt wird, wenn höchstens {percent} % der TM ohne Werte sind.', { list: missing, percent: Math.round(MAX_UNKNOWN_SHARE * 100) })}</p>
      <button class="secondary" data-action="open-view" data-view="nutrients">${tr('Nährstoffe eintragen')}</button>`;
  const diff = r.milked === undefined ? undefined : r.milked - m.kg;
  const notes = [
    missing ? tr('Ohne Werte: {value}.', { value: missing }) : '',
    herdNote(r.herd),
    r.countedDays < r.periodDays ? tr('Gerechnet mit {count} von {total} Tagen.', { count: r.countedDays, total: r.periodDays }) : '',
    r.milked === undefined ? tr('Für diese Tage ist keine Milch eingetragen.') : '',
    r.delivered && r.milked !== undefined ? tr('Abgelieferte Milch ohne separierte, geteilt durch alle Tiere der Gruppe.') : '',
    r.supplementEstimated ? tr('Zufütterung zum Teil nach der Ration geschätzt, nicht gemessen.') : '',
  ].filter(Boolean);
  return `
      <div class="tiles nutrition-tiles">
        ${tile(tr('Geschätzt'), kg(m.kg), `${cow.assumed && !cow.recorded ? '' : `${tr('{value}\u00a0kg ECM', { value: N1.format(m.ecmKg) })} · `}${m.limitedBy === 'energy' ? tr('knapp: Energie') : tr('knapp: Eiweiß')}`)}
        ${tile(milkName, kg(r.milked), r.milkedEcm === undefined ? tr('je Kuh und Tag') : tr('{value}\u00a0kg ECM je Kuh', { value: N1.format(r.milkedEcm) }))}
        ${tile(tr('Gefressen'), kg(n.dmKg), tr('TM je Tier und Tag'))}
        ${tile(tr('Energie · Eiweiß'), `${N1.format(m.fromEnergy)} · ${N1.format(m.fromProtein)}`, tr('reicht für kg Milch'))}
      </div>
      ${diff === undefined ? '' : `<p class="small">${Math.abs(diff) < 0.05 ? tr('{name} wurde so viel wie geschätzt.', { name: milkName }) : tr('{name} wurden {diff} als geschätzt ({percent}\u00a0%).', { name: milkName, diff: `<strong>${diff > 0 ? tr('{kg} mehr', { kg: kg(Math.abs(diff)) }) : tr('{kg} weniger', { kg: kg(Math.abs(diff)) })}</strong>`, percent: Math.round((Math.abs(diff) / m.kg) * 100) })}</p>`}
      ${uncorrectedHtml(n)}
      ${chart(r, milkName, wide)}
      ${notes.map((t) => `<p class="muted small">${t}</p>`).join('')}
      <p class="small">${tr('Gerechnet für {value} kg je Kuh, Milch mit {percent}\u00a0% Fett und {percent2}\u00a0% Eiweiß', { value: new Intl.NumberFormat('de-DE').format(cow.bodyMassKg), percent: N2.format(cow.fatPercent), percent2: N2.format(cow.proteinPercent) })}${cow.recorded ? ` (${tr('aus den Milch-Einträgen')})` : ''}${cow.assumed ? ` <strong>${tr('(mit Annahmen)')}</strong>` : ''}. <button class="link" data-action="edit-group" data-id="${esc(groupId)}">${tr('Gruppe ändern')}</button> · <button class="link" data-action="open-milk">${tr('Fett und Eiweiß eintragen')}</button></p>`;
}

/** Zwei Linien je Tag, Lücken ohne Wert, dazu die Tage als Tabelle @param {IntakeMilk} r @param {string} milkName @param {boolean} wide */
function chart(r, milkName, wide) {
  const ys = r.days.flatMap((d) => [d.kg, d.milked]).filter((x) => x !== undefined);
  if (r.days.filter((d) => d.kg !== undefined).length < 2) return '';
  const min = Math.min(...ys), max = Math.max(...ys);
  const pad = Math.max((max - min) * 0.15, 0.5);
  const lo = min - pad, hi = max + pad;
  const W = wide ? 560 : 300, H = wide ? 170 : 100, last = Math.max(1, r.days.length - 1);
  const x = (/** @type {number} */ i) => ((i / last) * W).toFixed(1);
  const y = (/** @type {number} */ v) => (H - ((v - lo) / (hi - lo)) * H).toFixed(1);
  const line = (/** @type {'kg'|'milked'} */ key, /** @type {string} */ color) => {
    /** @type {string[][]} */
    const runs = [[]];
    r.days.forEach((d, i) => { const v = d[key]; if (v === undefined) runs.push([]); else runs[runs.length - 1].push(`${x(i)},${y(v)}`); });
    return runs.map((p) => (p.length > 1 ? `<polyline points="${p.join(' ')}" class="spark-line" style="stroke:var(${color})"/>` : p.length ? `<circle cx="${p[0].split(',')[0]}" cy="${p[0].split(',')[1]}" r="3" style="fill:var(${color})"/>` : '')).join('');
  };
  const key = (/** @type {string} */ color, /** @type {string} */ text) => `<span><i class="milk-key" style="background:var(${color})"></i>${text}</span>`;
  return `<p class="row-sub">${tr('kg Milch je Kuh und Tag')}</p>
      <svg class="spark iofc-chart" viewBox="-36 -8 ${W + 42} ${H + 16}" role="img" aria-label="${tr('Verlauf: geschätzte Milch und {name} je Kuh und Tag', { name: milkName })}">
        ${[max, (min + max) / 2, min].map((t) => `<line x1="0" x2="${W}" y1="${y(t)}" y2="${y(t)}" class="spark-grid"/><text x="-5" y="${y(t)}" class="spark-tick">${N1.format(t)}</text>`).join('')}
        ${line('kg', '--series-1')}${line('milked', '--series-2')}
      </svg>
      <div class="spark-legend small"><span class="muted">${shortDay(r.days[0].date)}</span><span class="milk-keys">${key('--series-1', tr('geschätzt'))}${ys.length && r.days.some((d) => d.milked !== undefined) ? key('--series-2', milkName.toLowerCase()) : ''}</span><span class="muted">${shortDay(r.days[r.days.length - 1].date)}</span></div>
      <details class="small"><summary>${tr('Als Tabelle')}</summary>
        <table class="summary"><thead><tr><th>${tr('Tag')}</th><th class="num">${tr('Gefressen TM')}</th><th class="num">${tr('Geschätzt')}</th><th class="num">${milkName}</th></tr></thead>
        <tbody>${r.days.filter((d) => d.kg !== undefined || d.dmKg !== undefined || d.milked !== undefined).map((d) => `<tr><td>${formatDate(d.date)}</td><td class="num">${kg(d.dmKg)}</td><td class="num">${kg(d.kg)}</td><td class="num">${kg(d.milked)}</td></tr>`).join('')}</tbody></table>
      </details>`;
}
