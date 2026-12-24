import test from 'node:test';
import assert from 'node:assert/strict';
import { renderWeatherCard, renderWeatherSettings } from '../src/app/weather-view.js';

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

test('Eigene Station: Felder für Schlüssel statt Standort, Karte ohne Schlüssel', () => {
  const html = renderWeatherSettings({ enabled: true, provider: 'ecowitt', applicationKey: 'A"B' }, []);
  assert.match(html, /data-bind="applicationKey"/);
  assert.match(html, /A&quot;B/);
  assert.doesNotMatch(html, /Standort der Silos/); assert.match(html, /Höhe des Windmessers/);
  const card = renderWeatherCard({ settings: { enabled: true, provider: 'ecowitt', applicationKey: 'geheim1', apiKey: 'geheim2', mac: 'AA:BB:CC:DD:EE:FF' } });
  assert.match(card, /Eigene Station/);
  assert.doesNotMatch(card, /geheim|NaN/);
});

test('Eigene Station: Schlüssel verdeckt, erst auf Knopfdruck lesbar', () => {
  const draft = { enabled: true, provider: 'ecowitt', applicationKey: 'a', apiKey: 'b' };
  const hidden = renderWeatherSettings(draft, []);
  assert.equal(hidden.match(/class="secret"/g)?.length, 2);
  assert.match(hidden, /Schlüssel anzeigen/);
  const shown = renderWeatherSettings({ ...draft, showKeys: true }, []);
  assert.doesNotMatch(shown, /class="secret"/);
  assert.match(shown, /Schlüssel verbergen/);
});
