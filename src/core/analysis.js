// Freie Analyse: bis zu drei Werte je Fütterung oder je Tag, zwei Achsen nach Einheit, CSV-Export.
// Beladestatistik: Genauigkeit je Futtermittel und Beladedauer. Alles aus Ereignissen berechnet.

import { effectiveFeedings } from './events.js';
import { withEffectiveGroups } from './bales.js';
import { feedingConsumption, localDate, stockHistory } from './stock.js';
import { mainGroupDmPerAnimalDay, perAnimalDay, deviationSeverity, periodPreset } from './reports.js';
import { feedingIntake } from './trough.js';
import { feedCosts } from './costs.js';
import { iofcByDay, iofcGroupsOfDay } from './milk.js';
import { milkFromIntake } from './intakemilk.js';
import { milkContentsByDay } from './milkcontents.js';
import { weatherDays } from './weatherdays.js';
import { feedingMixIndex } from './mixindex.js';
import { feedingsWithWagon } from './wagon.js';
import { feedingGroupShares } from './unloading.js';

/**
 * Wählbare Werte. unit: Einheit der Achse ('share' = Anteil 0–1, angezeigt in %). agg: Zusammenfassung je Tag.
 * weather: Wetter des Tages, unabhängig von der Gruppe. milk: Milch und Marge; needsNutrients: nur mit hinterlegten Nährstoffen sinnvoll.
 * @type {readonly {key:string, label:string, unit:'kg'|'%'|'share'|'min'|'Tiere'|'Schaufeln'|'€'|'mm'|'°C'|'THI'|'h'|'Index', agg:'sum'|'mean'|'ratio'|'animalDay'|'last'|'weighted'|'max', needsFeed?:boolean, daily?:boolean, weather?:boolean, milk?:boolean, needsNutrients?:boolean}[]}
 */
