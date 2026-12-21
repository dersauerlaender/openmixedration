// Import von Tageswerten aus der Robotersoftware (z. B. Lely Horizon „Roboter täglich“) oder der eigenen Vorlage.
// Milch: Ablieferung je Tag geschätzt = Milch gesamt − separierte Milch (`milk.recorded`, Quelle `robot`).

import { localDate, voidedIds } from './stock.js';

/** @typedef {import('./events.js').OmrEvent} OmrEvent */
/** @typedef {{date:string, totalKg:number, separatedKg:number, cows:number|null}} RobotDay cows: melkende Kühe, null bei mehreren Robotern oder ohne Angabe */

/** Spaltenüberschriften je Wert: Lely Horizon und eigene Vorlage (verglichen ohne Groß-/Kleinschreibung) */
const COLUMNS = {
  date: ['datum'],
  robot: ['roboter adresse', 'roboter'],
  total: ['milchertrag gesamt', 'milch gesamt'],
  separated: ['separierte milch', 'milch separiert'],
  cows: ['anz. kühe gemolken', 'kühe gemolken'],
};

/** Eigene Vorlage (Semikolon, damit Excel sie auf Deutsch richtig öffnet) */
export const ROBOT_TEMPLATE = 'Datum;Milch gesamt;Milch separiert;Kühe gemolken\r\n';

/** CSV zerlegen, Anführungszeichen beachten @param {string} text @param {string} sep @returns {string[][]} */
function splitCsv(text, sep) {
  /** @type {string[][]} */ const rows = [];
  /** @type {string[]} */ let row = [];
  let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell.trim()); cell = ''; }
    else if (c === '\n' || c === '\r') { row.push(cell.trim()); cell = ''; if (row.some(Boolean)) rows.push(row); row = []; }
    else cell += c;
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

/** Zahl mit Komma oder Punkt, auch mit Tausendertrennung („1.828,0“, „1.828“). Leer = null, unlesbar = NaN. @param {string|undefined} s */
function parseNumber(s) {
  let t = (s ?? '').replace(/[\s\u00a0]/g, '');
  if (!t) return null;
  const comma = t.lastIndexOf(','), dot = t.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) t = comma > dot ? t.replaceAll('.', '').replace(',', '.') : t.replaceAll(',', '');
  else if (comma >= 0) t = t.replace(',', '.');
  else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(t)) t = t.replaceAll('.', '');
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}

