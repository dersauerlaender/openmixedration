// Wetter je Tag: Tageswerte bilden, fehlende Tage finden, Abfragen bündeln
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analysisCsv, analysisSeries, dmWithWeather, validateAnalysis, weatherSummary, dailyWeather, EVENT_TYPES, journalEntries, makeEvent, mergeEcowitt, missingWeatherDays, parseBrightSky, parseEcowitt, parseOpenMeteo, temperatureHumidityIndex, validateEvent, weatherBlocks, weatherDayAt, weatherDays, weatherRequestUrl } from '../src/core/index.js';
import { fetchWeatherDays } from '../src/app/weather-fetch.js';
import { renderWeatherReport } from '../src/app/weather-view.js';

const HOUR = 3600e3;
/** Stundenwerte: der Zeitstempel ist das Ende der Stunde */
const hours = (from, n, make) => Array.from({ length: n }, (_, i) => ({ at: new Date(Date.parse(from) + i * HOUR).toISOString(), precipitationMm: 0, et0Mm: 0.1, sunshineMin: 30, tempC: 10, humidity: 80, ...make?.(i) }));
let n = 0;
const ev = (type, occurredAt, payload, recordedAt = occurredAt) => makeEvent({ id: `0195d000-0000-7000-8000-${String(++n).padStart(12, '0')}`, type, deviceId: 'd', occurredAt, recordedAt, payload });
const day = (date, extra = {}, recordedAt) => ev(EVENT_TYPES.weatherDayRecorded, weatherDayAt(date), { date, source: 'open-meteo', rainMm: 1, ...extra }, recordedAt);

test('Der Tag geht von Mitternacht bis Mitternacht in Deutschland, der Wert um 0 Uhr gehört zum Vortag', () => {
  // Winter: Der 10.11. reicht von 23:00 UTC am 9. bis 23:00 UTC am 10.
  const s = hours('2026-11-09T21:00:00.000Z', 30, (i) => ({ precipitationMm: i === 2 ? 5 : i === 3 ? 2 : i === 26 ? 3 : i === 27 ? 9 : 0 }));
  const [d] = dailyWeather(s, ['2026-11-10'], 'open-meteo');
  assert.equal(d.rainMm, 5);
  assert.equal(d.et0Mm, 2.4);
  assert.equal(d.sunshineH, 12);
  assert.equal(weatherDayAt('2026-11-10'), '2026-11-10T22:59:59.999Z');
});

test('Zeitumstellung: Der Tag hat 23 bzw. 25 Stunden', () => {
  const spring = dailyWeather(hours('2027-03-27T20:00:00.000Z', 40), ['2027-03-28'], 'open-meteo')[0];
  const autumn = dailyWeather(hours('2026-10-24T20:00:00.000Z', 40), ['2026-10-25'], 'open-meteo')[0];
  assert.equal(spring.et0Mm, 2.3);
  assert.equal(autumn.et0Mm, 2.5);
});

test('Temperatur, Feuchte und THI', () => {
  const s = hours('2026-07-09T22:00:00.000Z', 25, (i) => ({ tempC: i > 12 ? 30 : 10, humidity: 50 }));
  const [d] = dailyWeather(s, ['2026-07-10'], 'open-meteo');
  assert.deepEqual([d.tempMinC, d.tempMaxC, d.tempMeanC, d.humidityMean, d.thiHours], [10, 30, 20, 50, 12]);
  // 1,8 × 30 + 32 − (0,55 − 0,275) × (54 − 26) = 78,3
  assert.ok(Math.abs(temperatureHumidityIndex(30, 50) - 78.3) < 1e-9);
  assert.equal(d.thiMax, 78.3);
});