export const ANALYSIS_METRICS = Object.freeze([
  { key: 'dmPerAnimalDay', label: 'TM je Tier und Tag (vorgelegt)', unit: 'kg', agg: 'animalDay' },
  { key: 'intakePerAnimalDay', label: 'TM je Tier und Tag (gefressen, nach Futterresten)', unit: 'kg', agg: 'animalDay' },
  { key: 'fmTotal', label: 'FM geladen gesamt', unit: 'kg', agg: 'sum' },
  { key: 'dmTotal', label: 'TM geladen gesamt', unit: 'kg', agg: 'sum' },
  { key: 'deviationFm', label: 'Abweichung FM gesamt', unit: 'share', agg: 'ratio' },
  { key: 'deviationDm', label: 'Abweichung TM gesamt', unit: 'share', agg: 'ratio' },
  { key: 'loadAccuracy', label: 'Beladegenauigkeit (mittlere Abweichung je Futtermittel, Betrag)', unit: 'share', agg: 'mean' },
  { key: 'mixIndex', label: 'Mischindex', unit: 'Index', agg: 'mean' },
  { key: 'loadMinutes', label: 'Beladedauer', unit: 'min', agg: 'mean' },
  { key: 'totalMinutes', label: 'Dauer bis zum Speichern', unit: 'min', agg: 'mean' },
  { key: 'animalCount', label: 'Tierzahl', unit: 'Tiere', agg: 'mean' },
  { key: 'troughFm', label: 'Futterreste', unit: 'kg', agg: 'sum' },
  { key: 'costTotal', label: 'Futterkosten', unit: '€', agg: 'sum' },
  { key: 'costPerAnimalDay', label: 'Futterkosten je Tier und Tag', unit: '€', agg: 'animalDay' },
  { key: 'milkPerCowDay', label: 'Milch je Kuh und Tag (abgeliefert, alle Tiere der Gruppe)', unit: 'kg', agg: 'mean', daily: true, milk: true },
  { key: 'ecmPerCowDay', label: 'ECM je Kuh und Tag (abgeliefert, alle Tiere der Gruppe)', unit: 'kg', agg: 'mean', daily: true, milk: true },
  { key: 'milkedPerCow', label: 'Gemolkene Milch je gemolkener Kuh (Roboter)', unit: 'kg', agg: 'mean', daily: true, milk: true },
  { key: 'milkedEcmPerCow', label: 'Gemolkene ECM je gemolkener Kuh (Roboter)', unit: 'kg', agg: 'mean', daily: true, milk: true },
  { key: 'feedMilk', label: 'Milch aus dem Futter, geschätzt', unit: 'kg', agg: 'mean', daily: true, milk: true, needsNutrients: true },
  { key: 'feedEcm', label: 'ECM aus dem Futter, geschätzt', unit: 'kg', agg: 'mean', daily: true, milk: true, needsNutrients: true },
  { key: 'milkFat', label: 'Fettgehalt der Milch', unit: '%', agg: 'mean', daily: true, milk: true },
  { key: 'milkProtein', label: 'Eiweißgehalt der Milch', unit: '%', agg: 'mean', daily: true, milk: true },
  { key: 'iofcPerCowDay', label: 'IOFC je Kuh und Tag', unit: '€', agg: 'mean', daily: true, milk: true },
  { key: 'iofcHerd', label: 'IOFC Herde', unit: '€', agg: 'sum', daily: true, milk: true },
  { key: 'feedFm', label: 'FM je Futtermittel', unit: 'kg', agg: 'sum', needsFeed: true },
  { key: 'feedDeviation', label: 'Abweichung je Futtermittel', unit: 'share', agg: 'ratio', needsFeed: true },
  { key: 'feedDmFraction', label: 'TS-Gehalt je Futtermittel', unit: 'share', agg: 'mean', needsFeed: true },
  { key: 'stockFm', label: 'Bestand FM je Futtermittel (beim aktuellen TS)', unit: 'kg', agg: 'last', needsFeed: true },
  { key: 'stockDm', label: 'Bestand TM je Futtermittel', unit: 'kg', agg: 'last', needsFeed: true },
  { key: 'scoopFullKg', label: 'Volle Schaufel je Futtermittel (Ø)', unit: 'kg', agg: 'weighted', needsFeed: true },
  { key: 'scoopMaxKg', label: 'Schwerste Schaufel je Futtermittel', unit: 'kg', agg: 'max', needsFeed: true },
  { key: 'scoopMinutes', label: 'Zeit je Schaufel je Futtermittel (Ø)', unit: 'min', agg: 'weighted', needsFeed: true },
  { key: 'scoopCount', label: 'Schaufeln je Futtermittel', unit: 'Schaufeln', agg: 'sum', needsFeed: true },
  { key: 'rainMm', label: 'Regen', unit: 'mm', agg: 'sum', daily: true, weather: true },
  { key: 'et0Mm', label: 'Verdunstung (ET0)', unit: 'mm', agg: 'sum', daily: true, weather: true },
  { key: 'waterBalanceMm', label: 'Regen minus Verdunstung', unit: 'mm', agg: 'sum', daily: true, weather: true },
  { key: 'tempMeanC', label: 'Temperatur, Tagesmittel', unit: '°C', agg: 'mean', daily: true, weather: true },
  { key: 'tempMinC', label: 'Temperatur, Tiefstwert', unit: '°C', agg: 'mean', daily: true, weather: true },
  { key: 'tempMaxC', label: 'Temperatur, Höchstwert', unit: '°C', agg: 'mean', daily: true, weather: true },
  { key: 'thiMean', label: 'Hitzeindex THI, Tagesmittel', unit: 'THI', agg: 'mean', daily: true, weather: true },
  { key: 'thiHours', label: 'Stunden mit THI ab 68', unit: 'h', agg: 'sum', daily: true, weather: true },
]);

const UNIT_LABELS = { kg: 'kg', '%': '%', share: '%', min: 'min', Tiere: 'Tiere', Schaufeln: 'Schaufeln', '€': '€', mm: 'mm', '°C': '°C', THI: 'THI', h: 'h', Index: 'Index' };
const metricOf = (/** @type {string} */ key) => ANALYSIS_METRICS.find((m) => m.key === key);

/** @typedef {{metric:string, feedId?:string}} SeriesSpec */

/** @param {SeriesSpec[]} series @param {'day'|'feeding'} [granularity] @returns {string[]} */
export function validateAnalysis(series, granularity) {
  const problems = [];
  if (!series.length) problems.push('Bitte mindestens einen Wert wählen.');
  if (series.length > 3) problems.push('Höchstens drei Werte auf einmal.');
  const units = new Set(series.map((s) => metricOf(s.metric)?.unit).filter(Boolean));
  if (units.size > 2) problems.push('Höchstens zwei Einheiten auf einmal (eine je Achse).');
  if (series.some((s) => !metricOf(s.metric))) problems.push('Unbekannter Wert.');
  if (granularity === 'feeding' && series.some((s) => metricOf(s.metric)?.daily)) problems.push('Milch, IOFC und Wetter gibt es nur je Tag.');
  if (series.some((s) => metricOf(s.metric)?.needsFeed && !s.feedId)) problems.push('Bitte für jeden Wert je Futtermittel das Futtermittel wählen.');
  return problems;
}

