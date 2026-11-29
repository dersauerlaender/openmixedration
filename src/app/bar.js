// Fortschrittsbalken wie der Zeitstrahl unter einem Video: links Rest (antippen: Ist), rechts das Ziel.

import { formatKg, formatTarget, formatKgRange, formatReading } from './format.js';
import { localKey } from './settings.js';

const SCALE_STEP = 5;
const KEY = localKey('barLabel');

/** Was links am Balken steht: 'rest' (Standard) oder 'ist' */
export function barLabelMode() {
  try { return localStorage.getItem(KEY) === 'ist' ? 'ist' : 'rest'; } catch { return 'rest'; }
}

export function toggleBarLabel() {
  try { localStorage.setItem(KEY, barLabelMode() === 'ist' ? 'rest' : 'ist'); } catch { /* ohne Speicher bleibt Rest */ }
}

/**
 * Der Rest in FM ist ein Waagenschritt-Wert und wird auf den Waagenschritt gerundet, außer bei der Feinwaage.
 * @param {{ist:number, soll:number, rest:number, unit:string, min?:number, max?:number, fine?:boolean}} v
 */
export function bar(v) {
  const limit = v.max ?? v.soll;
  const top = Math.max(limit, v.ist) * 1.08 || 1;
  const pct = (/** @type {number} */ x) => `${Math.min(100, (x / top) * 100).toFixed(2)}%`;
  const over = v.ist > limit + 0.5;
  // Deutlich drüber (mehr als 5 %) wird wie beim Vorschlag als Warnung gezeigt
  const warn = v.ist > limit * 1.05 + 0.5;
  const band = v.min !== undefined && v.max !== undefined ? `<span class="bar-band" style="left:${pct(v.min)};width:calc(${pct(v.max)} - ${pct(v.min)})"></span>` : '';
  const sollLabel = v.min !== undefined && v.max !== undefined ? formatKgRange(v.min, v.max) : formatTarget(v.soll, SCALE_STEP);
  const showIst = barLabelMode() === 'ist';
  const left = showIst
    ? { cap: `Ist ${v.unit}`, val: formatTarget(v.ist, SCALE_STEP), cls: '' }
    : over
      ? { cap: 'Über Soll', val: `+${formatTarget(v.ist - limit, SCALE_STEP)}`, cls: warn ? 'warn' : '' }
      : { cap: `Rest ${v.unit}`, val: v.unit === 'FM' && !v.fine ? formatReading(v.rest, SCALE_STEP) : formatTarget(v.rest, SCALE_STEP), cls: '' };
  return `
    <div class="timeline">
      <button class="tl-side ${left.cls}" data-action="toggle-bar-label" aria-label="${showIst ? 'Rest anzeigen' : 'Ist anzeigen'}">
        <span class="tl-cap">${left.cap}</span><span class="tl-val">${left.val}</span></button>
      <div class="bar" role="img" aria-label="Ist ${formatKg(v.ist)}, Soll ${sollLabel}">
        ${band}
        <span class="bar-fill ${warn ? 'over' : ''}" style="width:${pct(v.ist)}"></span>
        <span class="bar-mark" style="left:${pct(limit)}"></span>
      </div>
      <span class="tl-side end"><span class="tl-cap">Soll</span><span class="tl-val">${sollLabel}</span></span>
    </div>`;
}