test('Unvollständige Tage werden nicht gespeichert; fehlt nur eine Größe, fehlt nur sie', () => {
  const full = hours('2026-11-09T23:00:00.000Z', 25);
  assert.deepEqual(dailyWeather(full.slice(0, 20), ['2026-11-10'], 'x'), []);
  assert.deepEqual(dailyWeather(full.map((h, i) => (i > 5 && i < 12 ? { ...h, rainMissing: true } : h)), ['2026-11-10'], 'x'), []);
  const noEt0 = dailyWeather(full.map((h) => ({ ...h, et0Mm: null, tempC: undefined })), ['2026-11-10'], 'bright-sky')[0];
  assert.deepEqual(noEt0, { date: '2026-11-10', source: 'bright-sky', rainMm: 0, sunshineH: 12, humidityMean: 80 });
  // Lücke von 6 Stunden mitten im Tag
  assert.deepEqual(dailyWeather(full.filter((_, i) => i < 8 || i > 13), ['2026-11-10'], 'x'), []);
});

test('Dienste liefern Temperatur und Feuchte, ein fehlender Regenwert wird vermerkt', () => {
  const om = parseOpenMeteo({ hourly: { time: ['2026-11-10T01:00', '2026-11-10T02:00'], precipitation: [1, null], temperature_2m: [4, 5], relative_humidity_2m: [90, 91] } });
  assert.deepEqual([om[0].tempC, om[0].humidity, om[0].rainMissing, om[1].rainMissing], [4, 90, undefined, true]);
  assert.equal(parseBrightSky({ weather: [{ timestamp: '2026-11-10T01:00:00+00:00', precipitation: 0, temperature: -3, relative_humidity: 88 }] })[0].tempC, -3);
  assert.match(weatherRequestUrl({ provider: 'open-meteo', latitude: 51, longitude: 8 }, '2026-11-10T00:00:00.000Z', '2026-11-11T00:00:00.000Z'), /temperature_2m/);
});

test('Eigene Station: Regen aus dem Zähler über ganze Tage, Temperatur auch ohne Standort, 30-Minuten-Werte zählen ab ihrem Beginn', async () => {
  const from = '2026-11-09T23:00:00.000Z', to = '2026-11-10T23:00:00.000Z';
  const rain = {}, temp = {}, humidity = {};
  // Zeitstempel = Beginn des Abschnitts; 0,1 mm je Abschnitt
  for (let t = Date.parse(from) - 3 * HOUR, k = 0; t < Date.parse(to) + 2 * HOUR; t += HOUR / 2, k++) { rain[t / 1000] = String(100 + k * 0.1); temp[t / 1000] = '5'; humidity[t / 1000] = '70'; }
  const json = { code: 0, data: { rainfall: { yearly: { unit: 'mm', list: rain } }, outdoor: { temperature: { list: temp }, humidity: { list: humidity } } } };
  const urls = [];
  const series = await fetchWeatherDays({ provider: 'ecowitt', applicationKey: 'a', apiKey: 'b', mac: 'AA:BB:CC:DD:EE:FF' }, from, to, { fetchFn: /** @type {any} */ (async (u) => { urls.push(new URL(u)); return { ok: true, json: async () => json }; }) });
  assert.equal(urls.length, 1);
  assert.equal(urls[0].searchParams.get('cycle_type'), '30min');
  assert.deepEqual(dailyWeather(series, ['2026-11-10'], 'ecowitt'), [{ date: '2026-11-10', source: 'ecowitt', rainMm: 4.8, tempMinC: 5, tempMeanC: 5, tempMaxC: 5, humidityMean: 70, thiMean: series.length ? Math.round(temperatureHumidityIndex(5, 70) * 10) / 10 : 0, thiMax: Math.round(temperatureHumidityIndex(5, 70) * 10) / 10, thiHours: 0 }]);
  assert.equal(parseEcowitt(mergeEcowitt(json, null, HOUR / 2))[0].et0Mm, null);
  await assert.rejects(fetchWeatherDays({ provider: 'ecowitt', applicationKey: 'geheim', apiKey: 'b', mac: 'AA:BB:CC:DD:EE:FF' }, from, to, { fetchFn: /** @type {any} */ (async () => ({ ok: true, json: async () => ({ code: 40010, msg: 'Illegal key' }) })) }), (e) => /40010/.test(e.message) && !/geheim/.test(e.message));
});