/** Letzter Augenblick eines Tages in Europe/Berlin als ISO-Zeitpunkt @param {string} date */
function endOfLocalDay(date) {
  for (let h = 23; h >= 20; h--) {
    const ms = Date.parse(`${date}T${String(h).padStart(2, '0')}:59:59.999Z`);
    if (localDate(ms) === date && localDate(ms + 1) !== date) return new Date(ms).toISOString();
  }
  return `${date}T23:59:59.999Z`;
}

/** Alle Tage von from bis to @param {string} from @param {string} to */
function days(from, to) {
  const out = [];
  for (let d = new Date(`${from}T12:00:00Z`); d.toISOString().slice(0, 10) <= to && out.length < 3700; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
}

const minutesBetween = (/** @type {string|undefined} */ a, /** @type {string|undefined} */ b) => (a && b ? (Date.parse(b) - Date.parse(a)) / 60e3 : null);

/**
 * Bausteine eines Werts für eine Fütterung: value (Einzelwert) und für die Tagessumme num/den bzw. kg/animalDays.
 * @param {string} metric @param {any} f effektive Fütterung
 * @param {{feedId?:string, intake:Record<string, any>, laterOfGroup:Set<string>, costs?:Record<string, import('./costs.js').FeedingCost>}} ctx
 * @returns {{value:number|null, num?:number, den?:number}}
 */
function feedingValue(metric, f, ctx) {
  const p = f.payload;
  const t = p.totals ?? {};
  const animalDays = p.hours ? (p.animalCount ?? 0) * (p.hours / 24) : 0;
  const items = /** @type {any[]} */ (p.items ?? []);
  switch (metric) {
    case 'dmPerAnimalDay': {
      const v = mainGroupDmPerAnimalDay(p);
      return { value: v, num: v === null ? 0 : v * animalDays, den: v === null ? 0 : animalDays };
    }
    case 'intakePerAnimalDay': {
      const x = ctx.intake[f.event.id];
      if (!x || !ctx.laterOfGroup.has(f.event.id) || !animalDays) return { value: null, num: 0, den: 0 };
      return { value: perAnimalDay(x.intakeDmKg, p), num: x.intakeDmKg, den: animalDays };
    }
    case 'fmTotal': return { value: t.actualFmKg ?? null };
    case 'dmTotal': return { value: t.actualDmKg ?? null };
    case 'deviationFm': return { value: t.deviationFm ?? null, num: t.actualFmKg ?? 0, den: t.targetFmKg ?? 0 };
    case 'deviationDm': return { value: t.deviationDm ?? null, num: t.actualDmKg ?? 0, den: t.targetDmKg ?? 0 };
    case 'loadAccuracy': {
      const ds = items.filter((i) => Number.isFinite(i.deviation) && (i.targetFmKg ?? i.targetDmKg ?? 0) > 0).map((i) => Math.abs(i.deviation));
      return { value: ds.length ? ds.reduce((s, x) => s + x, 0) / ds.length : null };
    }
    case 'mixIndex': return { value: feedingMixIndex(p)?.index ?? null };
    case 'loadMinutes': {
      const ats = (p.steps ?? []).filter((/** @type {any} */ s) => s.kind === 'load').flatMap((/** @type {any} */ s) => (s.readings ?? []).map((/** @type {any} */ r) => r.at)).filter(Boolean).sort();
      return { value: minutesBetween(p.startedAt, ats.at(-1)) };
    }
    case 'totalMinutes': return { value: minutesBetween(p.startedAt, p.completedAt) };
    case 'animalCount': return { value: p.animalCount ?? null };
    case 'troughFm': return { value: p.trough ? p.trough.fmKg ?? 0 : null };
    case 'costTotal': case 'costPerAnimalDay': {
      // Ganz ohne Preis: kein Wert statt 0 €
      const c = ctx.costs?.[f.event.id];
      if (!c || (c.eur <= 0 && c.unpricedFmKg > 0)) return { value: null, num: 0, den: 0 };
      if (metric === 'costTotal') return { value: c.eur };
      // Anteil der Hauptgruppe über ihre Tiertage, wie TM je Tier und Tag
      if (!animalDays) return { value: null, num: 0, den: 0 };
      const eur = c.byGroup[p.groupId] ?? c.eur;
      return { value: perAnimalDay(eur, p), num: eur, den: animalDays };
    }
    case 'feedFm': {
      const kg = feedingConsumption(p)[/** @type {string} */ (ctx.feedId)];
      return { value: kg ?? null };
    }
    case 'feedDeviation': {
      const its = items.filter((i) => i.feedId === ctx.feedId && (i.targetFmKg ?? 0) > 0);
      if (!its.length) return { value: null, num: 0, den: 0 };
      const actual = its.reduce((s, i) => s + i.actualFmKg, 0);
      const target = its.reduce((s, i) => s + i.targetFmKg, 0);
      return { value: actual / target - 1, num: actual, den: target };
    }
    case 'scoopFullKg': case 'scoopMaxKg': case 'scoopMinutes': case 'scoopCount': {
      const sc = feedingScoops(p).filter((x) => x.feedId === ctx.feedId);
      if (!sc.length) return { value: null, num: 0, den: 0 };
      if (metric === 'scoopCount') return { value: sc.length };
      if (metric === 'scoopMaxKg') return { value: Math.max(...sc.map((x) => x.kg)) };
      if (metric === 'scoopFullKg') {
        const full = sc.filter((x) => !x.topUp);
        return { value: full.length ? full.reduce((a, x) => a + x.kg, 0) / full.length : null, num: full.reduce((a, x) => a + x.kg, 0), den: full.length };
      }
      const timed = sc.filter((x) => x.seconds !== null);
      const min = timed.reduce((a, x) => a + /** @type {number} */ (x.seconds), 0) / 60;
      return { value: timed.length ? min / timed.length : null, num: min, den: timed.length };
    }
    case 'feedDmFraction': return { value: p.feeds?.[/** @type {string} */ (ctx.feedId)]?.dmFraction ?? null };
    default: return { value: null };
  }
}

/** Tageswert aus den Bausteinen der Fütterungen eines Tages @param {string} agg @param {{value:number|null, num?:number, den?:number}[]} parts */
function aggregate(agg, parts) {
  const vals = parts.map((x) => x.value).filter((v) => v !== null && Number.isFinite(v));
  if (!vals.length) return null;
  if (agg === 'sum') return vals.reduce((s, v) => s + /** @type {number} */ (v), 0);
  if (agg === 'mean') return vals.reduce((s, v) => s + /** @type {number} */ (v), 0) / vals.length;
  if (agg === 'max') return Math.max(.../** @type {number[]} */ (vals));
  const num = parts.reduce((s, x) => s + (x.num ?? 0), 0);
  const den = parts.reduce((s, x) => s + (x.den ?? 0), 0);
  if (!(den > 0)) return null;
  return agg === 'ratio' ? num / den - 1 : num / den;
}

/**
 * Milch und IOFC eines Tages. Mit Gruppe nur diese (muss laktierend sein), sonst alle laktierenden Gruppen zusammen;
 * „IOFC Herde“ gilt immer für die ganze Herde. Ohne Milch oder Milchpreis kein Wert.
 * @param {string} key @param {import('./milk.js').DayIofc|undefined} day @param {string|undefined} groupId @param {Record<string, any>|undefined} groups
 * @returns {number|null}
 */
function dailyValue(key, day, groupId, groups) {
  if (!day || !day.counted) return null;
  if (key === 'iofcHerd') return iofcGroupsOfDay(day).length && day.herd.revenueEur > 0 ? day.herd.revenueEur - day.herd.feedEur : null;
  if (groupId && !groups?.[groupId]?.lactating) return null;
  // Milch zählt an jedem Tag, IOFC nur an vollständigen
  const byMilk = key === 'milkPerCowDay' || key === 'ecmPerCowDay';
  const list = byMilk ? Object.entries(day.groups).filter(([gid]) => !groupId || gid === groupId).map(([, g]) => g).filter((g) => g.hasMilk) : iofcGroupsOfDay(day, groupId);
  const cows = list.reduce((s, g) => s + g.cowDays, 0);
  if (!(cows > 0)) return null;
  if (key === 'milkPerCowDay') return list.reduce((s, g) => s + g.milkKg, 0) / cows;
  if (key === 'ecmPerCowDay') return list.some((g) => g.noEcm) ? null : list.reduce((s, g) => s + g.ecmKg, 0) / cows;
  const revenue = list.reduce((s, g) => s + g.revenueEur, 0);
  return revenue > 0 ? (revenue - list.reduce((s, g) => s + g.feedEur, 0)) / cows : null;
}

const FEED_MILK = ['milkedPerCow', 'milkedEcmPerCow', 'feedMilk', 'feedEcm'];
const CONTENTS = ['milkFat', 'milkProtein'];

/**
 * Gemolkene und geschätzte Milch eines Tages, mehrere Gruppen nach gemolkenen Kühen gewichtet. Fehlt einer Gruppe der Wert, gibt es keinen.
 * @param {string} key @param {(import('./intakemilk.js').IntakeMilk['days'][number]|undefined)[]} groups @returns {number|null}
 */
function feedMilkValue(key, groups) {
  let sum = 0, cows = 0;
  for (const d of groups) {
    const kg = key.startsWith('milked') ? d?.milked : d?.kg;
    const x = kg === undefined ? undefined : key === 'milkedEcmPerCow' || key === 'feedEcm' ? (d?.ecm === undefined ? undefined : kg * d.ecm) : kg;
    if (x === undefined || !d?.cows) return null;
    sum += x * d.cows; cows += d.cows;
  }
  return cows > 0 ? sum / cows : null;
}

/** Wetter eines Tages, ohne gespeicherten Wert null @param {string} key @param {import('./weatherdays.js').WeatherDay|undefined} day @returns {number|null} */
function weatherValue(key, day) {
  if (key === 'waterBalanceMm') return day?.et0Mm === undefined ? null : day.rainMm - day.et0Mm;
  return /** @type {any} */ (day)?.[key] ?? null;
}

/**
 * Werte für die freie Analyse.
 * @param {import('./events.js').OmrEvent[]} events
 * @param {{from:string, to:string, groupId?:string, granularity:'day'|'feeding', series:SeriesSpec[], feeds:Record<string, any>, storages:Record<string, any>, asOf?:string, groups?:Record<string, any>, today?:string,
 *   intake?:{stock:any, asOf:string, nutrientsOf:Parameters<typeof milkFromIntake>[2]['nutrientsOf'], pastureOn?:Parameters<typeof milkFromIntake>[2]['pastureOn']}}} options
 *   asOf: „jetzt“ für die Futterkosten (aktueller Chargenpreis); ohne Angabe Ende des Zeitraums;
 *   groups (Stammdaten-Gruppen) und today für Milch und IOFC (nur je Tag); intake: Lagerrechnung und Nährstoffe für gemolkene und geschätzte Milch
 */
export function analysisSeries(events, { from, to, groupId, granularity, series, feeds, storages, asOf, groups, today, intake: feedInfo }) {
  // Stunden wie sie zählen: Fressstunden (ohne Zeit mit leerem Trog)
  const all = withEffectiveGroups(effectiveFeedings(events), events).sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : 1));
  const inRange = (/** @type {string} */ at) => { const d = localDate(Date.parse(at)); return d >= from && d <= to; };
  const feedings = all.filter((f) => inRange(f.occurredAt) && (!groupId || f.payload.groupId === groupId) && !f.payload.openEnded);
  const intake = feedingIntake(events);
  // Gefressen ist erst bekannt, wenn die nächste Fütterung der Gruppe nach den Futterresten gefragt hat
  const laterOfGroup = new Set(all.filter((f, i) => all.slice(i + 1).some((g) => g.payload.groupId === f.payload.groupId)).map((f) => f.event.id));
  const feedName = (/** @type {string} */ id) => feeds[id]?.name ?? [...all].reverse().find((f) => f.payload.feeds?.[id])?.payload.feeds[id].name ?? id;
  const units = [...new Set(series.map((s) => metricOf(s.metric)?.unit))];

  const x = granularity === 'feeding'
    ? feedings.map((f) => ({ at: f.occurredAt, date: localDate(Date.parse(f.occurredAt)), feedingId: f.event.id }))
    : days(from, to).map((d) => ({ at: endOfLocalDay(d), date: d }));
  // Bestand: einmal je Zeitpunkt rechnen, für alle gewählten Futtermittel
  const stockFeeds = series.filter((s) => s.metric === 'stockFm' || s.metric === 'stockDm').map((s) => /** @type {string} */ (s.feedId));
  const stocks = stockFeeds.length ? stockHistory(events, { feeds, storages, feedIds: stockFeeds, at: x.map((p) => p.at) }) : [];
  // Futterkosten: einmal für den Zeitraum rechnen
  const costs = series.some((s) => s.metric.startsWith('cost'))
    ? feedCosts(events, { from, to, feeds, storages, asOf: asOf ?? endOfLocalDay(to) }).byFeeding : undefined;

  // Milch und IOFC: je Tag, einmal für den Zeitraum
  const milkGroups = Object.values(groups ?? {}).filter((g) => g.lactating && (groupId ? g.id === groupId : !g.archived));
  const milkDays = series.some((s) => metricOf(s.metric)?.daily && !metricOf(s.metric)?.weather && !FEED_MILK.includes(s.metric) && !CONTENTS.includes(s.metric)) && granularity === 'day' && groups
    ? new Map(iofcByDay(events, { from, to, feeds, storages, groups, asOf: asOf ?? endOfLocalDay(to), today: today ?? to }).days.map((d) => [d.date, d])) : undefined;
  // Gemolkene und aus dem Futter geschätzte Milch: je laktierender Gruppe ein Durchlauf
  const feedMilk = feedInfo && groups && granularity === 'day' && series.some((s) => FEED_MILK.includes(s.metric))
    ? milkGroups.map((g) => {
      const r = milkFromIntake(events, g.id, { from, to, today: today ?? to, groups, feeds, ...feedInfo });
      // Ohne Roboter ist nur die Ablieferung bekannt, nicht die gemolkene Milch
      return new Map(r.days.map((d) => [d.date, r.delivered ? { ...d, milked: undefined } : d]));
    }) : [];
  const contents = granularity === 'day' && series.some((s) => CONTENTS.includes(s.metric)) ? milkGroups.map((g) => milkContentsByDay(events, g.id, { from, to })) : [];
  const mean = (/** @type {number[]} */ xs) => (xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : null);
  const weather = series.some((s) => metricOf(s.metric)?.weather) ? weatherDays(events) : undefined;

  return {
    granularity,
    x,
    series: series.map((s) => {
      const m = /** @type {any} */ (metricOf(s.metric));
      const ctx = { feedId: s.feedId, intake, laterOfGroup, costs };
      /** @type {(number|null)[]} */
      let values;
      if (m.weather) values = x.map((p) => (granularity === 'day' ? weatherValue(m.key, weather?.get(p.date)) : null));
      else if (FEED_MILK.includes(m.key)) values = x.map((p) => feedMilkValue(m.key, feedMilk.map((d) => d.get(p.date))));
      else if (CONTENTS.includes(m.key)) values = x.map((p) => mean(contents.map((c) => c[p.date]).filter(Boolean).map((c) => (m.key === 'milkFat' ? c.fatPercent : c.proteinPercent))));
      else if (m.daily) values = x.map((p) => dailyValue(m.key, milkDays?.get(p.date), groupId, groups));
      else if (m.key === 'stockFm') values = stocks.map((st) => st[/** @type {string} */ (s.feedId)]?.remainingFmKg ?? 0);
      else if (m.key === 'stockDm') values = stocks.map((st) => st[/** @type {string} */ (s.feedId)]?.remainingDmKg ?? 0);
      else if (granularity === 'feeding') values = feedings.map((f) => feedingValue(m.key, f, ctx).value);
      else values = x.map((p) => aggregate(m.agg, feedings.filter((f) => localDate(Date.parse(f.occurredAt)) === p.date).map((f) => feedingValue(m.key, f, ctx))));
      return { metric: m.key, feedId: s.feedId, label: m.needsFeed ? `${m.label}: ${feedName(/** @type {string} */ (s.feedId))}` : m.label, unit: m.unit,
        axis: units.indexOf(m.unit) === 0 ? 'left' : 'right', values };
    }),
  };
}

