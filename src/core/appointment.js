// Kalendertermin „Futter leer“: Datei für den Kalender (iCalendar, RFC 5545) und der Vergleich mit der jetzigen Reichweite.
// Gemerkt wird der Termin am Futtermittel (`emptyAppointment`), bei austauschbaren an jedem davon.

import { shiftDate } from './transition.js';

/** @typedef {{date:string, uid:string, sequence:number}} EmptyAppointment date: Tag des Termins (YYYY-MM-DD); uid und sequence erkennt der Kalender als denselben Termin wieder */

const daysFrom = (/** @type {string} */ a, /** @type {string} */ b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/** Erinnern ab so vielen Tagen Abweichung, bei langer Restzeit ab diesem Anteil davon */
const MIN_SHIFT_DAYS = 2;
const SHIFT_SHARE = 0.1;

/**
 * Gemerkter Termin eines Futtermittels (oder austauschbarer zusammen) und wie weit das Leer-Datum inzwischen davon abweicht.
 * Vergangene Termine zählen nicht.
 * @param {any} r Zeile aus `combineRanges` @param {Record<string, any>} feeds @param {string} today
 * @returns {(EmptyAppointment & {emptyOn:string|null, shiftDays:number|null, moved:boolean})|null} shiftDays negativ = früher leer als im Termin
 */
export function appointmentState(r, feeds, today) {
  /** @type {EmptyAppointment|undefined} */
  const a = (r.members ?? [r]).map((/** @type {any} */ m) => feeds[m.feedId]?.emptyAppointment).filter((/** @type {any} */ x) => x?.date >= today)
    .sort((/** @type {any} */ x, /** @type {any} */ y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.sequence - y.sequence)).at(-1);
  if (!a) return null;
  const emptyOn = r.emptyOn ?? null;
  if (!emptyOn) return { ...a, emptyOn, shiftDays: null, moved: false };
  const shiftDays = daysFrom(a.date, emptyOn);
  const left = daysFrom(today, emptyOn < a.date ? emptyOn : a.date);
  return { ...a, emptyOn, shiftDays, moved: Math.abs(shiftDays) >= Math.max(MIN_SHIFT_DAYS, left * SHIFT_SHARE) };
}

/** Neuer oder verschobener Termin: Ein laufender behält seine Kennung @param {EmptyAppointment|null} previous @param {string} date @param {string} newUid @returns {EmptyAppointment} */
export const nextAppointment = (previous, date, newUid) => (previous ? { date, uid: previous.uid, sequence: previous.sequence + 1 } : { date, uid: newUid, sequence: 0 });

const icsText = (/** @type {string} */ s) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n');

/** Zeilen über 75 Byte umbrechen, ohne ein Zeichen zu teilen @param {string} line */
function fold(line) {
  const bytes = new TextEncoder();
  let out = '';
  let size = 0;
  for (const ch of line) {
    const n = bytes.encode(ch).length;
    if (size + n > 75) { out += '\r\n '; size = 1; }
    out += ch;
    size += n;
  }
  return out;
}

/** Erinnerungen, gerechnet ab 0 Uhr des Termins: 1 Woche vorher um 12 Uhr, 4 und 3 Tage vorher um 6 Uhr */
const ALARMS = ['-P6DT12H', '-P3DT18H', '-P2DT18H'];

/**
 * Kalenderdatei mit einem ganztägigen Termin
 * @param {{appointment:EmptyAppointment, title:string, description:string, createdAt:string}} input createdAt: ISO-Zeitpunkt in UTC
 */
export function calendarFile({ appointment: a, title, description, createdAt }) {
  const day = (/** @type {string} */ d) => d.replaceAll('-', '');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//OpenMixedRation//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', `UID:${a.uid}@openmixedration`, `SEQUENCE:${a.sequence}`, `DTSTAMP:${createdAt.slice(0, 19).replace(/[-:]/g, '')}Z`,
    `DTSTART;VALUE=DATE:${day(a.date)}`, `DTEND;VALUE=DATE:${day(shiftDate(a.date, 1))}`,
    `SUMMARY:${icsText(title)}`, `DESCRIPTION:${icsText(description)}`, 'TRANSP:TRANSPARENT',
    ...ALARMS.flatMap((t) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(title)}`, `TRIGGER:${t}`, 'END:VALARM']),
    'END:VEVENT', 'END:VCALENDAR',
  ].map(fold).join('\r\n') + '\r\n';
}
