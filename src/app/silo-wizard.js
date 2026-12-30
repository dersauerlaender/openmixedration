// Eingabehilfe „Silomaße“: dieselben Felder wie in der Maske (silo-view.js), Abschnitt für Abschnitt.
// Nur Darstellung; Prüfen und Rechnen übernimmt der Kern, Ablauf in wizard-actions.js.

import { tr } from './i18n.js';
import { reviewBlock, wizardFrame } from './form.js';
import { formatDate } from './format.js';
import { esc } from './home.js';
import { hasHeights, sectionLabel, sectionSvg, siloCutFields, siloLengthFields, siloShapeFields } from './silo-view.js';

/** @typedef {'shape'|'length'|'cut'|'review'} SiloStep */
/** @type {SiloStep[]} */
export const SILO_STEPS = ['shape', 'length', 'cut', 'review'];
/** @param {any} g @returns {Record<SiloStep, string>} */
const titles = (g) => ({ shape: tr('Querschnitt'), length: hasHeights(g) ? tr('Länge und Höhe') : tr('Länge'), cut: tr('Anschnitt und Dichte'), review: tr('Prüfen und speichern') });

const n = (/** @type {number|undefined} */ x) => (Number.isFinite(x) ? new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(/** @type {number} */ (x)) : '?');

/** Maße des Querschnitts als Text @param {any} g */
function shapeText(g) {
  if (g.section === 'bag') return `${tr('Durchmesser {count} m', { count: n(g.diameterM) })}${Number.isFinite(g.bagHeightM) ? `, ${tr('Höhe liegend {count} m', { count: n(g.bagHeightM) })}` : ''}`;
  if (g.section === 'area') return `${n(g.areaM2)} m²`;
  const chamber = (g.section ?? 'chamber') === 'chamber';
  return [chamber ? tr('Breite {count} m', { count: n(g.widthM) }) : tr('Breite unten {count} m, oben {top} m', { count: n(g.widthM), top: n(g.topWidthM) }), g.section === 'overfilled' ? tr('Wandhöhe {count} m', { count: n(g.wallHeightM) }) : '',
    g.crownM > 0 ? tr('Wölbung {count} cm', { count: n(g.crownM * 100) }) : ''].filter(Boolean).join(', ');
}

/** @param {any} draft @param {{volumeM3:number|null, storageName:string}} info */
function review(draft, info) {
  const g = draft.geometry;
  const t = titles(g);
  const heights = hasHeights(g) ? (g.heights ?? []).filter((/** @type {any} */ h) => Number.isFinite(h.heightM))
    .map((/** @type {any} */ h) => `<li>${g.mode === 'points' ? tr('bei {count} m', { count: n(h.atM) }) : tr('{from} bis {to} m', { from: n(h.fromM), to: n(h.toM) })}: ${tr('{height} m hoch', { height: n(h.heightM) })}</li>`).join('') : '';
  return `${info.volumeM3 === null ? '' : `<div class="hero"><span class="label">${tr('Volumen {name}', { name: esc(info.storageName) })}</span><strong>${n(Math.round(info.volumeM3))} m³</strong></div>`}
    ${reviewBlock(t.shape, `${sectionSvg(g.section ?? 'chamber')}<p><strong>${esc(sectionLabel(g.section ?? 'chamber'))}</strong><br>${shapeText(g)}</p>`, 'wizard-edit', 'shape')}
    ${reviewBlock(t.length, `<p>${tr('{count} m lang', { count: n(g.lengthM) })}</p>${heights ? `<ul>${heights}</ul>` : ''}`, 'wizard-edit', 'length')}
    ${reviewBlock(t.cut, `<p>${g.faceAt === 'end' ? tr('Angeschnitten am Ende') : tr('Angeschnitten am Anfang (0 m)')}<br>${Number.isFinite(g.densityKgDmPerM3) ? tr('Lagerdichte {count} kg TM/m³', { count: n(g.densityKgDmPerM3) }) : tr('Lagerdichte aus der eingelagerten Menge')}<br>${tr('Gilt ab {date}', { date: esc(draft.date ? formatDate(draft.date) : '?') })}</p>`, 'wizard-edit', 'cut')}`;
}

/**
 * @param {any} draft Entwurf {date, geometry}
 * @param {{step:SiloStep, fromReview?:boolean, storageName:string, sections:readonly string[], problems:string[], volumeM3:number|null}} info
 */
export function renderSiloWizard(draft, info) {
  const g = draft.geometry;
  const body = {
    shape: () => `<p class="muted small">${tr('{name}: Wie sieht das Silo von vorn aus? Die Maße gelten, bis es leer ist.', { name: esc(info.storageName) })}</p><div class="form">${siloShapeFields(g, info.sections)}</div>`,
    length: () => `<div class="form">${siloLengthFields(g)}</div>`,
    cut: () => `<div class="form">${siloCutFields(draft)}</div>`,
    review: () => review(draft, info),
  }[info.step];
  return wizardFrame({ no: SILO_STEPS.indexOf(info.step) + 1, count: SILO_STEPS.length, title: titles(g)[info.step], body: body(), problems: info.problems, fromReview: info.fromReview,
    asForm: 'wizard-as-form', next: 'wizard-next', save: { ok: tr('Speichern'), action: 'save-silo-dims' } });
}
