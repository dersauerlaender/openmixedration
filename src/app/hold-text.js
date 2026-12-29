// Haltedauer von Ballen-Vorlagen als Text (Schätzung aus dem Kern). Nur Darstellung.

import { dateLocale, tr } from './i18n.js';

const fmt = (/** @type {Intl.DateTimeFormatOptions} */ o) => new Intl.DateTimeFormat('de-DE', { ...o, timeZone: 'Europe/Berlin' });
const clockFmt = fmt({ hour: '2-digit', minute: '2-digit' });
const dayFmt = fmt({ weekday: 'short', day: '2-digit', month: '2-digit' });
const shortTime = (/** @type {string} */ iso) => new Intl.DateTimeFormat(dateLocale(), { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));

/** @param {string} iso */ export const holdClock = (iso) => clockFmt.format(new Date(iso));
/** @param {string} iso */ export const holdDay = (iso) => dayFmt.format(new Date(iso));

/** @param {number} h */
export const hoursWord = (h) => (h < 1 ? tr('unter 1 Stunde') : Math.round(h) === 1 ? tr('1 Stunde') : tr('{count} Stunden', { count: Math.round(h) }));

/** Für die laufende Vorlage: „Wahrscheinlich leer in 37 Stunden um 19:55 Uhr (Mi., 02.12.)“ @param {{emptyAt:string, remainingHours:number, overdue:boolean}} e */
export const holdSentence = (e) => (e.overdue
  ? `Wahrscheinlich seit ${holdClock(e.emptyAt)} Uhr (${holdDay(e.emptyAt)}) leer, vor ${hoursWord(-e.remainingHours)}`
  : `Wahrscheinlich leer in ${hoursWord(e.remainingHours)} um ${holdClock(e.emptyAt)} Uhr (${holdDay(e.emptyAt)})`);

/** Kurz für die Startseite @param {{emptyAt:string, remainingHours:number, overdue:boolean}} e */
export const holdShort = (e) => (e.overdue
  ? tr('wahrscheinlich seit {time} leer', { time: shortTime(e.emptyAt) })
  : tr('wahrscheinlich leer {time}', { time: shortTime(e.emptyAt) }));

/** Für die geplante Vorlage: „Reicht wahrscheinlich 52 Stunden, bis Mi., 02.12. um 19:55 Uhr“ @param {{emptyAt:string, hours:number}} e */
export const holdPlanSentence = (e) => `Reicht wahrscheinlich ${hoursWord(e.hours)}, bis ${holdDay(e.emptyAt)} um ${holdClock(e.emptyAt)} Uhr`;

/** Grundlage der Schätzung @param {{basisCount:number, dmPerAnimalDay:number}} e @param {(x:number)=>string} formatKg */
export const holdBasisText = (e, formatKg) => `${e.basisCount === 1 ? 'dem Verbrauch der letzten Vorlage' : `dem mittleren Verbrauch der letzten ${e.basisCount} Vorlagen`} (${formatKg(e.dmPerAnimalDay)} TM je Tier und Tag)`;

/**
 * Je Gruppe, wenn sie zu verschiedenen Zeiten leer werden: „Bulle Sa. 14:00, Rinder alt So. 03:00“; sonst leer.
 * @param {{groups?:{groupId:string, emptyAt:string}[]}} e @param {(id:string) => string} nameOf
 */
export const holdGroupsText = (e, nameOf) => ((e.groups?.length ?? 0) > 1 && Math.abs(Date.parse(e.groups?.[0].emptyAt ?? '') - Date.parse(e.groups?.[(e.groups?.length ?? 1) - 1].emptyAt ?? '')) >= 3600_000
  ? `Je Trog: ${(e.groups ?? []).map((g) => `${nameOf(g.groupId)} ${shortTime(g.emptyAt)}`).join(', ')}`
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
