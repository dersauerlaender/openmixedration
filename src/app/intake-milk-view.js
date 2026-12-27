// Auswertung, Karte „Milch aus dem Futter“: was das gefressene Futter an Milch hergibt, daneben die gemolkene Milch. Nur Darstellung.

import { MAX_UNKNOWN_SHARE } from '../core/index.js';
import { formatDate } from './format.js';
import { esc } from './home.js';

/** @typedef {import('../core/intakemilk.js').IntakeMilk} IntakeMilk */

const N1 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const N2 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
const kg = (/** @type {number|undefined} */ x) => (x === undefined ? '–' : `${N1.format(x)} kg`);
const shortDay = (/** @type {string} */ d) => new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));

/**
 * @param {{groupId:string, name:string, result:IntakeMilk}[]} list laktierende Gruppen
 * @param {{wide?:boolean}} [ui]
 */
export function renderIntakeMilk(list, { wide } = {}) {
  // Wer keine Nährstoffe pflegt, sieht die Karte nicht
  const shown = list.filter(({ result: r }) => r.nutrition && r.nutrition.unknown.reduce((s, u) => s + u.dmKg, 0) < r.nutrition.dmKg - 1e-6);
  if (!shown.length) return '';
  return `<section class="card">
      <h2>Milch aus dem Futter</h2>
      ${shown.map((g) => `${shown.length > 1 ? `<h3>${esc(g.name)}</h3>` : ''}${groupHtml(g, !!wide)}`).join('')}
      <p class="muted small help-text">Geschätzt nach GfE 2023 aus dem, was wirklich geladen und gefressen wurde: mit Zufütterung, ohne erfasste Futterreste. Es zählen vergangene Tage, an denen durchgehend gefüttert war und danach wieder gefüttert wurde. Liegt die gemolkene Milch dauerhaft höher, ist das Futter besser als eingetragen oder die Kühe nehmen ab. Liegt sie dauerhaft niedriger, ist es schlechter als eingetragen, Futterreste sind nicht erfasst oder die Kühe nehmen zu. Trächtigkeit und Wachstum sind nicht eingerechnet. ECM ist die Milch umgerechnet auf 4 % Fett und 3,4 % Eiweiß.</p>
    </section>`;
}

/** Hinweis, wenn in der Gruppe auch Tiere ohne Milch laufen @param {import('../core/rationnutrients.js').Herd|undefined} herd */
export function herdNote(herd) {
  if (!herd || Math.abs(herd.animals / herd.cows - 1) < 0.005) return '';
  const n = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }).format(x);
  return herd.animals > herd.cows ? `${n(herd.animals)} Tiere fressen in der Gruppe, ${n(herd.cows)} davon werden gemolken. Die geschätzte Milch ist auf die gemolkenen Kühe umgerechnet.` : `Laut Roboter werden ${n(herd.cows)} Kühe gemolken, in der Gruppe stehen ${n(herd.animals)}. Die geschätzte Milch ist auf die gemolkenen Kühe umgerechnet.`;
}

const INTAKE_VALUES = { me: 'Energie', sidP: 'Eiweiß', rmd: 'RMD' };
const INTAKE_INPUTS = { omd: 'Verdaulichkeit (OMD)', ash: 'Rohasche', cp: 'Rohprotein', fat: 'Rohfett', starch: 'Stärke', sugar: 'Zucker', ge: 'Bruttoenergie', degradation: 'Abbauwerte des Proteins', siDUdp: 'Verdaulichkeit des UDP' };
const listed = (/** @type {string[]} */ x) => (x.length > 1 ? `${x.slice(0, -1).join(', ')} und ${x[x.length - 1]}` : x.join(''));

/**
 * Hinweis auf Futter, bei dem die hohe Futteraufnahme nicht eingerechnet ist, für Anzeige und PDF; Namen unmaskiert.
 * @param {Pick<NonNullable<IntakeMilk['nutrition']>, 'uncorrected'|'dmKg'>} r
 * @returns {{title:string, lines:string[], note:string, major:boolean}|null} major: mehr als eine Kleinmenge
 */
