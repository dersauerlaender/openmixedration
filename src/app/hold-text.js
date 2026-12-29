// Haltedauer von Ballen-Vorlagen als Text (Schätzung aus dem Kern). Nur Darstellung.

import { dateLocale, tr } from './i18n.js';

const format = (/** @type {string} */ iso, /** @type {Intl.DateTimeFormatOptions} */ o) => new Intl.DateTimeFormat(dateLocale(), { ...o, timeZone: 'Europe/Berlin' }).format(new Date(iso));
const shortTime = (/** @type {string} */ iso) => format(iso, { weekday: 'short', hour: '2-digit', minute: '2-digit' });

/** @param {string} iso */ export const holdClock = (iso) => format(iso, { hour: '2-digit', minute: '2-digit' });
/** @param {string} iso */ export const holdDay = (iso) => format(iso, { weekday: 'short', day: '2-digit', month: '2-digit' });

/** @param {number} h */
export const hoursWord = (h) => (h < 1 ? tr('unter 1 Stunde') : Math.round(h) === 1 ? tr('1 Stunde') : tr('{count} Stunden', { count: Math.round(h) }));

/** Für die laufende Vorlage: „Wahrscheinlich leer in 37 Stunden um 19:55 Uhr (Mi., 02.12.)“ @param {{emptyAt:string, remainingHours:number, overdue:boolean}} e */
export const holdSentence = (e) => (e.overdue
  ? tr('Wahrscheinlich seit {time} Uhr ({day}) leer, vor {duration}', { time: holdClock(e.emptyAt), day: holdDay(e.emptyAt), duration: hoursWord(-e.remainingHours) })
  : tr('Wahrscheinlich leer in {duration} um {time} Uhr ({day})', { time: holdClock(e.emptyAt), day: holdDay(e.emptyAt), duration: hoursWord(e.remainingHours) }));

/** Kurz für die Startseite @param {{emptyAt:string, remainingHours:number, overdue:boolean}} e */
export const holdShort = (e) => (e.overdue
  ? tr('wahrscheinlich seit {time} leer', { time: shortTime(e.emptyAt) })
  : tr('wahrscheinlich leer {time}', { time: shortTime(e.emptyAt) }));

/** Für die geplante Vorlage: „Reicht wahrscheinlich 52 Stunden, bis Mi., 02.12. um 19:55 Uhr“ @param {{emptyAt:string, hours:number}} e */
export const holdPlanSentence = (e) => tr('Reicht wahrscheinlich {duration}, bis {day} um {time} Uhr', { duration: hoursWord(e.hours), day: holdDay(e.emptyAt), time: holdClock(e.emptyAt) });

/** Grundlage der Schätzung @param {{basisCount:number, dmPerAnimalDay:number}} e @param {(x:number)=>string} formatKg */
export const holdBasisText = (e, formatKg) => `${e.basisCount === 1 ? tr('dem Verbrauch der letzten Vorlage') : tr('dem mittleren Verbrauch der letzten {count} Vorlagen', { count: e.basisCount })} (${tr('{kg} TM je Tier und Tag', { kg: formatKg(e.dmPerAnimalDay) })})`;

/**
 * Je Gruppe, wenn sie zu verschiedenen Zeiten leer werden: „Bulle Sa. 14:00, Rinder alt So. 03:00“; sonst leer.
 * @param {{groups?:{groupId:string, emptyAt:string}[]}} e @param {(id:string) => string} nameOf
 */
export const holdGroupsText = (e, nameOf) => ((e.groups?.length ?? 0) > 1 && Math.abs(Date.parse(e.groups?.[0].emptyAt ?? '') - Date.parse(e.groups?.[(e.groups?.length ?? 1) - 1].emptyAt ?? '')) >= 3600_000
  ? tr('Je Trog: {list}', { list: (e.groups ?? []).map((g) => `${nameOf(g.groupId)} ${shortTime(g.emptyAt)}`).join(', ') })
  : '');

/**
 * Virtueller Trog einer Gruppe: „ca. 120 kg FM · leer ca. Sa., 14:00“, „seit ca. Sa., 09:00 leer“ oder ohne Verbrauch
 * „vorgelegt vor 5 h“. @param {import('../core/overview.js').TroughLevel} l @param {number} nowMs @param {(x:number)=>string} formatKg
 */
export const troughLevelText = (l, nowMs, formatKg) => {
  if (l.remainingDmKg === null || !l.emptyAt) return tr('vorgelegt vor {time}, Verbrauch noch unbekannt', { time: hoursWord(Math.max(0, (nowMs - Date.parse(l.fedAt)) / 3600_000)) });
  if (l.empty) return tr('seit ca. {time} leer', { time: shortTime(l.emptyAt) });
  const amount = l.remainingFmKg !== null ? tr('{kg} FM', { kg: formatKg(l.remainingFmKg) }) : tr('{kg} TM', { kg: formatKg(l.remainingDmKg) });
  return tr('ca. {amount} · leer ca. {time}', { amount, time: shortTime(l.emptyAt) });
};