test('Gespeicherte Tage: die eigene Station geht vor, sonst der zuletzt erfasste; stornierte zählen nicht; nicht im Protokoll', () => {
  const own = day('2026-11-10', { source: 'ecowitt', rainMm: 7 }, '2026-11-11T05:00:00.000Z');
  const events = [own, day('2026-11-10', { rainMm: 3 }, '2026-11-12T05:00:00.000Z'), day('2026-11-09', { rainMm: 1 }, '2026-11-10T05:00:00.000Z'), day('2026-11-09', { rainMm: 2 }, '2026-11-10T06:00:00.000Z')];
  for (const e of events) assert.equal(validateEvent(e), null);
  const d = weatherDays(events);
  assert.deepEqual([...d].map(([k, x]) => [k, x.rainMm]), [['2026-11-09', 2], ['2026-11-10', 7]]);
  assert.equal(weatherDays([...events, ev(EVENT_TYPES.entryVoided, '2026-11-13T05:00:00.000Z', { eventId: own.id })]).get('2026-11-10')?.rainMm, 3);
  assert.deepEqual(journalEntries(events), []);
});

test('Fehlende Tage: ab der ersten Fütterung bis zum letzten abgeschlossenen Tag, neueste zuerst', () => {
  const feeding = ev(EVENT_TYPES.feedingCompleted, '2026-11-08T06:00:00.000Z', {});
  const events = [feeding, day('2026-11-10')];
  const now = '2026-11-12T06:00:00.000Z';
  assert.deepEqual(missingWeatherDays(events, { source: 'open-meteo', now }), ['2026-11-11', '2026-11-09', '2026-11-08']);
  assert.deepEqual(missingWeatherDays(events, { source: 'open-meteo', now, tried: ['2026-11-09'] }), ['2026-11-11', '2026-11-08']);
  // Kurz nach Mitternacht hat der Dienst die letzten Stunden noch nicht
  assert.equal(missingWeatherDays(events, { source: 'open-meteo', now: '2026-11-11T23:30:00.000Z' })[0], '2026-11-09');
  // Die eigene Station ersetzt den Wetterdienst, aber nicht umgekehrt
  assert.ok(missingWeatherDays(events, { source: 'ecowitt', now }).includes('2026-11-10'));
  assert.ok(!missingWeatherDays([feeding, day('2026-11-10', { source: 'ecowitt' })], { source: 'open-meteo', now }).includes('2026-11-10'));
  assert.deepEqual(missingWeatherDays([], { source: 'open-meteo', now }), []);
  assert.equal(missingWeatherDays([ev(EVENT_TYPES.feedingCompleted, '2025-01-01T06:00:00.000Z', {})], { source: 'open-meteo', now }).length, 89);
});

test('Abfragen bündeln: bei der eigenen Station höchstens 6 Tage, damit es bei 30-Minuten-Werten bleibt', () => {
  const dates = Array.from({ length: 14 }, (_, i) => `2026-11-${String(20 - i).padStart(2, '0')}`).filter((d) => d !== '2026-11-18');
  const blocks = weatherBlocks(dates, 'ecowitt');
  assert.deepEqual(blocks.flatMap((b) => b.dates), dates);
  assert.deepEqual(blocks.map((b) => b.dates.length), [5, 6, 2]);
  assert.equal(blocks[0].from, '2026-11-14T23:00:00.000Z');
  assert.equal(blocks[0].to, '2026-11-20T23:00:00.000Z');
  assert.equal(new URL(weatherRequestUrl({ provider: 'ecowitt', mac: 'AABBCCDDEEFF' }, blocks[1].from, blocks[1].to)).searchParams.get('cycle_type'), '30min');
  assert.equal(weatherBlocks(dates, 'bright-sky').length, 1);
});