/**
 * CSV für Tabellenprogramme (deutsche Einstellungen): Semikolon, Dezimalkomma, Anteile in Prozent.
 * @param {ReturnType<typeof analysisSeries>} r
 */
export function analysisCsv(r) {
  const fmtDate = (/** @type {string} */ d) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;
  const fmtTime = (/** @type {string} */ iso) => new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso)).replace(',', '');
  const cell = (/** @type {number|null} */ v, /** @type {string} */ unit) => {
    if (v === null || !Number.isFinite(v)) return '';
    const x = unit === 'share' ? v * 100 : v;
    return String(Number.isInteger(x) ? x : x.toFixed(unit === 'share' ? 2 : 3).replace(/0+$/, '').replace(/\.$/, '')).replace('.', ',');
  };
  const head = [r.granularity === 'feeding' ? 'Zeitpunkt' : 'Datum', ...r.series.map((s) => `${s.label.replace(/;/g, ',')} (${UNIT_LABELS[/** @type {keyof typeof UNIT_LABELS} */ (s.unit)]})`)];
  const rows = r.x.map((p, i) => [r.granularity === 'feeding' ? fmtTime(p.at) : fmtDate(p.date), ...r.series.map((s) => cell(s.values[i], s.unit))].join(';'));
  return `${[head.join(';'), ...rows].join('\n')}\n`;
}

