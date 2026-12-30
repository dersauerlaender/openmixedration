// Einstellungen der Grenzwerte: Schieber mit Wert für Toleranzen und Bewertung, Waagenschritt, Feinwaage

import { tr, trMessage } from './i18n.js';
import { actionBar, resultRow } from './form.js';
import { esc } from './home.js';

const pct = (/** @type {number} */ x) => `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(x * 100)} %`;
const pp = (/** @type {number} */ x) => tr('{value} Prozentpunkte', { value: new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(x * 100) });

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
  return unit === '%' ? pct(raw / 100) : unit === 'pp' ? pp(raw / 100) : unit === 'count' ? tr('{value} Fütterungen', { value: raw }) : unit === 'm' ? `${n} m` : unit === 'kgm3' ? tr('{count} kg TM/m³', { count: n }) : `${raw} kg`;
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
  const tol = (/** @type {import('../core/thresholds.js').Tolerance} */ t) => tr('{percent} unter bis {percent2} über Soll', { percent: pct(t.below), percent2: pct(t.above) });
  const feeding = () => [
    resultRow(tr('Beladen'), `${tol(d.load)}`, `    ${slider('load.below', tr('Unter Soll: „Fast am Ziel“ ab'), d.load.below, { min: 0, max: 15, step: 0.5, unit: '%', hint: tr('So weit unter dem Soll schlägt die App vor, den Schritt abzuschließen oder nachzuladen.') })}
    ${slider('load.above', tr('Über Soll: noch „Ziel erreicht“ bis'), d.load.above, { min: 0, max: 15, step: 0.5, unit: '%', hint: tr('Darüber warnt die App und bietet Korrektur, Ausgleich oder die letzte Schaufel zum nächsten Schritt an.') })}`, 'threshold-load'),
    resultRow(tr('Entladen'), `${tol(d.unload)}`, `    ${slider('unload.below', tr('Unter Soll der Gruppe ab'), d.unload.below, { min: 0, max: 15, step: 0.5, unit: '%' })}
    ${slider('unload.above', tr('Über Soll der Gruppe bis'), d.unload.above, { min: 0, max: 15, step: 0.5, unit: '%' })}`, 'threshold-unload'),
    resultRow(tr('Waage'), tr('{value}-kg-Stufen, Feinwaage unter {value2} kg', { value: d.scaleStepKg, value2: d.fineScaleLimitKg }), `    <div class="field"><span class="label">${tr('Anzeige beim Beladen (nur dieses Gerät)')}</span><div class="segmented">
      ${[['cumulative', tr('Gesamt\u00adgewicht')], ['perStep', tr('Startet je Futter bei 0')]].map(([v, l]) => `<button data-action="threshold-scale" data-value="${v}" class="${d.scaleMode === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    <div class="field"><span class="label">${tr('Waagenschritt (Rundung der Anzeige)')}</span><div class="segmented">
      ${steps.map((s) => `<button data-action="threshold-step" data-value="${s}" class="${d.scaleStepKg === s ? 'on' : ''}">${s} kg</button>`).join('')}</div>
      <span class="muted small">${tr('Ein Rest unter dem halben Schritt gilt als erreicht, weil die Waage ihn nicht anzeigen kann.')}</span></div>
    ${slider('fineScaleLimitKg', tr('Feinwaage für Schritte unter'), d.fineScaleLimitKg, { min: 0, max: 50, step: 1, unit: 'kg', hint: tr('Kleine Mengen (z. B. Mineralfutter) werden genau statt im Waagenschritt geführt. 0 = nie.') })}`, 'threshold-scale'),
    resultRow(tr('Restfutter-Regelung'), tr('Mittel über {name} Fütterungen, höchstens {value} je Fütterung', { name: d.refusalControl.feedings, value: pp(d.refusalControl.maxStep) }), `    <p class="muted small">${tr('Für Rationen mit „Zuschlag nach Resten anpassen“.')}</p>
    ${slider('refusalControl.feedings', tr('Mittel über die letzten'), d.refusalControl.feedings, { min: 1, max: 10, step: 1, unit: 'count', hint: tr('Fütterungen der Gruppe mit Angabe zu den Resten. Die letzte zählt am meisten, jede ältere halb so viel wie die danach.') })}
    ${slider('refusalControl.maxStep', tr('Größte Änderung je Fütterung'), d.refusalControl.maxStep, { min: 0.5, max: 10, step: 0.5, unit: 'pp' })}
    ${slider('refusalControl.suggestAbove', tr('Ration anpassen vorschlagen ab'), d.refusalControl.suggestAbove, { min: 1, max: 20, step: 0.5, unit: 'pp', hint: tr('Abweichung des angepassten Zuschlags vom Ziel.') })}
    ${slider('refusalControl.suggestAfter', tr('bei so vielen Fütterungen in Folge'), d.refusalControl.suggestAfter, { min: 1, max: 10, step: 1, unit: 'count' })}`, 'threshold-refusal'),
    resultRow(tr('Bewertung der Abweichung'), tr('Sehr gut unter {percent}, schlecht ab {percent2}', { percent: pct(d.grades.excellent), percent2: pct(d.grades.fair) }), `    <p class="muted small">${tr('Farben in Verlauf, Auswertung und Beladestatistik.')}</p>
    ${slider('grades.excellent', tr('Sehr gut unter'), d.grades.excellent, { min: 0, max: 10, step: 0.5, unit: '%' })}
    ${slider('grades.good', tr('Gut bis'), d.grades.good, { min: 0, max: 15, step: 0.5, unit: '%' })}
    ${slider('grades.fair', tr('Mittel bis'), d.grades.fair, { min: 0, max: 20, step: 0.5, unit: '%' })}
    ${slider('grades.poor', tr('Schlecht bis (darüber sehr schlecht)'), d.grades.poor, { min: 0, max: 30, step: 0.5, unit: '%' })}`, 'threshold-grades'),
  ].join('');
  const farm = () => [
    resultRow(tr('Neue Rationen'), tr('Restfutter-Zuschlag {percent}', { percent: pct(d.refusalAllowance ?? 0) }), `    ${slider('refusalAllowance', tr('Restfutter-Zuschlag'), d.refusalAllowance ?? 0, { min: 0, max: 20, step: 0.5, unit: '%', hint: tr('Vorgabe für Gruppen ohne bisherige Ration. Vorhandene Rationen bleiben, wie sie sind.') })}`, 'threshold-ration'),
    resultRow(tr('TS der Mischung'), tr('Erinnert ab {value} Abweichung', { value: pp(d.mixDm.diff) }), `    ${slider('mixDm.diff', tr('Messerinnerung ab Abweichung'), d.mixDm.diff, { min: 0.5, max: 10, step: 0.5, unit: 'pp', hint: tr('Weicht die gemessene TS der Mischung um mehr als diesen Wert von der berechneten ab, erinnert die App, die Futtermittel der Fütterung zu messen.') })}
    ${slider('mixDm.feedLimit', tr('Nur Futtermittel mit TS unter'), d.mixDm.feedLimit, { min: 20, max: 95, step: 5, unit: '%', hint: tr('Futtermittel darüber (Kraftfutter, Heu, Stroh) ändern sich kaum und werden nicht erinnert.') })}`, 'threshold-mixDm'),
    resultRow(tr('Lagerdichte aus dem Verbrauch'), tr('Üblich {value} bis {value2} kg TM/m³', { value: d.silo.minDensity, value2: d.silo.maxDensity }), `    <p class="muted small">${tr('Für Silos mit Maßen und gespeicherten Restlängen.')}</p>
    ${slider('silo.minAdvanceM', tr('Messungen zählen ab Vorschub'), d.silo.minAdvanceM, { min: 0, max: 15, step: 0.5, unit: 'm', hint: tr('Abstand zwischen erster und letzter Messung. Darunter überwiegt der Messfehler, dann gilt die eingetragene Dichte. Beide Werte müssen erreicht sein.') })}
    ${slider('silo.minVolumeShare', tr('und ab Anteil am Silovolumen'), d.silo.minVolumeShare, { min: 0, max: 50, step: 1, unit: '%' })}
    ${slider('silo.minDensity', tr('Üblich ab'), d.silo.minDensity, { min: 50, max: 300, step: 10, unit: 'kgm3' })}
    ${slider('silo.maxDensity', tr('Üblich bis'), d.silo.maxDensity, { min: 150, max: 600, step: 10, unit: 'kgm3', hint: tr('Außerhalb gilt die Dichte trotzdem, wird aber als ungewöhnlich markiert.') })}`, 'threshold-silo'),
  ].join('');
  return `<section class="card form">
    ${problems.length ? `<div class="message error">${problems.map((x) => esc(trMessage(x))).join('<br>')}</div>` : ''}
${part === 'farm' ? farm() : feeding()}
    <p class="muted small help-text">${tr('Gilt für alle Geräte')}${part === 'farm' ? '' : tr(', nur die Anzeige der Waage stellt jedes Gerät selbst ein')}${tr('. Eine laufende Beladung behält die Werte von ihrem Start.')}</p>
    <button class="link" data-action="threshold-defaults">${tr('Vorgaben wiederherstellen')}</button>
    ${actionBar({ ok: tr('Speichern'), okAction: 'threshold-save', cancel: tr('Abbrechen') })}
  </section>`;
}
