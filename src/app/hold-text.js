// Haltedauer von Ballen-Vorlagen als Text (Schätzung aus dem Kern). Nur Darstellung.

const fmt = (/** @type {Intl.DateTimeFormatOptions} */ o) => new Intl.DateTimeFormat('de-DE', { ...o, timeZone: 'Europe/Berlin' });
const clockFmt = fmt({ hour: '2-digit', minute: '2-digit' });
const dayFmt = fmt({ weekday: 'short', day: '2-digit', month: '2-digit' });
const shortFmt = fmt({ weekday: 'short', hour: '2-digit', minute: '2-digit' });

/** @param {string} iso */ export const holdClock = (iso) => clockFmt.format(new Date(iso));
/** @param {string} iso */ export const holdDay = (iso) => dayFmt.format(new Date(iso));

/** @param {number} h */
export const hoursWord = (h) => (h < 1 ? 'unter 1 Stunde' : `${Math.round(h)} ${Math.round(h) === 1 ? 'Stunde' : 'Stunden'}`);

/** Für die laufende Vorlage: „Wahrscheinlich leer in 37 Stunden um 19:55 Uhr (Mi., 02.12.)“ @param {{emptyAt:string, remainingHours:number, overdue:boolean}} e */
export const holdSentence = (e) => (e.overdue
  ? `Wahrscheinlich seit ${holdClock(e.emptyAt)} Uhr (${holdDay(e.emptyAt)}) leer, vor ${hoursWord(-e.remainingHours)}`
  : `Wahrscheinlich leer in ${hoursWord(e.remainingHours)} um ${holdClock(e.emptyAt)} Uhr (${holdDay(e.emptyAt)})`);

/** Kurz für die Startseite @param {{emptyAt:string, remainingHours:number, overdue:boolean}} e */
export const holdShort = (e) => (e.overdue
  ? `wahrscheinlich seit ${shortFmt.format(new Date(e.emptyAt))} leer`
  : `wahrscheinlich leer ${shortFmt.format(new Date(e.emptyAt))}`);

/** Für die geplante Vorlage: „Reicht wahrscheinlich 52 Stunden, bis Mi., 02.12. um 19:55 Uhr“ @param {{emptyAt:string, hours:number}} e */
export const holdPlanSentence = (e) => `Reicht wahrscheinlich ${hoursWord(e.hours)}, bis ${holdDay(e.emptyAt)} um ${holdClock(e.emptyAt)} Uhr`;

/** Grundlage der Schätzung @param {{basisCount:number, dmPerAnimalDay:number}} e @param {(x:number)=>string} formatKg */
export const holdBasisText = (e, formatKg) => `${e.basisCount === 1 ? 'dem Verbrauch der letzten Vorlage' : `dem mittleren Verbrauch der letzten ${e.basisCount} Vorlagen`} (${formatKg(e.dmPerAnimalDay)} TM je Tier und Tag)`;
