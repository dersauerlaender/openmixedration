// Zeitumstellung: sofort oder sanft, davor oder danach; März (23 Stunden) und Oktober (25 Stunden)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clockChangeHint, clockChangeHours, clockChangeOf, clockChangePlan, clockChanges, nextClockChange, normalizeClockChange } from '../src/core/index.js';

const instant = normalizeClockChange({});
const gentle = (gentleDays, gentleWhen) => normalizeClockChange({ gentle: true, gentleDays, gentleWhen });
const clock = (ms) => new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(ms)).replace(',', '');
/** Fütterungen nacheinander, jede zum berechneten Zeitpunkt der vorigen */
function run(startIso, n, s, hours = 24) {
  const out = [];
  let t = Date.parse(startIso);
  for (let i = 0; i < n; i++) { t += clockChangeHours(new Date(t).toISOString(), hours, s).hours * 3600e3; out.push(clock(t)); }
  return out;
}

test('Umstellungen erkennen: März −60, Oktober +60 Minuten', () => {
  assert.deepEqual(nextClockChange('2026-12-25'), { date: '2027-03-28', shiftMin: -60 });
  assert.deepEqual(nextClockChange('2027-03-28'), { date: '2027-03-28', shiftMin: -60 });
  assert.deepEqual(nextClockChange('2027-03-29'), { date: '2027-10-31', shiftMin: 60 });
  assert.deepEqual(clockChanges('2027-04-01', '2027-10-01'), []);
});

test('Sofort: Samstag für 23 bzw. 25 Stunden, danach wieder zur gewohnten Uhrzeit', () => {
  assert.equal(clockChangeHours('2027-03-27T06:00:00.000Z', 24, instant).hours, 23);
  assert.equal(clockChangeHours('2027-10-30T05:00:00.000Z', 24, instant).hours, 25);
  assert.deepEqual(run('2027-03-26T06:00:00.000Z', 3, instant), ['27.03. 07:00', '28.03. 07:00', '29.03. 07:00']);
  assert.deepEqual(run('2027-10-29T05:00:00.000Z', 3, instant), ['30.10. 07:00', '31.10. 07:00', '01.11. 07:00']);
});

test('Sanft davor: jeden Tag ein Stück, ab dem Tag der Umstellung die gewohnte Uhrzeit', () => {
  assert.deepEqual(run('2027-03-20T06:00:00.000Z', 9, gentle(6, 'before')), ['21.03. 07:00', '22.03. 06:50', '23.03. 06:40', '24.03. 06:30', '25.03. 06:20', '26.03. 06:10', '27.03. 06:00', '28.03. 07:00', '29.03. 07:00']);
  assert.deepEqual(run('2027-10-27T05:00:00.000Z', 5, gentle(3, 'before')), ['28.10. 07:20', '29.10. 07:40', '30.10. 08:00', '31.10. 07:00', '01.11. 07:00']);
});

test('Sanft danach: am Tag der Umstellung beginnen', () => {
  assert.deepEqual(run('2027-03-26T06:00:00.000Z', 8, gentle(6, 'after')), ['27.03. 07:00', '28.03. 07:50', '29.03. 07:40', '30.03. 07:30', '31.03. 07:20', '01.04. 07:10', '02.04. 07:00', '03.04. 07:00']);
  assert.deepEqual(run('2027-10-30T05:00:00.000Z', 4, gentle(3, 'after')), ['31.10. 06:20', '01.11. 06:40', '02.11. 07:00', '03.11. 07:00']);
});

test('Sieben Tage: ganze Minuten, zusammen genau eine Stunde', () => {
  for (const when of ['before', 'after']) {
    const start = Date.parse('2027-03-15T06:00:00.000Z');
    let sum = 0, t = start;
    for (let i = 0; i < 30; i++) { const h = clockChangeHours(new Date(t).toISOString(), 24, gentle(7, when)).hours; assert.ok(Math.abs(h * 60 - Math.round(h * 60)) < 1e-9); sum += h - 24; t += h * 3600e3; }
    assert.ok(Math.abs(sum + 1) < 1e-9);
  }
});

