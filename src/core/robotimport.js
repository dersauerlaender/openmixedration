// Import von Tageswerten aus der Robotersoftware (z. B. Lely Horizon „Melken – Herde gesamt“ oder „Roboter täglich“) oder der eigenen Vorlage.
// Milch: Ablieferung je Tag geschätzt = Milch gesamt − separierte Milch (`milk.recorded`, Quelle `robot`).
// Kraftfutter: Betriebssumme je Tag und Spalte als Ist-Verbrauch der Zufütterung (`supplement.consumed`, Quelle `robot`).

import { localDate, voidedIds } from './stock.js';
import { animalTimelines } from './milk.js';
import { milkContentEntries, validContents } from './milkcontents.js';

/** @typedef {import('./events.js').OmrEvent} OmrEvent */
/** @typedef {{date:string, totalKg:number, separatedKg:number, cows:number|null, feeds?:Record<string, number>}} RobotDay cows: melkende Kühe, null bei mehreren Robotern oder ohne Angabe; feeds: kg FM je Kraftfutter-Spalte */

/** Spaltenüberschriften je Wert: Lely Horizon und eigene Vorlage (verglichen ohne Groß-/Kleinschreibung) */
const COLUMNS = {
  date: ['datum'],
  robot: ['roboter adresse', 'roboter', 'name herde'],
  total: ['milchertrag gesamt', 'milch gesamt', 'milchproduktion'],
  separated: ['separierte milch', 'milch separiert', 'milchmenge separiert'],
  cows: ['anz. kühe gemolken', 'kühe gemolken', 'anzahl kühe'],
};

/** Kraftfutter-Spalten: „Futteraufnahme 1“ bis „5“ (Lely) oder „Kraftfutter“, „Kraftfutter 2“ … (eigene Vorlage) */
const FEED_COLUMN = /^(futteraufnahme|kraftfutter)( \d+)?$/;

/** Summe über alle Kraftfutter („Herde gesamt“), nur wenn die einzelnen Spalten fehlen */
export const FEED_SUM_COLUMN = 'aufnahme gesamt';

/** Eigene Vorlage (Semikolon, damit Excel sie auf Deutsch richtig öffnet) */
export const ROBOT_TEMPLATE = 'Datum;Milch gesamt;Milch separiert;Kühe gemolken;Kraftfutter;Fett;Eiweiß\r\n';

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

/** Kopfzeile und Zeilen; das Trennzeichen ergibt sich aus der Kopfzeile @param {string} text @returns {{head:string[], rows:string[][]}} */
function readTable(text) {
  const clean = text.replace(/^\ufeff/, '').normalize('NFC');
  const firstLine = clean.split(/\r?\n/, 1)[0];
  const sep = [';', '\t', ','].reduce((a, b) => (firstLine.split(b).length > firstLine.split(a).length ? b : a));
  const [head = [], ...rows] = splitCsv(clean, sep);
  return { head, rows };
}

/**
 * Tabelle der Robotersoftware lesen. Spalten nach Überschrift, Reihenfolge egal; Summenzeilen und Zeilen ohne Datum
 * bleiben außen vor. Mehrere Roboter werden je Tag addiert (Kühe nicht: eine Kuh kann an zwei Robotern melken).
 * Ein Tag mit unlesbarer oder widersprüchlicher Zeile wird ganz ausgelassen und gemeldet.
 * @param {string} text
 * @returns {{days: RobotDay[], feedColumns: string[], problems: string[], notes: string[]}} feedColumns: Kraftfutter-Spalten mit Mengen;
 *   problems: nichts lesbar; notes: Hinweise zu einzelnen Tagen
 */
