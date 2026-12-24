// Wetter: Antworten offener Dienste einlesen, Summen seit der letzten Fütterung, Hinweise für wetteroffene Silos
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseOpenMeteo, parseBrightSky, weatherBetween, weatherHints, DEFAULT_WEATHER_THRESHOLDS } from '../src/core/index.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);

const openMeteo = {
  hourly: {
    time: ['2026-11-28T06:00', '2026-11-28T07:00', '2026-11-28T08:00', '2026-11-28T09:00'],
    precipitation: [0, 1.5, 4.5, 0.2],
    et0_fao_evapotranspiration: [0.01, 0.02, 0.05, 0.1],
    sunshine_duration: [0, 0, 1800, 3600],
  },
};

test('parseOpenMeteo: Stundenwerte in UTC mit Niederschlag, Verdunstung und Sonnenminuten', () => {
  const s = parseOpenMeteo(openMeteo);
  assert.equal(s.length, 4);
  assert.deepEqual(s[2], { at: '2026-11-28T08:00:00.000Z', precipitationMm: 4.5, et0Mm: 0.05, sunshineMin: 30 });
});

test('parseBrightSky: Messwerte des DWD, Verdunstung fehlt', () => {
  const s = parseBrightSky({ weather: [{ timestamp: '2026-11-28T08:00:00+00:00', precipitation: 2, sunshine: 45 }, { timestamp: '2026-11-28T09:00:00+00:00', precipitation: null, sunshine: null }] });
  assert.deepEqual(s[0], { at: '2026-11-28T08:00:00.000Z', precipitationMm: 2, et0Mm: null, sunshineMin: 45 });
  assert.equal(s[1].precipitationMm, 0);
});

test('weatherBetween: Summen ab der Stunde nach „von“, mit Abdeckung', () => {
  const s = parseOpenMeteo(openMeteo);
  const w = weatherBetween(s, '2026-11-28T06:30:00.000Z', '2026-11-28T09:59:00.000Z');
  close(w.precipitationMm, 1.5 + 4.5 + 0.2);
  close(w.et0Mm, 0.17);
  close(w.sunshineH, 1.5);
  assert.equal(w.hours, 3);
  assert.equal(weatherBetween([], '2026-11-28T06:30:00.000Z', '2026-11-28T09:59:00.000Z').hours, 0);
});

test('weatherHints: Regen und hohe Verdunstung je wetteroffenem Silo, unterdrückt nach neuerer TS-Angabe', () => {
  const series = parseOpenMeteo(openMeteo);
  const exposed = [{ feedId: 'gras', storageId: 'aussen', lastDmAt: '2026-11-20T08:00:00.000Z' }, { feedId: 'ps', storageId: 'aussen2', lastDmAt: '2026-11-28T09:30:00.000Z' }];
  const hints = weatherHints({ series, since: '2026-11-28T06:30:00.000Z', until: '2026-11-28T10:00:00.000Z', exposed, thresholds: DEFAULT_WEATHER_THRESHOLDS });
  assert.deepEqual(hints.map((h) => [h.kind, h.feedId]), [['rain', 'gras']]);
  close(hints[0].precipitationMm, 6.2);
  // Trocken und warm: Verdunstung über der Schwelle (TS zuletzt im Juni angegeben)
  const june = [{ feedId: 'gras', storageId: 'aussen', lastDmAt: '2026-06-20T08:00:00.000Z' }];
  const dry = parseOpenMeteo({ hourly: { time: ['2026-07-01T10:00', '2026-07-01T11:00'], precipitation: [0, 0], et0_fao_evapotranspiration: [2, 1.5], sunshine_duration: [3600, 3600] } });
  const h2 = weatherHints({ series: dry, since: '2026-07-01T09:00:00.000Z', until: '2026-07-01T12:00:00.000Z', exposed: june, thresholds: DEFAULT_WEATHER_THRESHOLDS });
  assert.deepEqual(h2.map((h) => h.kind), ['dry']);
  close(h2[0].et0Mm, 3.5);
  // Ohne Verdunstung (Bright Sky) zählt die Sonnenscheindauer
  const sunny = dry.map((x) => ({ ...x, et0Mm: null }));
  const h3 = weatherHints({ series: sunny, since: '2026-07-01T09:00:00.000Z', until: '2026-07-01T12:00:00.000Z', exposed: june, thresholds: { ...DEFAULT_WEATHER_THRESHOLDS, sunshineH: 2 } });
  assert.deepEqual(h3.map((h) => h.kind), ['dry']);
});

