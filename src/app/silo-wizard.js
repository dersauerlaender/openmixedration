// Eingabehilfe „Silomaße“: dieselben Felder wie in der Maske (silo-view.js), Abschnitt für Abschnitt.
// Nur Darstellung; Prüfen und Rechnen übernimmt der Kern, Ablauf in wizard-actions.js.

import { reviewBlock, wizardFrame } from './form.js';
import { formatDate } from './format.js';
import { esc } from './home.js';
import { hasHeights, sectionLabel, sectionSvg, siloCutFields, siloLengthFields, siloShapeFields } from './silo-view.js';

/** @typedef {'shape'|'length'|'cut'|'review'} SiloStep */
/** @type {SiloStep[]} */
export const SILO_STEPS = ['shape', 'length', 'cut', 'review'];
/** @param {any} g @returns {Record<SiloStep, string>} */
const titles = (g) => ({ shape: 'Querschnitt', length: hasHeights(g) ? 'Länge und Höhe' : 'Länge', cut: 'Anschnitt und Dichte', review: 'Prüfen und speichern' });

const n = (/** @type {number|undefined} */ x) => (Number.isFinite(x) ? new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(/** @type {number} */ (x)) : '?');

/** Maße des Querschnitts als Text @param {any} g */
function shapeText(g) {
  if (g.section === 'bag') return `Durchmesser ${n(g.diameterM)} m${Number.isFinite(g.bagHeightM) ? `, Höhe liegend ${n(g.bagHeightM)} m` : ''}`;
  if (g.section === 'area') return `${n(g.areaM2)} m²`;
  const chamber = (g.section ?? 'chamber') === 'chamber';
  return [chamber ? `Breite ${n(g.widthM)} m` : `Breite unten ${n(g.widthM)} m, oben ${n(g.topWidthM)} m`, g.section === 'overfilled' ? `Wandhöhe ${n(g.wallHeightM)} m` : '',
    g.crownM > 0 ? `Wölbung ${n(g.crownM * 100)} cm` : ''].filter(Boolean).join(', ');
}

/** @param {any} draft @param {{volumeM3:number|null, storageName:string}} info */
function review(draft, info) {
  const g = draft.geometry;
  const t = titles(g);
  const heights = hasHeights(g) ? (g.heights ?? []).filter((/** @type {any} */ h) => Number.isFinite(h.heightM))
    .map((/** @type {any} */ h) => `<li>${g.mode === 'points' ? `bei ${n(h.atM)} m` : `${n(h.fromM)} bis ${n(h.toM)} m`}: ${n(h.heightM)} m hoch</li>`).join('') : '';
  return `${info.volumeM3 === null ? '' : `<div class="hero"><span class="label">Volumen ${esc(info.storageName)}</span><strong>${n(Math.round(info.volumeM3))} m³</strong></div>`}
    ${reviewBlock(t.shape, `${sectionSvg(g.section ?? 'chamber')}<p><strong>${esc(sectionLabel(g.section ?? 'chamber'))}</strong><br>${shapeText(g)}</p>`, 'wizard-edit', 'shape')}
    ${reviewBlock(t.length, `<p>${n(g.lengthM)} m lang</p>${heights ? `<ul>${heights}</ul>` : ''}`, 'wizard-edit', 'length')}
    ${reviewBlock(t.cut, `<p>Angeschnitten ${g.faceAt === 'end' ? 'am Ende' : 'am Anfang (0 m)'}<br>${Number.isFinite(g.densityKgDmPerM3) ? `Lagerdichte ${n(g.densityKgDmPerM3)} kg TM/m³` : 'Lagerdichte aus der eingelagerten Menge'}<br>Gilt ab ${esc(draft.date ? formatDate(draft.date) : '?')}</p>`, 'wizard-edit', 'cut')}`;
}

/**
 * @param {any} draft Entwurf {date, geometry}
 * @param {{step:SiloStep, fromReview?:boolean, storageName:string, sections:readonly string[], problems:string[], volumeM3:number|null}} info
 */
export function renderSiloWizard(draft, info) {
  const g = draft.geometry;
  const body = {
    shape: () => `<p class="muted small">${esc(info.storageName)}: Wie sieht das Silo von vorn aus? Die Maße gelten, bis es leer ist.</p><div class="form">${siloShapeFields(g, info.sections)}</div>`,
    length: () => `<div class="form">${siloLengthFields(g)}</div>`,
    cut: () => `<div class="form">${siloCutFields(draft)}</div>`,
    review: () => review(draft, info),
  }[info.step];
  return wizardFrame({ no: SILO_STEPS.indexOf(info.step) + 1, count: SILO_STEPS.length, title: titles(g)[info.step], body: body(), problems: info.problems, fromReview: info.fromReview,
    asForm: 'wizard-as-form', next: 'wizard-next', save: { ok: 'Speichern', action: 'save-silo-dims' } });
}