export function parseRobotTable(text) {
  const { head, rows } = readTable(text);
  const names = head.map((h) => h.toLowerCase());
  const col = Object.fromEntries(Object.entries(COLUMNS).map(([k, list]) => [k, names.findIndex((n) => list.includes(n))]));
  // Lely „Herdenübersicht“: je Gruppe eine Zeile, aber nicht alle Kühe. Die Summe wäre zu niedrig, nur Fett und Eiweiß taugen (`parseMilkContents`)
  if (names.includes('gruppenname') && names[col.total] === 'milchproduktion') col.total = -1;
  const missing = [col.date < 0 ? '„Datum“' : '', col.total < 0 ? '„Milchertrag gesamt“ (oder „Milch gesamt“)' : '', col.separated < 0 ? '„Separierte Milch“ (oder „Milch separiert“)' : ''].filter(Boolean);
  const columns = head.map((label, i) => ({ label, i }));
  const single = columns.filter((c) => FEED_COLUMN.test(names[c.i]));
  const feedCols = single.length ? single : columns.filter((c) => names[c.i] === FEED_SUM_COLUMN);
  if (missing.length) return { days: [], feedColumns: [], problems: [`In der Datei fehlt die Spalte ${missing.join(' und ')}.`], notes: [] };

  /** @type {Map<string, Map<string, {totalKg:number, separatedKg:number, cows:number|null, feeds:Record<string, number>}>>} */
  const byDay = new Map();
  /** @type {Map<string, string>} */
  const bad = new Map();
  /** @type {Set<string>} Tage, deren Kraftfutter nicht lesbar ist; die Milch bleibt */
  const badFeed = new Set();
  for (const r of rows) {
    const date = parseDate(r[col.date]);
    if (!date) continue;
    const totalKg = parseNumber(r[col.total]), separatedKg = parseNumber(r[col.separated]) ?? 0;
    const cows = col.cows >= 0 ? parseNumber(r[col.cows]) : null;
    if (totalKg === null) { bad.set(date, 'keine Milchmenge'); continue; }
    if (Number.isNaN(totalKg) || Number.isNaN(separatedKg)) { bad.set(date, 'Menge nicht lesbar'); continue; }
    if (separatedKg >= totalKg) { bad.set(date, 'separierte Milch nicht kleiner als die Gesamtmenge'); continue; }
    /** @type {Record<string, number>} */
    const feeds = {};
    for (const c of feedCols) {
      const kg = parseNumber(r[c.i]);
      if (Number.isNaN(kg)) badFeed.add(date); else if (kg) feeds[c.label] = kg;
    }
    const robot = col.robot >= 0 ? r[col.robot] ?? '' : '';
    const list = byDay.get(date) ?? new Map();
    const old = list.get(robot);
    if (old && (old.totalKg !== totalKg || old.separatedKg !== separatedKg || JSON.stringify(old.feeds) !== JSON.stringify(feeds))) bad.set(date, 'zwei verschiedene Zeilen');
    list.set(robot, { totalKg, separatedKg, cows: Number.isNaN(cows) ? null : cows, feeds });
    byDay.set(date, list);
  }
  const days = [...byDay].filter(([date]) => !bad.has(date)).map(([date, list]) => {
    const xs = [...list.values()];
    /** @type {Record<string, number>} */
    const feeds = {};
    if (!badFeed.has(date)) for (const x of xs) for (const [k, kg] of Object.entries(x.feeds)) feeds[k] = (feeds[k] ?? 0) + kg;
    return { date, totalKg: xs.reduce((s, x) => s + x.totalKg, 0), separatedKg: xs.reduce((s, x) => s + x.separatedKg, 0), cows: xs.length === 1 ? xs[0].cows : null, ...(Object.keys(feeds).length ? { feeds } : {}) };
  }).sort((a, b) => (a.date < b.date ? -1 : 1));
  const label = (/** @type {string} */ date) => date.split('-').reverse().join('.');
  const notes = [
    ...[...bad].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, why]) => `${label(date)}: ${why}, Tag ausgelassen.`),
    ...[...badFeed].filter((d) => !bad.has(d)).sort().map((d) => `${label(d)}: Kraftfutter nicht lesbar, nur die Milch übernommen.`),
  ];
  return { days, feedColumns: feedCols.map((c) => c.label).filter((k) => days.some((d) => d.feeds?.[k])), problems: days.length ? [] : ['In der Datei steht kein Tag mit lesbarer Milchmenge.'], notes };
}

/** Spalten für Fett und Eiweiß; Milchmenge zum Gewichten: Summe der Zeile vor Menge je Kuh (die Herdenübersicht hat beides) */
const CONTENT_COLUMNS = { date: /^(datum|produktionsdatum)$/, fat: /^(milch)?fett(gehalt)?( ?%| in %)?$/, protein: /^(milch)?eiwei(ß|ss)(gehalt)?( ?%| in %)?$/ };
const CONTENT_WEIGHTS = ['milchproduktion', 'milchertrag gesamt', 'milch gesamt', 'tagesmilchproduktion'];

