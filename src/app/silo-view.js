// Silomaße im Lagerort-Formular und Prüfung der Restmenge aus der Restlänge. Nur Darstellung.

import { esc } from './home.js';
import { formatStock, formatPercent } from './format.js';

/** @param {number|undefined} x */
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 100) / 100).replace('.', ',') : '');

/** Maße eines Fahrsilos im Formular @param {any} g Entwurf der Maße oder undefined */
export function renderGeometryFields(g) {
  if (!g) {
    return `<div class="input"><span class="label">Silomaße (optional)</span>
      <button class="secondary" data-action="silo-geometry" data-value="1">Maße eintragen</button>
      <span class="muted small">Mit Länge, Breite und Höhen lässt sich die Restmenge aus der Restlänge prüfen.</span></div>`;
  }
  const points = g.mode === 'points';
  const rows = (g.heights ?? []).map((/** @type {any} */ h, /** @type {number} */ i) => `<div class="silo-row">
      ${points
        ? `<label class="input"><span class="label">bei</span><span class="with-unit"><input data-bind="geometry.heights.${i}.atM" data-type="number" type="text" inputmode="decimal" value="${num(h.atM)}"> m</span></label>`
        : `<label class="input"><span class="label">von</span><span class="with-unit"><input data-bind="geometry.heights.${i}.fromM" data-type="number" type="text" inputmode="decimal" value="${num(h.fromM)}"> m</span></label>
           <label class="input"><span class="label">bis</span><span class="with-unit"><input data-bind="geometry.heights.${i}.toM" data-type="number" type="text" inputmode="decimal" value="${num(h.toM)}"> m</span></label>`}
      <label class="input"><span class="label">Höhe</span><span class="with-unit"><input data-bind="geometry.heights.${i}.heightM" data-type="number" type="text" inputmode="decimal" value="${num(h.heightM)}"> m</span></label>
      ${g.heights.length > 1 ? `<button class="icon" data-action="silo-remove-height" data-index="${i}" aria-label="Höhe entfernen">✕</button>` : ''}
    </div>`).join('');
  const seg = (/** @type {string} */ action, /** @type {string} */ value, /** @type {boolean} */ on, /** @type {string} */ label) => `<button data-action="${action}" data-value="${value}" class="${on ? 'on' : ''}">${label}</button>`;
  return `<div class="silo-geometry">
      <h3>Silomaße</h3>
      <div class="two">
        <label class="input"><span class="label">Länge</span><span class="with-unit"><input data-bind="geometry.lengthM" data-type="number" type="text" inputmode="decimal" value="${num(g.lengthM)}"> m</span></label>
        <label class="input"><span class="label">Breite</span><span class="with-unit"><input data-bind="geometry.widthM" data-type="number" type="text" inputmode="decimal" value="${num(g.widthM)}"> m</span></label>
      </div>
      <div class="input"><span class="label">Höhen</span><div class="segmented">${seg('silo-height-mode', 'sections', !points, 'Abschnitte')}${seg('silo-height-mode', 'points', points, 'Messpunkte')}</div></div>
      <p class="muted small">${points ? 'Höhe an einzelnen Stellen; dazwischen wird linear gerechnet, vor dem ersten und nach dem letzten Punkt gleichbleibend.' : 'Von–bis in m ab dem Siloanfang; die Höhe gilt im Abschnitt als Mittelwert. Ein Abschnitt 0 bis Länge reicht für ein gleichmäßiges Silo.'}</p>
      ${rows}
      <button class="link" data-action="silo-add-height">＋ ${points ? 'Messpunkt' : 'Abschnitt'}</button>
      <div class="input"><span class="label">Angeschnitten wird</span><div class="segmented">${seg('silo-face', 'start', g.faceAt !== 'end', 'am Anfang (0 m)')}${seg('silo-face', 'end', g.faceAt === 'end', 'am Ende')}</div></div>
      <label class="input"><span class="label">Lagerdichte (optional)</span><span class="with-unit"><input data-bind="geometry.densityKgDmPerM3" data-type="number" type="text" inputmode="decimal" value="${num(g.densityKgDmPerM3)}"> kg TM/m³</span></label>
      <p class="muted small">Leer: aus der eingelagerten Menge ÷ Volumen des ganzen Silos. Das stimmt nur, wenn das Silo voll eingelagert wurde; sonst die Dichte eintragen.</p>
      <button class="link" data-action="silo-geometry" data-value="0">Maße entfernen</button>
    </div>`;
}

const m3 = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }).format(x);
const day = (/** @type {string} */ iso) => new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));
const DENSITY_SOURCE = { measured: '(aus Verbrauch)', given: '(eingetragen)', stored: '(aus Einlagerung)' };

/**
 * Gespeicherte Messungen und die Lagerdichte daraus
 * @param {{id:string, at:string, remainingLengthM:number}[]} measurements
 * @param {ReturnType<typeof import('../core/silo.js').siloDensity>} density
 */
