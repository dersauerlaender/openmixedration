// Einstellungen der Grenzwerte: Schieber mit Wert für Toleranzen und Bewertung, Waagenschritt, Feinwaage

import { actionBar, resultRow } from './form.js';
import { esc } from './home.js';

const pct = (/** @type {number} */ x) => `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(x * 100)} %`;
const pp = (/** @type {number} */ x) => `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(x * 100)} Prozentpunkte`;

/** Einheiten, deren Wert der Schieber direkt zeigt (sonst Anteil als %) */
export const RAW_UNITS = ['kg', 'count', 'm', 'kgm3'];

/**
 * Schieber; data-threshold ist der Pfad im Entwurf, data-unit wie der Wert gezeigt wird
 * @param {string} path @param {string} label @param {number} value @param {{min:number, max:number, step:number, unit:'%'|'pp'|'kg'|'count'|'m'|'kgm3', hint?:string}} o
 */
function slider(path, label, value, o) {
  const shown = RAW_UNITS.includes(o.unit) ? value : Math.round(value * 1000) / 10;
  return `<label class="slider">
    <span class="slider-head"><span>${esc(label)}</span><output data-threshold-out="${path}">${sliderText(o.unit, shown)}</output></span>
    <input type="range" data-threshold="${path}" data-unit="${o.unit}" min="${o.min}" max="${o.max}" step="${o.step}" value="${shown}">
    ${o.hint ? `<span class="muted small">${esc(o.hint)}</span>` : ''}
  </label>`;
}

/** Wert für die Anzeige neben dem Schieber @param {string} unit @param {number} raw */
export function sliderText(unit, raw) {
  const n = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(raw);
  return unit === '%' ? pct(raw / 100) : unit === 'pp' ? pp(raw / 100) : unit === 'count' ? `${raw} Fütterungen` : unit === 'm' ? `${n} m` : unit === 'kgm3' ? `${n} kg TM/m³` : `${raw} kg`;
}

/** Welche Werte stehen auf welcher Seite? „Vorgaben wiederherstellen“ gilt nur für die gezeigte */
export const THRESHOLD_PARTS = { feeding: ['load', 'unload', 'scaleStepKg', 'fineScaleLimitKg', 'refusalControl', 'grades'], farm: ['mixDm', 'silo'] };
/** @typedef {keyof typeof THRESHOLD_PARTS} ThresholdPart */

/**
 * @param {import('../core/thresholds.js').Thresholds & {scaleMode?:string, refusalAllowance?:number}} d dazu die Waagenanzeige dieses Geräts und der Zuschlag für neue Rationen
 * @param {string[]} problems @param {ThresholdPart} [part]
 */
