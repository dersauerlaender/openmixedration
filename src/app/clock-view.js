// Zeitumstellung: Karte und Seite in den Einstellungen, Hinweis beim Start einer Fütterung. Nur Darstellung.

import { clockChangePlan, GENTLE_DAYS_MAX, GENTLE_DAYS_MIN } from '../core/index.js';
import { actionBar } from './form.js';
import { esc } from './home.js';
import { dateLocale, tr } from './i18n.js';

/** @typedef {import('../core/clockchange.js').ClockChangeSettings} ClockChangeSettings */
/** @typedef {import('../core/clockchange.js').ClockChange} ClockChange */

const EXAMPLE_MIN = 7 * 60;
const dateText = (/** @type {string} */ d) => new Intl.DateTimeFormat(dateLocale(), { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));
const clock = (/** @type {number} */ min) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;

/** Stunden mit Minuten: „23 h 50 min“ @param {number} hours */
export function hoursMinutes(hours) {
  const min = Math.round(hours * 60);
  return min % 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min / 60} h`;
}

/** Karte in den Einstellungen @param {ClockChangeSettings} s @param {ClockChange|undefined} next */
export function renderClockCard(s, next) {
  return `<section class="card">
      <h2>${tr('Zeitumstellung')}</h2>
      <p class="small">${s.gentle ? s.gentleWhen === 'before' ? tr('Sanft über {days} Tage, davor', { days: s.gentleDays }) : tr('Sanft über {days} Tage, danach', { days: s.gentleDays }) : tr('Gleich zur gewohnten Uhrzeit')}${next ? ` · ${tr('nächste {date}', { date: esc(dateText(next.date)) })}` : ''}</p>
      <button class="secondary big" data-action="clock-open">${tr('Einstellen')}</button>
    </section>`;
}

/** Einstellungsseite mit Vorschau @param {ClockChangeSettings} d @param {ClockChange|undefined} next */
export function renderClockSettings(d, next) {
  const seg = (/** @type {string} */ field, /** @type {string} */ value, /** @type {string} */ label, /** @type {boolean} */ on) => `<button data-action="clock-set" data-field="${field}" data-value="${value}" class="${on ? 'on' : ''}">${label}</button>`;
  const plan = next ? clockChangePlan(next, d, EXAMPLE_MIN) : [];
  return `<section class="card form">
      <p class="muted small">${tr('Die App passt „Fütterung für“ an, damit du nach der Umstellung wieder zur gewohnten Uhrzeit fütterst. Die Menge ändert sich mit.')}</p>
      <div class="segmented">${seg('gentle', '0', tr('Gleich'), !d.gentle)}${seg('gentle', '1', tr('Sanft'), d.gentle)}</div>
      ${d.gentle ? `
      <div class="field stepper">
        <span class="label">${tr('Tage')}</span>
        <button data-action="clock-days" data-value="-1" aria-label="${tr('Tage verringern')}" ${d.gentleDays <= GENTLE_DAYS_MIN ? 'disabled' : ''}>−</button>
        <output>${d.gentleDays}</output>
        <button data-action="clock-days" data-value="1" aria-label="${tr('Tage erhöhen')}" ${d.gentleDays >= GENTLE_DAYS_MAX ? 'disabled' : ''}>+</button>
      </div>
      <div class="field"><span class="label">${tr('Wann')}</span>
        <div class="segmented">${seg('gentleWhen', 'before', tr('Tage davor'), d.gentleWhen === 'before')}${seg('gentleWhen', 'after', tr('Ab der Umstellung'), d.gentleWhen === 'after')}</div></div>` : ''}
      ${next ? `<h3>${tr('Nächste: {date}{date2}', { date: esc(dateText(next.date)), date2: next.date.slice(0, 4) })}</h3>
      <p class="muted small">${next.shiftMin < 0 ? tr('Die Uhr geht eine Stunde vor.') : tr('Die Uhr geht eine Stunde zurück.')} ${tr('Beispiel, wenn du sonst um {time} Uhr fütterst:', { time: clock(EXAMPLE_MIN) })}</p>
      <table class="summary compact clock-plan"><tbody>${plan.map((x) => `<tr><td>${esc(dateText(x.date))}${x.date === next.date ? ` <span class="muted small">${tr('Umstellung')}</span>` : ''}</td><td class="num">${tr('{time} Uhr', { time: clock(x.clockMin) })}</td></tr>`).join('')}</tbody></table>` : ''}
      <p class="muted small help-text">${tr('Gilt für alle Gruppen mit Mischwagen und alle Geräte. Gibst du die Stunden beim Start frei ein, gelten sie genau so. Beim Nachtragen trägst du die Stunden selbst ein.')}</p>
      ${actionBar({ ok: tr('Speichern'), okAction: 'clock-save', cancel: tr('Abbrechen') })}
    </section>`;
}

/**
 * Hinweis unter „Nächste Fütterung“, leer ohne Anpassung
 * @param {ReturnType<typeof import('../core/clockchange.js').clockChangeHours>} r @param {number} chosen gewählte Stunden
 */
export function renderClockNote(r, chosen) {
  if (!r.change) return '';
  const total = Math.abs(r.change.shiftMin);
  const v = { date: esc(dateText(r.change.date)), hours: hoursMinutes(r.hours), chosen: hoursMinutes(chosen) };
  return `<div class="message small clock-note"><span>${r.doneMin !== undefined && r.doneMin < total ? tr('Zeitumstellung am {date}: gerechnet für {hours} statt {chosen} ({done} von {total} min geschafft).', { ...v, done: r.doneMin, total }) : tr('Zeitumstellung am {date}: gerechnet für {hours} statt {chosen}.', v)}</span>
          <button class="link small" data-action="hours-exact">${tr('Doch {hours}', { hours: hoursMinutes(chosen) })}</button></div>`;
}

/**
 * Erinnerung auf der Startseite, wenn die Umstellung näher rückt
 * @param {ReturnType<typeof import('../core/clockchange.js').clockChangeHint>} h @param {ClockChangeSettings} s
 */
export function renderClockHint(h, s) {
  if (!h) return '';
  const summer = h.change.shiftMin < 0;
  const plan = s.gentle ? tr('Die App verteilt die Stunde von {from} bis {to}', { from: esc(dateText(h.from)), to: esc(dateText(h.to)) })
    : `${summer ? tr('Die Fütterung davor rechnet die App für eine Stunde weniger.') : tr('Die Fütterung davor rechnet die App für eine Stunde mehr.')} ${tr('Auf Wunsch geht es auch sanft über mehrere Tage.')}`;
  return `<section class="message clock-hint">
    <strong>${h.days === 1 ? tr('Zeitumstellung morgen.') : tr('Zeitumstellung in {count} Tagen.', { count: h.days })}</strong> ${summer ? tr('Am {date} geht die Uhr eine Stunde vor.', { date: esc(dateText(h.change.date)) }) : tr('Am {date} geht die Uhr eine Stunde zurück.', { date: esc(dateText(h.change.date)) })} ${plan}
    <div class="row"><button class="secondary" data-action="clock-open">${tr('Einstellen')}</button><button class="secondary" data-action="clock-hint-seen" data-value="${h.change.date}">${tr('Verstanden')}</button></div>
  </section>`;
}
