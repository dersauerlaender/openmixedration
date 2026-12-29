// Kalendertermin „Futter leer“: Karte in der Rechnung zur Reichweite, kurzer Hinweis für Lager und Startseite. Nur Darstellung.

import { formatDate } from './format.js';
import { esc } from './home.js';
import { tr } from './i18n.js';

/** @typedef {NonNullable<ReturnType<typeof import('../core/appointment.js').appointmentState>>} AppointmentState */

const shiftText = (/** @type {number} */ days) => (Math.abs(days) === 1 ? (days < 0 ? tr('1 Tag früher') : tr('1 Tag später')) : days < 0 ? tr('{count} Tage früher', { count: -days }) : tr('{count} Tage später', { count: days }));

/** Abweichung in einer Zeile @param {AppointmentState} a */
export const appointmentText = (a) => `Termin ${formatDate(a.date)}: jetzt ${shiftText(a.shiftDays ?? 0)} leer`;

/** Hinweise auf der Startseite @param {{name:string, feedId:string, group?:string, appointment:AppointmentState}[]} items */
export const renderAppointmentHints = (items) => items.map((x) => `<div class="message reminder"><span>${tr('{name}: jetzt leer am {date}, {shift} als im Kalendertermin.', { name: esc(x.name), date: esc(formatDate(x.appointment.emptyOn ?? '')), shift: shiftText(x.appointment.shiftDays ?? 0) })}</span>
    <button class="secondary" data-action="range-detail" ${x.group ? `data-group="${esc(x.group)}"` : `data-feed="${esc(x.feedId)}"`}>${tr('Ansehen')}</button></div>`).join('');

/** Karte „Kalender“ @param {{emptyOn:string|null, today:string, appointment:AppointmentState|null}} info */
export function renderCalendarCard({ emptyOn, today, appointment: a }) {
  const possible = !!emptyOn && emptyOn > today;
  if (!a && !possible) return '';
  const status = !a ? '' : a.moved ? `<div class="message reminder"><span>${esc(appointmentText(a))}.</span></div>`
    : `<p>Termin am <strong>${esc(formatDate(a.date))}</strong> erstellt.${a.shiftDays ? ` Jetzt leer am ${esc(formatDate(a.emptyOn ?? ''))}.` : ''}</p>`;
  const label = !a ? `Termin am ${formatDate(emptyOn ?? '')} erstellen` : a.date === emptyOn ? 'Termin erneut öffnen' : `Termin auf ${formatDate(emptyOn ?? '')} verschieben`;
  return `<section class="card"><h2>Kalender</h2>
    ${status}
    <div class="row">${possible ? `<button class="${!a || a.moved ? 'primary' : 'secondary'}" data-action="appointment-save">${esc(label)}</button>` : ''}
    ${a ? '<button class="secondary" data-action="appointment-forget">Nicht mehr merken</button>' : ''}</div>
    <p class="muted small help-text">Die App speichert eine Kalenderdatei. Öffne sie und bestätige den Termin in deinem Kalender. Er liegt auf dem Tag, an dem das Futter leer ist, mit Erinnerungen 1 Woche, 4 Tage und 3 Tage vorher; manche Kalender nehmen stattdessen ihre eigenen. Verschiebt sich der Tag um mindestens 2 Tage (bei mehr als 20 Tagen Restzeit um 10 %), weist die App auf der Startseite darauf hin. Deinen Kalender kann sie nicht lesen oder selbst ändern: Steht nach dem Verschieben der alte Termin noch da, lösche ihn dort.</p>
  </section>`;
}