/**
 * Fütterungen mit Mischwagen im Zeitraum; mit Gruppe wie in `feedingReport` alle, an denen sie beteiligt war, auch mitgefüttert.
 * @param {import('./events.js').OmrEvent[]} events @param {{from:string, to:string, groupId?:string}} options
 */
const loadedFeedings = (events, { from, to, groupId }) => feedingsWithWagon(events).filter((f) => {
  const d = localDate(Date.parse(f.occurredAt));
  return d >= from && d <= to && !f.payload.openEnded && (!groupId || feedingGroupShares(f.payload).some((/** @type {any} */ g) => g.groupId === groupId));
});

/**
 * Beladestatistik eines Zeitraums: je Futtermittel Anzahl der Beladungen, mittlere Abweichung (mit Vorzeichen und
 * als Betrag) und Anteil höchstens 3 % daneben (Stufen „sehr gut“ und „gut“); dazu die mittlere Beladedauer.
 * @param {import('./events.js').OmrEvent[]} events @param {{from:string, to:string, groupId?:string, grades?:any}} options
 */
export function loadingStats(events, { from, to, groupId, grades }) {
  const feedings = loadedFeedings(events, { from, to, groupId });
  /** @type {Map<string, {feedId:string, name:string, deviations:number[], targetFmKg:number, actualFmKg:number}>} */
  const byFeed = new Map();
  for (const f of feedings) {
    for (const i of f.payload.items ?? []) {
      if (!i.feedId || !Number.isFinite(i.deviation) || !((i.targetFmKg ?? 0) > 0)) continue;
      const x = byFeed.get(i.feedId) ?? { feedId: i.feedId, name: f.payload.feeds?.[i.feedId]?.name ?? i.feedId, deviations: [], targetFmKg: 0, actualFmKg: 0 };
      x.deviations.push(i.deviation);
      x.targetFmKg += i.targetFmKg;
      x.actualFmKg += i.actualFmKg ?? 0;
      byFeed.set(i.feedId, x);
    }
  }
  const mean = (/** @type {number[]} */ xs) => (xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : null);
  const minutes = feedings.map((f) => feedingValue('loadMinutes', f, { intake: {}, laterOfGroup: new Set() }).value).filter((v) => v !== null && v > 0);
  return {
    feedings: feedings.length,
    meanLoadMinutes: mean(/** @type {number[]} */ (minutes)),
    feeds: [...byFeed.values()].map((x) => ({
      feedId: x.feedId, name: x.name, count: x.deviations.length,
      meanDeviation: /** @type {number} */ (mean(x.deviations)),
      meanAbsDeviation: /** @type {number} */ (mean(x.deviations.map(Math.abs))),
      withinShare: x.deviations.filter((d) => ['excellent', 'good'].includes(deviationSeverity(d, grades))).length / x.deviations.length,
      totalDeviation: x.targetFmKg > 0 ? x.actualFmKg / x.targetFmKg - 1 : null,
    })).sort((a, b) => b.meanAbsDeviation - a.meanAbsDeviation),
  };
}

