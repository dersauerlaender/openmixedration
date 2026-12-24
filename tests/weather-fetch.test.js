import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchWeather } from '../src/app/weather-fetch.js';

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
const blocked = () => new TypeError('Failed to fetch');

test('fetchWeather: Ecowitt wird nach Aussetzer und Auslastung wiederholt', async () => {
  const s = setup([blocked(), ok({ code: -1, msg: 'system busy', data: [] }), ok(data)]);
  assert.equal((await fetchWeather('ecowitt', URL_WITH_KEY, s.env))[0].precipitationMm, 2);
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
  await assert.rejects(fetchWeather('ecowitt', URL_WITH_KEY, a.env), /40010/);
  const b = setup([blocked()]);
  await assert.rejects(fetchWeather('open-meteo', 'https://x', b.env), /Keine Verbindung/);
  assert.equal(b.calls.length, 1);
});
