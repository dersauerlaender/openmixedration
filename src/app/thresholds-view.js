// Einstellungen der Grenzwerte: Schieber mit Wert für Toleranzen und Bewertung, Waagenschritt, Feinwaage

import { actionBar } from './form.js';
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

/** @param {import('../core/thresholds.js').Thresholds} d @param {string[]} problems */
export function renderThresholds(d, problems) {
  const steps = [1, 2, 5, 10, 20];
  return `<section class="card form">
    ${problems.length ? `<div class="message error">${problems.map(esc).join('<br>')}</div>` : ''}
    <h2>Beladen</h2>
    ${slider('load.below', 'Unter Soll: „Fast am Ziel“ ab', d.load.below, { min: 0, max: 15, step: 0.5, unit: '%', hint: 'So weit unter dem Soll schlägt die App vor, den Schritt abzuschließen oder nachzuladen.' })}
    ${slider('load.above', 'Über Soll: noch „Ziel erreicht“ bis', d.load.above, { min: 0, max: 15, step: 0.5, unit: '%', hint: 'Darüber warnt die App und bietet Korrektur, Ausgleich oder die letzte Schaufel zum nächsten Schritt an.' })}
    <h2>Entladen</h2>
    ${slider('unload.below', 'Unter Soll der Gruppe ab', d.unload.below, { min: 0, max: 15, step: 0.5, unit: '%' })}
    ${slider('unload.above', 'Über Soll der Gruppe bis', d.unload.above, { min: 0, max: 15, step: 0.5, unit: '%' })}
    <h2>Waage</h2>
    <div class="field"><span class="label">Waagenschritt (Rundung der Anzeige)</span><div class="segmented">
      ${steps.map((s) => `<button data-action="threshold-step" data-value="${s}" class="${d.scaleStepKg === s ? 'on' : ''}">${s} kg</button>`).join('')}</div>
      <span class="muted small">Ein Rest unter dem halben Schritt gilt als erreicht, weil die Waage ihn nicht anzeigen kann.</span></div>
    ${slider('fineScaleLimitKg', 'Feinwaage für Schritte unter', d.fineScaleLimitKg, { min: 0, max: 50, step: 1, unit: 'kg', hint: 'Kleine Mengen (z. B. Mineralfutter) werden genau statt im Waagenschritt geführt. 0 = nie.' })}
    <h2>TS der Mischung</h2>
    ${slider('mixDm.diff', 'Messerinnerung ab Abweichung', d.mixDm.diff, { min: 0.5, max: 10, step: 0.5, unit: 'pp', hint: 'Weicht die gemessene TS der Mischung um mehr als diesen Wert von der berechneten ab, erinnert die App, die Futtermittel der Fütterung zu messen.' })}
    ${slider('mixDm.feedLimit', 'Nur Futtermittel mit TS unter', d.mixDm.feedLimit, { min: 20, max: 95, step: 5, unit: '%', hint: 'Futtermittel darüber (Kraftfutter, Heu, Stroh) ändern sich kaum und werden nicht erinnert.' })}
    <h2>Restfutter-Regelung</h2>
    <p class="muted small">Für Rationen mit „Zuschlag nach Resten anpassen“.</p>
    ${slider('refusalControl.feedings', 'Mittel über die letzten', d.refusalControl.feedings, { min: 1, max: 10, step: 1, unit: 'count', hint: 'Fütterungen der Gruppe mit Angabe zu den Resten. Die letzte zählt am meisten, jede ältere halb so viel wie die danach.' })}
    ${slider('refusalControl.maxStep', 'Größte Änderung je Fütterung', d.refusalControl.maxStep, { min: 0.5, max: 10, step: 0.5, unit: 'pp' })}
    ${slider('refusalControl.suggestAbove', 'Ration anpassen vorschlagen ab', d.refusalControl.suggestAbove, { min: 1, max: 20, step: 0.5, unit: 'pp', hint: 'Abweichung des angepassten Zuschlags vom Ziel.' })}
    ${slider('refusalControl.suggestAfter', 'bei so vielen Fütterungen in Folge', d.refusalControl.suggestAfter, { min: 1, max: 10, step: 1, unit: 'count' })}
    <h2>Lagerdichte aus dem Verbrauch</h2>
    <p class="muted small">Für Silos mit Maßen und gespeicherten Restlängen.</p>
    ${slider('silo.minAdvanceM', 'Messungen zählen ab Vorschub', d.silo.minAdvanceM, { min: 0, max: 15, step: 0.5, unit: 'm', hint: 'Zwischenstände mit weniger Abstand werden für die Dichte übersprungen, weil der Messfehler sonst überwiegt.' })}
    ${slider('silo.minVolumeShare', 'oder ab Anteil am Silovolumen', d.silo.minVolumeShare, { min: 0, max: 50, step: 1, unit: '%' })}
    ${slider('silo.minDensity', 'Üblich ab', d.silo.minDensity, { min: 50, max: 300, step: 10, unit: 'kgm3' })}
    ${slider('silo.maxDensity', 'Üblich bis', d.silo.maxDensity, { min: 150, max: 600, step: 10, unit: 'kgm3', hint: 'Außerhalb gilt die Dichte trotzdem, wird aber als ungewöhnlich markiert.' })}
    <h2>Bewertung der Abweichung</h2>
    <p class="muted small">Farben in Verlauf, Auswertung und Beladestatistik.</p>
    ${slider('grades.excellent', 'Sehr gut unter', d.grades.excellent, { min: 0, max: 10, step: 0.5, unit: '%' })}
    ${slider('grades.good', 'Gut bis', d.grades.good, { min: 0, max: 15, step: 0.5, unit: '%' })}
    ${slider('grades.fair', 'Mittel bis', d.grades.fair, { min: 0, max: 20, step: 0.5, unit: '%' })}
    ${slider('grades.poor', 'Schlecht bis (darüber sehr schlecht)', d.grades.poor, { min: 0, max: 30, step: 0.5, unit: '%' })}
    <p class="muted small help-text">Gilt für alle Geräte. Eine laufende Beladung behält die Werte von ihrem Start.</p>
    <button class="link" data-action="threshold-defaults">Vorgaben wiederherstellen</button>
    ${actionBar({ ok: 'Speichern', okAction: 'threshold-save', cancel: 'Abbrechen' })}
  </section>`;
}