/**
 * Fett und Eiweiß je Tag aus einer Tabelle mit einer Zeile je Tag, Gruppe oder Kuh, nach Milchmenge gemittelt (Lely Horizon: „Herde gesamt“,
 * „Herdenübersicht“ oder „Kuh täglich“, eigene Vorlage). Zeilen ohne Datum, ohne Milch oder mit unmöglichen Werten bleiben außen vor.
 * @param {string} text
 * @returns {{days:{date:string, fatPercent:number, proteinPercent:number}[], perCow:boolean}} perCow: eine Zeile je Kuh, frühere Tage enthalten dann nur heute vorhandene Kühe
 */
export function parseMilkContents(text) {
  const { head, rows } = readTable(text);
  const names = head.map((h) => h.toLowerCase());
  const at = Object.fromEntries(Object.entries(CONTENT_COLUMNS).map(([k, re]) => [k, names.findIndex((n) => re.test(n))]));
  if (at.date < 0 || at.fat < 0 || at.protein < 0) return { days: [], perCow: false };
  const weightAt = CONTENT_WEIGHTS.map((w) => names.indexOf(w)).find((i) => i >= 0) ?? -1;
  // Prozentwerte haben nie Tausenderpunkte: „4.512“ sind 4,512 %
  const percent = (/** @type {string|undefined} */ s) => { const t = (s ?? '').replace(/[\s%]/g, '').replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN; };
  /** @type {Map<string, {kg:number, fat:number, protein:number}>} */
  const byDay = new Map();
  for (const line of new Set(rows.map((r) => JSON.stringify(r)))) {
    const r = /** @type {string[]} */ (JSON.parse(line));
    const date = parseDate(r[at.date]);
    const x = { fatPercent: percent(r[at.fat]), proteinPercent: percent(r[at.protein]) };
    const kg = weightAt >= 0 ? parseNumber(r[weightAt]) ?? 0 : 1;
    if (!date || !(kg > 0) || !validContents(x)) continue;
    const d = byDay.get(date) ?? { kg: 0, fat: 0, protein: 0 };
    byDay.set(date, { kg: d.kg + kg, fat: d.fat + kg * x.fatPercent, protein: d.protein + kg * x.proteinPercent });
  }
  return { days: [...byDay].map(([date, d]) => ({ date, fatPercent: d.fat / d.kg, proteinPercent: d.protein / d.kg })).sort((a, b) => (a.date < b.date ? -1 : 1)), perCow: names.includes('kuhnummer') };
}

/** Bis zu diesem Unterschied (in Prozentpunkten) gilt ein erneut eingelesener Tag als gleich: Die Robotersoftware rechnet frühere Tage leicht um */
const SAME_CONTENT = 0.03;

/**
 * Fett und Eiweiß aus der Tabelle: neue, geänderte und ausgelassene Tage, Regeln wie bei der Milch. Einträge von Hand bleiben und gehen vor.
 * @param {{date:string, fatPercent:number, proteinPercent:number}[]} days @param {OmrEvent[]} events
 * @param {{today:string, perCow?:boolean}} context perCow: Tabelle je Kuh, füllt nur fehlende Tage (sie ist rückwirkend ungenauer)
 * @returns {{create: {date:string, payload:any}[], replace: {date:string, payload:any, eventIds:string[]}[], same:number, incomplete:number, beforeFeeding:number}}
 */
export function planMilkContents(days, events, { today, perCow = false }) {
  const firstFeeding = firstFeedingDate(events, voidedIds(events));
  const known = milkContentEntries(events).filter((e) => e.payload.source === 'robot');
  /** @type {ReturnType<typeof planMilkContents>} */
  const plan = { create: [], replace: [], same: 0, incomplete: 0, beforeFeeding: 0 };
  for (const { date, fatPercent, proteinPercent } of days) {
    if (date >= today) { plan.incomplete += 1; continue; }
    if (!firstFeeding || date < firstFeeding) { plan.beforeFeeding += 1; continue; }
    const payload = { from: date, to: date, source: 'robot', fatPercent, proteinPercent };
    const old = known.filter((e) => e.payload.from === date);
    if (!old.length) plan.create.push({ date, payload });
    else if (perCow || (old.length === 1 && Math.abs(old[0].payload.fatPercent - fatPercent) <= SAME_CONTENT && Math.abs(old[0].payload.proteinPercent - proteinPercent) <= SAME_CONTENT)) plan.same += 1;
    else plan.replace.push({ date, payload, eventIds: old.map((e) => e.id) });
  }
  return plan;
}