function renderDensity(measurements, density) {
  if (!measurements.length) {
    return `<h3>Lagerdichte aus dem Verbrauch</h3>
      <p class="muted small">Noch keine Messung gespeichert. Am besten zuerst die ganze Silolänge mit dem Tag des Anschnitts speichern,
      dann ab und zu die Restlänge. Aus dem Verbrauch dazwischen (Fütterungen und Verwurf) und dem entnommenen Volumen
      rechnet die App die tatsächliche Dichte.</p>`;
  }
  const rows = density.sections.map((x) => `<tr><td>${day(x.from)} → ${day(x.to)}<br><span class="muted small">${num(x.fromLengthM)} → ${num(x.toLengthM)} m · ${m3(x.volumeM3)} m³ · ${formatStock(x.dmKg)} TM</span></td>
      <td class="num">${x.densityKgDmPerM3 === null ? '–' : `${Math.round(x.densityKgDmPerM3)} kg/m³`}</td></tr>`).join('');
  const o = density.overall;
  return `<h3>Lagerdichte aus dem Verbrauch</h3>
    <p class="muted small">Gespeichert: ${measurements.map((m) => `${day(m.at)} ${num(m.remainingLengthM)} m`).join(' · ')}</p>
    ${rows ? `<table class="summary compact"><tbody>${rows}
      ${o ? `<tr class="total"><td>Gesamt ${day(o.from)} → ${day(o.to)}</td><td class="num">${Math.round(/** @type {number} */ (o.densityKgDmPerM3))} kg TM/m³</td></tr>` : ''}</tbody></table>` : ''}
    <p class="muted small">${o ? 'Die Restmenge oben rechnet mit der Gesamtdichte.' : 'Für eine Dichte braucht es zwei Messungen mit Verbrauch dazwischen.'}</p>`;
}

/** Ergebnis der Prüfung (wird bei der Eingabe ohne Neuzeichnen der Seite ersetzt) @param {any} info */
export function renderSiloResult(info) {
  const c = info.check;
  const result = !c || c.estimatedFmKg === null
    ? `<p class="muted">${c?.densitySource === 'none' ? 'Ohne Lagerdichte und ohne eingelagerte Menge lässt sich keine Restmenge rechnen. Bitte beim Lagerort eine Dichte eintragen.' : 'Restlänge eingeben.'}</p>`
    : `<table class="summary compact"><tbody>
        <tr><td>Restvolumen</td><td class="num">${m3(c.remainingVolumeM3)} m³</td></tr>
        <tr><td>Lagerdichte ${DENSITY_SOURCE[/** @type {keyof typeof DENSITY_SOURCE} */ (c.densitySource)] ?? ''}</td><td class="num">${Math.round(/** @type {number} */ (c.densityKgDmPerM3))} kg TM/m³</td></tr>
        <tr><td><strong>Restmenge laut Maß</strong></td><td class="num"><strong>${formatStock(c.estimatedFmKg)}</strong></td></tr>
        <tr><td>Bestand laut App</td><td class="num">${formatStock(info.stockFmKg)}</td></tr>
        <tr class="total"><td>Abweichung</td><td class="num">${(c.diffFmKg ?? 0) > 0 ? '+' : ''}${formatStock(/** @type {number} */ (c.diffFmKg))} (${formatPercent(/** @type {number} */ (c.diffShare), true)})</td></tr>
      </tbody></table>
      ${info.canInventory ? `<button class="secondary big" data-action="silo-inventory">Restmenge als Inventur übernehmen</button>` : '<p class="muted small">Mehrere Chargen im Silo: eine Inventur bitte je Charge eintragen.</p>'}`;
  return result;
}

/**
 * Restlänge messen und mit dem Bestand vergleichen.
 * @param {any} draft {remainingLengthM, date}
 * @param {{storageName:string, lengthM:number, check: ReturnType<typeof import('../core/silo.js').siloCheck>|null, stockFmKg:number, canInventory:boolean, problems:string[],
 *   measurements:any[], density:any, today:string}} info
 */
export function renderSiloCheck(draft, info) {
  return `<section class="card">
    <h2>Restmenge prüfen · ${esc(info.storageName)}</h2>
    ${info.problems?.length ? `<div class="message">${info.problems.map(esc).join('<br>')}</div>` : ''}
    <div class="form"><label class="input"><span class="label">Restlänge vom Anschnitt bis zum Siloende</span>
      <span class="with-unit"><input data-bind="remainingLengthM" data-type="number" type="text" inputmode="decimal" value="${num(draft.remainingLengthM)}"> m</span></label>
      <label class="input"><span class="label">Gemessen am</span><input type="date" data-bind="date" max="${esc(info.today)}" value="${esc(draft.date ?? '')}"></label></div>
    <p class="muted small">Silo ${num(info.lengthM)} m lang. Die Restmenge erscheint nach der Eingabe.</p>
    <div id="silo-result">${renderSiloResult(info)}</div>
    <button class="secondary big" data-action="silo-measure">Messung speichern</button>
    ${renderDensity(info.measurements, info.density)}
  </section>`;
}
