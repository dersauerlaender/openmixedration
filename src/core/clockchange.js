// Zeitumstellung: Die Stunden bis zur nächsten Fütterung so anpassen, dass danach wieder zur gewohnten Uhrzeit gefüttert wird, sofort oder sanft über
// mehrere Tage. Gerechnet wird nur mit dem Datum der Fütterungen, eine verspätete Fütterung ändert daran nichts.

import { localDate } from './stock.js';
import { berlinDayStart, berlinOffset } from './supplements.js';
import { shiftDate } from './weatherdays.js';

/**
 * @typedef {{gentle:boolean, gentleDays:number, gentleWhen:'before'|'after'}} ClockChangeSettings
 *   gentle: aus = am Tag der Umstellung gleich zur gewohnten Uhrzeit; gentleWhen: in den Tagen davor oder ab dem Tag der Umstellung
 * @typedef {{date:string, shiftMin:number}} ClockChange shiftMin: −60 im März (alles eine Stunde früher), +60 im Oktober
 */

export const GENTLE_DAYS_MIN = 2;
export const GENTLE_DAYS_MAX = 7;
/** @type {Readonly<ClockChangeSettings>} */
export const DEFAULT_CLOCK_CHANGE = Object.freeze({ gentle: false, gentleDays: 6, gentleWhen: 'before' });

/** Fehlende oder ungültige Angaben aus den Vorgaben @param {any} c @returns {ClockChangeSettings} */
export function normalizeClockChange(c) {
  const d = DEFAULT_CLOCK_CHANGE;
  const days = Number.isInteger(c?.gentleDays) ? Math.min(GENTLE_DAYS_MAX, Math.max(GENTLE_DAYS_MIN, c.gentleDays)) : d.gentleDays;
  return { gentle: c?.gentle === true, gentleDays: days, gentleWhen: c?.gentleWhen === 'after' ? 'after' : d.gentleWhen };
}

/** Einstellung aus den Stammdaten @param {any} master */
export const clockChangeOf = (master) => normalizeClockChange(master?.setting?.clockChange);

/** Ganze Tage von a bis b (YYYY-MM-DD) @param {string} a @param {string} b */
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);

/** Zeitumstellungen an den Tagen von `from` bis `to`: Tage mit 23 oder 25 Stunden @param {string} from @param {string} to @returns {ClockChange[]} */
export function clockChanges(from, to) {
  const out = [];
  for (let d = from; d <= to; d = shiftDate(d, 1)) {
    const minutes = (berlinDayStart(shiftDate(d, 1)) - berlinDayStart(d)) / 60e3 - 24 * 60;
    if (minutes) out.push({ date: d, shiftMin: minutes });
  }
  return out;
}

/** Nächste Zeitumstellung ab einem Tag (einschließlich) @param {string} today @returns {ClockChange|undefined} */
export const nextClockChange = (today) => clockChanges(today, shiftDate(today, 370))[0];

/** So viele Minuten der Umstellung sind bei der Fütterung an diesem Tag geschafft @param {string} date @param {ClockChange} change @param {ClockChangeSettings} s */
function minutesDone(date, change, s) {
  const total = Math.abs(change.shiftMin);
  if (!s.gentle) return date >= change.date ? total : 0;
  // davor: am Tag vor der Umstellung fertig; danach: erster Schritt am Tag der Umstellung
  const step = s.gentleWhen === 'before' ? s.gentleDays + 1 - daysBetween(date, change.date) : daysBetween(change.date, date) + 1;
  return Math.round((total * Math.min(s.gentleDays, Math.max(0, step))) / s.gentleDays);
}

/**
 * Stunden bis zur nächsten Fütterung mit Zeitumstellung.
 * @param {string} nowIso @param {number} hours gewählte Stunden nach der Uhr @param {ClockChangeSettings} s
 * @returns {{hours:number, change?:ClockChange, doneMin?:number}} ohne `change` ist nichts anzupassen; doneMin: bei der nächsten Fütterung geschaffte Minuten
 */
export function clockChangeHours(nowIso, hours, s) {
  const now = Date.parse(nowIso);
  const today = localDate(now);
  // Tag der nächsten Fütterung nach der Uhr, also ohne die Stunde, die durch die Umstellung fehlt oder dazukommt
  const next = new Date(now + berlinOffset(now) + hours * 3600e3).toISOString().slice(0, 10);
  let minutes = 0;
  let hit;
  for (const change of clockChanges(shiftDate(today, -GENTLE_DAYS_MAX), shiftDate(next, GENTLE_DAYS_MAX))) {
    const done = minutesDone(next, change, s);
    const step = done - minutesDone(today, change, s);
    if (!step) continue;
    minutes += Math.sign(change.shiftMin) * step;
    hit = { change, doneMin: done };
  }
  const adjusted = hours + minutes / 60;
  return hit && adjusted > 0 ? { hours: adjusted, ...hit } : { hours };
}

/**
 * Uhrzeiten der Fütterung rund um eine Umstellung, für die Vorschau: jeder Tag mit einem Schritt, bei „davor“ auch der Tag der Umstellung.
 * @param {ClockChange} change @param {ClockChangeSettings} s @param {number} usualMin gewohnte Uhrzeit in Minuten nach Mitternacht
 * @returns {{date:string, clockMin:number}[]}
 */
export function clockChangePlan(change, s, usualMin) {
  const first = s.gentle && s.gentleWhen === 'before' ? -s.gentleDays : 0;
  const last = s.gentle && s.gentleWhen === 'after' ? s.gentleDays - 1 : 0;
  const out = [];
  for (let i = first; i <= last; i++) {
    const date = shiftDate(change.date, i);
    const moved = Math.sign(change.shiftMin) * minutesDone(date, change, s);
    out.push({ date, clockMin: usualMin + moved - (date >= change.date ? change.shiftMin : 0) });
  }
  return out;
}

/** So viele Tage vor der Umstellung erinnert die App; die längste sanfte Umstellung beginnt 7 Tage vorher */
export const CLOCK_HINT_DAYS = 14;

/**
 * Erinnerung an die nächste Umstellung, ab 14 Tagen davor bis zum Vortag; danach oder wenn sie für diese Umstellung schon erledigt ist, null.
 * @param {string} today @param {ClockChangeSettings} s @param {string} [seenDate] Tag der Umstellung, für die der Hinweis schon weggetippt wurde
 * @returns {{change:ClockChange, days:number, from:string, to:string}|null} from/to: erster und letzter Tag mit angepasster Uhrzeit, bei „gleich“ der Tag der Umstellung
 */
export function clockChangeHint(today, s, seenDate) {
  const change = clockChanges(shiftDate(today, 1), shiftDate(today, CLOCK_HINT_DAYS))[0];
  if (!change || change.date === seenDate) return null;
  const from = s.gentle && s.gentleWhen === 'before' ? shiftDate(change.date, -s.gentleDays) : change.date;
  const to = !s.gentle ? change.date : s.gentleWhen === 'before' ? shiftDate(change.date, -1) : shiftDate(change.date, s.gentleDays - 1);
  return { change, days: daysBetween(today, change.date), from, to };
}