export function uncorrectedNote({ uncorrected, dmKg }) {
  if (!uncorrected.length) return null;
  const table = uncorrected.some((u) => u.missing.includes('degradation') || u.missing.includes('siDUdp'));
  return {
    title: 'Höhe der Futteraufnahme nicht eingerechnet',
    lines: uncorrected.map((u) => `${u.name} (${kg(u.dmKg)}\u00a0TM): ${listed(u.values.map((k) => INTAKE_VALUES[k]))}; fehlende Angaben: ${u.missing.map((k) => INTAKE_INPUTS[k]).join(', ')}`),
    note: `${uncorrected.some((u) => u.values.includes('me')) ? 'Die Energie ist dort meist etwas zu hoch. ' : ''}Die Werte der Ration sind deshalb ungenauer.${table ? ' Abbauwerte und Verdaulichkeit des UDP kommen aus einem zugeordneten Eintrag der Futterwerttabelle.' : ''}`,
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
  const milkName = r.delivered ? 'Abgeliefert' : 'Gemolken';
  const missing = n.unknown.map((u) => `${esc(u.name)} (${kg(u.dmKg)}\u00a0TM)`).join(', ');
  if (!m) return `<div class="tiles">${tile('Gefressen', kg(n.dmKg), 'TM je Tier und Tag')}${tile(milkName, kg(r.milked), 'je Kuh und Tag')}</div>
      <p class="message small">Keine Schätzung: Für ${missing} fehlen Nährstoffe. Geschätzt wird, wenn höchstens ${Math.round(MAX_UNKNOWN_SHARE * 100)} % der TM ohne Werte sind.</p>
      <button class="secondary" data-action="open-view" data-view="nutrients">Nährstoffe eintragen</button>`;
  const diff = r.milked === undefined ? undefined : r.milked - m.kg;
  const notes = [
    missing ? `Ohne Werte: ${missing}.` : '',
    herdNote(r.herd),
    r.countedDays < r.periodDays ? `Gerechnet mit ${r.countedDays} von ${r.periodDays} Tagen.` : '',
    r.milked === undefined ? 'Für diese Tage ist keine Milch eingetragen.' : '',
    r.delivered && r.milked !== undefined ? 'Abgelieferte Milch ohne separierte, geteilt durch alle Tiere der Gruppe.' : '',
    r.supplementEstimated ? 'Zufütterung zum Teil nach der Ration geschätzt, nicht gemessen.' : '',
  ].filter(Boolean);
  return `
      <div class="tiles nutrition-tiles">
        ${tile('Geschätzt', kg(m.kg), `${cow.assumed && !cow.recorded ? '' : `${N1.format(m.ecmKg)}\u00a0kg ECM · `}knapp: ${m.limitedBy === 'energy' ? 'Energie' : 'Eiweiß'}`)}
        ${tile(milkName, kg(r.milked), r.milkedEcm === undefined ? 'je Kuh und Tag' : `${N1.format(r.milkedEcm)}\u00a0kg ECM je Kuh`)}
        ${tile('Gefressen', kg(n.dmKg), 'TM je Tier und Tag')}
        ${tile('Energie · Eiweiß', `${N1.format(m.fromEnergy)} · ${N1.format(m.fromProtein)}`, 'reicht für kg Milch')}
      </div>
      ${diff === undefined ? '' : `<p class="small">${Math.abs(diff) < 0.05 ? `${milkName} wurde so viel wie geschätzt.` : `${milkName} wurden <strong>${kg(Math.abs(diff))} ${diff > 0 ? 'mehr' : 'weniger'}</strong> als geschätzt (${Math.round((Math.abs(diff) / m.kg) * 100)} %).`}</p>`}
      ${uncorrectedHtml(n)}
      ${chart(r, milkName, wide)}
      ${notes.map((t) => `<p class="muted small">${t}</p>`).join('')}
      <p class="small">Gerechnet für ${new Intl.NumberFormat('de-DE').format(cow.bodyMassKg)} kg je Kuh, Milch mit ${N2.format(cow.fatPercent)}\u00a0% Fett und ${N2.format(cow.proteinPercent)}\u00a0% Eiweiß${cow.recorded ? ' (aus den Milch-Einträgen)' : ''}${cow.assumed ? ' <strong>(mit Annahmen)</strong>' : ''}. <button class="link" data-action="edit-group" data-id="${esc(groupId)}">Gruppe ändern</button> · <button class="link" data-action="open-milk">Fett und Eiweiß eintragen</button></p>`;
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
  return `<p class="row-sub">kg Milch je Kuh und Tag</p>
      <svg class="spark iofc-chart" viewBox="-36 -8 ${W + 42} ${H + 16}" role="img" aria-label="Verlauf: geschätzte Milch und ${milkName.toLowerCase()}e Milch je Kuh und Tag">
        ${[max, (min + max) / 2, min].map((t) => `<line x1="0" x2="${W}" y1="${y(t)}" y2="${y(t)}" class="spark-grid"/><text x="-5" y="${y(t)}" class="spark-tick">${N1.format(t)}</text>`).join('')}
        ${line('kg', '--series-1')}${line('milked', '--series-2')}
      </svg>
      <div class="spark-legend small"><span class="muted">${shortDay(r.days[0].date)}</span><span class="milk-keys">${key('--series-1', 'geschätzt')}${ys.length && r.days.some((d) => d.milked !== undefined) ? key('--series-2', milkName.toLowerCase()) : ''}</span><span class="muted">${shortDay(r.days[r.days.length - 1].date)}</span></div>
      <details class="small"><summary>Als Tabelle</summary>
        <table class="summary"><thead><tr><th>Tag</th><th class="num">Gefressen TM</th><th class="num">Geschätzt</th><th class="num">${milkName}</th></tr></thead>
        <tbody>${r.days.filter((d) => d.kg !== undefined || d.dmKg !== undefined || d.milked !== undefined).map((d) => `<tr><td>${formatDate(d.date)}</td><td class="num">${kg(d.dmKg)}</td><td class="num">${kg(d.kg)}</td><td class="num">${kg(d.milked)}</td></tr>`).join('')}</tbody></table>
      </details>`;
}
