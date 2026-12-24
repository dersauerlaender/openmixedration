import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchWeather, fetchWeatherRange } from '../src/app/weather-fetch.js';

const ok = (/** @type {any} */ json) => ({ ok: true, status: 200, json: async () => json });
const data = { code: 0, data: { rainfall: { yearly: { unit: 'mm', list: { 1000: '1', 2000: '3' } } } } };
const URL_WITH_KEY = 'https://api.ecowitt.net/x?api_key=geheim';
/** Antworten der Reihe nach; Fehler werden geworfen @param {any[]} answers */
function setup(answers) {
  /** @type {any[]} */ const calls = [];
  /** @type {number[]} */ const waits = [];
  const fetchFn = /** @type {any} */ (async (/** @type {string} */ url, /** @type {any} */ o) => { calls.push({ url, o }); const a = answers.shift(); if (a instanceof Error) throw a; return a; });
  return { calls, waits, env: { fetchFn, wait: async (/** @type {number} */ ms) => { waits.push(ms); }, online: () => true } };
}
const STATION = { provider: 'ecowitt', applicationKey: 'A', apiKey: 'B', mac: 'AA:BB:CC:DD:EE:FF' };
const counter = (/** @type {Record<string, number>} */ list) => ok({ code: 0, data: { rainfall: { yearly: { unit: 'mm', list: Object.fromEntries(Object.entries(list).map(([t, v]) => [Date.parse(`2026-12-24T${t}:00Z`) / 1000, String(v)])) } } } });
const total = (/** @type {any[]} */ s) => s.reduce((m, h) => m + h.precipitationMm, 0);
const blocked = () => new TypeError('Failed to fetch');

test('fetchWeather: Ecowitt wird nach Aussetzer und Auslastung wiederholt', async () => {
  const s = setup([blocked(), ok({ code: -1, msg: 'system busy', data: [] }), ok(data)]);
  assert.deepEqual(await fetchWeather('ecowitt', URL_WITH_KEY, s.env), data);
  assert.equal(s.waits.length, 2);
});

test('fetchWeather: unterscheidet gesperrte Antwort und fehlende Verbindung, Probe ohne Schlüssel', async () => {
  const a = setup([blocked(), blocked(), blocked(), { type: 'opaque' }]);
  await assert.rejects(fetchWeather('ecowitt', URL_WITH_KEY, a.env), /erreichbar, gibt die Antwort aber nicht/);
  assert.doesNotMatch(a.calls[3].url, /geheim/);
  assert.equal(a.calls[3].o.mode, 'no-cors');
  const b = setup([blocked(), blocked(), blocked(), blocked()]);
  await assert.rejects(fetchWeather('ecowitt', URL_WITH_KEY, b.env), /nicht erreichbar/);
});

test('fetchWeather: falsche Schlüssel und andere Dienste ohne Wiederholung', async () => {
  const a = setup([ok({ code: 40010, msg: 'Illegal key' })]);
  await assert.rejects(fetchWeatherRange(STATION, '2026-12-23T07:40:00.000Z', '2026-12-24T07:30:00.000Z', a.env), /40010/);
  assert.equal(a.calls.length, 1);
  const b = setup([blocked()]);
  await assert.rejects(fetchWeather('open-meteo', 'https://x', b.env), /Keine Verbindung/);
  assert.equal(b.calls.length, 1);
});

test('fetchWeatherRange: lange Zeiträume mit 5-Minuten-Werten für die letzten Stunden, ohne doppelt zu zählen', async () => {
  const from = '2026-12-23T07:40:00.000Z', to = '2026-12-24T07:32:00.000Z';
  // Grob: „06:30“ enthält den Stand von 07:00; fein ab 04:35
  const coarse = { '03:30': 100, '04:00': 101, '04:30': 102, '06:30': 106 };
  const a = setup([counter(coarse), counter({ '04:35': 102.5, '07:00': 106, '07:25': 108, '07:30': 109 })]);
  const s = await fetchWeatherRange(STATION, from, to, a.env);
  assert.equal(total(s), 9);
  assert.equal(s.at(-1)?.at, '2026-12-24T07:30:00.000Z');
  assert.match(a.calls[0].url, /cycle_type=30min/);
  assert.match(a.calls[1].url, /cycle_type=5min/);
  // Zweite Abfrage scheitert: grobe Werte, Zeit am Ende des Abschnitts
  const b = setup([counter(coarse), blocked()]);
  const g = await fetchWeatherRange(STATION, from, to, b.env);
  assert.equal(total(g), 6);
  assert.equal(g.at(-1)?.at, '2026-12-24T07:00:00.000Z');
  // Kurzer Zeitraum: nur eine Abfrage
  const c = setup([counter({ '06:00': 1, '06:05': 2 })]);
  assert.equal(total(await fetchWeatherRange(STATION, '2026-12-24T05:00:00.000Z', to, c.env)), 1);
  assert.equal(c.calls.length, 1);
});
