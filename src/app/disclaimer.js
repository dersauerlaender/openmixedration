// Hinweis an jeder Rechenempfehlung der App. Immer sichtbar, nie hinter „? Erklärung“ (deshalb ohne Klasse help-text).
import { tr } from './i18n.js';

export const planDisclaimer = () => tr('Rechnerische Empfehlung ohne Gewähr, keine Fütterungsberatung. Vor dem Füttern bitte von einer Fachperson prüfen lassen.');
export const PDF_DISCLAIMER = 'Rechnerische Auswertung ohne Gewähr, keine Fütterungsberatung. Vor dem Füttern bitte von einer Fachperson prüfen lassen.';

/** Direkt über dem Knopf zum Übernehmen */
export const renderDisclaimer = () => `<p class="small disclaimer"><strong>${tr('Bitte prüfen:')}</strong> ${planDisclaimer()}</p>`;