import { weatherRequestUrl, validateWeatherSettings, weatherExposure } from '../src/core/index.js';

test('weatherRequestUrl: nur Koordinaten und Zeitraum, keine Schlüssel', () => {
  const om = new URL(weatherRequestUrl({ provider: 'open-meteo', latitude: 51.2, longitude: 8.5 }, '2026-11-27T05:00:00.000Z', '2026-11-29T10:00:00.000Z'));
  assert.equal(om.origin, 'https://api.open-meteo.com');
  assert.equal(om.searchParams.get('latitude'), '51.2');
  assert.equal(om.searchParams.get('start_date'), '2026-11-27');
  assert.equal(om.searchParams.get('end_date'), '2026-11-29');
  assert.equal(om.searchParams.get('timezone'), 'UTC');
  assert.match(om.searchParams.get('hourly') ?? '', /precipitation/);
  const bs = new URL(weatherRequestUrl({ provider: 'bright-sky', latitude: 51.2, longitude: 8.5 }, '2026-11-27T05:00:00.000Z', '2026-11-29T10:00:00.000Z'));
  assert.equal(bs.origin, 'https://api.brightsky.dev');
  assert.equal(bs.searchParams.get('date'), '2026-11-27T05:00:00.000Z');
});

test('validateWeatherSettings: Koordinaten nötig und im gültigen Bereich', () => {
  assert.deepEqual(validateWeatherSettings({ enabled: true, provider: 'open-meteo', latitude: 51.2, longitude: 8.5 }), []);
  assert.equal(validateWeatherSettings({ enabled: true, provider: 'open-meteo' }).length, 1);
  assert.equal(validateWeatherSettings({ enabled: true, provider: 'open-meteo', latitude: 95, longitude: 8.5 }).length, 1);
  assert.equal(validateWeatherSettings({ enabled: true, provider: 'x', latitude: 51, longitude: 8 }).length, 1);
  assert.deepEqual(validateWeatherSettings({ enabled: false }), []);
});

test('weatherExposure: Futtermittel in wetteroffenen Lagern mit der letzten TS-Angabe', () => {
  const stock = { batches: { b1: { feedId: 'gras', storageId: 'aussen' }, b2: { feedId: 'ps', storageId: 'halle' } } };
  const master = { storage: { aussen: { id: 'aussen', weatherExposed: true }, halle: { id: 'halle' } } };
  const ev = (id, validFrom) => ({ id, type: 'dm.measured', schemaVersion: 1, deviceId: 'd', occurredAt: validFrom, recordedAt: validFrom, payload: { feedId: 'gras', method: 'estimate', dmFraction: 0.3, validFrom, reason: 'rain' } });
  const events = [ev('e1', '2026-11-20T08:00:00.000Z'), ev('e2', '2026-11-25T08:00:00.000Z')];
  assert.deepEqual(weatherExposure(events, stock, master), [{ feedId: 'gras', storageId: 'aussen', lastDmAt: '2026-11-25T08:00:00.000Z' }]);
});

import { weatherWindow } from '../src/core/index.js';

test('weatherWindow: seit der letzten Fütterung, höchstens 14 Tage zurück', () => {
  const feeding = (id, at) => ({ id, type: 'feeding.completed', schemaVersion: 1, deviceId: 'd', occurredAt: at, recordedAt: at, payload: { groups: [] } });
  assert.equal(weatherWindow([], '2026-11-29T10:00:00.000Z'), null);
  assert.deepEqual(weatherWindow([feeding('a', '2026-11-27T06:00:00.000Z'), feeding('b', '2026-11-28T06:00:00.000Z')], '2026-11-29T10:00:00.000Z'),
    { since: '2026-11-28T06:00:00.000Z', until: '2026-11-29T10:00:00.000Z' });
  assert.deepEqual(weatherWindow([feeding('a', '2026-10-01T06:00:00.000Z')], '2026-11-29T10:00:00.000Z'),
    { since: '2026-11-15T10:00:00.000Z', until: '2026-11-29T10:00:00.000Z' });
});

import { weatherCheck } from '../src/core/index.js';