test('Mehrmals am Tag und länger als ein Tag: die Umstellung zählt genau einmal', () => {
  assert.deepEqual(run('2027-03-27T06:00:00.000Z', 3, instant, 12), ['27.03. 19:00', '28.03. 07:00', '28.03. 19:00']);
  assert.equal(clockChangeHours('2027-03-27T06:00:00.000Z', 48, instant).hours, 47);
  assert.equal(clockChangeHours('2027-03-24T06:00:00.000Z', 48, gentle(6, 'before')).hours, 48 - 20 / 60);
  // Verspätet gefüttert: gleiche Anpassung
  assert.equal(clockChangeHours('2027-03-27T09:30:00.000Z', 24, instant).hours, 23);
});

test('Ohne Umstellung in der Nähe bleibt alles, wie es ist', () => {
  assert.deepEqual(clockChangeHours('2026-12-25T06:00:00.000Z', 24, gentle(7, 'before')), { hours: 24 });
  assert.deepEqual(clockChangeHours('2027-03-28T05:00:00.000Z', 24, instant), { hours: 24 });
  const r = clockChangeHours('2027-03-23T05:40:00.000Z', 24, gentle(6, 'before'));
  assert.deepEqual([r.change, r.doneMin], [{ date: '2027-03-28', shiftMin: -60 }, 30]);
});

test('Vorschau stimmt mit den berechneten Zeiten überein', () => {
  const change = /** @type {any} */ (nextClockChange('2027-03-01'));
  const text = (s) => clockChangePlan(change, s, 7 * 60).map((x) => `${x.date.slice(8)}.${x.date.slice(5, 7)}. ${String(Math.floor(x.clockMin / 60)).padStart(2, '0')}:${String(x.clockMin % 60).padStart(2, '0')}`);
  assert.deepEqual(text(gentle(6, 'before')), run('2027-03-21T06:00:00.000Z', 7, gentle(6, 'before')));
  assert.deepEqual(text(gentle(4, 'after')), run('2027-03-27T06:00:00.000Z', 4, gentle(4, 'after')));
  assert.deepEqual(text(instant), ['28.03. 07:00']);
  const autumn = /** @type {any} */ (nextClockChange('2027-10-01'));
  assert.equal(clockChangePlan(autumn, gentle(6, 'before'), 420)[5].clockMin, 480);
});

test('Einstellung: Vorgabe sofort, Tage auf 2 bis 7 begrenzt', () => {
  assert.deepEqual(clockChangeOf({ setting: {} }), { gentle: false, gentleDays: 6, gentleWhen: 'before' });
  assert.equal(normalizeClockChange({ gentleDays: 12 }).gentleDays, 7);
  assert.equal(normalizeClockChange({ gentleDays: 1 }).gentleDays, 2);
  assert.equal(normalizeClockChange({ gentleWhen: 'x' }).gentleWhen, 'before');
});

test('Erinnerung ab 14 Tagen davor bis zum Vortag, nicht noch einmal für dieselbe Umstellung', () => {
  assert.equal(clockChangeHint('2027-03-13', instant), null);
  assert.deepEqual(clockChangeHint('2027-03-14', instant), { change: { date: '2027-03-28', shiftMin: -60 }, days: 14, from: '2027-03-28', to: '2027-03-28' });
  assert.equal(clockChangeHint('2027-03-27', instant)?.days, 1);
  assert.equal(clockChangeHint('2027-03-28', instant), null);
  assert.equal(clockChangeHint('2027-03-20', instant, '2027-03-28'), null);
  assert.equal(clockChangeHint('2027-10-20', instant, '2027-03-28')?.change.shiftMin, 60);
  const before = clockChangeHint('2027-03-20', gentle(6, 'before')), after = clockChangeHint('2027-03-20', gentle(6, 'after'));
  assert.deepEqual([before?.from, before?.to, after?.from, after?.to], ['2027-03-22', '2027-03-27', '2027-03-28', '2027-04-02']);
});