test('Auswertung: Summen nur über Tage mit Wert, ohne Tage keine Karte', () => {
  const days = weatherDays([day('2026-11-08', { rainMm: 50 }), day('2026-11-10', { rainMm: 4, et0Mm: 1, tempMinC: -2, tempMeanC: 3, tempMaxC: 8, thiHours: 0 }), day('2026-11-11', { rainMm: 0.4, tempMinC: 1, tempMeanC: 5, tempMaxC: 9, thiHours: 2 })]);
  const w = weatherSummary(days, '2026-11-09', '2026-11-12');
  assert.ok(w);
  assert.deepEqual([w.days, w.rainDays, w.et0Mm, w.et0Days, w.tempMinC, w.tempMeanC, w.tempMaxC, w.heatDays, w.heatHours], [2, 1, 1, 1, -2, 4, 9, 1, 2]);
  assert.ok(Math.abs(w.rainMm - 4.4) < 1e-9);
  assert.equal(weatherSummary(days, '2026-12-01', '2026-12-02'), null);
  const html = renderWeatherReport(w, [], { totalDays: 4, feedName: (x) => x, storageName: (x) => x });
  assert.match(html, /4,4 mm/);
  assert.match(html, /an 1 von 2 Tagen/); // Verdunstung unvollständig: kein Saldo
  assert.match(html, /2 von 4 Tagen/);
  assert.equal(renderWeatherReport(null, [], { totalDays: 4, feedName: (x) => x, storageName: (x) => x }), '');
});

test('TS-Messungen neben dem Wetter: seit der vorigen Messung im selben wetteroffenen Lager, ohne Schätzungen', () => {
  const dmEv = (date, dmFraction, extra = {}) => ev(EVENT_TYPES.dmMeasured, `${date}T09:00:00.000Z`, { feedId: 'gras', storageId: 'aussen', method: 'microwave', dmFraction, validFrom: `${date}T09:00:00.000Z`, ...extra });
  const events = [day('2026-11-08', { rainMm: 9, et0Mm: 9 }), day('2026-11-09', { rainMm: 3, et0Mm: 0.5 }), day('2026-11-10', { rainMm: 2, et0Mm: 0.4 }), day('2026-11-11', { rainMm: 7, et0Mm: 0.3 }),
    dmEv('2026-11-09', 0.3), dmEv('2026-11-10', 0.35, { method: 'estimate', reason: 'sun' }), dmEv('2026-11-11', 0.28), dmEv('2026-11-13', 0.27),
    dmEv('2026-11-09', 0.4, { storageId: 'halle' }), dmEv('2026-11-11', 0.4, { storageId: 'halle' }), dmEv('2026-11-09', 0.5, { feedId: 'mais', storageId: undefined }), dmEv('2026-11-11', 0.5, { feedId: 'mais', storageId: undefined })];
  const o = { from: '2026-11-01', to: '2026-11-30', storages: { aussen: { weatherExposed: true }, halle: {} } };
  const r = dmWithWeather(events, weatherDays(events), o);
  assert.deepEqual(r.map((x) => [x.date, x.since, x.rainMm, x.et0Mm === null ? null : Math.round(x.et0Mm * 10) / 10, Math.round(x.change * 100)]), [['2026-11-13', '2026-11-11', null, null, -1], ['2026-11-11', '2026-11-09', 5, 0.9, -2]]);
  assert.equal(dmWithWeather(events, weatherDays(events), { ...o, exposedFeedIds: ['mais'] }).length, 3);
  assert.equal(dmWithWeather(events, weatherDays(events), { ...o, from: '2026-11-12' }).length, 1);
});

test('Freie Analyse: Wetter je Tag, unabhängig von der Gruppe, Lücken ohne Wert', () => {
  const events = [day('2026-11-10', { rainMm: 4, et0Mm: 1.5, tempMinC: -2 }), day('2026-11-11', { rainMm: 1 })];
  const series = [{ metric: 'rainMm' }, { metric: 'waterBalanceMm' }, { metric: 'tempMinC' }];
  assert.deepEqual(validateAnalysis(series, 'day'), []);
  assert.match(validateAnalysis(series, 'feeding').join(), /Wetter gibt es nur je Tag/);
  const r = analysisSeries(events, { from: '2026-11-10', to: '2026-11-12', groupId: 'egal', granularity: 'day', series, feeds: {}, storages: {} });
  assert.deepEqual(r.series.map((s) => s.values), [[4, 1, null], [2.5, null, null], [-2, null, null]]);
  assert.match(analysisCsv(r), /Regen \(mm\);Regen minus Verdunstung \(mm\);Temperatur, Tiefstwert \(°C\)\n10\.11\.2026;4;2,5;-2/);
});