test('weatherCheck: letzte 24 h, letzte Stunde und Plausibilität', () => {
  const hours = Array.from({ length: 30 }, (_, i) => ({ at: new Date(Date.parse('2026-11-28T06:00:00.000Z') + i * 3600e3).toISOString(), precipitationMm: i === 25 ? 1.2 : 0, et0Mm: 0.02, sunshineMin: 0 }));
  const c = weatherCheck(hours, '2026-11-29T10:30:00.000Z');
  assert.equal(c.latest?.at, '2026-11-29T10:00:00.000Z');
  close(c.last24.precipitationMm, 1.2);
  assert.equal(c.last24.hours, 24);
  assert.deepEqual(c.warnings, []);
  // Keine Daten, veraltet, unplausible Werte
  assert.match(weatherCheck([], '2026-11-29T10:30:00.000Z').warnings[0], /keine Stundenwerte/);
  assert.match(weatherCheck(hours.slice(0, 10), '2026-11-29T10:30:00.000Z').warnings.join(), /veraltet|Stunden alt/);
  const odd = hours.map((h, i) => (i === 28 ? { ...h, precipitationMm: 120, sunshineMin: 90 } : h));
  assert.equal(weatherCheck(odd, '2026-11-29T10:30:00.000Z').warnings.length, 2);
});

import { parseEcowitt, parseWeather, normalizeMac } from '../src/core/index.js';

const sec = (/** @type {string} */ iso) => String(Date.parse(iso) / 1000);
const ecowitt = (/** @type {any} */ data) => ({ code: 0, msg: 'success', time: '0', data });
const counter = (/** @type {number[]} */ values, unit = 'mm') => ({ yearly: { unit, list: Object.fromEntries(values.map((v, i) => [sec(`2026-12-24T0${i}:00:00Z`), String(v)])) } });
const gains = (/** @type {any} */ s) => s.map((/** @type {any} */ h) => Math.round(h.precipitationMm * 100) / 100);

test('parseEcowitt: Zuwachs des Jahreszählers je Messpunkt, erster Punkt nur Ausgangsstand', () => {
  const s = parseWeather('ecowitt', ecowitt({ rainfall: counter([1100, 1100, 1102.4, 1107]) }));
  assert.deepEqual(gains(s), [0, 2.4, 4.6]);
  assert.equal(s[0].at, '2026-12-24T01:00:00.000Z');
  close(weatherBetween(s, '2026-12-24T01:30:00.000Z', '2026-12-24T03:10:00.000Z').precipitationMm, 7);
});

test('parseEcowitt: Jahreswechsel, Aussetzer, fehlende Werte und Zoll', () => {
  assert.deepEqual(gains(parseEcowitt(ecowitt({ rainfall: counter([1100, 0, 2, 5]) }))), [0, 2, 3]);
  assert.deepEqual(gains(parseEcowitt(ecowitt({ rainfall: counter([1100, 0, 1101, 1103]) }))), [0, 1, 2]);
  assert.deepEqual(gains(parseEcowitt(ecowitt({ rainfall: { yearly: { unit: 'mm', list: { [sec('2026-12-24T00:00:00Z')]: '10', [sec('2026-12-24T01:00:00Z')]: '-', [sec('2026-12-24T02:00:00Z')]: '12' } } } }))), [2]);
  assert.deepEqual(gains(parseEcowitt(ecowitt({ rainfall: counter([1, 2], 'in') }))), [25.4]);
});

test('parseEcowitt: Piezo-Sensor nur, wenn der Regenmesser fehlt oder nichts zählt; Fehler von Ecowitt', () => {
  assert.deepEqual(gains(parseEcowitt(ecowitt({ rainfall_piezo: counter([5, 6]) }))), [1]);
  assert.deepEqual(gains(parseEcowitt(ecowitt({ rainfall: counter([0, 0]), rainfall_piezo: counter([5, 6]) }))), [1]);
  assert.deepEqual(gains(parseEcowitt(ecowitt({ rainfall: counter([5, 7]), rainfall_piezo: counter([5, 6]) }))), [2]);
  assert.deepEqual(parseEcowitt(ecowitt([])), []);
  assert.throws(() => parseEcowitt({ code: 40010, msg: 'Illegal Application_Key Parameter' }), /Illegal Application_Key.*40010/);
});