/** Längere Abstände zwischen zwei Schaufeln sind eine Pause und zählen nicht als Schaufelzeit */
export const SCOOP_PAUSE_SECONDS = 20 * 60;

/**
 * Schaufel-Statistik eines Zeitraums (Fütterungen mit Mischwagen): je Futtermittel Anzahl der Schaufeln, Gewicht im
 * Mittel, als volle Schaufel und höchstes, Zeit je Schaufel und kg je Minute. Eine Schaufel ist eine Waagen-Eingabe mit
 * Zunahme; Feinwaage zählt nicht. Die letzte Schaufel eines Schritts unter der Hälfte der größten ist Nachlegen und
 * zählt nicht als volle Schaufel. Die Zeit einer Schaufel reicht von der vorigen Eingabe, dem Start oder der
 * Bestätigung eines Anweisungs- oder Zeitschritts davor; über 20 Minuten gilt als Pause.
 * @param {import('./events.js').OmrEvent[]} events @param {{from:string, to:string, groupId?:string}} options
 */
export function scoopStats(events, { from, to, groupId }) {
  const feedings = loadedFeedings(events, { from, to, groupId }).filter((f) => !f.payload.baleFeeding);
  /** @type {Map<string, {feedId:string, name:string, kgs:number[], full:number[], topUps:number, loadings:number, seconds:number[], timedKg:number}>} */
  const byFeed = new Map();
  let scoops = 0;
  for (const f of feedings) {
    const seen = new Set();
    for (const sc of feedingScoops(f.payload)) {
      const x = byFeed.get(sc.feedId) ?? { feedId: sc.feedId, name: f.payload.feeds?.[sc.feedId]?.name ?? sc.feedId, kgs: [], full: [], topUps: 0, loadings: 0, seconds: [], timedKg: 0 };
      if (!seen.has(sc.stepId)) { seen.add(sc.stepId); x.loadings += 1; }
      x.kgs.push(sc.kg);
      if (sc.topUp) x.topUps += 1; else x.full.push(sc.kg);
      if (sc.seconds !== null) { x.seconds.push(sc.seconds); x.timedKg += sc.kg; }
      scoops += 1;
      byFeed.set(sc.feedId, x);
    }
  }
  const mean = (/** @type {number[]} */ xs) => (xs.length ? xs.reduce((a, v) => a + v, 0) / xs.length : null);
  const sum = (/** @type {number[]} */ xs) => xs.reduce((a, v) => a + v, 0);
  return {
    feedings: feedings.length,
    scoops,
    feeds: [...byFeed.values()].map((x) => ({
      feedId: x.feedId, name: x.name, scoops: x.kgs.length, loadings: x.loadings, scoopsPerLoading: x.kgs.length / x.loadings,
      meanKg: /** @type {number} */ (mean(x.kgs)), meanFullKg: mean(x.full), maxKg: Math.max(...x.kgs), topUps: x.topUps,
      timedScoops: x.seconds.length, meanSeconds: mean(x.seconds),
      kgPerMinute: x.seconds.length ? x.timedKg / (sum(x.seconds) / 60) : null,
    })).sort((a, b) => b.scoops - a.scoops || a.name.localeCompare(b.name)),
  };
}