/** Tag der ersten Fütterung in der App, '' ohne @param {OmrEvent[]} events @param {Set<string>} voided */
const firstFeedingDate = (events, voided) => events.filter((e) => e.type === 'feeding.completed' && !voided.has(e.id))
  .map((e) => localDate(Date.parse(e.occurredAt))).sort()[0] ?? '';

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
  const firstFeeding = firstFeedingDate(events, voided);
  /** @type {Map<string, OmrEvent[]>} */
  const known = new Map();
  for (const e of events) {
    if (voided.has(e.id)) continue;
    if (e.type === 'milk.recorded' && e.payload.source === 'robot') known.set(e.payload.from, [...(known.get(e.payload.from) ?? []), e]);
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

/** Nicht stornierte Kraftfutter-Einträge aus der Roboter-Tabelle @param {OmrEvent[]} events */
function robotFeedEvents(events) {
  const voided = voidedIds(events);
  return events.filter((e) => e.type === 'supplement.consumed' && e.payload.source === 'robot' && !voided.has(e.id));
}

/**
 * Vorschlag, welches Futtermittel zu welcher Spalte gehört: wie beim letzten Einlesen; sonst, wenn nur eine Spalte und nur
 * ein Futtermittel an einer Station übrig sind, dieses. '' = nicht übernehmen.
 * @param {string[]} columns @param {OmrEvent[]} events @param {string[]} stationFeedIds Futtermittel an Stationen der aktiven Rationen
 * @returns {Record<string, string>}
 */
export function suggestRobotFeeds(columns, events, stationFeedIds) {
  const known = robotFeedEvents(events).sort((a, b) => (a.recordedAt < b.recordedAt ? 1 : -1));
  /** @type {Record<string, string>} */
  const out = Object.fromEntries(columns.map((c) => [c, known.find((e) => e.payload.columns?.includes(c))?.payload.feedId ?? '']));
  const open = columns.filter((c) => !out[c]);
  const free = [...new Set(stationFeedIds)].filter((id) => !Object.values(out).includes(id));
  if (open.length === 1 && free.length === 1) out[open[0]] = free[0];
  return out;
}

/**
 * Kraftfutter aus der Tabelle als Ist-Verbrauch je Tag. Mehrere Spalten für dasselbe Futtermittel werden addiert.
 * Ausgelassen wie bei der Milch, dazu Tage mit einem Ist-Verbrauch von Hand (`covered`): Zeiträume dürfen sich nicht überschneiden.
 * Wird eine Spalte einem anderen Futtermittel zugeordnet, ersetzt das die früheren Robotereinträge dieser Spalte.
 * Handeinträge lassen sich auf Wunsch ersetzen (`replaceManual`), aber nur, wenn die Tabelle jeden ihrer Tage enthält: Sonst fehlte der Verbrauch der übrigen Tage.
 * @param {RobotDay[]} days @param {OmrEvent[]} events
 * @param {{today:string, feedOfColumn:Record<string, string>, replaceManual?:boolean}} context Futtermittel je Spalte, '' = nicht übernehmen
 * @returns {{create: {date:string, payload:any}[], replace: {date:string, payload:any, eventIds:string[]}[], same:number, covered:string[], manual:{dates:string[], handKg:number, robotKg:number}}}
 *   covered: von Hand eingetragen und ausgelassen; manual: ersetzbare Handeinträge, Summen derselben Tage
 */
export function planRobotFeed(days, events, { today, feedOfColumn, replaceManual = false }) {
  const voided = voidedIds(events);
  const firstFeeding = firstFeedingDate(events, voided);
  const known = robotFeedEvents(events);
  const manual = events.filter((e) => e.type === 'supplement.consumed' && e.payload.source !== 'robot' && !voided.has(e.id));
  /** @type {Set<string>} */
  const covered = new Set();
  /** @type {ReturnType<typeof planRobotFeed>} */
  const plan = { create: [], replace: [], same: 0, covered: [], manual: { dates: [], handKg: 0, robotKg: 0 } };
  /** Je Tag die Mengen je Futtermittel @type {Map<string, Map<string, {fmKg:number, columns:string[]}>>} */
  const table = new Map();
  for (const d of days) {
    if (d.date >= today || !firstFeeding || d.date < firstFeeding) continue;
    /** @type {Map<string, {fmKg:number, columns:string[]}>} */
    const byFeed = new Map();
    for (const [column, kg] of Object.entries(d.feeds ?? {})) {
      const feedId = feedOfColumn[column];
      if (!feedId) continue;
      const x = byFeed.get(feedId) ?? { fmKg: 0, columns: [] };
      byFeed.set(feedId, { fmKg: x.fmKg + kg, columns: [...x.columns, column] });
    }
    table.set(d.date, byFeed);
  }
  const replaceable = new Set(manual.filter((e) => {
    for (let date = e.payload.from; date <= e.payload.to; date = dayAfter(date)) if (!table.get(date)?.has(e.payload.feedId)) return false;
    return true;
  }));
  /** @type {Set<string>} */
  const manualDates = new Set();
  for (const e of replaceable) {
    plan.manual.handKg += e.payload.fmKg;
    for (let date = e.payload.from; date <= e.payload.to; date = dayAfter(date)) { manualDates.add(date); plan.manual.robotKg += table.get(date)?.get(e.payload.feedId)?.fmKg ?? 0; }
  }
  plan.manual.dates = [...manualDates].sort();
  for (const [date, byFeed] of table) {
    for (const [feedId, { fmKg, columns }] of byFeed) {
      const hand = manual.filter((e) => e.payload.feedId === feedId && e.payload.from <= date && e.payload.to >= date);
      if (hand.some((e) => !replaceManual || !replaceable.has(e))) { covered.add(date); continue; }
      const payload = { feedId, from: date, to: date, fmKg, source: 'robot', columns };
      const old = known.filter((e) => e.payload.from === date && (e.payload.feedId === feedId || e.payload.columns?.some((/** @type {string} */ c) => columns.includes(c))));
      if (!old.length && !hand.length) plan.create.push({ date, payload });
      else if (!hand.length && old.length === 1 && old[0].payload.feedId === feedId && old[0].payload.fmKg === fmKg) plan.same += 1;
      else plan.replace.push({ date, payload, eventIds: [...old, ...hand].map((e) => e.id) });
    }
  }
  plan.covered = [...covered].sort();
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

/** Folgetag @param {string} date */
const dayAfter = (date) => new Date(Date.parse(`${date}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * Hinweis, wenn sich die Zahl der melkenden Kühe laut Roboter geändert hat, die Tierzahl der laktierenden Gruppen seither aber
 * nicht. Verglichen wird nur die Änderung, nie die Zahl selbst: in der Gruppe können Tiere ohne Milch mitlaufen.
 * Bezug ist die Kuhzahl bei der letzten Änderung der Tierzahl (bis zum Folgetag, weil der Roboter oft erst dann nachzieht)
 * oder die zuletzt mit „Passt so“ bestätigte.
 * @param {OmrEvent[]} events @param {Record<string, {id:string, name:string, animalCount?:number, lactating?:boolean, archived?:boolean}>} groups
 * @param {{date:string, cows:number}|null} [confirmed] bestätigter Stand: letzter Robotertag und Kuhzahl
 * @returns {{cows:number, before:number, since:string, date:string, groups:{id:string, name:string, animalCount:number}[]}|null} date: letzter Robotertag
 */
export function robotCowChange(events, groups, confirmed = null) {
  const lactating = Object.values(groups).filter((g) => g.lactating && !g.archived);
  const voided = voidedIds(events);
  const days = events.filter((e) => e.type === 'milk.recorded' && e.payload.source === 'robot' && e.payload.robot?.cows > 0 && !voided.has(e.id))
    .map((e) => ({ date: /** @type {string} */ (e.payload.from), cows: /** @type {number} */ (e.payload.robot.cows) })).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!lactating.length || !days.length) return null;
  const timelines = animalTimelines(events);
  const changed = lactating.flatMap((g) => (timelines.get(g.id) ?? []).map((x) => x.day)).sort().at(-1) ?? '';
  const before = confirmed && confirmed.date >= changed
    ? confirmed.cows
    : (changed && days.filter((d) => d.date <= dayAfter(changed)).at(-1) || days[0]).cows;
  const last = days[days.length - 1];
  if (last.cows === before) return null;
  let since = last.date;
  for (const d of [...days].reverse()) { if (d.cows !== last.cows) break; since = d.date; }
  return { cows: last.cows, before, since, date: last.date, groups: lactating.map((g) => ({ id: g.id, name: g.name, animalCount: g.animalCount ?? 0 })) };
}