test('Ecowitt: Abfrage in Ortszeit mit Vorlauf, Auflösung nach Zeitraum, Pflichtangaben', () => {
  const s = { enabled: true, provider: 'ecowitt', applicationKey: ' APP ', apiKey: 'KEY', mac: 'aa-bb-cc-dd-ee-0f', latitude: 51.2, longitude: 8.5 };
  assert.deepEqual(validateWeatherSettings(s), []);
  assert.equal(validateWeatherSettings({ enabled: true, provider: 'ecowitt', mac: 'AA:BB' }).length, 2);
  assert.equal(normalizeMac('aabbccddee0f'), 'AA:BB:CC:DD:EE:0F');
  const q = new URL(weatherRequestUrl(s, '2026-12-24T07:40:00.000Z', '2026-12-24T12:00:00.000Z')).searchParams;
  assert.equal(q.get('application_key'), 'APP');
  assert.equal(q.get('mac'), 'AA:BB:CC:DD:EE:0F');
  assert.equal(q.get('start_date'), '2026-12-24 05:40:00');
  assert.equal(q.get('end_date'), '2026-12-24 15:00:00'); // 2 h Nachlauf, falls Ecowitt die Zeiten versetzt liest
  assert.equal(q.get('cycle_type'), '5min');
  assert.equal(q.get('latitude'), null);
  const cycle = (/** @type {string} */ from) => new URL(weatherRequestUrl(s, from, '2026-12-24T12:00:00.000Z')).searchParams.get('cycle_type');
  assert.equal(cycle('2026-12-22T12:00:00.000Z'), '30min');
  assert.equal(cycle('2026-12-12T12:00:00.000Z'), '4hour');
});

test('weatherWindow: „Futter vorlegen“ (Ballen) setzt den Zeitraum nicht zurück', () => {
  const feeding = (/** @type {string} */ id, /** @type {string} */ at, /** @type {any} */ payload) => /** @type {any} */ ({ id, type: 'feeding.completed', schemaVersion: 1, deviceId: 'd', occurredAt: at, recordedAt: at, payload: { groups: [], ...payload } });
  const events = [feeding('wagen', '2026-12-24T07:40:00.000Z', {}), feeding('ballen', '2026-12-24T11:00:00.000Z', { baleFeeding: true })];
  assert.equal(weatherWindow(events, '2026-12-24T13:10:00.000Z')?.since, '2026-12-24T07:40:00.000Z');
  assert.equal(weatherWindow(events.slice(1), '2026-12-24T13:10:00.000Z'), null);
});

test('weatherHints: Regen und Verdunstung werden verrechnet', () => {
  const kind = (/** @type {number} */ precipitationMm, /** @type {number|null} */ et0Mm) => weatherHints({ series: [{ at: '2026-07-01T10:00:00.000Z', precipitationMm, et0Mm, sunshineMin: null }], since: '2026-07-01T09:00:00.000Z', until: '2026-07-01T12:00:00.000Z', exposed: [{ feedId: 'g', storageId: 's' }], thresholds: DEFAULT_WEATHER_THRESHOLDS })[0]?.kind;
  assert.equal(kind(18.7, 0.1), 'rain');
  assert.equal(kind(3, 5), undefined);
  assert.equal(kind(1, 4.5), 'dry');
  assert.equal(kind(6, 3), 'rain');
  assert.equal(kind(2.5, null), 'rain');
});

test('parseEcowitt: Verdunstung aus Stationswerten, nur mit Standort und vollständigen Messwerten', () => {
  const times = ['10', '11', '12'].map((h) => sec(`2026-07-01T${h}:00:00Z`));
  const channel = (/** @type {number} */ v) => ({ unit: '', list: Object.fromEntries(times.map((t) => [t, String(v)])) });
  const data = { rainfall: { yearly: channel(100) }, outdoor: { temperature: channel(26), humidity: channel(45) }, solar_and_uvi: { solar: channel(800) }, wind: { wind_speed: channel(3) }, pressure: { absolute: channel(945) } };
  const site = { latitude: 51.2, longitude: 8.5, windHeightM: 2.5 };
  const s = parseEcowitt(ecowitt(data), site);
  assert.equal(s.length, 2);
  for (const h of s) assert.ok((h.et0Mm ?? 0) > 0.5 && (h.et0Mm ?? 0) < 0.9, String(h.et0Mm));
  assert.equal(parseEcowitt(ecowitt(data))[0].et0Mm, null);
  assert.equal(parseEcowitt(ecowitt({ ...data, wind: {} }), site)[0].et0Mm, null);
});
