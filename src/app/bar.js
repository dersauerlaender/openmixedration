// Fortschrittsbalken wie der Zeitstrahl unter einem Video: links Rest (antippen: Ist), rechts das Ziel.

import { formatKg, formatTarget, formatKgRange, formatReading } from './format.js';
import { localKey } from './settings.js';
import { tr } from './i18n.js';

import { thresholdsOf, toleranceAbove } from '../core/index.js';
import { state } from './runtime.js';

/** Waagenschritt der laufenden Beladung, sonst aus den Einstellungen */
const scaleStep = () => state.active?.session?.scaleStep ?? thresholdsOf(state.master).scaleStepKg;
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
  // Deutlich drüber (mehr als die obere Toleranz) wird wie beim Vorschlag als Warnung gezeigt
  const above = toleranceAbove(state.active?.session?.tolerance ?? thresholdsOf(state.master).load);
  const warn = v.ist > limit * (1 + above) + 0.5;
  const band = v.min !== undefined && v.max !== undefined ? `<span class="bar-band" style="left:${pct(v.min)};width:calc(${pct(v.max)} - ${pct(v.min)})"></span>` : '';
  const sollLabel = v.min !== undefined && v.max !== undefined ? formatKgRange(v.min, v.max) : formatTarget(v.soll, scaleStep());
  const showIst = barLabelMode() === 'ist';
  const left = showIst
    ? { cap: v.unit === 'TM' ? tr('Ist TM') : tr('Ist FM'), val: formatTarget(v.ist, scaleStep()), cls: '' }
    : over
      ? { cap: tr('Über Soll'), val: `+${formatTarget(v.ist - limit, scaleStep())}`, cls: warn ? 'warn' : '' }
      : { cap: v.unit === 'TM' ? tr('Rest TM') : tr('Rest FM'), val: v.unit === 'FM' && !v.fine ? formatReading(v.rest, scaleStep()) : formatTarget(v.rest, scaleStep()), cls: '' };
  return `
    <div class="timeline">
      <button class="tl-side ${left.cls}" data-action="toggle-bar-label" aria-label="${showIst ? tr('Rest anzeigen') : tr('Ist anzeigen')}">
        <span class="tl-cap">${left.cap}</span><span class="tl-val">${left.val}</span></button>
      <div class="bar" role="img" aria-label="${tr('Ist {actual}, Soll {target}', { actual: formatKg(v.ist), target: sollLabel })}">
        ${band}
        <span class="bar-fill ${warn ? 'over' : ''}" style="width:${pct(v.ist)}"></span>
        <span class="bar-mark" style="left:${pct(limit)}"></span>
      </div>
      <span class="tl-side end"><span class="tl-cap">${tr('Soll')}</span><span class="tl-val">${sollLabel}</span></span>
    </div>`;
}
