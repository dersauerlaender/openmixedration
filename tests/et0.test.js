import test from 'node:test';
import assert from 'node:assert/strict';
import { et0Interval, windAt2m } from '../src/core/index.js';

// FAO-56, Beispiel 19: N'Diaye (Senegal), 1. Oktober, 16°13' N, 16°15' W, 8 m
const site = { latitude: 16.217, longitude: -16.25, windHeightM: 2 };
const hour = (/** @type {number} */ h, /** @type {any} */ x) => { const fromMs = Date.parse(`2026-10-01T${String(h).padStart(2, '0')}:00:00Z`); return { fromMs, toMs: fromMs + 3600e3, pressureHpa: 1012, ...x }; };

test('et0Interval: Rechenbeispiel der FAO, Mittag 0,63 mm und Nacht 0,00 mm je Stunde', () => {
  const noon = et0Interval(hour(15, { tempC: 38, humidity: 52, solarWm2: 2.45 / 0.0036, windMs: 3.3 }), site);
  assert.ok(Math.abs(noon.et0Mm - 0.63) < 0.015, String(noon.et0Mm));
  assert.ok(Math.abs(noon.clearness - 0.92) < 0.03, String(noon.clearness));
  const night = et0Interval(hour(3, { tempC: 28, humidity: 90, solarWm2: 0, windMs: 1.9 }), site, 0.8);
  assert.ok(night.et0Mm < 0.01);
  assert.equal(night.clearness, 0.8);
});

test('et0Interval: Teilabschnitte ergeben zusammen dieselbe Menge; Wind wird auf 2 m umgerechnet', () => {
  const x = hour(15, { tempC: 38, humidity: 52, solarWm2: 680, windMs: 3.3 });
  const mid = x.fromMs + 1800e3;
  const halves = et0Interval({ ...x, toMs: mid }, site).et0Mm + et0Interval({ ...x, fromMs: mid }, site).et0Mm;
  assert.ok(Math.abs(halves - et0Interval(x, site).et0Mm) < 0.005);
  assert.ok(Math.abs(windAt2m(1, 2) - 1) < 0.01);
  assert.ok(Math.abs(windAt2m(1, 2.5) - 0.955) < 0.002);
  assert.ok(Math.abs(windAt2m(3.2, 10) - 2.4) < 0.01);
});
