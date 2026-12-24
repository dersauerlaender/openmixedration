import test from 'node:test';
import assert from 'node:assert/strict';
import { renderWeatherSettings } from '../src/app/weather-view.js';

test('Wetter-Einstellungen erklären Herkunft und Genauigkeit des gewählten Dienstes', () => {
  const om = renderWeatherSettings({ enabled: true, provider: 'open-meteo' }, []);
  assert.match(om, /So genau sind die Werte/);
  assert.match(om, /mit Wettermodellen berechnet/);
  assert.doesNotMatch(om, /nächsten Wetterstation/);
  const bs = renderWeatherSettings({ enabled: true, provider: 'bright-sky' }, []);
  assert.match(bs, /nächsten Wetterstation/);
  assert.match(bs, /Vorhersagewert/);
  assert.doesNotMatch(bs, /mit Wettermodellen berechnet/);
  assert.doesNotMatch(renderWeatherSettings({ enabled: false, provider: 'open-meteo' }, []), /So genau/);
});