/**
 * Schaufeln einer Fütterung: Waagen-Eingaben mit Zunahme, je mit Futtermittel, Gewicht, Zeit (null bei Pause oder
 * unbekannt) und ob sie Nachlegen ist (letzte eines Schritts unter der Hälfte der größten).
 * @param {any} p Inhalt einer Fütterung
 * @returns {{feedId:string, stepId:string, kg:number, seconds:number|null, topUp:boolean}[]}
 */
export function feedingScoops(p) {
  const itemFeed = new Map((p.items ?? []).map((/** @type {any} */ i) => [i.itemId, i.feedId]));
  // Zeitmarken, ab denen die nächste Schaufel zählt: Start, Bestätigung von Anweisungen und Zeitschritten,
  // Feinwaage-Eingaben
  const marks = [p.startedAt, ...(p.steps ?? []).flatMap((/** @type {any} */ s) => [s.confirmedAt, s.stoppedAt, ...(s.readings ?? []).filter((/** @type {any} */ r) => r.kind === 'direct').map((/** @type {any} */ r) => r.at)])]
    .filter(Boolean).map((x) => Date.parse(x));
  let last = -Infinity;
  /** @type {{feedId:string, stepId:string, kg:number, seconds:number|null, topUp:boolean}[]} */
  const out = [];
  for (const s of (p.steps ?? []).filter((/** @type {any} */ x) => x.kind === 'load')) {
    const list = (s.readings ?? []).filter((/** @type {any} */ r) => (r.kind ?? 'scale') === 'scale' && r.fmKg > 0 && r.at);
    if (!list.length) continue;
    const feedId = list[0].feedId ?? itemFeed.get(s.itemId);
    const biggest = Math.max(...list.map((/** @type {any} */ r) => r.fmKg));
    for (const [i, r] of list.entries()) {
      const at = Date.parse(r.at);
      const sec = (at - Math.max(last, ...marks.filter((m) => m <= at))) / 1000;
      last = at;
      if (!feedId || String(feedId).startsWith('@')) continue;
      out.push({ feedId, stepId: s.stepId, kg: r.fmKg, seconds: Number.isFinite(sec) && sec > 0 && sec <= SCOOP_PAUSE_SECONDS ? sec : null,
        topUp: i === list.length - 1 && list.length > 1 && r.fmKg < biggest / 2 });
    }
  }
  return out;
}