/** `JJJJ-MM-TT` oder `TT.MM.JJJJ`, sonst null @param {string|undefined} s */
function parseDate(s) {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? ''), de = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s ?? '');
  if (!iso && !de) return null;
  const out = iso ? iso[0] : de ? `${de[3]}-${de[2].padStart(2, '0')}-${de[1].padStart(2, '0')}` : '';
  const ms = Date.parse(`${out}T12:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === out ? out : null;
}

/**
 * Tabelle der Robotersoftware lesen. Spalten nach Überschrift, Reihenfolge egal; Summenzeilen und Zeilen ohne Datum
 * bleiben außen vor. Mehrere Roboter werden je Tag addiert (Kühe nicht: eine Kuh kann an zwei Robotern melken).
 * Ein Tag mit unlesbarer oder widersprüchlicher Zeile wird ganz ausgelassen und gemeldet.
 * @param {string} text
 * @returns {{days: RobotDay[], problems: string[], notes: string[]}} problems: nichts lesbar; notes: Hinweise zu einzelnen Tagen
 */
export function parseRobotTable(text) {
  const clean = text.replace(/^\ufeff/, '').normalize('NFC');
  const firstLine = clean.split(/\r?\n/, 1)[0];
  const sep = [';', '\t', ','].reduce((a, b) => (firstLine.split(b).length > firstLine.split(a).length ? b : a));
  const [head = [], ...rows] = splitCsv(clean, sep);
  const names = head.map((h) => h.toLowerCase());
  const col = Object.fromEntries(Object.entries(COLUMNS).map(([k, list]) => [k, names.findIndex((n) => list.includes(n))]));
  const missing = [col.date < 0 ? '„Datum“' : '', col.total < 0 ? '„Milchertrag gesamt“ (oder „Milch gesamt“)' : '', col.separated < 0 ? '„Separierte Milch“ (oder „Milch separiert“)' : ''].filter(Boolean);
  if (missing.length) return { days: [], problems: [`In der Datei fehlt die Spalte ${missing.join(' und ')}.`], notes: [] };

  /** @type {Map<string, Map<string, {totalKg:number, separatedKg:number, cows:number|null}>>} */
  const byDay = new Map();
  /** @type {Map<string, string>} */
  const bad = new Map();
  for (const r of rows) {
    const date = parseDate(r[col.date]);
    if (!date) continue;
    const totalKg = parseNumber(r[col.total]), separatedKg = parseNumber(r[col.separated]) ?? 0;
    const cows = col.cows >= 0 ? parseNumber(r[col.cows]) : null;
    if (totalKg === null) { bad.set(date, 'keine Milchmenge'); continue; }
    if (Number.isNaN(totalKg) || Number.isNaN(separatedKg)) { bad.set(date, 'Menge nicht lesbar'); continue; }
    if (separatedKg >= totalKg) { bad.set(date, 'separierte Milch nicht kleiner als die Gesamtmenge'); continue; }
    const robot = col.robot >= 0 ? r[col.robot] ?? '' : '';
    const list = byDay.get(date) ?? new Map();
    const old = list.get(robot);
    if (old && (old.totalKg !== totalKg || old.separatedKg !== separatedKg)) bad.set(date, 'zwei verschiedene Zeilen');
    list.set(robot, { totalKg, separatedKg, cows: Number.isNaN(cows) ? null : cows });
    byDay.set(date, list);
  }
  const days = [...byDay].filter(([date]) => !bad.has(date)).map(([date, list]) => {
    const xs = [...list.values()];
    return { date, totalKg: xs.reduce((s, x) => s + x.totalKg, 0), separatedKg: xs.reduce((s, x) => s + x.separatedKg, 0), cows: xs.length === 1 ? xs[0].cows : null };
  }).sort((a, b) => (a.date < b.date ? -1 : 1));
  const notes = [...bad].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, why]) => `${date.split('-').reverse().join('.')}: ${why}, Tag ausgelassen.`);
  return { days, problems: days.length ? [] : ['In der Datei steht kein Tag mit lesbarer Milchmenge.'], notes };
}

/** Geschätzte Ablieferung eines Tags in kg @param {RobotDay} d */
export const estimatedDeliveryKg = (d) => d.totalKg - d.separatedKg;

/**
 * Was beim Einlesen passiert: neue Tage, geänderte Tage (alter Robotereintrag wird storniert) und ausgelassene Tage.
 * Ausgelassen: heute und später (unvollständig), gleiche Werte und Tage vor der ersten Fütterung in der App
 * (Milch ohne Futterkosten ergäbe einen zu hohen IOFC). Einträge von Hand bleiben unberührt.
 * @param {RobotDay[]} days @param {OmrEvent[]} events @param {{today:string}} context
 * @returns {{create: {date:string, payload:any}[], replace: {date:string, payload:any, eventIds:string[]}[], same:number, incomplete:number, beforeFeeding:number}}
 */
export function planRobotImport(days, events, { today }) {
  const voided = voidedIds(events);
  let firstFeeding = '';
  /** @type {Map<string, OmrEvent[]>} */
  const known = new Map();
  for (const e of events) {
    if (voided.has(e.id)) continue;
    if (e.type === 'feeding.completed') {
      const d = localDate(Date.parse(e.occurredAt));
      if (!firstFeeding || d < firstFeeding) firstFeeding = d;
    } else if (e.type === 'milk.recorded' && e.payload.source === 'robot') known.set(e.payload.from, [...(known.get(e.payload.from) ?? []), e]);
  }
  /** @type {ReturnType<typeof planRobotImport>} */
  const plan = { create: [], replace: [], same: 0, incomplete: 0, beforeFeeding: 0 };
  for (const d of days) {
    if (d.date >= today) { plan.incomplete += 1; continue; }
    if (!firstFeeding || d.date < firstFeeding) { plan.beforeFeeding += 1; continue; }
    const robot = { totalKg: d.totalKg, separatedKg: d.separatedKg, ...(d.cows === null ? {} : { cows: d.cows }) };
    const payload = { from: d.date, to: d.date, source: 'robot', totalKg: estimatedDeliveryKg(d), robot };
    const old = known.get(d.date) ?? [];
    const equal = (/** @type {OmrEvent} */ e) => e.payload.robot?.totalKg === robot.totalKg && e.payload.robot?.separatedKg === robot.separatedKg && e.payload.robot?.cows === robot.cows;
    if (!old.length) plan.create.push({ date: d.date, payload });
    else if (old.length === 1 && equal(old[0])) plan.same += 1;
    else plan.replace.push({ date: d.date, payload, eventIds: old.map((e) => e.id) });
  }
  return plan;
}

/**
 * Roboterschätzung gegen Milchwagen: nur Milchwagen-Einträge für alle laktierenden (oder die einzige laktierende
 * Gruppe) mit Gesamtmenge, deren Tage alle einen Roboterwert haben.
 * @param {OmrEvent[]} events @param {Record<string, {id:string, lactating?:boolean, archived?:boolean}>} groups
 * @returns {{count:number, tankerKg:number, robotKg:number, deviation:number}|null} deviation: Anteil, 0,01 = Roboter 1 % höher
 */
export function robotTankerDeviation(events, groups) {
  const voided = voidedIds(events);
  const milk = events.filter((e) => e.type === 'milk.recorded' && !voided.has(e.id));
  const robot = new Map(milk.filter((e) => e.payload.source === 'robot').map((e) => [e.payload.from, e.payload.totalKg]));
  const lactating = Object.values(groups).filter((g) => g.lactating && !g.archived);
  let count = 0, tankerKg = 0, robotKg = 0;
  for (const { payload: p } of milk) {
    if (p.source !== 'tanker' || !(p.totalKg > 0) || (p.groupId && !(lactating.length === 1 && lactating[0].id === p.groupId))) continue;
    let sum = 0, complete = true;
    for (let ms = Date.parse(`${p.from}T12:00:00Z`); ms <= Date.parse(`${p.to}T12:00:00Z`); ms += 86_400_000) {
      const kg = robot.get(new Date(ms).toISOString().slice(0, 10));
      if (kg === undefined) { complete = false; break; }
      sum += kg;
    }
    if (!complete) continue;
    count += 1; tankerKg += p.totalKg; robotKg += sum;
  }
  return count ? { count, tankerKg, robotKg, deviation: robotKg / tankerKg - 1 } : null;
}
