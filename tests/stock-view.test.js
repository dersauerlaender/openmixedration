// Lager: Futtermittel mit „Verbrauch ohne Futteraufnahme“ stehen nur an einer Stelle, mit ihrer Reichweite
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderStockTab } from '../src/app/stock-view.js';

const master = /** @type {any} */ ({
  feed: { gras: { id: 'gras', name: 'Grassilage' }, heu: { id: 'heu', name: 'Heu' }, stroh: { id: 'stroh', name: 'Stroh' } },
  storage: { s: { id: 's', name: 'Halle', kind: 'hall' } },
});
const stock = /** @type {any} */ ({ feeds: {}, storages: {}, batches: {} });
const range = (feedId, daysLeft) => ({ feedId, daysLeft, emptyOn: '2027-01-31', basis: 'actual', perDayFmKg: 50, remainingFmKg: 2000 });
const item = { feedId: 'heu', name: 'Heu', input: 'bales', remainingFmKg: 2000, closedBales: 6, open: null, hasLevel: false, use: null, basis: 'actual', perDayTotalFmKg: 50, daysLeft: 40, emptyOn: '2027-01-31', lastActual: null };
const tab = (ranges, consumption, layout = {}, supplement = new Set()) => renderStockTab(stock, master, false, /** @type {any} */ (ranges), {}, supplement, {}, {}, consumption, layout);
const count = (html, text) => html.split(text).length - 1;

test('Heu steht nur in „Ohne Futteraufnahme“, dort mit Verbrauch und Tagen', () => {
  const html = tab([range('gras', 90), range('heu', 40)], [item]);
  assert.equal(count(html, '<span class="row-name">Heu</span>'), 1);
  assert.ok(!html.includes('data-action="range-detail" data-feed="heu"'));
  assert.match(html, /data-action="range-detail" data-feed="gras"/);
  const card = html.slice(html.indexOf('<h2>Ohne Futteraufnahme'));
  assert.match(card, /40 Tage/);
  assert.match(card, /50 kg\/Tag gefüttert · 6 Ballen/, 'Verbrauch nur aus Fütterungen ist nicht „unbekannt“');
});

test('Ist die Karte „Ohne Futteraufnahme“ ausgeblendet, bleibt Heu bei den Reichweiten', () => {
  const html = tab([range('gras', 90), range('heu', 40)], [item], { hidden: ['consumption'] });
  assert.match(html, /data-action="range-detail" data-feed="heu"/);
});

test('Gemeinsame Reichweite und Zufütterung bleiben bei den Reichweiten; ohne eigene Zeile entfällt die Karte', () => {
  const both = { ...range('heu', 40), name: 'Raufutter', members: [range('heu', 40), range('stroh', 20)] };
  assert.match(tab([both], [item]), /data-group="Raufutter"/);
  assert.match(tab([range('heu', 40)], [item], {}, new Set(['heu'])), /new-supplement-reading/);
  assert.ok(!tab([range('heu', 40)], [item]).includes('<h2>Reichweite je Futtermittel'));
});