/**
 * Einstellungen einer Analyse zum Speichern als Ansicht: Schnellwahl bleibt relativ (z. B. „30 Tage“ bis heute),
 * sonst feste Daten. Auswahl im Diagramm gehört nicht dazu.
 * @param {{preset?:string, from:string, to:string, groupId?:string, granularity:'day'|'feeding', chart:'line'|'bar', dualAxis?:boolean, series:SeriesSpec[]}} a
 */
export function analysisViewConfig(a) {
  return {
    ...(a.preset ? { preset: a.preset } : { from: a.from, to: a.to }),
    groupId: a.groupId ?? '', granularity: a.granularity, chart: a.chart, dualAxis: !!a.dualAxis,
    series: a.series.map((s) => ({ metric: s.metric, ...(s.feedId ? { feedId: s.feedId } : {}) })),
  };
}

/** Gespeicherte Ansicht anwenden @param {ReturnType<typeof analysisViewConfig>} c @param {string} today */
export function applyAnalysisView(c, today) {
  const period = c.preset ? { preset: c.preset, ...periodPreset(/** @type {any} */ (c.preset), today) } : { preset: undefined, from: /** @type {string} */ (c.from), to: /** @type {string} */ (c.to) };
  return { ...period, groupId: c.groupId, granularity: c.granularity, chart: c.chart, dualAxis: c.dualAxis, series: structuredClone(c.series), selected: undefined };
}

/** @param {{name?:string, config:any}} v @returns {string[]} */
export function validateAnalysisView(v) {
  const problems = [];
  if (!v.name?.trim()) problems.push('Bitte einen Namen für die Ansicht angeben.');
  problems.push(...validateAnalysis(v.config?.series ?? [], v.config?.granularity));
  return problems;
}
