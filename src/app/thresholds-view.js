// Einstellungen der Grenzwerte: Schieber mit Wert für Toleranzen und Bewertung, Waagenschritt, Feinwaage

import { esc } from './home.js';

const pct = (/** @type {number} */ x) => `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(x * 100)} %`;

/**
 * Schieber; data-threshold ist der Pfad im Entwurf, data-unit wie der Wert gezeigt wird
 * @param {string} path @param {string} label @param {number} value @param {{min:number, max:number, step:number, unit:'%'|'kg', hint?:string}} o
 */
function slider(path, label, value, o) {
  const shown = o.unit === '%' ? value * 100 : value;
  return `<label class="slider">
    <span class="slider-head"><span>${esc(label)}</span><output data-threshold-out="${path}">${o.unit === '%' ? pct(value) : `${shown} kg`}</output></span>
    <input type="range" data-threshold="${path}" data-unit="${o.unit}" min="${o.min}" max="${o.max}" step="${o.step}" value="${shown}">
    ${o.hint ? `<span class="muted small">${esc(o.hint)}</span>` : ''}
  </label>`;
}

/** Wert für die Anzeige neben dem Schieber @param {string} unit @param {number} raw */
export const sliderText = (unit, raw) => (unit === '%' ? pct(raw / 100) : `${raw} kg`);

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
    <h2>Bewertung der Abweichung</h2>
    <p class="muted small">Farben in Verlauf, Auswertung und Beladestatistik.</p>
    ${slider('grades.excellent', 'Sehr gut unter', d.grades.excellent, { min: 0, max: 10, step: 0.5, unit: '%' })}
    ${slider('grades.good', 'Gut bis', d.grades.good, { min: 0, max: 15, step: 0.5, unit: '%' })}
    ${slider('grades.fair', 'Mittel bis', d.grades.fair, { min: 0, max: 20, step: 0.5, unit: '%' })}
    ${slider('grades.poor', 'Schlecht bis (darüber sehr schlecht)', d.grades.poor, { min: 0, max: 30, step: 0.5, unit: '%' })}
    <p class="muted small">Gilt für alle Geräte. Eine laufende Beladung behält die Werte von ihrem Start.</p>
    <div class="row"><button class="secondary" data-action="threshold-defaults">Vorgaben</button><button class="primary big" data-action="threshold-save">Speichern</button></div>
  </section>`;
}