export function renderThresholds(d, problems, part = 'feeding') {
  const steps = [1, 2, 5, 10, 20];
  const tol = (/** @type {import('../core/thresholds.js').Tolerance} */ t) => `${pct(t.below)} unter bis ${pct(t.above)} über Soll`;
  const feeding = () => [
    resultRow('Beladen', `${tol(d.load)}`, `    ${slider('load.below', 'Unter Soll: „Fast am Ziel“ ab', d.load.below, { min: 0, max: 15, step: 0.5, unit: '%', hint: 'So weit unter dem Soll schlägt die App vor, den Schritt abzuschließen oder nachzuladen.' })}
    ${slider('load.above', 'Über Soll: noch „Ziel erreicht“ bis', d.load.above, { min: 0, max: 15, step: 0.5, unit: '%', hint: 'Darüber warnt die App und bietet Korrektur, Ausgleich oder die letzte Schaufel zum nächsten Schritt an.' })}`, 'threshold-load'),
    resultRow('Entladen', `${tol(d.unload)}`, `    ${slider('unload.below', 'Unter Soll der Gruppe ab', d.unload.below, { min: 0, max: 15, step: 0.5, unit: '%' })}
    ${slider('unload.above', 'Über Soll der Gruppe bis', d.unload.above, { min: 0, max: 15, step: 0.5, unit: '%' })}`, 'threshold-unload'),
    resultRow('Waage', `${d.scaleStepKg}-kg-Stufen, Feinwaage unter ${d.fineScaleLimitKg} kg`, `    <div class="field"><span class="label">Anzeige beim Beladen (nur dieses Gerät)</span><div class="segmented">
      ${[['cumulative', 'Gesamt\u00adgewicht'], ['perStep', 'Startet je Futter bei 0']].map(([v, l]) => `<button data-action="threshold-scale" data-value="${v}" class="${d.scaleMode === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    <div class="field"><span class="label">Waagenschritt (Rundung der Anzeige)</span><div class="segmented">
      ${steps.map((s) => `<button data-action="threshold-step" data-value="${s}" class="${d.scaleStepKg === s ? 'on' : ''}">${s} kg</button>`).join('')}</div>
      <span class="muted small">Ein Rest unter dem halben Schritt gilt als erreicht, weil die Waage ihn nicht anzeigen kann.</span></div>
    ${slider('fineScaleLimitKg', 'Feinwaage für Schritte unter', d.fineScaleLimitKg, { min: 0, max: 50, step: 1, unit: 'kg', hint: 'Kleine Mengen (z. B. Mineralfutter) werden genau statt im Waagenschritt geführt. 0 = nie.' })}`, 'threshold-scale'),
    resultRow('Restfutter-Regelung', `Mittel über ${d.refusalControl.feedings} Fütterungen, höchstens ${pp(d.refusalControl.maxStep)} je Fütterung`, `    <p class="muted small">Für Rationen mit „Zuschlag nach Resten anpassen“.</p>
    ${slider('refusalControl.feedings', 'Mittel über die letzten', d.refusalControl.feedings, { min: 1, max: 10, step: 1, unit: 'count', hint: 'Fütterungen der Gruppe mit Angabe zu den Resten. Die letzte zählt am meisten, jede ältere halb so viel wie die danach.' })}
    ${slider('refusalControl.maxStep', 'Größte Änderung je Fütterung', d.refusalControl.maxStep, { min: 0.5, max: 10, step: 0.5, unit: 'pp' })}
    ${slider('refusalControl.suggestAbove', 'Ration anpassen vorschlagen ab', d.refusalControl.suggestAbove, { min: 1, max: 20, step: 0.5, unit: 'pp', hint: 'Abweichung des angepassten Zuschlags vom Ziel.' })}
    ${slider('refusalControl.suggestAfter', 'bei so vielen Fütterungen in Folge', d.refusalControl.suggestAfter, { min: 1, max: 10, step: 1, unit: 'count' })}`, 'threshold-refusal'),
    resultRow('Bewertung der Abweichung', `Sehr gut unter ${pct(d.grades.excellent)}, schlecht ab ${pct(d.grades.fair)}`, `    <p class="muted small">Farben in Verlauf, Auswertung und Beladestatistik.</p>
    ${slider('grades.excellent', 'Sehr gut unter', d.grades.excellent, { min: 0, max: 10, step: 0.5, unit: '%' })}
    ${slider('grades.good', 'Gut bis', d.grades.good, { min: 0, max: 15, step: 0.5, unit: '%' })}
    ${slider('grades.fair', 'Mittel bis', d.grades.fair, { min: 0, max: 20, step: 0.5, unit: '%' })}
    ${slider('grades.poor', 'Schlecht bis (darüber sehr schlecht)', d.grades.poor, { min: 0, max: 30, step: 0.5, unit: '%' })}`, 'threshold-grades'),
  ].join('');
  const farm = () => [
    resultRow('Neue Rationen', `Restfutter-Zuschlag ${pct(d.refusalAllowance ?? 0)}`, `    ${slider('refusalAllowance', 'Restfutter-Zuschlag', d.refusalAllowance ?? 0, { min: 0, max: 20, step: 0.5, unit: '%', hint: 'Vorgabe für Gruppen ohne bisherige Ration. Vorhandene Rationen bleiben, wie sie sind.' })}`, 'threshold-ration'),
    resultRow('TS der Mischung', `Erinnert ab ${pp(d.mixDm.diff)} Abweichung`, `    ${slider('mixDm.diff', 'Messerinnerung ab Abweichung', d.mixDm.diff, { min: 0.5, max: 10, step: 0.5, unit: 'pp', hint: 'Weicht die gemessene TS der Mischung um mehr als diesen Wert von der berechneten ab, erinnert die App, die Futtermittel der Fütterung zu messen.' })}
    ${slider('mixDm.feedLimit', 'Nur Futtermittel mit TS unter', d.mixDm.feedLimit, { min: 20, max: 95, step: 5, unit: '%', hint: 'Futtermittel darüber (Kraftfutter, Heu, Stroh) ändern sich kaum und werden nicht erinnert.' })}`, 'threshold-mixDm'),
    resultRow('Lagerdichte aus dem Verbrauch', `Üblich ${d.silo.minDensity} bis ${d.silo.maxDensity} kg TM/m³`, `    <p class="muted small">Für Silos mit Maßen und gespeicherten Restlängen.</p>
    ${slider('silo.minAdvanceM', 'Messungen zählen ab Vorschub', d.silo.minAdvanceM, { min: 0, max: 15, step: 0.5, unit: 'm', hint: 'Abstand zwischen erster und letzter Messung. Darunter überwiegt der Messfehler, dann gilt die eingetragene Dichte. Beide Werte müssen erreicht sein.' })}
    ${slider('silo.minVolumeShare', 'und ab Anteil am Silovolumen', d.silo.minVolumeShare, { min: 0, max: 50, step: 1, unit: '%' })}
    ${slider('silo.minDensity', 'Üblich ab', d.silo.minDensity, { min: 50, max: 300, step: 10, unit: 'kgm3' })}
    ${slider('silo.maxDensity', 'Üblich bis', d.silo.maxDensity, { min: 150, max: 600, step: 10, unit: 'kgm3', hint: 'Außerhalb gilt die Dichte trotzdem, wird aber als ungewöhnlich markiert.' })}`, 'threshold-silo'),
  ].join('');
  return `<section class="card form">
    ${problems.length ? `<div class="message error">${problems.map(esc).join('<br>')}</div>` : ''}
${part === 'farm' ? farm() : feeding()}
    <p class="muted small help-text">Gilt für alle Geräte${part === 'farm' ? '' : ', nur die Anzeige der Waage stellt jedes Gerät selbst ein'}. Eine laufende Beladung behält die Werte von ihrem Start.</p>
    <button class="link" data-action="threshold-defaults">Vorgaben wiederherstellen</button>
    ${actionBar({ ok: 'Speichern', okAction: 'threshold-save', cancel: 'Abbrechen' })}
  </section>`;
}
