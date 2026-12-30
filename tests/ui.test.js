// Klicktest im echten Browser: eine komplette Fütterung wie im Stall, von der Sicherung bis zum Verlauf.
// Steuert Chrome über das DevTools-Protokoll (tools/cdp.js), ohne Abhängigkeiten. Ohne Chrome wird er übersprungen;
// CHROME_PATH zeigt auf einen anderen Browser. Die Daten sind erfunden, keine Betriebsdaten.

import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findChrome, launchChrome, openPage } from '../tools/cdp.js';
import { makeEvent, EVENT_TYPES, createBackup, effectiveFeedings } from '../src/core/index.js';
import { buildDemoEvents } from '../src/app/demo-data.js';
import { buildPdf, LAB_ROWS, table } from './pdf-build.js';

/** Mit SERVE_ROOT läuft der Klicktest gegen die gebündelte Auslieferung. Dort gibt es keine einzelnen Skripte: Tests, die in der Seite welche laden, entfallen (sie laufen mit `npm test`) */
const test = (/** @type {string} */ name, /** @type {any} */ options, /** @type {() => any} */ fn) => nodeTest(name,
  process.env.SERVE_ROOT && /import\('\/src\//.test(String(fn)) ? { ...options, skip: 'braucht einzelne Skripte' } : options, fn);

const chrome = findChrome();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Freier Port für den Testserver */
const freePort = () => new Promise((resolve) => {
  const s = createServer();
  s.listen(0, () => { const { port } = /** @type {any} */ (s.address()); s.close(() => resolve(port)); });
});

/** Erfundener Betrieb: Kühe mit mitgefütterten Jungrindern, zwei Silos, eine Ration mit Feinwaage und Anweisung */
function fixtureBackup({ compensate = false, bales = false, adjust = false } = {}) {
  const dev = '0193d000-0000-7000-8000-00000000d001';
  let n = 0;
  const id = () => `0193d000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
  const at = '2026-11-01T06:00:00.000Z';
  const md = (entity, entityId, fields) => makeEvent({ id: id(), type: EVENT_TYPES.masterDataChanged, deviceId: dev, occurredAt: at, recordedAt: at,
    payload: { entity, entityId, changes: Object.entries(fields).map(([field, to]) => ({ field, to })) } });
  const ids = { gras: 'f-gras', ps: 'f-ps', min: 'f-min', kuehe: 'g-kuehe', jung: 'g-jung', silo: 's-silo', halle: 's-halle', ration: 'r-test' };
  const events = [
    md('device', dev, { name: 'Testgerät' }),
    md('feed', ids.gras, { name: 'Grassilage Test', dmFraction: 0.3, stockTracked: true }),
    md('feed', ids.ps, { name: 'Pressschnitzel Test', dmFraction: 0.24, stockTracked: true }),
    md('feed', ids.min, { name: 'Mineral Test', dmFraction: 0.95, stockTracked: false }),
    md('feedGroup', ids.kuehe, { name: 'Kühe', animalCount: 40 }),
    md('feedGroup', ids.jung, { name: 'Jungrinder', animalCount: 10 }),
    md('storage', ids.silo, { name: 'Fahrsilo Test', kind: 'bunker', geometry: { lengthM: 50, widthM: 10, heights: [{ fromM: 0, toM: 50, heightM: 2 }], faceAt: 'start', densityKgDmPerM3: 250 } }),
    md('storage', ids.halle, { name: 'Halle Test', kind: 'bunker' }),
    md('ration', ids.ration, {
      name: 'Testration', groupId: ids.kuehe, validFrom: '2026-11-01', refusalAllowance: adjust ? 0.01 : 0, ...(adjust ? { adjustAllowance: true } : {}), defaultIntervalHours: 24,
      coGroups: [{ groupId: ids.jung, dmKgPerAnimal: 6, referenceAnimalCount: 10, canFeedAlone: false }],
      items: [
        { kind: 'feed', id: 'i-gras', feedId: ids.gras, amount: { value: 10, basis: 'dm', per: 'animal' } },
        { kind: 'feed', id: 'i-min', feedId: ids.min, amount: { value: 0.1, basis: 'fm', per: 'animal' } },
        { kind: 'feed', id: 'i-ps', feedId: ids.ps, amount: { value: 3, basis: 'dm', per: 'animal' } },
      ],
      sequence: { free: false, timing: false, steps: [
        { kind: 'load', id: 'st-gras', itemId: 'i-gras', quantity: { type: 'fixed' }, ...(compensate ? { compensate: true } : {}) },
        { kind: 'load', id: 'st-min', itemId: 'i-min', quantity: { type: 'fixed' } },
        { kind: 'load', id: 'st-ps', itemId: 'i-ps', quantity: { type: 'fixed' } },
        { kind: 'instruction', id: 'st-mix', text: 'Mischschnecke an' },
      ] },
    }),
    makeEvent({ id: id(), type: EVENT_TYPES.batchStored, deviceId: dev, occurredAt: at, recordedAt: at, payload: { feedId: ids.gras, storageId: ids.silo, fmKg: 100000, pricePerT: 50 } }),
    makeEvent({ id: id(), type: EVENT_TYPES.batchStored, deviceId: dev, occurredAt: at, recordedAt: at, payload: { feedId: ids.ps, storageId: ids.halle, fmKg: 50000, pricePerT: 40 } }),
  ];
  // Heu in Ballen mit „Verbrauch ohne Futteraufnahme“: 10 Ballen à 320 kg
  if (bales) {
    events.push(md('feed', 'f-heu', { name: 'Heu Test', dmFraction: 0.86, stockTracked: true, consumption: { input: 'bales' } }),
      md('storage', 's-ballen', { name: 'Ballenlager Test', kind: 'bales' }),
      makeEvent({ id: id(), type: EVENT_TYPES.batchStored, deviceId: dev, occurredAt: at, recordedAt: at, payload: { feedId: 'f-heu', storageId: 's-ballen', fmKg: 3200, count: 10 } }));
  }
  return createBackup({ events, deviceId: dev, createdAt: at });
}

test('Klicktest: Sicherung einlesen, beladen, neu laden, entladen, speichern, Verlauf und Lager', { skip: !chrome && 'Chrome nicht gefunden (CHROME_PATH setzen)', timeout: 120_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'omr-ui-'));
  const file = join(dir, 'test.omr.json');
  writeFileSync(file, JSON.stringify(fixtureBackup()));
  const port = await freePort();
  const server = spawn(process.execPath, [new URL('../tools/serve.js', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
  const cdp = await launchChrome(/** @type {string} */ (chrome));
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`http://localhost:${port}/`); break; } catch { await sleep(100); } }
    const page = await openPage(cdp);
    await page.goto(`http://localhost:${port}/`);

    /** Ziffernblock wie mit dem Finger: Zahl tippen, OK */
    const type = async (/** @type {number} */ value) => {
      for (const c of String(value).replace('.', ',')) await page.click(`[data-action=key][data-key="${c}"]`);
      await page.click('[data-action=ok]');
    };
    /** Formularfeld setzen wie beim Tippen (data-bind liest input/change) */
    const fill = (/** @type {string} */ selector, /** @type {string} */ value) => page.evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)});
      el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    /** Großes Ziel des aktuellen Schritts als Zahl („2.575 kg“ → 2575) */
    const goal = async () => Number((await page.text('.goal:not(.shortfall) .goal-value')).replace(/[^\d,]/g, '').replace(',', '.'));

    // Beschädigte Sicherung: gemeldet, und nichts davon bleibt gespeichert
    const backup = fixtureBackup(), damaged = `${file}.kaputt.json`;
    const stock = backup.events.find((/** @type {any} */ e) => e.type === 'batch.stored');
    writeFileSync(damaged, JSON.stringify({ ...backup, events: [...backup.events, { ...stock, id: 'kaputt', payload: { ...stock?.payload, fmKg: undefined } }] }));
    await page.setFile('#backup-file', damaged);
    await page.waitFor("document.querySelector('.message')?.innerText.includes('nichts übernommen')", 'Meldung zur beschädigten Sicherung');

    // Sicherung einlesen
    await page.setFile('#backup-file', file);
    await page.waitFor("document.querySelector('.message')?.innerText.includes('Stand empfangen:')", 'Meldung nach dem Einlesen');
    assert.match(await page.text('.message'), new RegExp(`${backup.events.length} neu.* 0 schon vorhanden`));
    // Startseite: Schnellzugriff je Gruppe, die Einstellungen der Beladung liegen eine Seite weiter
    assert.ok(await page.has('h2', 'Füttern'));
    await page.click('[data-action=open-setup][data-id=g-kuehe]');
    await page.waitFor("document.querySelector('[data-action=start]')", 'Seite Neue Beladung');
    assert.match(await page.text('[data-action=hours].on'), /24 h/);
    assert.ok(await page.has('p', 'Mischindex höchstens'));

    // Jungrinder mitfüttern und starten
    await page.click('input[data-cogroup="g-jung"]');
    await page.waitFor("document.querySelector('input[data-cogroup=\"g-jung\"]').checked", 'Jungrinder eingeschaltet');
    await page.click('[data-action=start]');
    await page.waitFor("document.body.innerText.includes('Grassilage Test')", 'erster Ladeschritt');
    // Einfachansicht (Standard): „Fehlt:“ über „Laden bis“
    assert.match(await page.text('.step.simple .goal.shortfall'), /Fehlt:/);

    // TS-Knopf: Menü, −1 ergibt eine Schätzung, „Zurück auf“ stellt den Wert bei der Einlagerung wieder her
    const goalBeforeDm = await goal();
    assert.match(await page.text('[data-action=feed-menu]'), /^30\s%/);
    await page.click('[data-action=feed-menu]');
    await page.click('[data-action=feed-menu-step][data-value="-1"]');
    await page.click('[data-action=feed-menu-save]');
    await page.waitFor("/~29/.test(document.querySelector('.ts-btn.estimated')?.innerText ?? '')", 'TS geschätzt');
    assert.notEqual(await goal(), goalBeforeDm);
    await page.click('[data-action=feed-menu]');
    await page.waitFor("document.querySelector('.feed-menu')?.innerText.includes('beim Laden geändert')", 'Grund im Menü');
    await page.click('[data-action=feed-menu-reset]');
    await page.waitFor("!document.querySelector('.ts-btn.estimated') && !document.querySelector('.feed-menu')", 'TS zurückgestellt');
    assert.equal(await goal(), goalBeforeDm);

    // Schritt 1 in zwei Schaufeln; dazwischen neu laden: die Beladung bleibt mit der Eingabe erhalten
    const target1 = await goal();
    await type(500);
    await page.reload();
    await page.waitFor("document.body.innerText.includes('1. Schaufel')", 'Beladung nach dem Neuladen');
    // Weniger als vorher: wird nicht eingetragen, sondern erst nachgefragt
    await type(400);
    await page.waitFor("document.querySelector('.overlay.wrong-way')", 'Rückfrage bei sinkender Waage');
    await page.click('.overlay [data-action=fix-input]');
    await page.waitFor("!document.querySelector('.overlay.wrong-way')", 'Rückfrage geschlossen');
    assert.equal(await page.evaluate("document.body.innerText.includes('2. Schaufel')"), false);
    await type(target1);
    assert.match(await page.text('.overlay'), /Ziel erreicht/);
    assert.match(await page.text('.overlay .next-preview'), /Mineral Test/);
    await page.click('.overlay [data-action=complete-step]');

    // Schritt 2: Feinwaage, die Menge wird direkt eingegeben
    await page.waitFor("document.body.innerText.includes('Feinwaage')", 'Feinwaage-Schritt');
    await type(await goal());
    await page.click('.overlay [data-action=complete-step]');

    // Schritt 3 und die Anweisung
    await page.waitFor("document.body.innerText.includes('Pressschnitzel Test')", 'dritter Ladeschritt');
    await type(await goal());
    await page.click('.overlay [data-action=complete-step]');
    await page.click('[data-action=confirm-instruction]');

    // Vor dem Entladen steht die Entladereihenfolge und lässt sich ändern (hier hin und zurück)
    assert.equal(await page.evaluate("document.querySelectorAll('.unload-order .order-list li').length"), 2);
    const firstOfOrder = "document.querySelector('.unload-order .order-list li span').innerText";
    const before = await page.evaluate(firstOfOrder);
    await page.click('.unload-order .order-list li:first-child [data-dir="1"]');
    await page.waitFor(`${firstOfOrder} !== ${JSON.stringify(before)}`, 'Reihenfolge geändert');
    await page.click('.unload-order .order-list li:nth-child(2) [data-dir="-1"]');
    await page.waitFor(`${firstOfOrder} === ${JSON.stringify(before)}`, 'Reihenfolge zurück');

    // Entladen: Gruppe für Gruppe, die letzte mit „Komplett leer“
    await page.click('[data-action=start-unload]');
    await page.waitFor("document.querySelector('.topbar')?.innerText.includes('Entladen')", 'Kopfleiste Entladen');
    // Zurück, Reihenfolge tauschen, weiter: die begonnene Entladung folgt der neuen Reihenfolge
    const firstGroup = "document.querySelector('.step .feed')?.innerText";
    const firstBefore = await page.evaluate(firstGroup);
    await page.click('[data-action=back-to-load]');
    await page.waitFor("document.querySelector('.unload-order .order-list')", 'Reihenfolge vor dem Entladen');
    await page.click('.unload-order .order-list li:first-child [data-dir="1"]');
    await page.waitFor(`${firstOfOrder} !== ${JSON.stringify(before)}`, 'Reihenfolge geändert');
    await page.click('[data-action=start-unload]');
    await page.waitFor(`${firstGroup} && ${firstGroup} !== ${JSON.stringify(firstBefore)}`, 'andere Gruppe zuerst');
    await page.click('[data-action=back-to-load]');
    await page.waitFor("document.querySelector('.unload-order .order-list')", 'Reihenfolge vor dem Entladen');
    await page.click('.unload-order .order-list li:nth-child(2) [data-dir="-1"]');
    await page.waitFor(`${firstOfOrder} === ${JSON.stringify(before)}`, 'Reihenfolge zurück');
    await page.click('[data-action=start-unload]');
    await page.waitFor(`${firstGroup} === ${JSON.stringify(firstBefore)}`, 'wieder die erste Gruppe');
    await type(await goal());
    await page.click('.overlay [data-action=complete-unload-group]');
    await page.click('[data-action=empty-wagon]');
    await page.waitFor("document.body.innerText.includes('Der Wagen ist leer.')", 'Übersicht nach dem Entladen');
    assert.match(await page.text('.hero'), /wie entladen/);

    // Speichern über die feste Leiste
    assert.ok(await page.has('.totals-row', 'höchstens möglich'), 'Mischindex in der Übersicht');
    await page.click('.action-bar [data-action=finish]');
    await page.waitFor("document.body.innerText.includes('Fütterung gespeichert.')", 'Meldung nach dem Speichern');

    // Startbildschirm: Mitfüttern aus der letzten Fütterung, Stunden aus der Ration
    assert.match(await page.text('.h-sub'), /40 Tiere \+ 10 mitgefüttert · 24 h/);
    await page.click('[data-action=open-setup][data-id=g-kuehe]');
    await page.waitFor("document.querySelector('[data-action=start]')", 'Seite Neue Beladung');
    assert.equal(await page.evaluate("document.querySelector('input[data-cogroup=\"g-jung\"]').checked"), true);

    // Nächster Start fragt nach Futterresten; im Trog gelassen kürzt das Ziel, Abbrechen verwirft die Angabe
    await page.click('[data-action=start]');
    await page.waitFor("document.body.innerText.includes('Futterreste bei Kühe?')", 'Frage nach Futterresten');
    await page.click('[data-action=trough-confirm]');
    await page.waitFor("document.body.innerText.includes('Bitte wählen, was mit den Futterresten passiert.')", 'Entscheidung ist Pflicht');
    await page.click('[data-action=rest-kg][data-value="200"]');
    await page.click('[data-action=rest-action][data-value=leave]');
    await page.click('[data-action=trough-confirm]');
    // Danach die mitgefütterte Gruppe mit eigenem Trog; an eine andere Gruppe verfüttern braucht die Ziel-Gruppe
    await page.waitFor("document.body.innerText.includes('Futterreste bei Jungrinder?')", 'Frage für die mitgefütterte Gruppe');
    await page.click('[data-action=rest-kg][data-value="50"]');
    await page.click('[data-action=rest-action][data-value=transfer]');
    await page.click('[data-action=trough-confirm]');
    await page.waitFor("document.body.innerText.includes('Bitte die Gruppe wählen, die die Futterreste bekommt.')", 'Ziel-Gruppe ist Pflicht');
    await page.click('[data-action=trough-none]');
    await page.waitFor("document.body.innerText.includes('Grassilage Test')", 'Beladung mit gekürztem Ziel');
    assert.ok((await goal()) < target1, 'Ziel um die Futterreste gekürzt');
    await page.click('[data-action=cancel]');
    await page.click('[data-dialog=ok]');
    await page.waitFor("document.querySelector('[data-action=open-setup]')", 'zurück auf dem Startbildschirm');

    // Zurück-Geste aus einem anderen Bereich führt zur Startseite, nicht aus der App
    await page.click('[data-tab=stock]');
    await page.evaluate('history.back()');
    await page.waitFor("document.querySelector('[data-tab=feed]')?.classList.contains('active') && document.querySelector('[data-action=open-setup]')", 'Startseite nach Zurück');

    // Lager: Abbuchung und Reichweite aus einem Tag
    await page.click('[data-tab=stock]');
    await page.waitFor("document.body.innerText.includes('Reichweite je Futtermittel')", 'Lager');
    assert.match(await page.text('.range-row .row-sub'), /^[\d.,]+\s(kg|t)\/Tag · /);
    // Rechnung zur Reichweite als Unterseite
    await page.click('[data-action=range-detail]');
    await page.waitFor("document.body.innerText.includes('Verbrauch je Tag') && document.body.innerText.includes('Entnahmen der letzten Tage')", 'Rechnung zur Reichweite');
    assert.match(await page.evaluate('document.body.innerText'), /Kühe\s+[\d.]+\skg in 1 Tag\s[^]*?Jungrinder\s+[\d.]+\skg in 1 Tag\s/, 'Verbrauch je Gruppe mit ihrem Zeitraum');
    assert.match(await page.evaluate('document.body.innerText'), /Letzte Füllungen\s+\d\d\.\d\d\.\d\d/);
    await page.click('[data-action=back]');
    await page.waitFor("document.body.innerText.includes('Reichweite je Futtermittel')", 'zurück im Lager');
    assert.ok(!(await page.has('.card', 'Mineral Test')), 'ohne Lagerführung keine Reichweite');
    // Aufgeklappter Lagerort bleibt auch nach einem Neustart offen, die anderen bleiben zu
    const silo = "document.querySelector('[data-more=\"storage:s-silo\"]')";
    assert.equal(await page.evaluate(`${silo}.open`), false);
    await page.click('[data-more="storage:s-silo"] summary');
    await page.waitFor("(localStorage.getItem('omr-openStorages') ?? '').includes('s-silo')", 'Lagerort gemerkt');
    await page.evaluate('location.reload()');
    await sleep(300);
    await page.waitFor("document.querySelector('[data-action=open-setup]')", 'Startseite nach Neuladen');
    await page.click('[data-tab=stock]');
    await page.waitFor(`${silo}?.open === true`, 'Lagerort nach Neustart offen');
    assert.equal(await page.evaluate("document.querySelector('[data-more=\"storage:s-halle\"]').open"), false);
    // Zuklappen wird genauso gemerkt
    await page.click('[data-more="storage:s-silo"] summary');
    await page.waitFor("localStorage.getItem('omr-openStorages') === '[]'", 'Zuklappen gemerkt');
    // Kacheln anordnen: Halle ganz nach oben, Reichweite ausblenden; gilt auch nach einem Neustart
    const heads = "[...document.querySelectorAll('#app .card h2')].map((h) => h.firstChild.textContent.trim())";
    await page.click('[data-action=open-arrange]');
    await page.click('[data-action=tile-select][data-tile="storage:s-halle"]');
    await page.click('[data-action=tile-move][data-value=top]');
    await page.click('[data-action=tile-toggle][data-tile=ranges]');
    await page.click('[data-action=back]');
    await page.waitFor("document.body.innerText.includes('Kacheln anordnen (1 ausgeblendet)')", 'zurück im Lager');
    await page.evaluate('location.reload()');
    await sleep(300);
    await page.waitFor("document.querySelector('[data-action=open-setup]')", 'Startseite nach Neuladen');
    await page.click('[data-tab=stock]');
    await page.waitFor("document.querySelector('[data-action=open-arrange][data-value=stock]')", 'Lager nach Neuladen');
    const arranged = await page.evaluate(heads);
    assert.equal(arranged[0], 'Halle Test');
    assert.ok(!arranged.includes('Reichweite je Futtermittel'));
    await page.click('[data-action=open-arrange]');
    await page.click('[data-action=tiles-reset]');
    await page.click('[data-action=back]');
    await page.waitFor("document.body.innerText.includes('Reichweite je Futtermittel')", 'Standard wiederhergestellt');
    assert.equal((await page.evaluate(heads))[0], 'Reichweite je Futtermittel');

    // Freie Analyse: Diagramm der Fütterung von heute, zweiter Wert mit eigener Einheit
    await page.click('[data-tab=history]');
    await page.click('[data-action=history-mode][data-value=analysis]');
    await page.waitFor("document.querySelector('.an-chart')", 'Diagramm der Analyse');
    assert.equal(await page.has('h2', 'Beladestatistik'), false);
    await page.click('[data-action=analysis-add]');
    await page.evaluate(`(() => { const s = document.querySelector('[data-analysis-series="1"][data-field=metric]'); s.value = 'deviationDm'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await page.waitFor("document.body.innerText.includes('Je Einheit ein eigenes Feld')", 'zweites Feld für Prozent');
    await page.click('[data-analysis=dualAxis]');
    await page.waitFor("document.body.innerText.includes('rechte Achse')", 'zwei Achsen in einem Feld');
    // Als Ansicht speichern, zurücksetzen und wieder öffnen
    await page.click('[data-action=analysis-view-save-new]');
    await fill('[data-dialog-input]', 'Test-Ansicht');
    await page.click('[data-dialog=ok]');
    await page.waitFor("document.body.innerText.includes('Ansicht „Test-Ansicht“ gespeichert.')", 'Ansicht gespeichert');
    await page.click('[data-action=analysis-remove][data-index="1"]');
    await page.click('[data-action=analysis-view]');
    await page.click('[data-action=analysis-view]');
    await page.waitFor("document.body.innerText.includes('rechte Achse')", 'Ansicht wieder geöffnet');
    await page.click('[data-action=history-mode][data-value=list]');

    // Verlauf, Fütterung öffnen, Storno-Rückfrage abbrechen
    await page.click('[data-action=open-feeding]');
    await page.waitFor("document.querySelector('.totals')?.parentElement.innerText.includes('Mischindex')", 'Mischindex in der gespeicherten Fütterung');
    await page.waitFor("document.body.innerText.includes('Jungrinder')", 'Fütterungsdetail mit Gruppen');
    await page.click('.more-actions summary'); // Stornieren steht unter „Weitere Aktionen“
    await page.click('button', 'Fütterung stornieren');
    await page.waitFor("document.querySelector('.dialog')", 'Rückfrage');
    await page.click('[data-dialog=cancel]');
    await page.waitFor("!document.querySelector('.dialog')", 'Rückfrage geschlossen');
    // Korrigieren: Die Abweichung in der Vorschau zählt auch die mitgefütterten Jungrinder, sonst passt sie nicht zu Soll und Ist daneben
    await page.click('[data-action=correct-feeding]');
    const [, target, actual, shown] = (await page.text('.manual-totals tr')).split(/\s*\t\s*/).map((x) => Number(x.replace('−', '-').replace(/[^\d,-]/g, '').replace(',', '.')));
    assert.ok(target > 0 && Math.abs((actual / target - 1) * 100 - shown) < 0.6, `Soll ${target}, Ist ${actual}, angezeigt ${shown} %`);
    await page.click('[data-action=back]');
    await page.waitFor("document.querySelector('[data-action=correct-feeding]')", 'zurück in der Fütterung');
    await page.click('[data-action=back]');

    // Übrige Bereiche öffnen sich ohne Fehler
    await page.click('[data-action=history-mode][data-value=report]');
    // Genauigkeit je Futtermittel und Schaufeln stehen in der Auswertung als Ergebniszeilen
    await page.waitFor(`document.querySelector('[data-more="report:accuracy"] table') && document.querySelector('[data-more="report:scoops"] table')`, 'Mischgenauigkeit und Schaufeln in der Auswertung');
    await page.click('[data-action=history-mode][data-value=journal]');
    await fill('[data-journal=q]', 'Testgerät');
    await page.waitFor("/[0-9]+ Einträge/.test(document.body.innerText) && !document.body.innerText.includes('Fütterung ·')", 'Protokoll nach der Suche gefiltert');
    await page.click('[data-tab=master]');
    await page.click('[data-view=rations]');
    await page.click('[data-action=edit-ration]');
    await page.click('[data-action=ration-tab][data-value=load]');
    await page.waitFor("document.body.innerText.includes('Beladereihenfolge')", 'Rationsformular');
    await page.click('[data-action=ration-tab][data-value=base]');
    // PDF: geht als Datei ans Teilen-Menü, ohne Kosten außer auf Wunsch
    await page.evaluate("navigator.canShare = () => true; navigator.share = async ({ files }) => { window.sharedPdf = { name: files[0].name, type: files[0].type, text: await files[0].text() }; }");
    const pdf = "document.querySelector('.topbar [data-action=ration-pdf]')";
    await page.click('.topbar [data-action=ration-pdf]');
    await page.waitFor("/Futterkosten/.test(document.querySelector('.dialog')?.innerText ?? '')", 'Frage nach den Kosten');
    // Daneben tippen bricht ab, ohne etwas zu teilen
    await page.evaluate("document.querySelector('.dialog-scrim').click()");
    await page.waitFor("!document.querySelector('.dialog')", 'Frage geschlossen');
    assert.equal(await page.evaluate('window.sharedPdf === undefined'), true);
    await page.evaluate(`${pdf}.click()`);
    await page.click('[data-dialog=cancel]'); // Mit Kosten
    await page.waitFor("window.sharedPdf", 'PDF mit Kosten');
    const costs = await page.evaluate('window.sharedPdf.text.length');
    await page.evaluate(`window.sharedPdf = undefined; ${pdf}.click()`);
    await page.click('[data-dialog=ok]'); // Ohne Kosten
    await page.waitFor("window.sharedPdf?.type === 'application/pdf' && window.sharedPdf.name.startsWith('ration-kuehe-') && window.sharedPdf.text.startsWith('%PDF-')", 'Ration als PDF geteilt');
    assert.ok(await page.evaluate('window.sharedPdf.text.length') < costs, 'ohne Kosten ist das PDF kürzer');
    await page.evaluate('delete navigator.canShare; delete navigator.share');
    await fill('[data-bind=name]', 'Testration Winter');
    await page.click('[data-action=save-ration]');
    await page.waitFor("document.body.innerText.includes('„Testration Winter“ gespeichert.')", 'Ration gespeichert');
    await page.click('[data-action=back]');

    // Stammdaten: Futtermittel anlegen, dann Gruppe ändern
    await page.click('[data-view=feeds]');
    await page.click('[data-action=new-feed]');
    // Erklärung: „?“ an der Beschriftung öffnet den Text direkt darunter, ein zweiter Tipp schließt ihn
    await page.click('label.input .label .help-toggle');
    await page.waitFor("document.querySelector('label.input .label + .help-text.open')", 'Erklärung unter der Beschriftung');
    await page.click('label.input .label .help-toggle');
    await page.waitFor("!document.querySelector('.help-text.open')", 'Erklärung wieder zu');
    await page.evaluate("document.querySelector('#md-form [name=name]').value = 'Heu Test'; document.querySelector('#md-form [name=dmPercent]').value = '86'");
    await page.click('[data-action=save-feed]');
    await page.waitFor("document.body.innerText.includes('„Heu Test“ gespeichert.')", 'Futtermittel gespeichert');
    assert.ok(await page.has('.list-row', 'Heu Test'));
    await page.click('[data-action=back]');
    await page.click('[data-view=groups]');
    await page.click('[data-action=edit-group]', 'Jungrinder');
    await page.evaluate("document.querySelector('#md-form [name=animalCount]').value = '12'");
    await page.click('[data-action=save-group]');
    await page.waitFor("document.body.innerText.includes('„Jungrinder“ gespeichert.')", 'Gruppe gespeichert');
    await page.click('[data-action=back]');
    await page.click('[data-view=categories]');
    await page.click('[data-action=new-category]');
    await fill('[data-bind=name]', 'Ballen Test');
    await page.evaluate("(() => { const el = document.querySelector('[data-bind=parentId]'); el.value = 'main-grass'; el.dispatchEvent(new Event('change', { bubbles: true })); })()");
    await page.click('[data-action=save-category]');
    await page.waitFor("document.body.innerText.includes('„Ballen Test“ gespeichert.')", 'Kategorie gespeichert');
    await page.click('[data-action=back]');

    // Lager: Heu in die Halle mit Pressschnitzeln einlagern (fragt nach der Entnahme), dann Verwurf buchen
    await page.click('[data-tab=stock]');
    await page.click('.fab-main');
    await page.click('[data-action=new-batch]');
    await page.evaluate("(() => { const el = document.querySelector('[data-bind=feedId]'); el.value = [...el.options].find((o) => o.text.includes('Heu Test')).value; el.dispatchEvent(new Event('change', { bubbles: true })); })()");
    await page.evaluate("(() => { const el = document.querySelector('[data-bind=storageId]'); el.value = 's-halle'; el.dispatchEvent(new Event('change', { bubbles: true })); })()");
    // Eingabehilfe: „Weiter“ prüft nur den gezeigten Schritt, fehlt die Menge, geht es nicht weiter
    await page.click('[data-action=wizard-next]');
    await page.waitFor("document.body.innerText.includes('Schritt 2 von 4')", 'Eingabehilfe, Schritt Menge');
    await page.click('[data-action=wizard-next]');
    await page.waitFor("document.body.innerText.includes('Die Menge muss größer als 0 sein.')", 'Meldung zur Menge');
    await fill('[data-bind=fmKg]', '2000');
    // In die Maske und zurück: Der Entwurf bleibt
    await page.click('[data-action=wizard-as-form]');
    await page.waitFor("document.querySelector('[data-bind=feedId]') && document.querySelector('[data-bind=fmKg]')?.value === '2000'", 'Maske mit demselben Entwurf');
    await page.click('[data-action=form-as-wizard]');
    await page.click('[data-action=wizard-next]');
    await page.waitFor("document.querySelector('[data-bind=fmKg]')?.value === '2000'", 'zurück in der Eingabehilfe');
    await page.click('[data-action=wizard-next]');
    await page.waitFor("document.querySelector('[data-bind=pricePerT]')", 'Schritt Preis');
    // Preis je t FM und je t TM hängen zusammen: Eingabe in einem Feld füllt das andere berechnet (Heu Test: TS 86 %)
    await fill('[data-bind=pricePerT]', '86');
    assert.equal(await page.evaluate("document.querySelector('[data-bind=pricePerTDm]').value"), '100');
    await fill('[data-bind=pricePerTDm]', '200');
    assert.equal(await page.evaluate("document.querySelector('[data-bind=pricePerT]').value"), '172');
    await fill('[data-bind=pricePerTDm]', '');
    assert.equal(await page.evaluate("document.querySelector('[data-bind=pricePerT]').value"), '');
    await page.click('[data-action=wizard-next]');
    await page.waitFor("document.body.innerText.includes('Danach fragt die App, wie entnommen wird.')", 'Prüfseite nennt das andere Futter');
    await page.click('[data-action=save-batch]');
    await page.click('[data-action=confirm-withdrawal]');
    await page.waitFor("document.body.innerText.includes('Heu Test eingelagert.')", 'Charge im Lager');
    assert.ok(await page.evaluate("!!document.querySelector('[data-tab=stock].active') && !document.querySelector('.wizard')"), 'alle Schritte sind geschlossen');
    await page.click('.fab-main');
    await page.click('[data-action=new-discard]');
    await page.evaluate("(() => { const el = document.querySelector('[data-bind=batchId]'); el.value = [...el.options].find((o) => o.text.includes('Grassilage Test')).value; el.dispatchEvent(new Event('change', { bubbles: true })); })()");
    await page.click('[data-action=discard-kg][data-value="25"]');
    await page.click('[data-action=discard-reason]');
    await page.click('[data-action=save-discard]');
    await page.waitFor("document.body.innerText.includes('Verwurf von 25 kg gebucht.')", 'Verwurf gebucht');

    // Restmenge aus der Restlänge: erst die ganze Länge gestern speichern, dann 40 m heute; die Dichte kommt dann aus
    // dem Verbrauch dazwischen (der Fütterung oben) statt aus der eingetragenen Dichte
    await page.click('[data-action=silo-check][data-id=s-silo]');
    await fill('[data-bind=remainingLengthM]', '50');
    await fill('[data-bind=date]', await page.evaluate("new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date(Date.now() - 864e5))"));
    await page.click('[data-action=silo-measure]');
    await page.waitFor("document.body.innerText.includes('Messung gespeichert: 50 m')", 'erste Messung');
    await fill('[data-bind=remainingLengthM]', '40');
    await fill('[data-bind=date]', await page.evaluate("new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date())"));
    // Die eingegebene Restlänge zählt schon vor dem Speichern für die Dichte (Anzeige folgt der Eingabe verzögert)
    await page.waitFor("document.getElementById('silo-result').innerText.includes('Lagerdichte (aus Verbrauch)')", 'Dichte mit der Eingabe');
    await page.click('[data-action=silo-measure]');
    await page.waitFor("document.body.innerText.includes('Messung gespeichert: 40 m')", 'zweite Messung');
    assert.match(await page.evaluate('document.body.innerText'), /Lagerdichte \(aus Verbrauch\)/);
    await page.click('[data-action=silo-inventory]');
    await page.waitFor("document.body.innerText.includes('laut Restlänge')", 'Inventur aus Restlänge');

    // Fütterung von gestern nachtragen: Ist je Ladeschritt
    await page.click('[data-tab=feed]');
    await page.click('.fab-main');
    await page.click('[data-action=new-manual]');
    const yesterday = new Date(Date.now() - 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Europe/Berlin' });
    await fill('[data-bind=date]', yesterday);
    await fill('[data-bind="amounts.st-gras"]', '1500');
    await fill('[data-bind="amounts.st-min"]', '4');
    await fill('[data-bind="amounts.st-ps"]', '560');
    await page.click('[data-action=save-manual]');
    await page.waitFor("document.body.innerText.includes('Fütterung nachgetragen.')", 'Fütterung nachgetragen');
    assert.match(await page.evaluate('document.body.innerText'), /nachgetragen/);

    // TS-Messung mit der Mikrowelle: 100 g nass, 32 g trocken → 32 %
    await page.click('[data-tab=feed]');
    await page.click('.fab-main');
    await page.click('[data-action=new-dm]');
    await page.evaluate("(() => { const el = document.querySelector('[data-bind=feedId]'); el.value = 'f-gras'; el.dispatchEvent(new Event('change', { bubbles: true })); })()");
    await fill('[data-bind=wetG]', '100');
    await fill('[data-bind=dryG]', '32');
    await page.click('[data-action=save-dm]');
    await page.waitFor("document.body.innerText.includes('TS-Messung gespeichert: Grassilage Test 32')", 'TS-Messung gespeichert');

    // TS im Lager antippen und schätzen: ohne Grund abgelehnt, mit „Regen“ gespeichert
    await page.click('[data-tab=stock]');
    await page.click('[data-action=new-dm][data-feed=f-gras]');
    await page.click('[data-action=dm-method][data-value=estimate]');
    await page.click('[data-action=dm-step][data-value="-1"]');
    await page.click('[data-action=save-dm]');
    await page.waitFor("document.body.innerText.includes('Bitte einen Grund für die Schätzung angeben.')", 'Grund ist Pflicht');
    await page.click('[data-action=dm-reason][data-value=rain]');
    await page.click('[data-action=save-dm]');
    await page.waitFor("document.body.innerText.includes('TS-Schätzung gespeichert: Grassilage Test 31')", 'Schätzung gespeichert');
    await page.click('[data-tab=stock]');
    // Lagerorte sind zugeklappt: den Lagerort mit der Grassilage aufklappen
    await page.click('.storage-fold:has([data-action=new-dm][data-feed=f-gras]) > summary');
    await page.waitFor("document.body.innerText.includes('geschätzt (Regen) heute')", 'TS im Lager mit Grund');
    // Startseite: Hinweis mit dem Weg zurück auf die letzte Messung (32 %)
    await page.click('[data-tab=feed]');
    await page.waitFor("/Grassilage Test[\\s\\S]*31[\\s\\S]*Regen[\\s\\S]*32/.test(document.querySelector('.estimate-card')?.innerText ?? '')", 'Karte TS geschätzt');
    await page.click('.estimate-card [data-action=dm-reset][data-feed=f-gras]');
    await page.waitFor("!document.querySelector('.estimate-card') && document.body.innerText.includes('TS-Gehalt Grassilage Test: wieder 32')", 'TS zurückgestellt');

    // Ballen frei als Ration: Jungrinder bekommen ab heute Ballen statt Mischration, Startseite zeigt „Futter vorlegen“
    await page.click('[data-tab=master]');
    await page.evaluate("[...document.querySelectorAll('button')].find((b) => b.innerText.includes('Rationen'))?.click()");
    await page.click('[data-action=new-ration][data-group=g-jung]');
    await page.click('[data-action=ration-mode][data-value=bales]');
    await fill('[data-bind=name]', 'Jungrinder Ballen');
    await page.click('[data-action=ration-next]');
    await page.click('[data-action=ration-add-bale-feed]');
    await page.evaluate(`(() => { const s = document.querySelector('[data-bale-feed="0"]'); s.value = 'feed:f-gras'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await page.click('[data-action=ration-next]');
    await page.waitFor("document.querySelector('.review-block')?.innerText.includes('Jungrinder Ballen')", 'Prüfen');
    await page.click('[data-action=save-ration]');
    await page.waitFor("document.body.innerText.includes('„Jungrinder Ballen“ gespeichert.')", 'Ballen-Ration gespeichert');
    assert.match(await page.evaluate('document.body.innerText'), /Jungrinder Ballen[\s\S]*Ballen · 1/);
    await page.click('[data-action=back]');
    await page.click('[data-tab=feed]');
    await page.waitFor("document.querySelector('[data-action=start-bales]')", 'Futter vorlegen auf der Startseite');
    assert.match(await page.text('[data-action=start-bales]'), /Jungrinder/);
    // Sicherung speichern steht im ＋ von Füttern und Lager
    await page.click('[data-action=fab-toggle]');
    assert.ok(await page.has('.fab-menu [data-action=backup-save]'));
    await page.click('[data-action=fab-close]');
    await page.click('[data-tab=stock]');
    await page.click('[data-action=fab-toggle]');
    assert.ok(await page.has('.fab-menu [data-action=backup-save]'));
    await page.click('[data-action=fab-close]');
    await page.click('[data-tab=feed]');

    await page.click('[data-action=open-settings]');
    await page.click('[data-action=settings-section][data-value=sync]');
    await page.waitFor("document.querySelector('[data-action=backup-save]')", 'Einstellungen');
    await page.click('[data-action=backup-save]');
    await page.waitFor("document.body.innerText.includes('Sicherung mit')", 'Sicherung gespeichert');
    assert.match(await page.evaluate('document.body.innerText'), /gesichert: heute/);

    assert.deepEqual(page.errors, [], `Fehler in der Konsole:\n${page.errors.join('\n')}`);
  } finally {
    await cdp.close();
    server.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});

/** Fütterung mit Ausgleich am ersten Schritt bis zum ersten Ladeschritt, dann `run` mit Hilfen */
async function withCompensation(/** @type {(p: any) => Promise<void>} */ run) {
  const dir = mkdtempSync(join(tmpdir(), 'omr-ui-'));
  const file = join(dir, 'test.omr.json');
  writeFileSync(file, JSON.stringify(fixtureBackup({ compensate: true })));
  const port = await freePort();
  const server = spawn(process.execPath, [new URL('../tools/serve.js', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
  const cdp = await launchChrome(/** @type {string} */ (chrome));
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`http://localhost:${port}/`); break; } catch { await sleep(100); } }
    const page = await openPage(cdp);
    await page.goto(`http://localhost:${port}/`);
    const type = async (/** @type {number} */ value) => {
      for (const c of String(value).replace('.', ',')) await page.click(`[data-action=key][data-key="${c}"]`);
      await page.click('[data-action=ok]');
    };
    const goal = async () => Number((await page.text('.goal:not(.shortfall) .goal-value')).replace(/[^\d,]/g, '').replace(',', '.'));
    const exists = (/** @type {string} */ sel) => page.evaluate(`!!document.querySelector(${JSON.stringify(sel)})`);
    await page.setFile('#backup-file', file);
    await page.waitFor("document.querySelector('.message')?.innerText.includes('Stand empfangen:')", 'Meldung nach dem Einlesen');
    await page.click('[data-action=open-setup][data-id=g-kuehe]');
    await page.waitFor("document.querySelector('[data-action=start]')", 'Seite Neue Beladung');
    await page.click('[data-action=start]');
    await page.waitFor("document.body.innerText.includes('Grassilage Test')", 'erster Ladeschritt');
    await run({ page, cdp, type, goal, exists });
  } finally {
    await cdp.close();
    server.kill();
    rmSync(dir, { recursive: true, force: true });
  }
}

const chromeSkip = { skip: !chrome && 'Chrome nicht gefunden (CHROME_PATH setzen)', timeout: 60_000 };

test('Klicktest: Fehlbeladung ausgleichen erst beim Abschließen des Schritts', chromeSkip, () => withCompensation(async ({ page, type, goal, exists }) => {
  // Zwischenwägung weit unter Soll: kein Angebot, weder im Schritt noch als Hinweis
  await type(Math.round((await goal()) / 2));
  assert.equal(await exists('.compensation'), false, 'kein Angebot bei Zwischenwägung');
  assert.equal(await exists('.overlay'), false);

  // Schritt abschließen: erst die Frage, Schritt bleibt offen
  await page.click('.dockrow [data-action=complete-step]');
  await page.waitFor("document.querySelector('.overlay.compensation')", 'Frage zum Ausgleich');
  assert.match(await page.text('.overlay.compensation'), /Grassilage Test: .* zu wenig geladen/);
  assert.match(await page.text('.overlay.compensation'), /verringern\? Dann entsteht dieselbe Mischung mit .* weniger\./);
  assert.ok(await exists('.overlay [data-action=complete-without-compensation]'));

  // Zurück zum Laden: Hinweis weg, Schritt offen
  await page.click('.overlay [data-action=back-to-loading]');
  await page.waitFor("!document.querySelector('.overlay')", 'Hinweis geschlossen');
  assert.match(await page.text('.feed'), /Grassilage Test/);

  // Erneut abschließen, ausgleichen und weiter
  await page.click('.dockrow [data-action=complete-step]');
  await page.waitFor("document.querySelector('.overlay.compensation')", 'Frage zum Ausgleich');
  await page.click('.overlay [data-action=accept-compensation-next]');
  await page.waitFor("document.body.innerText.includes('Feinwaage')", 'nächster Schritt');
  assert.equal(await exists('.compensation'), false, 'Ausgleich-Zeile nicht im nächsten Schritt');

  // Ausgleich steht in der Übersicht und lässt sich dort zurücknehmen
  await page.click('[data-action=view-step][data-step="Σ"]');
  await page.waitFor("document.querySelector('.compensation')", 'Ausgleich in der Übersicht');
  assert.match(await page.text('.compensation'), /Ausgleich nach Grassilage Test/);
  assert.ok(await exists('.compensation [data-action=undo-compensation]'));
}));

test('Klicktest: Beim Beladen bleibt die Zielmenge neben dem Ziffernfeld sichtbar, auch im Querformat und bei großer Schrift', chromeSkip, () => withCompensation(async ({ page, cdp, type, goal }) => {
  const size = (/** @type {number} */ width, /** @type {number} */ height) => cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
  // 317 × 615 und 275 × 533: Handy mit 412 × 800 bei 130 % und 150 % Schriftgröße
  const sizes = [[412, 800], [317, 615], [275, 533], [800, 360], [640, 330]];
  const inView = (/** @type {string} */ sel) => page.evaluate(`[...document.querySelectorAll(${JSON.stringify(sel)})].filter((e) => e.offsetWidth).map((e) => { const r = e.getBoundingClientRect(); return [e.innerText.trim().slice(0, 20), r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1]; }).filter((x) => !x[1]).map((x) => x[0])`);
  for (const [w, h] of sizes) {
    await size(w, h);
    await sleep(150);
    assert.deepEqual(await inView('.dock button'), [], `Ziffernfeld bei ${w} × ${h}`);
    assert.equal(await page.evaluate(`(() => { const d = document.querySelector('.dock').getBoundingClientRect();
      return [...document.querySelectorAll('.goal-value')].every((e) => { const r = e.getBoundingClientRect(); return r.bottom <= d.top || r.right <= d.left; }); })()`), true, `Zielmenge bei ${w} × ${h} verdeckt`);
  }
  // Überladen: alle Antworten müssen erreichbar sein
  await size(412, 800);
  await type(Math.round((await goal()) * 1.2));
  await page.waitFor("document.querySelector('.overlay')", 'Frage zum Ausgleich');
  for (const [w, h] of sizes) {
    await size(w, h);
    await sleep(150);
    assert.equal(await page.evaluate("[...document.querySelectorAll('.overlay button')].every((b) => { b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return b.contains(e); })"), true, `Antworten bei ${w} × ${h}`);
  }
  assert.deepEqual(page.errors, []);
}));

test('Klicktest: ＋-Menü im Lager passt im Querformat ganz ins Bild', chromeSkip, () => withApp({ events: mixEvents() }, async ({ page, cdp }) => {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 640, height: 330, deviceScaleFactor: 1, mobile: true });
  await page.click('[data-tab=stock]');
  await page.click('[data-action=fab-toggle]');
  await sleep(500);
  const tops = await page.evaluate("[...document.querySelectorAll('.fab-menu button')].map((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight; })");
  assert.ok(tops.length >= 5 && tops.every(Boolean), JSON.stringify(tops));
}));

test('Klicktest: Überladen fragt beim Übernehmen ebenso nach dem Ausgleich', chromeSkip, () => withCompensation(async ({ page, type, goal, exists }) => {
  await type(Math.round((await goal()) * 1.2));
  await page.waitFor("document.querySelector('.overlay.overload')", 'Hinweis Überladen');
  assert.equal(await exists('.overlay [data-action=accept-compensation-next]'), false, 'kein Ausgleich vor dem Abschließen');
  await page.click('.overlay [data-action=complete-step]');
  await page.waitFor("document.querySelector('.overlay.compensation')", 'Frage zum Ausgleich');
  assert.match(await page.text('.overlay.compensation'), /zu viel geladen/);
  assert.match(await page.text('.overlay.compensation'), /erhöhen\? Dann entsteht dieselbe Mischung mit .* mehr\./);
  // Langer Name: Das Dock wächst nach oben, Text und Knöpfe bleiben im Rahmen und die Waage bleibt frei
  const layout = await page.evaluate(`(() => {
    const p = document.querySelector('.overlay.compensation p');
    p.textContent = p.textContent.replace('Grassilage Test', 'Grassilage 1.+2. Schnitt 26 vom Fahrsilo hinten');
    const r = (sel) => document.querySelector(sel).getBoundingClientRect();
    const box = r('.overlay.compensation');
    return { textInside: r('.overlay.compensation p').top >= box.top, buttonsInside: r('.overlay [data-action=back-to-loading]').bottom <= box.bottom,
      belowScale: box.top >= r('.dock .display').bottom, onScreen: box.bottom <= innerHeight && r('.dock').top >= 0 };
  })()`);
  assert.deepEqual(layout, { textInside: true, buttonsInside: true, belowScale: true, onScreen: true });
  // Ohne Ausgleich weiter: Schritt abgeschlossen, keine Ausgleich-Zeile
  await page.click('.overlay [data-action=complete-without-compensation]');
  await page.waitFor("document.body.innerText.includes('Feinwaage')", 'nächster Schritt');
  assert.equal(await exists('.compensation'), false);
}));

test('Klicktest: Charge → „Verfüttern“ öffnet „Futter vorlegen“ mit der Charge, speichern führt zurück', chromeSkip, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'omr-ui-'));
  const file = join(dir, 'test.omr.json');
  writeFileSync(file, JSON.stringify(fixtureBackup()));
  const port = await freePort();
  const server = spawn(process.execPath, [new URL('../tools/serve.js', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
  const cdp = await launchChrome(/** @type {string} */ (chrome));
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`http://localhost:${port}/`); break; } catch { await sleep(100); } }
    const page = await openPage(cdp);
    await page.goto(`http://localhost:${port}/`);
    await page.setFile('#backup-file', file);
    await page.waitFor("document.querySelector('.message')?.innerText.includes('Stand empfangen:')", 'Meldung nach dem Einlesen');
    await page.click('[data-tab=stock]');
    await page.waitFor("document.querySelector('[data-action=open-batch]')", 'Chargen im Lager');
    await page.click('[data-action=open-batch]');
    await page.click('[data-action=batch-feed]');
    await page.waitFor("document.querySelector('details[open] [data-free-amount]')", 'Futter vorlegen mit offener Charge');
    assert.ok(await page.has('h2', 'Futter vorlegen'));
    // Menge bei der hervorgehobenen Charge für eine Gruppe eintragen
    await page.click('input[data-bale-group="g-jung"]');
    await page.waitFor("document.querySelector('input[data-bale-group=\"g-jung\"]').checked", 'Gruppe gewählt');
    assert.ok(await page.has('.cogroup', 'Kühe'), 'Liste bleibt beim Auswählen offen, für weitere Gruppen');
    await page.evaluate(`(() => { const el = document.querySelector('.cogroup.on [data-free-amount]'); el.value = '400'; el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await page.waitFor("document.body.innerText.includes('Vorgelegt ≈ 400')", 'Summe mit kg');
    await page.click('[data-action=bale-save]');
    await page.waitFor("document.body.innerText.includes('400,0 kg vorgelegt (Jungrinder).')", 'gespeichert');
    await page.waitFor("document.querySelector('[data-action=batch-feed]')", 'zurück bei der Charge');
    assert.deepEqual(page.errors, [], `Fehler in der Konsole:\n${page.errors.join('\n')}`);
  } finally {
    await cdp.close();
    server.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Klicktest: Lager → „Neu geöffnet“ und „Stand“ bei Heu, die Karte „Ohne Futteraufnahme“ zeigt den offenen Ballen', chromeSkip, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'omr-ui-'));
  const file = join(dir, 'test.omr.json');
  writeFileSync(file, JSON.stringify(fixtureBackup({ bales: true })));
  const port = await freePort();
  const server = spawn(process.execPath, [new URL('../tools/serve.js', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
  const cdp = await launchChrome(/** @type {string} */ (chrome));
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`http://localhost:${port}/`); break; } catch { await sleep(100); } }
    const page = await openPage(cdp);
    await page.goto(`http://localhost:${port}/`);
    await page.setFile('#backup-file', file);
    await page.waitFor("document.querySelector('.message')?.innerText.includes('Stand empfangen:')", 'Meldung nach dem Einlesen');
    await page.click('[data-tab=stock]');
    // Zeile in der Karte „Ohne Futteraufnahme“ antippen: bei Ballen öffnet „Neu geöffnet“
    await page.waitFor("document.querySelector('[data-action=new-level][data-feed]')", 'Karte „Ohne Futteraufnahme“');
    await page.click('[data-action=new-level][data-feed]');
    await page.waitFor("document.body.innerText.includes('Neu geöffnet: Heu Test')", 'Formular Neu geöffnet');
    // Charge ist vorgewählt, das Ballengewicht (3200 kg / 10 Ballen) vorgeschlagen
    assert.equal(await page.evaluate("document.querySelector('[data-bind=kgPerBale]').value"), '320');
    await page.click('[data-action=save-level]');
    await page.waitFor("document.body.innerText.includes('Stand gespeichert: Heu Test')", 'Stand gespeichert');
    await page.waitFor("document.body.innerText.includes('9 Ballen + offener voll')", 'Karte zeigt den offenen Ballen');
    // Anteil: ½
    await page.click('[data-action=new-level][data-feed]');
    await page.click('[data-action=level-mode][data-value=fraction]');
    await page.waitFor("document.querySelector('[data-action=level-fraction]')", 'Formular Stand');
    await page.click('[data-action=level-fraction][data-value=\"0.5\"]');
    await page.click('[data-action=save-level]');
    await page.waitFor("document.body.innerText.includes('9 Ballen + offener ½')", 'Karte zeigt den halben Ballen');
    assert.deepEqual(page.errors, [], `Fehler in der Konsole:\n${page.errors.join('\n')}`);
  } finally {
    await cdp.close();
    server.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Klicktest: Roboter-Tabelle einlesen, erneut einlesen ändert nichts', chromeSkip, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'omr-ui-'));
  const backup = fixtureBackup();
  const extra = (id, type, payload) => makeEvent({ id, type, deviceId: 'dev', occurredAt: '2026-11-02T06:00:00.000Z', recordedAt: '2026-11-02T06:00:00.000Z', payload });
  const events = [...backup.events,
    extra('0193d000-0000-7000-8000-0000000e0001', EVENT_TYPES.masterDataChanged, { entity: 'feedGroup', entityId: 'g-kuehe', changes: [{ field: 'lactating', to: true }] }),
    extra('0193d000-0000-7000-8000-0000000e0002', EVENT_TYPES.feedingCompleted, { groupId: 'g-kuehe', groupName: 'Kühe', animalCount: 40, hours: 24, items: [{ kind: 'feed', id: 'i', feedId: 'f-gras' }], steps: [{ stepId: 's', kind: 'load', itemId: 'i', readings: [{ id: 'r', at: '2026-11-02T06:00:00.000Z', feedId: 'f-gras', scaleBefore: 0, scaleAfter: 1000, fmKg: 1000, dmKg: 300, mode: 'direct' }] }], totals: { actualFmKg: 1000 } }),
    extra('0193d000-0000-7000-8000-0000000e0003', EVENT_TYPES.milkRecorded, { from: '2026-11-03', to: '2026-11-03', source: 'tanker', totalKg: 1000 })];
  const file = join(dir, 'test.omr.json'), csv = join(dir, 'roboter.csv');
  writeFileSync(file, JSON.stringify(createBackup({ events, deviceId: 'dev', createdAt: '2026-11-04T06:00:00.000Z' })));
  // Excel speichert mit Windows-Zeichensatz: „ü“ in der Überschrift
  writeFileSync(csv, Buffer.from('Datum;Milch gesamt;Milch separiert;Kühe gemolken;Kraftfutter\n01.11.2026;900;0;40;\n03.11.2026;1060;50;40;200\n04.11.2026;1000,5;40,5;38;\n', 'latin1'));
  const port = await freePort();
  const server = spawn(process.execPath, [new URL('../tools/serve.js', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
  const cdp = await launchChrome(/** @type {string} */ (chrome));
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`http://localhost:${port}/`); break; } catch { await sleep(100); } }
    const page = await openPage(cdp);
    await page.goto(`http://localhost:${port}/`);
    await page.setFile('#backup-file', file);
    await page.waitFor("document.querySelector('.message')?.innerText.includes('Stand empfangen:')", 'Meldung nach dem Einlesen');
    await page.click('[data-tab=history]');
    await page.click('[data-action=history-mode][data-value=report], [data-action=history-mode][data-mode=report]');
    await page.waitFor("document.querySelector('[data-action=open-milk]')", 'Knopf Milch eintragen');
    await page.click('[data-action=open-milk]');
    await page.waitFor("document.querySelector('[data-action=robot-load]')", 'Karte Roboter-Tabelle');
    await page.setFile('#robot-file', csv);
    await page.waitFor("document.body.innerText.includes('2 Tage zum Einlesen')", 'Vorschau');
    assert.ok(await page.evaluate("document.body.innerText.includes('1 Tag vor der ersten Fütterung')"));
    // Kraftfutter-Spalte von Hand zuordnen
    await page.evaluate("(() => { const s = document.querySelector('[data-robot-feed]'); s.value = 'f-gras'; s.dispatchEvent(new Event('change', { bubbles: true })); })()");
    await page.waitFor("document.body.innerText.includes('1 Tag zum Einlesen')", 'Vorschau Kraftfutter');
    await page.click('[data-action=save-robot-import]');
    await page.waitFor("document.body.innerText.includes('eingelesen: Milch für 2 Tage, Kraftfutter für 1 Tag.')", 'Meldung');
    await page.waitFor("/\\+1\\s% \\(1 Abholung\\)/.test(document.body.innerText)", 'Abweichung zum Milchwagen');
    await page.setFile('#robot-file', csv);
    await page.waitFor("document.body.innerText.split('Nichts Neues in der Datei').length === 3", 'nichts Neues');
    // Fett und Eiweiß aus einer Tabelle ohne Milchspalten des Roboters
    await page.click('[data-action=back]');
    writeFileSync(csv, 'Gruppenname;Datum;Milchproduktion;Fett;Eiweiß\nJung;03.11.2026;300;4,0;3,4\nAlt;03.11.2026;700;5,0;3,8\n');
    await page.setFile('#robot-file', csv);
    await page.waitFor("/Einträge für Inhaltsstoffe gefunden[\\s\\S]*Nicht in der Datei gefunden: Milchmenge und Kraftfutter/.test(document.body.innerText)", 'Zusammenfassung');
    await page.waitFor("/03\\.11\\.26\\s+4,70\\s%\\s+3,68\\s%/.test(document.body.innerText)", 'Vorschau Fett und Eiweiß');
    await page.click('[data-action=save-robot-import]');
    await page.waitFor("document.body.innerText.includes('eingelesen: Fett und Eiweiß für 1 Tag.')", 'Meldung Fett und Eiweiß');
    // Von Hand ohne Milchmenge
    await page.waitFor("document.querySelector('[data-bind=fatPercent]')", 'Feld Fett');
    await page.evaluate("for (const [k, v] of [['fatPercent', '4,2'], ['proteinPercent', '3,5']]) { const i = document.querySelector(`[data-bind=${k}]`); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); }");
    await page.click('[data-action=save-milk]');
    await page.waitFor("document.body.innerText.includes('Fett und Eiweiß eingetragen.')", 'Eintrag von Hand');
    // Laborbericht als PDF: Futtermittel wählen, Felder sind ausgefüllt
    const pdf = `${csv}.pdf`;
    writeFileSync(pdf, Buffer.from(buildPdf([table(LAB_ROWS)])));
    await page.setFile('#report-file', pdf);
    await page.waitFor("document.body.innerText.includes('Maissilage Test · 03.09.26 · TS 32,5')", 'Laborbericht erkannt');
    await page.click('[data-action=report-feed]');
    await page.waitFor("document.querySelector('[data-bind=\"values.me\"]')?.value === '11,2'", 'Werte aus dem PDF');
    await page.evaluate("document.querySelector('[data-bind=date]').value = '2026-11-01'; document.querySelector('[data-bind=date]').dispatchEvent(new Event('input', { bubbles: true }))");
    await page.click('[data-action=nutrient-own-save]');
    await page.waitFor("/Eigene Werte für .* gespeichert/.test(document.body.innerText)", 'Laborbericht gespeichert');
    rmSync(pdf);
    // Kuhzahl 40 → 38: Hinweis auf der Startseite, „Passt so“ blendet ihn aus
    await page.reload();
    await page.waitFor("document.querySelector('.cow-hint')?.innerText.includes('38 statt 40 melkende Kühe')", 'Hinweis Kuhzahl');
    await page.click('.cow-hint [data-action=confirm-cows]');
    await page.waitFor("!document.querySelector('.cow-hint')", 'Hinweis bestätigt');
    assert.deepEqual(page.errors, [], `Fehler in der Konsole:\n${page.errors.join('\n')}`);
  } finally {
    await cdp.close();
    server.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Klicktest: neue Ration mit der Eingabehilfe – übernehmen, zurück, prüfen, ändern, speichern; Maske mit demselben Entwurf', chromeSkip, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'omr-ui-'));
  const file = join(dir, 'test.omr.json');
  writeFileSync(file, JSON.stringify(fixtureBackup()));
  const port = await freePort();
  const server = spawn(process.execPath, [new URL('../tools/serve.js', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
  const cdp = await launchChrome(/** @type {string} */ (chrome));
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`http://localhost:${port}/`); break; } catch { await sleep(100); } }
    const page = await openPage(cdp);
    await page.goto(`http://localhost:${port}/`);
    const set = (/** @type {string} */ sel, /** @type {string} */ value) => page.evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    const step = (/** @type {string} */ title) => page.waitFor(`document.querySelector('.wizard h2')?.innerText === ${JSON.stringify(title)}`, `Schritt ${title}`);
    const value = (/** @type {string} */ sel) => page.evaluate(`document.querySelector(${JSON.stringify(sel)}).value`);
    await page.setFile('#backup-file', file);
    await page.waitFor("document.querySelector('.message')?.innerText.includes('Stand empfangen:')", 'Meldung nach dem Einlesen');
    await page.click('[data-tab=master]');
    await page.click('[data-action=open-view][data-view=rations]');

    // Bisherige Ration ist vorausgewählt, Name vorgeschlagen, abgelöste Ration genannt
    await page.click('[data-action=new-ration][data-group=g-kuehe]');
    await step('Grundlage');
    assert.equal(await value('[data-ration-source]'), 'r-test');
    assert.match(await value('[data-bind=name]'), /^Kühe /);
    assert.match(await page.text('.wizard'), /Löst ab .* „Testration“ ab/);
    // Unverändert verlassen: keine Nachfrage
    await page.click('[data-action=back]');
    await page.waitFor("!document.querySelector('.wizard') && document.querySelector('[data-action=new-ration]')", 'Liste ohne Nachfrage');
    await page.click('[data-action=new-ration][data-group=g-kuehe]');
    await step('Grundlage');
    await set('[data-bind=name]', 'Winter');
    await page.click('[data-action=ration-next]');
    await step('Futtermittel');

    // Fehler dieses Schritts hält auf, danach geht es weiter
    await set('[data-bind="items.0.amount.value"]', '0');
    await page.click('[data-action=ration-next]');
    await page.waitFor("document.querySelector('.wizard .message')?.innerText.includes('Grassilage Test: Menge muss größer als 0 sein')", 'Meldung im Schritt');
    await set('[data-bind="items.0.amount.value"]', '12');
    // Bezug wechseln rechnet um; die Tierzahl passt Gruppen-Mengen schon beim Tippen an
    const unit = await value('[data-unit="0"]');
    await set('[data-unit="0"]', 'fm-animal');
    const perAnimal = await value('[data-bind="items.0.amount.value"]');
    await set('[data-unit="0"]', 'fm-group');
    const num = (/** @type {string} */ x) => Number(x.replace('.', '').replace(',', '.'));
    const herd = num(await value('[data-entry-animals]'));
    const inGroup = num(await value('[data-bind="items.0.amount.value"]'));
    assert.ok(Math.abs(inGroup - num(perAnimal) * herd) < 0.05 * herd, `${inGroup} = ${perAnimal} × ${herd}`);
    await page.evaluate(`(() => { const el = document.querySelector('[data-entry-animals]'); el.value = '${herd * 2}'; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    assert.ok(Math.abs(num(await value('[data-bind="items.0.amount.value"]')) - inGroup * 2) < 0.01);
    await page.evaluate(`(() => { const el = document.querySelector('[data-entry-animals]'); el.value = '${herd}'; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await set('[data-unit="0"]', unit);
    assert.equal(await value('[data-bind="items.0.amount.value"]'), '12');
    await page.click('[data-action=ration-next]');
    await step('Beladereihenfolge');
    await page.click('[data-action=ration-move-step][data-index="0"][data-delta="1"]');
    // Zurück über den Browserverlauf: Eingaben bleiben, auch die aus dem späteren Schritt
    await page.evaluate('history.back()');
    await step('Futtermittel');
    assert.equal(await value('[data-bind="items.0.amount.value"]'), '12');
    await page.click('[data-action=ration-next]');
    await step('Beladereihenfolge');
    assert.match(await page.text('.seq-step'), /Mineral Test/);
    await page.click('[data-action=ration-next]');
    await step('Dauer und Futterreste');
    await page.click('[data-action=ration-next]');
    await step('Zusätzlich');
    await page.click('[data-action=ration-next]');
    await step('Prüfen und speichern');

    // Ändern führt zum Schritt und zurück zum Prüfen
    await page.click('[data-action=ration-edit-step][data-step=duration]');
    await step('Dauer und Futterreste');
    await set('[data-bind=refusalAllowance]', '5');
    await page.click('[data-action=ration-next]');
    await step('Prüfen und speichern');
    assert.match(await page.text('.wizard'), /Restfutter-Zuschlag 5/);
    await page.click('[data-action=save-ration]');
    await page.waitFor("document.body.innerText.includes('„Winter“ gespeichert.') && !document.querySelector('.wizard')", 'gespeichert, zurück in der Liste');
    assert.ok(await page.has('.list-row', 'Winter'));
    assert.ok(await page.has('.list-row', 'Testration'));
    // Gespeichert wie über die Maske: Menge, Reihenfolge und Mitfüttern stimmen
    await page.evaluate("[...document.querySelectorAll('[data-action=edit-ration]')].find((b) => b.innerText.includes('Winter')).click()");
    await page.waitFor("document.querySelector('[data-action=ration-tab]')", 'bestehende Ration öffnet in der Maske');
    assert.equal(await value('[data-bind="items.0.amount.value"]'), '12');
    assert.match(await page.text('#ration-figures'), /TM je Tier/);
    await page.click('[data-action=ration-tab][data-value=load]');
    assert.match(await page.text('.step-line'), /Mineral Test/);
    // Antippen öffnet die Felder des Schritts
    await page.click('.step-line');
    assert.ok(await page.has('.row-open [data-action=ration-move-step]'));
    await page.click('[data-action=ration-tab][data-value=base]');
    assert.ok(await page.evaluate("document.querySelector('[data-ration-group=g-jung]').checked"));
    // Maske mit Eingaben verlassen: nachfragen; „Weiter bearbeiten“ behält alles, „Verwerfen“ schließt
    await set('[data-bind=name]', 'Winter neu');
    // Bereich wechseln behält Eingaben; ein Fehler führt beim Speichern zu seinem Bereich
    await page.click('[data-action=ration-tab][data-value=feed]');
    await set('[data-bind="items.0.amount.value"]', '');
    await page.click('[data-action=ration-tab][data-value=rating]');
    await page.click('[data-action=save-ration]');
    await page.waitFor("/Bitte prüfen/.test(document.querySelector('.ration-form .message')?.innerText ?? '') && document.querySelector('.tabs .on').innerText === 'Futter'", 'Bereich mit dem Fehler');
    await page.click('[data-action=ration-tab][data-value=base]');
    await page.click('.topbar [data-action=back]');
    await page.waitFor("document.querySelector('.dialog')?.innerText.includes('Eingaben verwerfen?')", 'Rückfrage');
    await page.click('[data-dialog=cancel]');
    assert.equal(await value('[data-bind=name]'), 'Winter neu');
    await page.click('[data-action=back]');
    await page.click('[data-dialog=ok]');
    await page.waitFor("document.querySelector('[data-action=new-ration]')", 'Liste nach dem Verwerfen');
    assert.ok(!(await page.has('.list-row', 'Winter neu')));
    // Ohne Änderung keine Rückfrage
    await page.evaluate("[...document.querySelectorAll('[data-action=edit-ration]')].find((b) => b.innerText.includes('Winter')).click()");
    await page.waitFor("document.querySelector('[data-action=ration-tab]')", 'Maske');
    await page.click('[data-action=back]');
    await page.waitFor("document.querySelector('[data-action=new-ration]')", 'Liste');

    // Mit Eingaben verlassen: Nachfrage; „Weiter bearbeiten“ behält alles
    await page.click('[data-action=new-ration][data-group=g-jung]');
    await step('Grundlage');
    assert.equal(await value('[data-ration-source]'), '');
    await set('[data-bind=name]', 'Probe');
    await page.click('[data-action=back]');
    await page.click('[data-dialog=cancel]');
    assert.equal(await value('[data-bind=name]'), 'Probe');
    // Mitten drin in die Maske wechseln: gleicher Entwurf, das Gerät merkt es sich
    await page.click('[data-action=ration-next]');
    await step('Futtermittel');
    await page.click('[data-action=ration-add-item]');
    await set('[data-bind="items.0.feedId"]', 'f-gras');
    await set('[data-bind="items.0.amount.value"]', '100');
    await page.click('[data-action=ration-as-form]');
    await page.waitFor("!document.querySelector('.wizard') && document.querySelector('[data-action=ration-as-wizard]')", 'Maske');
    assert.equal(await value('[data-bind=name]'), 'Probe');
    await page.click('[data-action=ration-tab][data-value=feed]');
    assert.equal(await value('[data-bind="items.0.amount.value"]'), '100');
    await page.click('[data-action=save-ration]');
    await page.waitFor("document.body.innerText.includes('„Probe“ gespeichert.') && document.querySelector('[data-action=new-ration]')", 'aus der Maske gespeichert');
    await page.click('[data-action=new-ration][data-group=g-jung]');
    await page.waitFor("document.querySelector('[data-action=ration-as-wizard]')", 'Maske gemerkt');
    await page.click('[data-action=ration-as-wizard]');
    await step('Grundlage');
    assert.deepEqual(page.errors, [], `Fehler in der Konsole:\n${page.errors.join('\n')}`);
  } finally {
    await cdp.close();
    server.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Restfutter-Regelung: − und + stellen auf dem Startbildschirm das Ziel ein, der Zuschlag steht daneben', { skip: !chrome && 'Chrome nicht gefunden (CHROME_PATH setzen)', timeout: 60_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'omr-ui-'));
  const file = join(dir, 'test.omr.json');
  writeFileSync(file, JSON.stringify(fixtureBackup({ adjust: true })));
  const port = await freePort();
  const server = spawn(process.execPath, [new URL('../tools/serve.js', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
  const cdp = await launchChrome(/** @type {string} */ (chrome));
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`http://localhost:${port}/`); break; } catch { await sleep(100); } }
    const page = await openPage(cdp);
    await page.goto(`http://localhost:${port}/`);
    await page.setFile('#backup-file', file);
    await page.waitFor("document.querySelector('.message')?.innerText.includes('Stand empfangen:')", 'Meldung nach dem Einlesen');
    await page.click('[data-action=open-setup][data-id=g-kuehe]');
    await page.waitFor("document.querySelector('[data-action=refusal-inc]')", 'Seite Neue Beladung');
    const field = () => page.evaluate("document.querySelector('[data-action=refusal-inc]').closest('.stepper').innerText.replace(/\\s+/g, ' ')");
    assert.match(await field(), /Restfutter-Ziel Zuschlag 1 %, nach Resten angepasst.* 1 % /);
    await page.click('[data-action=refusal-inc]');
    assert.match(await field(), /Restfutter-Ziel Zuschlag 2 %.* 2 % /);
  } finally {
    server.kill();
    await cdp.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Tierzahl: auf dem Startbildschirm geändert bleibt sie gemerkt, eine spätere Änderung der Gruppe gilt auch bei mitgefütterten', chromeSkip, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'omr-ui-'));
  const file = join(dir, 'test.omr.json');
  const backup = fixtureBackup();
  writeFileSync(file, JSON.stringify(backup));
  const port = await freePort();
  const server = spawn(process.execPath, [new URL('../tools/serve.js', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
  const cdp = await launchChrome(/** @type {string} */ (chrome));
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`http://localhost:${port}/`); break; } catch { await sleep(100); } }
    const page = await openPage(cdp);
    const load = async () => {
      await page.goto(`http://localhost:${port}/`);
      await page.setFile('#backup-file', file);
      await page.waitFor("document.querySelector('.message')?.innerText.includes('Stand empfangen:')", 'Meldung nach dem Einlesen');
    };
    const openSetup = async () => {
      await page.waitFor("document.querySelector('[data-action=open-setup][data-id=g-kuehe]')", 'Startseite');
      await page.click('[data-action=open-setup][data-id=g-kuehe]');
      await page.waitFor("document.querySelector('[data-action=animals-inc]')", 'Seite Neue Beladung');
    };
    const counts = () => page.evaluate("[...document.querySelectorAll('[data-action=animals-inc], [data-action=co-animals-inc]')].map((b) => b.parentElement.querySelector('output').innerText).join('|')");
    await load();
    await openSetup();
    if (!(await page.evaluate("document.querySelector('[data-cogroup=g-jung]').checked"))) await page.click('[data-cogroup=g-jung]');
    await page.waitFor("document.querySelector('[data-action=co-animals-inc]')", 'mitgefütterte Gruppe eingeschaltet');
    await page.click('[data-action=animals-inc]');
    await page.click('[data-action=co-animals-inc]');
    assert.equal(await counts(), '41|11');
    await page.goto(`http://localhost:${port}/`);
    await openSetup();
    assert.equal(await counts(), '41|11');
    // Danach auf einem anderen Gerät in den Gruppen geändert
    const at = new Date().toISOString();
    const change = (n, entityId, to) => makeEvent({ id: `0193d000-0000-7000-8000-0000000099${n}`, type: EVENT_TYPES.masterDataChanged, deviceId: backup.deviceId, occurredAt: at, recordedAt: at,
      payload: { entity: 'feedGroup', entityId, changes: [{ field: 'animalCount', to }] } });
    writeFileSync(file, JSON.stringify(createBackup({ events: [...backup.events, change('01', 'g-kuehe', 38), change('02', 'g-jung', 6)], deviceId: backup.deviceId, createdAt: at })));
    await load();
    await openSetup();
    assert.equal(await counts(), '38|6');
  } finally {
    server.kill();
    await cdp.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Ordner und Server speichern dieselben Einträge gleichzeitig: kein Abbruch, nichts doppelt', chromeSkip, async () => {
  const port = await freePort();
  const server = spawn(process.execPath, [new URL('../tools/serve.js', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
  const cdp = await launchChrome(/** @type {string} */ (chrome));
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`http://localhost:${port}/`); break; } catch { await sleep(100); } }
    const page = await openPage(cdp);
    await page.goto(`http://localhost:${port}/`);
    await page.waitFor("document.querySelector('[data-action=open-settings]')", 'App geladen');
    const result = await page.evaluate(`(async () => {
      const s = await import('/src/app/store.js'); const c = await import('/src/core/index.js');
      const at = new Date().toISOString(); const before = (await s.allEvents()).length; let failed = 0; let saved = 0;
      for (let k = 0; k < 40; k++) {
        const events = Array.from({ length: 5 }, () => c.makeEvent({ id: crypto.randomUUID(), type: 'discard.recorded', deviceId: 'anderes-geraet', occurredAt: at, recordedAt: at, payload: {} }));
        const one = async () => { for (const e of events) if (await s.addEvent(e)) saved++; };
        const done = await Promise.allSettled([one(), one(), s.addEvents(events)]);
        failed += done.filter((r) => r.status === 'rejected').length;
        if (await s.addEvent(events[0])) saved = NaN;
      }
      return JSON.stringify({ failed, stored: (await s.allEvents()).length - before, twice: !(saved <= 200) }); })()`);
    assert.deepEqual(JSON.parse(result), { failed: 0, stored: 200, twice: false });
  } finally {
    server.kill();
    await cdp.close();
  }
});

test('Offenes Formular: eine Änderung, die der Abgleich inzwischen bringt, bleibt beim Speichern erhalten; dasselbe Feld wird als Konflikt gemeldet', chromeSkip, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'omr-ui-'));
  const file = join(dir, 'test.omr.json');
  const backup = fixtureBackup();
  writeFileSync(file, JSON.stringify(backup));
  const port = await freePort();
  const server = spawn(process.execPath, [new URL('../tools/serve.js', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
  const cdp = await launchChrome(/** @type {string} */ (chrome));
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`http://localhost:${port}/`); break; } catch { await sleep(100); } }
    const page = await openPage(cdp);
    await page.goto(`http://localhost:${port}/`);
    await page.setFile('#backup-file', file);
    await page.waitFor("document.querySelector('.message')?.innerText.includes('Stand empfangen:')", 'Meldung nach dem Einlesen');
    // Änderung eines anderen Geräts übernehmen, wie es der Ordnerabgleich im Hintergrund tut
    const remote = (/** @type {string} */ entity, /** @type {string} */ id, /** @type {any} */ patch) => page.evaluate(`(async () => {
      const r = await import('/src/app/runtime.js'); const s = await import('/src/app/store.js'); const c = await import('/src/core/index.js');
      const before = r.state.master['${entity}']['${id}']; const at = new Date().toISOString();
      await s.addEvent(c.makeEvent({ id: crypto.randomUUID(), type: 'masterdata.changed', deviceId: 'anderes-geraet', occurredAt: at, recordedAt: at, payload: c.masterDataChange({ entity: '${entity}', before, after: { ...before, ...${JSON.stringify(patch)} } }) }));
      await r.reloadEvents(); r.render(); return true; })()`);
    const saved = (/** @type {string} */ expr) => page.evaluate(`import('/src/app/runtime.js').then(({ state }) => JSON.stringify(${expr}))`).then((/** @type {string} */ x) => JSON.parse(x ?? 'null'));
    const conflicts = () => page.evaluate("Promise.all([import('/src/app/runtime.js'), import('/src/core/index.js')]).then(([r, c]) => c.masterDataConflicts(r.state.events).map((x) => x.field).join())");
    const list = async (/** @type {string} */ view) => { await page.click('[data-action=tab][data-tab=master]'); await page.click(`[data-action=open-view][data-view=${view}]`); };
    const setName = (/** @type {string} */ sel, /** @type {string} */ name) => page.evaluate(`(() => { const e = document.querySelector('${sel}'); e.value = '${name}'; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);

    // Futtermittel: hier der Name, anderswo der TS-Gehalt
    const feedId = await saved("Object.keys(state.master.feed)[0]");
    await list('feeds');
    await page.click(`[data-action=edit-feed][data-id="${feedId}"]`);
    await setName('#md-form [name=name]', 'Neuer Name');
    await remote('feed', feedId, { dmFraction: 0.41 });
    assert.equal(await page.evaluate("document.querySelector('#md-form [name=name]').value"), 'Neuer Name', 'Eingabe bleibt beim Abgleich stehen');
    await page.click('[data-action=save-feed]');
    await page.waitFor("document.querySelector('.message')?.innerText.includes('gespeichert')", 'Futtermittel gespeichert');
    const feed = await saved(`state.master.feed['${feedId}']`);
    assert.deepEqual([feed.name, feed.dmFraction], ['Neuer Name', 0.41]);
    assert.equal(await conflicts(), '');

    // Ration: hier der Name, anderswo der Zuschlag; danach auf beiden Geräten der Name
    const rationId = await saved("Object.keys(state.master.ration)[0]");
    for (const [name, patch, conflict] of [['Ration A', { refusalAllowance: 0.11 }, ''], ['Ration B', { name: 'Ration C' }, 'name']]) {
      await page.goto(`http://localhost:${port}/`);
      await page.waitFor("document.querySelector('[data-action=tab][data-tab=master]')", 'App nach dem Laden');
      await list('rations');
      await page.click(`[data-action=edit-ration][data-id="${rationId}"]`);
      await page.click('[data-action=ration-tab][data-value=base]');
      await setName('[data-bind=name]', String(name));
      await remote('ration', rationId, patch);
      await page.click('[data-action=save-ration]');
      await page.waitFor(`document.querySelector('.message')?.innerText.includes('„${name}“ gespeichert')`, 'Ration gespeichert');
      const ration = await saved(`state.master.ration['${rationId}']`);
      assert.deepEqual([ration.name, ration.refusalAllowance], [name, 0.11]);
      assert.equal(await conflicts(), conflict);
    }
  } finally {
    server.kill();
    await cdp.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Klicktest: Hinweis auf doppelt erfasste Fütterung, „Beide behalten“ und „Stornieren“', chromeSkip, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'omr-ui-'));
  const file = join(dir, 'test.omr.json');
  let n = 0;
  const id = () => `0193d000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
  const events = buildDemoEvents({ today: new Date().toISOString().slice(0, 10), newId: id, deviceId: 'handy' });
  // Die letzten beiden Fütterungen mit dem Mischwagen hat der Stall-PC 40 Minuten später noch einmal erfasst
  const last = effectiveFeedings(events).filter((f) => !f.payload.openEnded).slice(-2);
  for (const f of last) {
    const at = new Date(Date.parse(f.occurredAt) + 40 * 60_000).toISOString();
    events.push(makeEvent({ id: id(), type: EVENT_TYPES.feedingCompleted, deviceId: 'stall-pc', occurredAt: at, recordedAt: at, payload: f.payload }));
  }
  writeFileSync(file, JSON.stringify(createBackup({ events, deviceId: 'handy', createdAt: new Date().toISOString() })));
  const port = await freePort();
  const server = spawn(process.execPath, [new URL('../tools/serve.js', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
  const cdp = await launchChrome(/** @type {string} */ (chrome));
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`http://localhost:${port}/`); break; } catch { await sleep(100); } }
    const page = await openPage(cdp);
    await page.goto(`http://localhost:${port}/`);
    await page.setFile('#backup-file', file);
    const hints = "document.querySelectorAll('.duplicate-hint').length";
    await page.waitFor(`${hints} === 2`, 'zwei Hinweise');
    assert.match(await page.text('.duplicate-hint'), /Beide richtig\?/);
    await page.click('.duplicate-hint [data-action=keep-both]');
    await page.waitFor(`${hints} === 1`, 'ein Hinweis erledigt');
    await page.click('.duplicate-hint [data-action=void-feeding]');
    await page.click('[data-dialog=ok]');
    await page.waitFor(`${hints} === 0`, 'kein Hinweis mehr');
    await page.reload();
    assert.equal(await page.evaluate(hints), 0);
    assert.deepEqual(page.errors, [], `Fehler in der Konsole:\n${page.errors.join('\n')}`);
  } finally {
    await cdp.close();
    server.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Klicktest: PC-Ansicht – Start mit Auswertung, Seitenleiste, Kennzahlen zur Ration, Rückfrage bei Eingaben; schmal wieder wie am Handy', chromeSkip, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'omr-ui-'));
  const file = join(dir, 'test.omr.json');
  let n = 0;
  const id = () => `0193d000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
  const events = buildDemoEvents({ today: new Date().toISOString().slice(0, 10), newId: id, deviceId: 'pc' });
  writeFileSync(file, JSON.stringify(createBackup({ events, deviceId: 'pc', createdAt: new Date().toISOString() })));
  const port = await freePort();
  const server = spawn(process.execPath, [new URL('../tools/serve.js', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
  const cdp = await launchChrome(/** @type {string} */ (chrome));
  const size = (/** @type {number} */ width) => cdp.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`http://localhost:${port}/`); break; } catch { await sleep(100); } }
    const page = await openPage(cdp);
    await size(1440);
    await page.goto(`http://localhost:${port}/`);
    // Ohne Fütterungen beginnt auch der PC auf der Startseite
    await page.waitFor("document.querySelector('.navbar .active')?.innerText.includes('Füttern')", 'Startseite ohne Daten');
    await page.setFile('#backup-file', file);
    await page.waitFor("document.querySelector('.message')?.innerText.includes('Stand empfangen:')", 'Meldung nach dem Einlesen');
    await page.reload();
    await page.waitFor("document.querySelector('.navbar .active')?.innerText.includes('Auswertung') && document.querySelector('.report-cols')", 'Start mit der Auswertung');

    const fits = "document.documentElement.scrollWidth <= innerWidth";
    for (const [key, sel] of [['analysis', '.analysis-cols'], ['stock', '.cols'], ['feed', '.cols'], ['list', '#app .card'], ['journal', '#app .card'], ['master', '#app'], ['rations', '.ration-groups']]) {
      await page.click(`[data-action=wide-nav][data-value=${key}]`);
      await page.waitFor(`document.querySelector('.navbar .active')?.dataset.value === '${key}' && document.querySelector('${sel}')`, `Bereich ${key}`);
      assert.ok(await page.evaluate(fits), `${key}: kein Querscrollen`);
    }

    // Ration ändern: Die Kennzahlen daneben rechnen mit
    await page.evaluate("[...document.querySelectorAll('[data-action=edit-ration]')].find((e) => /TM je Tier/.test(e.innerText)).click()");
    await page.waitFor("/kg TM/.test(document.querySelector('#ration-overview')?.innerText ?? '')", 'Kennzahlen');
    assert.doesNotMatch(await page.text('#ration-overview'), /bisher/i);
    await page.evaluate("(() => { const el = document.querySelector('[data-bind=\"items.1.amount.value\"]'); el.value = String(Number(el.value.replace(',', '.')) * 2).replace('.', ','); el.dispatchEvent(new Event('input', { bubbles: true })); })()");
    await page.waitFor("/zu bisher/.test(document.querySelector('#ration-overview').innerText)", 'Vergleich mit der gespeicherten Ration');

    // Anderer Bereich mit offenen Eingaben: erst fragen
    await page.click('[data-action=wide-nav][data-value=report]');
    await page.click('[data-dialog=cancel]');
    assert.ok(await page.has('.ration-wide'), 'Formular bleibt offen');
    await page.click('[data-action=wide-nav][data-value=report]');
    await page.click('[data-dialog=ok]');
    await page.waitFor("document.querySelector('.report-cols')", 'Auswertung nach dem Verwerfen');

    // Neue Ration am PC gleich in der Maske
    await page.click('[data-action=wide-nav][data-value=rations]');
    await page.click('[data-action=new-ration]');
    await page.waitFor("document.querySelector('.ration-form [data-action=save-ration]')", 'Maske');

    // Fenster schmal: Leiste unten wie am Handy
    await size(390);
    await page.waitFor("!document.body.classList.contains('wide')", 'schmale Anordnung');
    await page.reload();
    await page.waitFor("document.querySelectorAll('.navbar [data-action=tab]').length > 0 && document.querySelector('.navbar .active')?.dataset.tab === 'feed'", 'Leiste unten, Start mit Füttern');
    assert.deepEqual(page.errors, [], `Fehler in der Konsole:\n${page.errors.join('\n')}`);
  } finally {
    await cdp.close();
    server.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Klicktest: Wetter – abgeschlossene Tage werden geholt und gespeichert, ohne Standort, und nicht doppelt', chromeSkip, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'omr-ui-'));
  const file = join(dir, 'test.omr.json');
  let n = 0;
  const id = () => `0193d000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
  const events = buildDemoEvents({ today: new Date().toISOString().slice(0, 10), newId: id, deviceId: 'handy' }).filter((e) => e.type !== EVENT_TYPES.weatherDayRecorded);
  writeFileSync(file, JSON.stringify(createBackup({ events, deviceId: 'handy', createdAt: new Date().toISOString() })));
  const port = await freePort();
  const server = spawn(process.execPath, [new URL('../tools/serve.js', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
  const cdp = await launchChrome(/** @type {string} */ (chrome));
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`http://localhost:${port}/`); break; } catch { await sleep(100); } }
    const page = await openPage(cdp);
    // Open-Meteo nachstellen: 0,5 mm Regen und 0,1 mm Verdunstung je Stunde, 10 °C
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const real = window.fetch; window.weatherCalls = 0; window.fetch = async (u, o) => {
      const url = new URL(String(u?.url ?? u), location.href);
      if (url.hostname !== 'api.open-meteo.com') return real(u, o);
      window.weatherCalls++;
      const time = [];
      for (let t = Date.parse(url.searchParams.get('start_date') + 'T00:00Z'); t < Date.parse(url.searchParams.get('end_date') + 'T00:00Z') + 864e5; t += 36e5) time.push(new Date(t).toISOString().slice(0, 16));
      const all = (v) => time.map(() => v);
      return new Response(JSON.stringify({ hourly: { time, precipitation: all(0.5), et0_fao_evapotranspiration: all(0.1), sunshine_duration: all(600), temperature_2m: all(10), relative_humidity_2m: all(80) } }));
    }; })()` });
    await page.goto(`http://localhost:${port}/`);
    await page.setFile('#backup-file', file);
    await page.waitFor("document.querySelector('.message')?.innerText.includes('Stand empfangen:')", 'Meldung nach dem Einlesen');
    assert.equal(await page.evaluate('window.weatherCalls'), 0, 'ausgeschaltet: kein Abruf');
    await page.evaluate("localStorage.setItem('omr-weather', JSON.stringify({ enabled: true, provider: 'open-meteo', latitude: 51.234, longitude: 8.567 }))");
    await page.reload();
    const stored = "(async () => { const s = await import('/src/app/store.js'); return (await s.allEvents()).filter((e) => e.type === 'weather.dayRecorded').map((e) => e.payload); })()";
    let days = [];
    for (let i = 0; i < 100 && !days.length; i++) { await sleep(100); days = await page.evaluate(stored); }
    assert.ok(days.length >= 20, `${days.length} Tage`);
    assert.equal(new Set(days.map((d) => d.date)).size, days.length);
    const full = days.find((d) => d.rainMm === 12);
    assert.ok(full, 'ein Tag mit 24 Stunden');
    assert.equal(full.tempMeanC, 10);
    assert.doesNotMatch(JSON.stringify(days), /51.234|8.567/);
    await page.reload();
    await sleep(500);
    assert.equal((await page.evaluate(stored)).length, days.length, 'nicht doppelt');
    await page.click('[data-action=open-settings]');
    await page.click('[data-action=settings-section][data-value=weather]');
    await page.waitFor(`document.body.innerText.includes('${days.length} Tage gespeichert')`, 'Stand in den Einstellungen');
    await page.click('[data-action=back]');
    await page.waitFor("document.querySelector('.settings-index')", 'Übersicht');
    await page.click('[data-action=back]');

    // Auswertung: Karte „Wetter“ mit dem Vergleich zur TS-Messung, von dort in die Analyse
    await page.click('[data-action=tab][data-tab=history]');
    await page.evaluate("[...document.querySelectorAll('.tabs button')].find((e) => e.innerText.includes('Auswertung')).click()");
    await page.click('.report-rows summary', 'Wetter');
    await page.waitFor("/Regen[\\s\\S]*mm/.test(document.querySelector('.weather-report')?.innerText ?? '')", 'Karte Wetter');
    assert.match(await page.text('.weather-report'), /Gras 2\. Schnitt[\s\S]*28,5[\s\S]*−1,5/);
    await page.click('[data-action=open-weather-analysis]');
    await page.waitFor("document.querySelector('.an-chart') && /Verdunstung/.test(document.querySelector('.an-legend').innerText)", 'Wetter in der Analyse');
    assert.ok(await page.has('optgroup[label=Wetter]'));
    assert.deepEqual(page.errors, [], `Fehler in der Konsole:\n${page.errors.join('\n')}`);
  } finally {
    await cdp.close();
    server.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Klicktest: Zeitumstellung – am Samstag davor 23 Stunden, „Doch 24 h“, sanft einstellen, Beladung mit den angepassten Stunden', chromeSkip, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'omr-ui-'));
  const file = join(dir, 'test.omr.json');
  writeFileSync(file, JSON.stringify(fixtureBackup()));
  const port = await freePort();
  const server = spawn(process.execPath, [new URL('../tools/serve.js', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
  const cdp = await launchChrome(/** @type {string} */ (chrome));
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`http://localhost:${port}/`); break; } catch { await sleep(100); } }
    const page = await openPage(cdp);
    // Uhr des Browsers: Samstag, 27.03.2027, 7:00 Uhr
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const Real = Date; const shift = Real.UTC(2027, 2, 27, 6, 0) - Real.now();
      window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + shift); } static now() { return Real.now() + shift; } }; })()` });
    await page.goto(`http://localhost:${port}/`);
    await page.setFile('#backup-file', file);
    await page.waitFor("document.querySelector('.message')?.innerText.includes('Stand empfangen:')", 'Meldung nach dem Einlesen');
    assert.equal(await page.has('.clock-hint'), false, 'ohne Fütterung keine Erinnerung');
    const total = async () => Number((await page.text('.targets tr.total td.num')).replace(/[^\d]/g, ''));
    await page.click('[data-action=open-setup][data-id=g-kuehe]');
    assert.match(await page.text('.clock-note'), /So\., 28\.03\.: gerechnet für 23 h statt 24 h/);
    assert.match(await page.evaluate('document.body.innerText'), /Nächste Fütterung: So\., 28\.03\., 07:0\d Uhr/);
    const short = await total();
    await page.click('[data-action=hours-exact]');
    assert.equal(await page.has('.clock-note'), false);
    assert.match(await page.evaluate('document.body.innerText'), /Nächste Fütterung: So\., 28\.03\., 08:0\d Uhr/);
    const full = await total();
    assert.ok(Math.abs(short / full - 23 / 24) < 0.005, `${short} von ${full}`);
    await page.click('[data-action=hours][data-value="24"]');
    assert.ok(await page.has('.clock-note'), 'wieder angepasst');
    await page.click('[data-action=back]');

    // Sanft, 6 Tage, ab der Umstellung: morgen 7:50
    await page.click('[data-action=open-settings]');
    await page.click('[data-action=settings-section][data-value=farm]');
    await page.click('[data-action=clock-open]');
    assert.match(await page.text('.clock-plan'), /So\., 28\.03\.[\s\S]*7:00 Uhr/);
    await page.click('[data-action=clock-set][data-field=gentle][data-value="1"]');
    await page.click('[data-action=clock-set][data-value=after]');
    assert.match(await page.text('.clock-plan'), /7:50 Uhr[\s\S]*Fr\., 02\.04\.[\s\S]*7:00 Uhr/);
    await page.click('[data-action=clock-days][data-value="1"]');
    assert.ok(await page.evaluate("document.querySelector('[data-action=clock-days][data-value=\"1\"]').disabled"), 'höchstens 7 Tage');
    await page.click('[data-action=clock-days][data-value="-1"]');
    await page.click('[data-action=clock-save]');
    await page.waitFor("/Sanft über 6 Tage, danach/.test(document.body.innerText)", 'Einstellung gespeichert');
    await page.click('[data-action=back]');
    await page.waitFor("document.querySelector('.settings-index')", 'Übersicht der Einstellungen');
    await page.click('[data-action=back]');
    await page.click('[data-action=open-setup][data-id=g-kuehe]');
    assert.match(await page.text('.clock-note'), /23 h 50 min statt 24 h \(10 von 60 min geschafft\)/);
    await page.click('[data-action=start]');
    await page.waitFor("document.body.innerText.includes('Grassilage Test')", 'erster Ladeschritt');
    const hours = await page.evaluate("import('/src/app/runtime.js').then((r) => r.state.active.setup.hours)");
    assert.ok(Math.abs(hours * 60 - (24 * 60 - 10)) < 1e-6, String(hours));

    assert.equal(await page.evaluate("localStorage.getItem('omr-clockHintSeen')"), '2027-03-28', 'am Tag davor eingestellt: erledigt');
    // Erinnerung auf der Startseite, sobald gefüttert wurde; „Verstanden“ gilt auch nach dem Neuladen
    await page.evaluate(`import('/src/app/runtime.js').then(async (r) => { r.state.active = null; localStorage.removeItem('omr-clockHintSeen'); r.closeViews();
      await r.recordEvent('feeding.completed', { groupId: 'g-kuehe', animalCount: 40, hours: 24, items: [], steps: [], totals: { actualFmKg: 0 } }); r.render(); })`);
    assert.match(await page.text('.clock-hint'), /Zeitumstellung morgen\. Am So\., 28\.03\. geht die Uhr eine Stunde vor\. Die App verteilt die Stunde von So\., 28\.03\. bis Fr\., 02\.04\./);
    await page.click('[data-action=clock-hint-seen]');
    assert.equal(await page.has('.clock-hint'), false);
    await page.reload();
    await page.waitFor("document.querySelector('[data-action=open-setup]')", 'Startseite');
    assert.equal(await page.has('.clock-hint'), false);
    assert.deepEqual(page.errors, [], `Fehler in der Konsole:\n${page.errors.join('\n')}`);
  } finally {
    await cdp.close();
    server.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Klicktest: Nutzungsprotokoll mit App-Version, ein Eintrag je Kästchen, keine Zeit im Hintergrund', chromeSkip, async () => {
  const port = await freePort();
  const server = spawn(process.execPath, [new URL('../tools/serve.js', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
  const cdp = await launchChrome(/** @type {string} */ (chrome));
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`http://localhost:${port}/`); break; } catch { await sleep(100); } }
    const page = await openPage(cdp);
    await page.goto(`http://localhost:${port}/`);
    await page.evaluate("localStorage.setItem('omr-usage-log', '1')");
    await page.reload();
    await page.click('[data-action=open-settings]');
    await page.click('[data-action=settings-section][data-value=weather]');
    await page.click('[data-action=weather-open]');
    await page.waitFor("document.querySelector('[data-bind=enabled]')", 'Wettermaske');
    await page.evaluate("document.querySelector('[data-bind=enabled]').closest('label').click()");
    // App in den Hintergrund, nach 600 ms wieder da
    const visibility = (/** @type {string} */ v) => page.evaluate(`(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => '${v}' }); document.dispatchEvent(new Event('visibilitychange')); })()`);
    await visibility('hidden');
    await sleep(600);
    await visibility('visible');
    await page.click('[data-action=weather-provider][data-value=bright-sky]');
    await visibility('hidden');
    const read = `(async () => { const name = (await indexedDB.databases()).find((d) => d.name.endsWith('-usage')).name;
      const db = await new Promise((r) => { const q = indexedDB.open(name); q.onsuccess = () => r(q.result); });
      return new Promise((r) => { const q = db.transaction('log').objectStore('log').getAll(); q.onsuccess = () => { db.close(); r(q.result); }; }); })()`;
    /** @type {any[]} */
    let log = [];
    for (let i = 0; i < 40 && !log.some((e) => e.action === 'weather-provider'); i++) { await sleep(50); log = await page.evaluate(read); }
    assert.match(log.find((e) => e.kind === 'start')?.app ?? '', /^\d+\.\d+\.\d+$/);
    assert.equal(log.filter((e) => e.view === 'weather' && e.action === 'label').length, 1);
    const views = log.filter((e) => e.kind === 'view' && e.view === 'weather');
    assert.equal(views.length, 2);
    assert.ok(views[1].ms < 500, `Hintergrundzeit zählt mit: ${views[1].ms} ms`);
    assert.deepEqual(page.errors, [], `Fehler in der Konsole:\n${page.errors.join('\n')}`);
  } finally {
    await cdp.close();
    server.kill();
  }
});

test('Klicktest: Zurück fragt nur nach, wenn wirklich etwas eingegeben wurde (Wetter, Futter vorlegen)', chromeSkip, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'omr-ui-'));
  const file = join(dir, 'test.omr.json');
  writeFileSync(file, JSON.stringify(fixtureBackup()));
  const port = await freePort();
  const server = spawn(process.execPath, [new URL('../tools/serve.js', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
  const cdp = await launchChrome(/** @type {string} */ (chrome));
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`http://localhost:${port}/`); break; } catch { await sleep(100); } }
    const page = await openPage(cdp);
    await page.goto(`http://localhost:${port}/`);
    await page.setFile('#backup-file', file);
    await page.waitFor("document.querySelector('.message')?.innerText.includes('Stand empfangen:')", 'Meldung nach dem Einlesen');
    // Eigene Station ohne MAC-Adresse: Der Test meldet das, ohne etwas abzurufen
    await page.click('[data-action=open-settings]');
    await page.evaluate("localStorage.setItem('omr-weather', JSON.stringify({ enabled: true, provider: 'ecowitt', applicationKey: 'a', apiKey: 'b' }))");
    await page.click('[data-action=settings-section][data-value=weather]');
    await page.click('[data-action=weather-open]');
    await page.click('[data-action=weather-show-keys]');
    await page.click('[data-action=weather-test]');
    await page.waitFor("document.body.innerText.includes('Schlüssel verbergen')", 'Schlüssel sichtbar');
    await page.click('[data-action=back]');
    await page.waitFor("document.querySelector('[data-action=weather-open]') || document.querySelector('.dialog')", 'zurück oder Rückfrage');
    assert.equal(await page.has('.dialog'), false, 'Testen und Anzeigen ist keine Eingabe');

    // Eine echte Eingabe fragt weiter nach
    await page.click('[data-action=weather-open]');
    await page.click('[data-action=weather-provider][data-value=bright-sky]');
    await page.click('[data-action=back]');
    await page.waitFor("document.querySelector('.dialog')", 'Rückfrage bei geänderter Angabe');
    await page.click('[data-dialog=ok]');
    await page.waitFor("document.querySelector('[data-action=weather-open]')", 'verworfen');
    await page.evaluate("localStorage.removeItem('omr-weather')");
    await page.click('[data-action=back]');
    await page.waitFor("document.querySelector('.settings-index')", 'Übersicht der Einstellungen');
    await page.click('[data-action=back]');

    // Futter vorlegen: „Ändern“ klappt nur auf
    await page.click('[data-tab=stock]');
    await page.click('[data-action=open-batch]');
    await page.click('[data-action=batch-feed]');
    await page.click('[data-action=bale-open][data-value=time]');
    await page.waitFor("document.querySelector('[data-bind=time]')", 'Zeitpunkt aufgeklappt');
    await page.click('[data-action=back]');
    await page.waitFor("document.querySelector('[data-action=batch-feed]') || document.querySelector('.dialog')", 'zurück oder Rückfrage');
    assert.equal(await page.has('.dialog'), false, 'Aufklappen ist keine Eingabe');
    assert.deepEqual(page.errors, [], `Fehler in der Konsole:\n${page.errors.join('\n')}`);
  } finally {
    await cdp.close();
    server.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});

/** App mit der Testsicherung öffnen, `run` ausführen, aufräumen @param {any} options @param {(p:{page:any, press:(selector:string)=>Promise<void>, typeText:(text:string)=>Promise<void>}) => Promise<void>} run */
async function withApp(options, run) {
  const dir = mkdtempSync(join(tmpdir(), 'omr-ui-'));
  const file = join(dir, 'test.omr.json');
  const port = await freePort();
  const server = spawn(process.execPath, [new URL('../tools/serve.js', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
  const cdp = await launchChrome(/** @type {string} */ (chrome));
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`http://localhost:${port}/`); break; } catch { await sleep(100); } }
    const page = await openPage(cdp);
    await page.goto(`http://localhost:${port}/`);
    if (options) {
      writeFileSync(file, JSON.stringify(options.events ? createBackup({ events: options.events, deviceId: 'ui', createdAt: new Date().toISOString() }) : fixtureBackup(options)));
      await page.setFile('#backup-file', file);
      await page.waitFor("document.querySelector('.message')?.innerText.includes('Stand empfangen:')", 'Meldung nach dem Einlesen');
    }
    // Wie mit dem Finger: Drücken nimmt dem Feld den Fokus, erst das Loslassen löst den Klick aus
    const press = async (/** @type {string} */ selector) => {
      await page.waitFor(`document.querySelector(${JSON.stringify(selector)})`, selector);
      const { x, y } = await page.evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await sleep(60);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      await sleep(60);
    };
    await run({ page, press, cdp, typeText: (text) => cdp.send('Input.insertText', { text }) });
    assert.deepEqual(page.errors, []);
  } finally {
    await cdp.close();
    server.kill();
    rmSync(dir, { recursive: true, force: true });
  }
}

test('Klicktest: „Weiter“ gleich nach Preis oder TS-Gehalt braucht nur einen Tipp, ebenso „Beladung starten“ nach freien Stunden', chromeSkip, () => withApp({}, async ({ page, press, typeText }) => {
  await page.click('[data-tab=stock]');
  await page.click('.fab-main');
  await page.click('[data-action=new-batch]');
  for (const [bind, text] of [['feedId', 'Pressschnitzel Test'], ['storageId', 'Halle Test']]) {
    await page.evaluate(`(() => { const e = document.querySelector('[data-bind=${bind}]'); e.value = [...e.options].find((o) => o.text.startsWith('${text}')).value; e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  }
  await press('[data-action=wizard-next]');
  await press('[data-bind=fmKg]');
  await typeText('50000');
  await press('[data-bind=dmPercent]');
  await typeText('31');
  await press('[data-action=wizard-next]');
  await page.waitFor("document.body.innerText.includes('Schritt 3 von 4')", 'nach einem Tipp bei Preis und Notiz');
  await press('[data-bind=pricePerT]');
  await page.evaluate("document.activeElement.value = ''");
  await typeText('45');
  await press('[data-action=wizard-next]');
  await page.waitFor("document.body.innerText.includes('Schritt 4 von 4')", 'nach einem Tipp bei der Prüfung');
  assert.match(await page.evaluate('document.body.innerText'), /TS 31 %[\s\S]*45 €\/t FM/);
  await press('[data-action=save-batch]');
  await page.waitFor("document.body.innerText.includes('eingelagert.')", 'eingelagert');

  await page.click('[data-tab=feed]');
  await page.click('[data-action=open-setup][data-id=g-kuehe]');
  await press('[data-input=hours]');
  await typeText('26');
  await press('[data-action=start]');
  await page.waitFor("document.body.classList.contains('loading')", 'Beladung läuft nach einem Tipp');
}));

test('Klicktest: Betrieb von Hand anlegen – Startseite nennt den nächsten Schritt, der Zuschlag der ersten Ration gilt beim Start', chromeSkip, () => withApp(null, async ({ page }) => {
  const fill = (/** @type {string} */ sel, /** @type {string} */ value) => page.evaluate(`(() => { const e = document.querySelector('${sel}'); e.value = '${value}'; for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true })); })()`);
  const pick = (/** @type {string} */ sel) => page.evaluate(`(() => { const e = document.querySelector('${sel}'); e.selectedIndex = 1; e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await page.click('[data-tab=master]');
  await page.click('[data-view=feeds]');
  await page.click('[data-action=new-feed]');
  await fill('[name=name]', 'Testgras');
  await fill('[name=dmPercent]', '33');
  await page.click('[data-action=save-feed]');
  await page.waitFor("document.body.innerText.includes('„Testgras“ gespeichert')", 'Futtermittel gespeichert');
  await page.click('[data-action=back]');
  await page.click('[data-tab=feed]');
  await page.waitFor("document.querySelector('.setup-card')?.innerText.includes('Weiter: Tiere')", 'Startseite kennt das Futtermittel');
  assert.match(await page.text('.setup-parts'), /✓ Futter/);
  await page.click('[data-tab=master]');
  await page.click('[data-view=groups]');
  await page.click('[data-action=new-group]');
  await fill('[name=name]', 'Testkühe');
  await fill('[name=animalCount]', '60');
  await page.click('[data-action=save-group]');
  await page.waitFor("document.body.innerText.includes('„Testkühe“ gespeichert')", 'Gruppe gespeichert');
  await page.click('[data-action=back]');
  await page.click('[data-tab=master]');
  await page.click('[data-view=rations]');
  await page.click('[data-action=new-ration]');
  await page.click('[data-action=ration-next]');
  await page.click('[data-action=ration-add-item]');
  await pick('[data-bind="items.0.feedId"]');
  assert.equal(await page.evaluate(`document.querySelector('[data-unit="0"]').value`), 'fm-animal', 'Mengen sind je Tier vorbelegt');
  await fill('[data-bind="items.0.amount.value"]', '10');
  await page.click('[data-action=ration-next]');
  await page.click('[data-action=ration-next]');
  await fill('[data-bind=refusalAllowance]', '5');
  await page.click('[data-action=ration-next]');
  await page.click('[data-action=ration-next]');
  await page.click('[data-action=save-ration]');
  await page.waitFor("document.body.innerText.includes('gilt heute')", 'Ration gespeichert');
  await page.click('[data-action=back]');
  await page.click('[data-tab=feed]');
  await page.click('[data-action=open-setup]');
  await page.waitFor("document.querySelector('[data-action=refusal-inc]')", 'Neue Beladung');
  assert.match(await page.evaluate('document.body.innerText'), /Testgras\s+630 kg/);
  assert.match(await page.evaluate("document.querySelector('[data-action=refusal-inc]').closest('.stepper').innerText"), /5 %/);
  // Noch kein Lager eingetragen: nicht als leer melden, erst nach dem Einlagern rechnen
  await page.click('[data-action=back]');
  await page.click('[data-tab=stock]');
  await page.click('[data-action=new-storage]');
  await fill('[data-bind=name]', 'Testsilo');
  await page.click('[data-action=save-storage]');
  await page.waitFor("document.body.innerText.includes('kein Bestand eingetragen')", 'Bestand unbekannt');
  assert.equal(await page.evaluate("/unter 1 Tag|leer \\d/.test(document.body.innerText)"), false);
  await page.click('[data-action=range-detail]');
  await page.waitFor("document.body.innerText.includes('Kein Bestand eingetragen.')", 'Rechnung ohne Bestand');
  await page.click('[data-action=new-batch]');
  await page.waitFor("document.querySelector('[data-bind=feedId]')?.selectedOptions[0].text === 'Testgras'", 'Einlagern mit dem Futtermittel');
}));

test('Klicktest: Einrichtungs-Assistent – Tiere, Technik, Futter, Rationen, Lager, erste Fütterung; mittendrin schließen, fortsetzen, zurück und ändern', chromeSkip, () => withApp(null, async ({ page, press, typeText }) => {
  const fill = async (/** @type {string} */ sel, /** @type {string} */ value) => { await press(sel); await page.evaluate("document.activeElement.select()"); await typeText(value); };
  const names = (/** @type {string} */ list) => page.evaluate(`[...document.querySelectorAll('[data-bind^="${list}."][data-bind$=".name"]')].map((e) => e.value)`);
  const step = () => page.evaluate("document.querySelector('.wizard-step')?.innerText");
  assert.equal(await page.has('.news'), false, 'keine Versionshinweise auf der leeren App');
  await press('[data-action=setup-start]');
  assert.equal(await step(), 'Schritt 1 von 6');
  // Ohne Auswahl und ohne Tierzahl geht es nicht weiter
  await press('[data-action=setup-next]');
  await page.waitFor("document.body.innerText.includes('mindestens eine Gruppe')", 'Meldung');
  await press('[data-key=lactating]');
  assert.equal(await page.evaluate('document.activeElement.dataset.bind'), 'animals.0.animalCount', 'Tierzahl ist gleich dran');
  await typeText('60');
  await press('[data-key=dry]');
  await press('[data-key=young]');
  await press('[data-key=young]');
  assert.deepEqual(await names('animals'), ['Laktierende', 'Trockensteher'], 'zweiter Tipp wählt ab');
  await press('[data-action=setup-next]');
  await page.waitFor("document.body.innerText.includes('Trockensteher: Die Tierzahl')", 'Meldung mit Namen');
  await fill('[data-bind="animals.1.animalCount"]', '8');
  // Doppelt getippt legt nichts doppelt an
  await page.evaluate("(() => { const b = document.querySelector('[data-action=setup-next]'); b.click(); b.click(); })()");
  await page.waitFor("document.querySelector('.wizard-step')?.innerText === 'Schritt 2 von 6'", 'Technik');

  // App geschlossen: Tiere sind gespeichert, die Startseite führt zur Technik
  await page.reload();
  await page.waitFor("document.querySelector('.setup-card')?.innerText.includes('Weiter: Technik')", 'fortsetzen');
  await press('[data-action=setup-start]');
  await press('[data-field=scaleMode][data-value=perStep]');
  await press('[data-field=scaleStepKg][data-value="1"]');
  await press('[data-action=setup-next]');
  await page.waitFor("document.body.innerText.includes('ob es Kraftfutter an einer Station gibt')", 'Station fehlt');
  await press('[data-field=station][data-value=true]');
  await press('[data-field=pasture][data-value=true]');
  await press('[data-action=setup-next]');
  await page.waitFor("document.body.innerText.includes('Kraftfutterstation: Bitte mindestens eine Gruppe anhaken')", 'Gruppe fehlt');
  assert.deepEqual(await page.evaluate("[...document.querySelectorAll('[data-setup-group=station]')].map((e) => e.closest('label').innerText.trim())"), ['Laktierende', 'Trockensteher']);
  for (const f of ['station', 'pasture']) await page.evaluate(`[...document.querySelectorAll('[data-setup-group=${f}]')].find((e) => e.closest('label').innerText.includes('Laktierende')).click()`);
  await fill('[data-bind="technique.refusalAllowance"]', '5');
  await press('[data-action=setup-next]');
  await page.waitFor("document.querySelector('.wizard-step')?.innerText === 'Schritt 3 von 6'", 'Futter');

  await press('[data-key=grassSilage1]');
  await press('[data-key=beetPulp]');
  await press('[data-key=stationFeed]');
  assert.equal(await page.evaluate(`document.querySelector('[data-bind="feeds.0.dmFraction"]').value`), '35');
  assert.match(await page.text('.setup-note'), /Grundwert, geschätzt/);
  await fill('[data-bind="feeds.1.dmFraction"]', '24,5');
  await press('[data-list=feeds][data-action=setup-add]');
  await typeText('Melasse');
  await press('[data-action=setup-next]');
  await page.waitFor("document.body.innerText.includes('Melasse: Bitte den TS-Gehalt eintragen')", 'TS fehlt');
  await fill('[data-bind="feeds.3.dmFraction"]', '75');

  // Zurück-Taste: vorige Schritte zeigen das Gespeicherte, die Eingaben zum Futter bleiben
  await page.evaluate('history.back()');
  await page.waitFor("document.querySelector('.wizard-step')?.innerText === 'Schritt 2 von 6'", 'zurück zur Technik');
  await press('[data-action=setup-next]');
  await page.waitFor("document.querySelector('.wizard-step')?.innerText === 'Schritt 3 von 6'", 'wieder Futter');
  assert.deepEqual((await names('feeds')).sort(), ['Grassilage 1. Schnitt', 'Melasse', 'Milchleistungsfutter', 'Pressschnitzel']);
  await press('[data-action=setup-next]');
  await page.waitFor("document.querySelector('.wizard-step')?.innerText === 'Schritt 4 von 6'", 'Rationen');
  await press('[data-action=setup-next]');
  await page.waitFor("document.body.innerText.includes('mindestens eine Ration')", 'Ration fehlt');

  // Schließen und fortsetzen führt wieder zu den Rationen
  await page.reload();
  await page.waitFor("document.querySelector('.setup-card')?.innerText.includes('Weiter: Rationen')", 'fortsetzen bei den Rationen');
  await press('[data-action=setup-start]');
  // Ration der Laktierenden: Station ist vorbereitet, ohne Menge geht es nicht weiter
  await page.click('[data-action=new-ration][aria-label*=Laktierende]');
  await press('[data-action=ration-next]');
  await press('[data-action=ration-add-item]');
  await page.evaluate(`(() => { const e = document.querySelector('[data-bind="items.0.feedId"]'); e.value = [...e.options].find((o) => o.text.startsWith('Grassilage')).value; e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await fill('[data-bind="items.0.amount.value"]', '30');
  assert.equal(await page.evaluate(`document.querySelector('[data-bind="supplements.0.feedId"]').selectedOptions[0].text`), 'Milchleistungsfutter');
  await press('[data-action=ration-next]');
  await page.waitFor("document.body.innerText.includes('Zufütterung Milchleistungsfutter: Die Menge')", 'Menge an der Station fehlt');
  await fill('[data-bind="supplements.0.amount.value"]', '3,5');
  await press('[data-action=ration-next]');
  await press('[data-action=ration-next]');
  assert.equal(await page.evaluate("document.querySelector('[data-bind=refusalAllowance]').value"), '5', 'Zuschlag aus der Einrichtung');
  await press('[data-action=ration-next]');
  await page.waitFor("document.body.innerText.includes('Geht die Gruppe zurzeit raus?')", 'Frage zur Weide');
  await press('[data-action=ration-next]');
  await page.waitFor("document.body.innerText.includes('Milchleistungsfutter: 3,5 kg FM je Tier und Tag, Station')", 'Station auf der Prüfseite');
  await press('[data-action=save-ration]');
  await page.waitFor("document.querySelector('.wizard-step')?.innerText === 'Schritt 4 von 6' && /✓ Laktierende/.test(document.body.innerText)", 'zurück in der Einrichtung');
  // Trockensteher ohne Station und Weide: nichts vorbereitet
  await page.click('[data-action=new-ration]');
  await press('[data-action=ration-next]');
  await page.waitFor("document.querySelector('[data-action=ration-add-item]')", 'Futtermittel');
  assert.equal(await page.has('[data-bind^="supplements."]'), false);
  await page.evaluate('history.back()');
  await page.waitFor("document.body.innerText.includes('Schritt 1 von 6')", 'Grundlage');
  await page.evaluate('history.back()');
  await page.waitFor("document.querySelector('.wizard-step')?.innerText === 'Schritt 4 von 6'", 'wieder Einrichtung');
  await press('[data-action=setup-next]');
  await page.waitFor("document.querySelector('.wizard-step')?.innerText === 'Schritt 5 von 6'", 'Lager');

  // Lager überspringen: Startseite erinnert daran, weiter geht es dort
  await press('[data-action=setup-stock-skip]');
  await page.waitFor("document.querySelector('.wizard-step')?.innerText === 'Schritt 6 von 6' && document.body.innerText.includes('Noch nichts eingetragen')", 'Übersicht');
  await press('[data-action=setup-home]');
  await page.waitFor("document.querySelector('.setup-card [data-action=setup-stock-later]') && document.querySelector('[data-action=open-setup]')", 'Startseite mit Hinweis');
  await press('[data-action=setup-start]');
  await page.waitFor("document.querySelector('.wizard-step')?.innerText === 'Schritt 5 von 6'", 'Lager fortsetzen');
  const store = (/** @type {number} */ i, /** @type {string} */ text) => page.evaluate(`(() => { const e = document.querySelector('[data-setup-store="${i}"]'); e.value = [...e.options].find((o) => o.text === ${JSON.stringify(text)}).value; e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const rowOf = (/** @type {string} */ name) => page.evaluate(`document.querySelector('[data-setup-store]') && [...document.querySelectorAll('.setup-row')].findIndex((e) => e.innerText.startsWith(${JSON.stringify(name)}))`);
  const [gras, schnitzel, melasse] = [await rowOf('Grassilage'), await rowOf('Pressschnitzel'), await rowOf('Melasse')];
  await fill(`[data-bind="stock.rows.${gras}.tonnes"]`, '312,5');
  // Zweites Futter im selben Silo: Entnahme angeben
  await store(schnitzel, 'Fahrsilo 1');
  await fill(`[data-bind="stock.rows.${schnitzel}.tonnes"]`, '80');
  await press('[data-action=setup-next]');
  await page.waitFor("document.body.innerText.includes('Fahrsilo 1: Bitte angeben, wie')", 'Entnahme fehlt');
  await press('[data-action=setup-withdrawal][data-value=sequential]');
  await page.evaluate("[...document.querySelectorAll('[data-action=setup-first]')].find((e) => e.innerText === 'Pressschnitzel').click()");
  // Neuer Ort als Ballenlager: Ballen × Gewicht
  await store(melasse, '＋ Ballenlager');
  await fill(`[data-bind="stock.rows.${melasse}.count"]`, '4');
  await fill(`[data-bind="stock.rows.${melasse}.kgPerBale"]`, '250');
  await page.evaluate("(() => { const b = document.querySelector('[data-action=setup-next]'); b.click(); b.click(); })()");
  await page.waitFor("document.querySelector('.wizard-step')?.innerText === 'Schritt 6 von 6' && document.body.innerText.includes('3 von 4 Futtermitteln mit Bestand')", 'Übersicht mit Bestand');

  // Zurück: Eingetragenes steht fest und wird nicht noch einmal angelegt
  await page.evaluate('history.back()');
  await page.waitFor("/✓ 312,5 t in Fahrsilo 1/.test(document.body.innerText) && document.querySelectorAll('[data-setup-store]').length === 1", 'schon eingetragen');
  await press('[data-action=setup-next]');
  await page.waitFor("document.querySelector('.wizard-step')?.innerText === 'Schritt 6 von 6'", 'wieder Übersicht');
  // Aus der Übersicht ändern und dorthin zurück
  await press('[data-action=setup-edit][data-step=animals]');
  await fill('[data-bind="animals.0.animalCount"]', '62');
  await press('[data-action=setup-next]');
  await page.waitFor("document.querySelector('.wizard-step')?.innerText === 'Schritt 6 von 6' && document.body.innerText.includes('Laktierende: 62')", 'geändert');
  await press('[data-action=setup-feed]');
  await page.waitFor("!document.querySelector('.wizard-step') && document.body.innerText.includes('Laktierende') && document.querySelector('[data-action=start]')", 'erste Fütterung');
  await page.evaluate('history.back()');
  await page.waitFor("document.querySelector('[data-action=open-setup]')", 'Startseite');
  assert.equal(await page.has('.setup-card'), false);
  const stored = await page.evaluate(`(async () => {
    const db = await new Promise((r) => { const q = indexedDB.open('omr-main'); q.onsuccess = () => r(q.result); });
    const all = await new Promise((r) => { const q = db.transaction('events').objectStore('events').getAll(); q.onsuccess = () => r(q.result); });
    db.close();
    return all.sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : 1)).map((e) => [e.type, e.payload.entity ?? '', e.payload.reasonText ?? '', e.payload.fmKg]);
  })()`);
  const count = (/** @type {string} */ type, /** @type {string} */ entity) => stored.filter((/** @type {any} */ e) => e[0] === type && e[1] === entity).length;
  assert.equal(count('masterdata.changed', 'feedGroup'), 3, 'zwei angelegt, eine geändert');
  assert.equal(count('masterdata.changed', 'storage'), 2);
  assert.deepEqual(stored.filter((/** @type {any} */ e) => e[0] === 'batch.stored').map((/** @type {any} */ e) => e[3]), [80000, 312500, 1000], 'zuerst Verbrauchtes zuerst');
  assert.equal(count('masterdata.changed', 'feed'), 4);
  assert.equal(count('masterdata.changed', 'setting'), 3, 'Einrichtung, Waagenstufe und Futter an der Station');
  assert.deepEqual(stored.filter((/** @type {any} */ e) => e[0] === 'dm.measured').map((/** @type {any} */ e) => e[2]), ['Grundwert', 'Grundwert']);
}));

test('Klicktest: Nach Eingabe und Tipp auf einen Knopf bleiben angetippte Felder aktiv, auch von Feld zu Feld', chromeSkip, () => withApp(null, async ({ page, press, typeText }) => {
  await press('[data-action=setup-start]');
  await press('[data-key=lactating]');
  await typeText('60');
  await press('[data-action=setup-next]');
  for (const f of ['station', 'pasture']) await press(`[data-field=${f}][data-value=false]`);
  await press('[data-action=setup-next]');
  for (const k of ['grassSilage1', 'maizeSilage', 'hay']) await press(`[data-key=${k}]`);
  const field = (/** @type {number} */ i) => `[data-bind="feeds.${i}.dmFraction"]`;
  const active = () => page.evaluate('document.activeElement.dataset?.bind');
  const enter = async (/** @type {number} */ i, /** @type {string} */ value) => {
    await press(field(i));
    assert.equal(await active(), `feeds.${i}.dmFraction`, 'Feld bleibt aktiv');
    await page.evaluate('document.activeElement.select()');
    await typeText(value);
  };
  // Von Feld zu Feld: Die geänderte Zeile wird neu gezeichnet, das angetippte Feld bleibt aktiv
  await enter(0, '33');
  await enter(1, '31');
  // Eingabe, dann gleich ein Knopf: danach verhalten sich die Felder wie vorher
  await press('[data-key=straw]');
  await enter(2, '85');
  await enter(3, '87');
  await press('[data-key=mineral]');
  assert.deepEqual(await page.evaluate("[...document.querySelectorAll('[data-bind$=\".dmFraction\"]')].map((e) => e.value).sort()"), ['31', '33', '85', '87', '95']);
}));

test('Klicktest: Updatesuche im Hintergrund stört nicht beim Tippen', chromeSkip, () => withApp(null, async ({ page, press, typeText }) => {
  await press('[data-action=setup-start]');
  await press('[data-key=lactating]');
  await typeText('6');
  // Empfang kommt zurück: Die App sucht nach Updates und zeichnet danach neu
  await page.evaluate("window.dispatchEvent(new Event('online'))");
  await new Promise((r) => { setTimeout(r, 1000); });
  await typeText('2');
  assert.deepEqual(await page.evaluate('[document.activeElement.dataset.bind, document.activeElement.value]'), ['animals.0.animalCount', '62']);
}));

test('Klicktest: Einrichtung mit DLG-Tabelle – Vorschläge auffrischen, Nährstoffe übernehmen, ändern, auslassen', chromeSkip, () => withApp(null, async ({ page, press, typeText }) => {
  const at = (/** @type {string} */ title) => page.waitFor(`document.querySelector('.wizard h2')?.innerText === ${JSON.stringify(title)}`, title);
  await press('[data-action=setup-start]');
  await press('[data-key=lactating]');
  await typeText('60');
  await press('[data-action=setup-next]');
  for (const f of ['station', 'pasture']) await press(`[data-field=${f}][data-value=false]`);
  await press('[data-action=setup-next]');
  for (const k of ['grassSilage1', 'grassSilage2', 'maizeSilage', 'rapeseedMeal', 'mineral']) await press(`[data-key=${k}]`);
  const dm = () => page.evaluate("[...document.querySelectorAll('[data-bind$=\".dmFraction\"]')].map((e) => e.value)");
  assert.deepEqual(await dm(), ['35', '35', '30', '88', '95']);
  await press('[data-bind="feeds.1.dmFraction"]');
  await page.evaluate('document.activeElement.select()');
  await typeText('29');
  // Erfundene Tabelle, keine Werte der DLG
  const cell = (/** @type {any} */ value) => ({ value: String(value), unit: '' });
  const row = (/** @type {string} */ id, /** @type {string} */ name, /** @type {string} */ kind, /** @type {number} */ tm, /** @type {string|null} */ growth = null) => ({ PRIMARYID: id, KURZBEZEICHNUNG: name, KONSERVIERUNG: kind, AUFWUCHS: growth, TMGEHALT: cell(tm), MEFAN1: cell(9.9), CP: cell(111) });
  const dir = mkdtempSync(join(tmpdir(), 'omr-table-'));
  const file = join(dir, 'tabelle.json');
  writeFileSync(file, JSON.stringify([row('1', 'Dauergrünland', 'siliert', 330, '1'), row('2', 'Dauergrünland', 'siliert', 370, '2'), row('3', 'Maissilage, Testsorte', 'siliert', 310), row('4', 'Rapsextraktionsschrot', 'trocken', 890)]));
  await page.setFile('#feed-table-file', file);
  await page.waitFor("document.body.innerText.includes('DLG-Tabelle eingelesen, 4 Einträge')", 'eingelesen');
  await page.waitFor("document.querySelector('[data-bind=\"feeds.0.dmFraction\"]').value === '33'", 'aufgefrischt');
  assert.deepEqual(await dm(), ['33', '29', '31', '89', '95'], 'eigener Wert bleibt');
  await press('[data-action=setup-next]');
  await at('Nährstoffe zuordnen');
  assert.equal(await page.text('.wizard-step'), 'Schritt 3 von 6');
  assert.match(await page.text('.setup-ration'), /Mineralfutter\s+Kein passender Eintrag/);
  // Anderen Eintrag wählen, einen auslassen
  await press('[aria-label="Eintrag für Grassilage 1. Schnitt wählen"]');
  await press('[data-action=nutrient-entry][data-id="2"]');
  await at('Nährstoffe zuordnen');
  await press('[aria-label="Eintrag für Rapsschrot wählen"]');
  await press('[data-action=setup-nutrient-none]');
  await page.waitFor("/Rapsschrot\\s+Ohne Nährstoffe/.test(document.body.innerText)", 'ausgelassen');
  await page.evaluate("(() => { const b = document.querySelector('[data-action=setup-next]'); b.click(); b.click(); })()");
  await at('Was bekommen die Gruppen?');
  // Zurück bis zum Futter: TS ist dem gewählten Eintrag gefolgt und bleibt so
  await page.evaluate('history.back()');
  await at('Nährstoffe zuordnen');
  await page.evaluate('history.back()');
  await at('Welche Futter setzt du ein?');
  assert.deepEqual(await dm(), ['37', '29', '31', '89', '95']);
  await press('[data-action=setup-next]');
  await at('Nährstoffe zuordnen');
  await press('[data-action=setup-next]');
  await at('Was bekommen die Gruppen?');
  const stored = await page.evaluate(`(async () => {
    const db = await new Promise((r) => { const q = indexedDB.open('omr-main'); q.onsuccess = () => r(q.result); });
    const all = await new Promise((r) => { const q = db.transaction('events').objectStore('events').getAll(); q.onsuccess = () => r(q.result); });
    db.close();
    return all.map((e) => [e.type, e.payload.entity ?? '', e.payload.reasonText ?? '']);
  })()`);
  assert.equal(stored.filter((/** @type {any} */ e) => e[1] === 'feed').length, 5 + 3, 'fünf angelegt, drei zugeordnet');
  assert.deepEqual(stored.filter((/** @type {any} */ e) => e[0] === 'dm.measured').map((/** @type {any} */ e) => e[2]).sort(), ['DLG-Tabelle', 'DLG-Tabelle', 'DLG-Tabelle', 'DLG-Tabelle', 'Grundwert']);
  rmSync(dir, { recursive: true, force: true });
}));

test('Klicktest: Zeichnen im Hintergrund verschluckt keinen Tipp auf einen Knopf', chromeSkip, () => withApp(null, async ({ page, cdp }) => {
  await page.waitFor("document.querySelector('[data-action=setup-start]')", 'Willkommen');
  const { x, y } = await page.evaluate("(() => { const r = document.querySelector('[data-action=setup-start]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()");
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  // Finger liegt noch auf dem Knopf, da ist die Updatesuche fertig
  await page.evaluate("window.dispatchEvent(new Event('online'))");
  await new Promise((r) => { setTimeout(r, 1000); });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await page.waitFor("document.querySelector('.wizard-step')", 'Einrichtung geöffnet');
}));

/** Demodaten mit erfundenen Nährstoffen; das Ausgleichsfutter hat eine Zusammensetzung wie auf dem Lieferschein */
function mixEvents() {
  let n = 0;
  const id = () => `0193d000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
  const today = new Date().toISOString().slice(0, 10);
  const events = buildDemoEvents({ today, newId: id, deviceId: 'ui' });
  const at = new Date().toISOString();
  for (const e of events) if (e.type === 'batch.stored') /** @type {any} */ (e.payload).pricePerT ??= 50;
  const M = { ca: 7, p: 4.5, mg: 3, na: 2, k: 20, cl: 8, s: 3 };
  const V = /** @type {Record<string, any>} */ ({
    gras: { ash: 95, cp: 135, ge: 18.6, omd: 74, me: 10.5, sidP: 80, rmd: 1, fat: 32, starch: 0, sugar: 40, resistantStarch: 0, andfom: 470, passageRate: 2.6, ...M },
    kraft: { ash: 70, cp: 200, ge: 18.5, omd: 84, me: 12.5, sidP: 125, rmd: 2, fat: 35, starch: 280, sugar: 65, resistantStarch: 50, andfom: 240, passageRate: 3.5, ...M },
    korn: { ash: 20, cp: 100, ge: 18.6, omd: 88, me: 13.6, sidP: 100, rmd: -8, fat: 40, starch: 680, sugar: 20, resistantStarch: 200, andfom: 120, passageRate: 3.5, ca: 0.4, p: 3.3, mg: 1.4, na: 0.2, k: 5, cl: 0.8, s: 1.4 },
    schrot: { ash: 70, cp: 360, ge: 19.2, omd: 82, me: 12.1, sidP: 155, rmd: 24, fat: 30, starch: 50, sugar: 70, resistantStarch: 0, andfom: 270, passageRate: 3.5, ca: 6, p: 9, mg: 4.5, na: 0.6, k: 16, cl: 1, s: 5 },
  });
  const ev = (/** @type {string} */ type, /** @type {any} */ payload) => events.push(/** @type {any} */ ({ id: id(), type, schemaVersion: 1, deviceId: 'ui', occurredAt: at, recordedAt: at, payload }));
  const feeds = new Set(events.filter((e) => e.type === 'masterdata.changed' && /** @type {any} */ (e.payload).entity === 'feed').map((e) => /** @type {any} */ (e.payload).entityId));
  for (const feedId of feeds) if (feedId !== 'af') ev('feed.analysed', { feedId, source: 'lab', date: today, values: ['mlf', 'kkf', 'fhk'].includes(feedId) ? V.kraft : V.gras });
  const entry = (/** @type {string} */ key, /** @type {string} */ name) => ({ id: key, name, dmFraction: 0.88, values: V[key] });
  ev('feed.analysed', { feedId: 'af', source: 'label', date: today, dmFraction: 0.88, values: {}, components: [{ percent: 55, name: 'Mais', entry: entry('korn', 'Körnermais') }, { percent: 45, name: 'Raps', entry: entry('schrot', 'Rapsextraktionsschrot') }] });
  return events;
}

/** Erfundene Tabelle mit Gerste einlesen, keine Werte der DLG @param {any} page */
async function loadMixTable(page) {
  await page.click('[data-tab=master]');
  await page.click('[data-view=nutrients]');
  const dir = mkdtempSync(join(tmpdir(), 'omr-table-'));
  const cells = { TMGEHALT: 880, MEFAN1: 13.1, SIDPFAN1: 104, RMDFAN1: -3, CP: 120, CL: 25, CA: 25, STAERKE: 560, BESTSTAERKE: 60, ZUCKER: 30, ANDFOM: 200, OMDFAN1: 88, GE: 18.5, PASSAGERATE1: 3.5, CAMIN: 0.8, P: 3.8, MG: 1.4, NA: 0.2, K: 5.5, CLMIN: 1.1, S: 1.6 };
  writeFileSync(join(dir, 'tabelle.json'), JSON.stringify([{ PRIMARYID: '7', KURZBEZEICHNUNG: 'Gerste', KONSERVIERUNG: 'trocken', AUFWUCHS: null, ...Object.fromEntries(Object.entries(cells).map(([k, x]) => [k, { value: String(x), unit: '' }])) }]));
  await page.setFile('#feed-table-file', join(dir, 'tabelle.json'));
  await page.waitFor("/Futterwerttabelle gespeichert/.test(document.querySelector('.message')?.innerText ?? '')", 'Tabelle');
  rmSync(dir, { recursive: true, force: true });
  await page.evaluate('history.back()');
  await page.click('[data-view=rations]');
}

test('Klicktest: Mischfutter empfehlen – Auswahl aus dem heutigen Futter, Rezept, Ziel wechseln, übernehmen, Preise gemerkt', chromeSkip, () => withApp({ events: mixEvents() }, async ({ page, press, typeText }) => {
  await loadMixTable(page);
  const open = async () => {
    await page.evaluate("[...document.querySelectorAll('[data-action=edit-ration]')].find((b) => /Laktierend/.test(b.closest('.ration-group')?.innerText ?? ''))?.click()");
    await press('[data-action=ration-tab][data-value=rating]');
    await page.evaluate("document.querySelector('[data-more=rating-mix]').open = true");
    await press('[data-action=mix-open]');
  };
  await open();
  await page.waitFor("document.querySelector('.mix-form')", 'Auswahl');
  assert.match(await page.text('.mix-form'), /Körnermais[\s\S]*Rapsextraktionsschrot[\s\S]*Calciumcarbonat/);
  assert.equal(await page.evaluate("document.querySelector('[data-bind=\"rows.0.maxPercent\"]').value"), '50');
  assert.match(await page.text('.segmented.feeds .on'), /Ausgleichsfutter/);
  // Gerste aus der Tabelle dazu: Höchstanteil ist vorgeschlagen
  await press('[data-action=component-add]');
  await press('[data-action=nutrient-entry][data-id="7"]');
  await page.waitFor("document.querySelectorAll('.mix-row').length === 6", 'Gerste dabei');
  assert.equal(await page.evaluate("document.querySelector('[data-bind=\"rows.5.maxPercent\"]').value"), '40');
  // Und wieder heraus
  await press('[data-action=mix-remove][data-index="5"]');
  await page.waitFor("document.querySelectorAll('.mix-row').length === 5", 'Gerste entfernt');
  // Ohne Preise zählt die Milch
  await press('[data-action=mix-run]');
  await page.waitFor("document.querySelector('.mix-recipe')", 'Rezept');
  assert.equal(await page.text('.plan-goals .on'), 'Mehr Milch');
  await press('[data-action=mix-goal][data-value=iofc]');
  await page.waitFor("/fehlt der Preis bei/.test(document.body.innerText)", 'Preis fehlt');
  await press('.form-actions [data-action=back]');
  await page.waitFor("document.querySelector('.mix-form')", 'zurück zur Auswahl');
  // Mineralisches braucht keinen Preis
  for (const [i, x] of ['19', '30'].entries()) { await press(`[data-bind="rows.${i}.priceDt"]`); await typeText(x); }
  await press('[data-action=mix-run]');
  await page.waitFor("document.querySelector('.mix-recipe')", 'Rezept mit Preisen');
  const sum = await page.evaluate("[...document.querySelectorAll('.mix-recipe td:nth-child(2)')].reduce((s, e) => s + Number(e.innerText.replace(/[^0-9,]/g, '').replace(',', '.')), 0)");
  assert.ok(Math.abs(sum - 100) < 1e-6, `${sum} %`);
  assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'passt in die Breite');
  // Vergebener Name wird abgelehnt
  await press('[data-bind=name]');
  await page.evaluate('document.activeElement.select()');
  await typeText('Ausgleichsfutter');
  await press('[data-action=mix-apply]');
  await page.waitFor("document.querySelector('.mix-recipe') && [...document.querySelectorAll('.message')].some((m) => /Ausgleichsfutter/.test(m.innerText))", 'Name vergeben');
  await press('[data-bind=name]');
  await page.evaluate('document.activeElement.select()');
  await typeText('Mischung Januar');
  await press('[data-action=mix-apply]');
  await page.waitFor("/ist angelegt und in der Ration eingesetzt/.test(document.querySelector('.message')?.innerText ?? '')", 'eingesetzt');
  assert.match(await page.text('.ration-form'), /Mischung Januar/);
  assert.doesNotMatch(await page.text('.ration-form'), /Ausgleichsfutter/);
  assert.match(await page.text('#ration-figures'), /Milch je Kuh/i);
  assert.doesNotMatch(await page.text('#ration-figures'), /–/, 'Preis des neuen Futters bekannt');
  // Auswahl und Preise sind beim nächsten Mal da
  await press('[data-action=ration-tab][data-value=rating]');
  await page.evaluate("document.querySelector('[data-more=rating-mix]').open = true");
  await press('[data-action=mix-open]');
  await page.waitFor("document.querySelector('.mix-form')", 'Auswahl wieder offen');
  assert.equal(await page.evaluate("document.querySelector('[data-bind=\"rows.0.priceDt\"]').value"), '19');
  assert.match(await page.text('.segmented.feeds .on'), /Mischung Januar/);
}));

test('Klicktest: Vorschlag für die Mengen mit anderer Futteraufnahme, Ausblick bei mehr oder weniger Futter', chromeSkip, () => withApp({ events: mixEvents() }, async ({ page, press }) => {
  await page.click('[data-tab=master]');
  await page.click('[data-view=rations]');
  await page.evaluate("[...document.querySelectorAll('[data-action=edit-ration]')].find((b) => /Laktierend/.test(b.closest('.ration-group')?.innerText ?? ''))?.click()");
  await press('[data-action=ration-tab][data-value=rating]');
  await page.evaluate("document.querySelector('[data-more=rating-health]').open = true");
  assert.match(await page.text('[data-more=rating-health]'), /\d+ von 100[\s\S]*Pansen und Struktur[\s\S]*Richtwert/);
  await page.evaluate("document.querySelector('[data-more=intake-risk]').open = true");
  assert.match(await page.text('[data-more=intake-risk]'), /2 kg TM weniger[\s\S]*wie geplant[\s\S]*2 kg TM mehr/);
  await page.evaluate("document.querySelector('[data-more=rating-plan]').open = true");
  await press('[data-action=plan-open][data-value=milk]');
  await page.waitFor("document.querySelector('[data-plan-intake]')", 'Vorschlag');
  const planned = await page.evaluate("document.querySelector('[data-plan-intake]').value");
  assert.equal(planned, '0');
  const choose = (/** @type {string} */ v) => page.evaluate(`(() => { const s = document.querySelector('[data-plan-intake]'); s.value = '${v}'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await choose('1');
  await page.waitFor("/Gerechnet mit|die Mischung bleibt gleich/.test(document.body.innerText)", 'mit mehr Futteraufnahme');
  assert.equal(await page.evaluate("document.querySelector('[data-plan-intake]').value"), '1');
  assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'passt in die Breite');
  assert.match(await page.text('.nutrition-tiles'), /Gesundheitsindex/i);
  // Ein anderes Ziel behält die Futteraufnahme
  await press('[data-action=plan-goal][data-value=healthy]');
  await page.waitFor("/Gesünder/.test(document.querySelector('.plan-goals .on')?.innerText ?? '')", 'anderes Ziel');
  assert.equal(await page.evaluate("document.querySelector('[data-plan-intake]').value"), '1');
  await press('[data-action=plan-apply]');
  await page.waitFor("/Vorschlag eingetragen/.test(document.querySelector('.message')?.innerText ?? '')", 'übernommen');
}));

test('Klicktest: Beladereihenfolge per Ziehen ändern, in der Eingabehilfe und in der Maske', chromeSkip, () => withApp(null, async ({ page, press, cdp, typeText }) => {
  await press('[data-action=setup-start]');
  await press('[data-key=lactating]');
  await typeText('60');
  await press('[data-action=setup-next]');
  for (const f of ['station', 'pasture']) await press(`[data-field=${f}][data-value=false]`);
  await press('[data-action=setup-next]');
  for (const k of ['grassSilage1', 'maizeSilage', 'straw']) await press(`[data-key=${k}]`);
  await press('[data-action=setup-next]');
  await press('[data-action=new-ration]');
  await press('[data-action=ration-next]');
  for (const [i, name] of ['Grassilage', 'Maissilage', 'Stroh'].entries()) {
    await press('[data-action=ration-add-item]');
    await page.evaluate(`(() => { const e = document.querySelector('[data-bind="items.${i}.feedId"]'); e.value = [...e.options].find((o) => o.text.startsWith('${name}')).value; e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await press(`[data-bind="items.${i}.amount.value"]`);
    await typeText('5');
  }
  await press('[data-action=ration-next]');
  const wait = (/** @type {number} */ ms) => new Promise((r) => { setTimeout(r, ms); });
  const order = () => page.evaluate("[...document.querySelectorAll('.sequence > li')].map((e) => /Gras|Mais|Stroh/.exec(e.innerText)[0])");
  /** Mit dem Finger: Schritt `from` am Griff auf die Stelle von `to` ziehen @param {number} from @param {number} to @param {string} [end] */
  const drag = async (from, to, end = 'touchEnd') => {
    await page.waitFor(`document.querySelector('[data-drag-step="${from}"]')`, 'Griff');
    const [a, b] = await page.evaluate(`(() => { document.querySelector('.sequence').scrollIntoView({ block: 'center' }); return [${from}, ${to}].map((i) => { const r = document.querySelector('[data-drag-step="' + i + '"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }); })()`);
    const touch = (/** @type {string} */ type, /** @type {any[]} */ touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await touch('touchStart', [a]);
    for (let i = 1; i <= 6; i++) { await touch('touchMove', [{ x: a.x, y: a.y + ((b.y - a.y) * i) / 6 }]); await wait(20); }
    await touch(end, []);
    await wait(150);
  };
  assert.deepEqual(await order(), ['Gras', 'Mais', 'Stroh']);
  await drag(2, 0);
  assert.deepEqual(await order(), ['Stroh', 'Gras', 'Mais']);
  await drag(0, 1);
  assert.deepEqual(await order(), ['Gras', 'Stroh', 'Mais']);
  await drag(2, 0, 'touchCancel');
  assert.deepEqual(await order(), ['Gras', 'Stroh', 'Mais'], 'abgebrochen');
  assert.equal(await page.has('.dragged'), false);
  // Pfeile bleiben
  await press('[data-action=ration-move-step][data-index="1"][data-delta="-1"]');
  assert.deepEqual(await order(), ['Stroh', 'Gras', 'Mais']);
  for (let i = 0; i < 3; i++) await press('[data-action=ration-next]');
  await press('[data-action=save-ration]');
  // Gespeicherte Ration öffnet in der Maske, dort geht es genauso
  await press('[data-action=edit-ration]');
  await press('[data-action=ration-tab][data-value=load]');
  assert.deepEqual(await order(), ['Stroh', 'Gras', 'Mais']);
  await drag(0, 2);
  assert.deepEqual(await order(), ['Gras', 'Mais', 'Stroh']);
}));

test('Klicktest: Neue Futtermittel – Höchstpreis, Preis eintragen, einsetzen; altes Futter wird weniger', chromeSkip, () => withApp({ events: mixEvents() }, async ({ page, press, typeText }) => {
  await loadMixTable(page);
  await page.evaluate("[...document.querySelectorAll('[data-action=edit-ration]')].find((b) => /Laktierend/.test(b.closest('.ration-group')?.innerText ?? ''))?.click()");
  await press('[data-action=ration-tab][data-value=rating]');
  await page.evaluate("document.querySelector('[data-more=rating-new]').open = true");
  await press('[data-action=new-feeds]');
  await page.waitFor("document.querySelector('.new-feeds [data-action=table-feed]')", 'Liste');
  assert.match(await page.text('.new-feeds .segmented.feeds .on'), /Ausgleichsfutter/);
  assert.match(await page.text('[data-action=table-feed][data-id="@new:7"]'), /Gerste[\s\S]*Milch[\s\S]*€\/dt/);
  assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'passt in die Breite');
  assert.match(await page.text('[data-action=table-feed]'), /Gesundheit/);
  await press('[data-action=new-feeds-sort][data-value=health]');
  await page.waitFor("document.querySelector('[data-action=new-feeds-sort].on')?.dataset.value === 'health'", 'nach Gesundheit');
  await press('[data-action=new-feeds-amount][data-value="0.5"]');
  await page.waitFor("document.querySelector('[data-action=new-feeds-amount].on')?.dataset.value === '0.5'", 'Menge');
  await press('[data-action=table-feed][data-id="@new:7"]');
  await page.waitFor("/0,50 kg TM \\(0,57 kg FM\\) statt Ausgleichsfutter/.test(document.body.innerText)", 'Einzelseite');
  await press('[data-bind=priceDt]');
  await typeText('18');
  await press('[data-action=new-feed-apply]');
  await page.waitFor("/ist angelegt und in der Ration eingesetzt/.test(document.querySelector('.message')?.innerText ?? '')", 'eingesetzt');
  assert.match(await page.text('.ration-form'), /Ausgleichsfutter[\s\S]*Gerste/);
  assert.doesNotMatch(await page.text('#ration-figures'), /–/, 'Preis bekannt');
  await press('[data-action=ration-tab][data-value=load]');
  assert.match(await page.text('.ration-form'), /Gerste/, 'Ladeschritt ergänzt');
}));

/** Bewertung der Ration der Laktierenden öffnen, dort „Futter ersetzen oder prüfen“ @param {any} page @param {any} press */
async function openSwap(page, press) {
  await page.evaluate("[...document.querySelectorAll('[data-action=edit-ration]')].find((b) => /Laktierend/.test(b.closest('.ration-group')?.innerText ?? ''))?.click()");
  await press('[data-action=ration-tab][data-value=rating]');
  await page.evaluate("document.querySelector('[data-more=rating-new]').open = true");
  await press('[data-action=new-feeds]');
  await page.waitFor("document.querySelector('.new-feeds [data-action=new-feeds-mode]')", 'Seite');
}

test('Klicktest: Futter ersetzen – ohne Tabelle, 10 % Silage durch vorhandenes Futter', chromeSkip, () => withApp({ events: mixEvents() }, async ({ page, press }) => {
  await page.click('[data-tab=master]');
  await page.click('[data-view=rations]');
  await openSwap(page, press);
  const grass = await page.evaluate("[...document.querySelectorAll('[data-action=new-feeds-replace]')].find((b) => /Gras/.test(b.innerText)).dataset.id");
  await press(`[data-action=new-feeds-replace][data-id="${grass}"]`);
  await press('[data-action=new-feeds-amount][data-kind=percent][data-value="10"]');
  await page.waitFor("document.querySelector('[data-action=new-feeds-amount].on')?.innerText === '10 %'", 'Prozent');
  assert.match(await page.text('.new-feeds'), /Deine Futtermittel[\s\S]*Mehr Futtermittel aus der DLG-Tabelle/);
  assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'passt in die Breite');
  await press('[data-action=table-feed]');
  await page.waitFor("/Passende Menge suchen/.test(document.body.innerText)", 'Einzelseite');
  assert.equal(await page.has('[data-bind=name]'), false, 'kein neues Futtermittel');
  await press('[data-action=new-feed-apply]');
  await page.waitFor("/Die neuen Mengen sind eingetragen/.test(document.querySelector('.message')?.innerText ?? '')", 'eingetragen');
}));

test('Klicktest: Futter ersetzen – reicht die Silage nicht bis zum Vorratsziel, ist die nötige Kürzung schon gewählt', chromeSkip, () => {
  const events = mixEvents();
  const until = new Date(Date.now() + 130 * 86_400_000).toISOString().slice(0, 10);
  for (const e of /** @type {any[]} */ (events)) if (e.payload.entity === 'feed' && e.payload.changes?.some((/** @type {any} */ c) => c.field === 'name' && c.to === 'Gras 2. Schnitt')) e.payload.changes.push({ field: 'lastUntil', to: until });
  return withApp({ events }, async ({ page, press }) => {
    await page.click('[data-tab=master]');
    await page.click('[data-view=rations]');
    await openSwap(page, press);
    assert.match(await page.text('.new-feeds .segmented.feeds .on'), /Gras 2\. Schnitt/);
    const need = /um (\d+) % weniger/.exec(await page.text('.new-feeds'))?.[1];
    assert.ok(need && await page.evaluate("document.querySelector('[data-bind=percent]').value") === need);
    await press('[data-action=table-feed]');
    await page.waitFor("/Bestand reicht bis/.test(document.body.innerText)", 'Reichweite');
  });
});

test('Klicktest: Kalendertermin – Hinweis auf der Startseite, verschieben, vergessen und neu erstellen', chromeSkip, () => {
  const events = mixEvents();
  const date = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  for (const e of /** @type {any[]} */ (events)) if (e.payload.entity === 'feed' && e.payload.entityId === 'af' && e.payload.changes?.some((/** @type {any} */ c) => c.field === 'name')) e.payload.changes.push({ field: 'emptyAppointment', to: { date, uid: 'alt', sequence: 0 } });
  return withApp({ events }, async ({ page, press }) => {
    await page.click('[data-tab=feed]');
    await page.evaluate("(() => { const make = URL.createObjectURL; URL.createObjectURL = (b) => { b.text().then((t) => { window.savedCalendar = t; }); return make(b); }; })()");
    await page.waitFor("/später als im Kalendertermin/.test(document.body.innerText)", 'Hinweis auf der Startseite');
    await press('.message [data-action=range-detail]');
    await page.waitFor("/Termin auf .* verschieben/.test(document.querySelector('[data-action=appointment-save]')?.innerText ?? '')", 'Karte Kalender');
    assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'passt in die Breite');
    await press('[data-action=appointment-save]');
    await page.waitFor("window.savedCalendar && /erneut öffnen/.test(document.querySelector('[data-action=appointment-save]').innerText)", 'verschoben');
    assert.match(await page.evaluate('window.savedCalendar'), /UID:alt@openmixedration\r\nSEQUENCE:1/);
    await press('[data-action=appointment-forget]');
    await page.waitFor("!document.querySelector('[data-action=appointment-forget]') && /erstellen/.test(document.querySelector('[data-action=appointment-save]').innerText)", 'vergessen');
    await press('[data-action=appointment-save]');
    await page.waitFor("/SEQUENCE:0/.test(window.savedCalendar)", 'neuer Termin');
    await page.click('[data-action=back]');
    assert.equal(await page.evaluate("/im Kalendertermin/.test(document.body.innerText)"), false);
  });
});

test('Klicktest: Andere Futteraufnahme beim Ersetzen, Prüfen und beim Mischfutter; Einsetzen trägt alle umgerechneten Trogmengen ein', chromeSkip, () => withApp({ events: mixEvents() }, async ({ page, press }) => {
  await loadMixTable(page);
  const choose = async (/** @type {string} */ v) => {
    await page.evaluate(`(() => { const s = document.querySelector('[data-plan-intake]'); s.value = '${v}'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await page.waitFor(`document.querySelector('[data-plan-intake]')?.value === '${v}'`, 'Futteraufnahme');
  };
  const dm = async () => Number((/([\d,]+)\s*kg/.exec(await page.text('#ration-figures')) ?? [])[1].replace(',', '.'));
  await openSwap(page, press);
  const amountNow = await page.text('.new-feeds .segmented.feeds .on');
  await choose('2');
  await page.waitFor(`document.querySelector('.new-feeds .segmented.feeds .on').innerText !== ${JSON.stringify(amountNow)}`, 'umgerechnet');
  // Die Auswahl gilt auch beim Prüfen
  await press('[data-action=new-feeds-mode][data-value=check]');
  assert.equal(await page.evaluate("document.querySelector('[data-plan-intake]').value"), '2');
  await page.evaluate("[...document.querySelectorAll('#check-list [data-action=feed-check]')].find((b) => /Gerste/.test(b.innerText)).click()");
  await page.waitFor("/Gerechnet mit[\\s\\S]*bisher/i.test(document.querySelector('.feed-check')?.innerText ?? '')", 'Prüfen mit anderer Futteraufnahme');
  await page.evaluate('history.back()');
  await page.waitFor("document.querySelector('[data-action=new-feeds-mode]')", 'Liste');
  await press('[data-action=new-feeds-mode][data-value=replace]');
  await press('[data-action=table-feed][data-id="@new:7"]');
  await page.waitFor("/Gerechnet mit/.test(document.body.innerText)", 'Einzelseite');
  assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'passt in die Breite');
  await press('[data-action=new-feed-apply]');
  await page.waitFor("/ist angelegt und in der Ration eingesetzt/.test(document.querySelector('.message')?.innerText ?? '')", 'eingesetzt');
  const swapped = await dm();
  assert.ok(Math.abs(swapped - 22.7) <= 0.11, `${swapped} kg TM`);
  // Mischfutter: von dort wieder 1 kg weniger
  await press('[data-action=ration-tab][data-value=rating]');
  await page.evaluate("document.querySelector('[data-more=rating-mix]').open = true");
  await press('[data-action=mix-open]');
  await page.waitFor("document.querySelector('.mix-form [data-plan-intake]')", 'Auswahl');
  await choose('-1');
  await press('[data-action=mix-run]');
  await page.waitFor("document.querySelector('.mix-recipe') && /Gerechnet mit/.test(document.body.innerText)", 'Rezept');
  await press('[data-action=mix-apply]');
  await page.waitFor("/ist angelegt und in der Ration eingesetzt/.test(document.querySelector('.message')?.innerText ?? '')", 'Rezept eingesetzt');
  const mixed = await dm();
  assert.ok(Math.abs(mixed - (swapped - 1)) <= 0.11, `${mixed} statt ${swapped - 1} kg TM`);
}));

test('Klicktest: Futter prüfen – suchen, passende Menge und Höchstpreis, andere Menge wählen, einsetzen', chromeSkip, () => withApp({ events: mixEvents() }, async ({ page, press, typeText }) => {
  await loadMixTable(page);
  await openSwap(page, press);
  await press('[data-action=new-feeds-mode][data-value=check]');
  await press('[data-check-search]');
  await typeText('gers');
  await page.waitFor("document.querySelectorAll('#check-list [data-action=feed-check]').length === 1", 'Suche');
  await press('[data-action=feed-check]');
  await page.waitFor("/Passende Menge: [\\d,]+ kg TM[\\s\\S]*Höchstens [\\d,]+ €\\/dt[\\s\\S]*in 30 Tagen/.test(document.querySelector('.feed-check')?.innerText ?? '')", 'Ergebnis');
  assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'passt in die Breite');
  await press('[data-bind=priceDt]');
  await typeText('1');
  await press('[data-action=feed-check-step][data-value="0.1"]');
  await page.waitFor("/Zu deinem Preis/.test(document.querySelector('.feed-check').innerText)", 'Preis');
  await press('[data-action=feed-check-row][data-value="0"]');
  await page.waitFor("document.querySelector('[data-action=feed-check-row][data-value=\"0\"]').getAttribute('aria-pressed') === 'true'", 'Menge');
  await press('[data-action=new-feed-apply]');
  await page.waitFor("/ist angelegt und in der Ration eingesetzt/.test(document.querySelector('.message')?.innerText ?? '')", 'eingesetzt');
  assert.match(await page.text('.ration-form'), /Gerste/);
}));

test('Klicktest: neue Ration nach den Futtermitteln direkt zum Prüfen, vorher einen Schritt aus „Das kommt noch“ ändern', chromeSkip, () => withApp(null, async ({ page, press, typeText }) => {
  const at = (/** @type {string} */ title) => page.waitFor(`document.querySelector('.wizard h2')?.innerText === ${JSON.stringify(title)}`, title);
  await press('[data-action=setup-start]');
  await press('[data-key=lactating]');
  await typeText('60');
  await press('[data-action=setup-next]');
  for (const f of ['station', 'pasture']) await press(`[data-field=${f}][data-value=false]`);
  await press('[data-action=setup-next]');
  await press('[data-key=grassSilage1]');
  await press('[data-action=setup-next]');
  await press('[data-action=new-ration]');
  await press('[data-action=ration-next]');
  await at('Futtermittel');
  assert.equal(await page.has('.upcoming'), false);
  await press('[data-action=ration-add-item]');
  await page.evaluate("(() => { const e = document.querySelector('[data-bind=\"items.0.feedId\"]'); e.value = e.options[1].value; e.dispatchEvent(new Event('change', { bubbles: true })); })()");
  // Ohne Menge hält auch der direkte Weg an
  await press('[data-action=ration-to-review]');
  await page.waitFor("document.body.innerText.includes('Bitte prüfen')", 'Menge fehlt');
  await press('[data-bind="items.0.amount.value"]');
  await typeText('40');
  assert.match(await page.text('.upcoming'), /Beladereihenfolge\s+Grassilage 1\. Schnitt[\s\S]*Für 24 Stunden, Restfutter-Zuschlag 0/);
  await press('.upcoming [data-step=duration]');
  await at('Dauer und Futterreste');
  await press('[data-bind=refusalAllowance]');
  await page.evaluate('document.activeElement.select()');
  await typeText('5');
  await press('[data-action=ration-next]');
  await at('Futtermittel');
  assert.match(await page.text('.upcoming'), /Restfutter-Zuschlag 5/);
  await press('[data-action=ration-to-review]');
  await at('Prüfen und speichern');
  await page.evaluate('history.back()');
  await at('Futtermittel');
  await press('[data-action=ration-to-review]');
  await at('Prüfen und speichern');
  await press('[data-action=save-ration]');
  await at('Was bekommen die Gruppen?');
}));

test('Klicktest: Höchstmengen je Futter in den Einstellungen – ändern, gespeichert, zurücksetzen', chromeSkip, () => withApp({ events: mixEvents() }, async ({ page, press, typeText }) => {
  const open = async () => { await page.click('[data-action=open-settings]'); await page.click('[data-action=settings-section][data-value=farm]'); await press('[data-action=food-limits-open]'); await page.waitFor("document.querySelector('[data-more=food-limit-brewersGrains]')", 'Seite'); };
  const row = () => page.text('[data-more=food-limit-brewersGrains] > summary');
  const field = '[data-bind="rows.brewersGrains.maxFmKg"]';
  await open();
  assert.match(await row(), /12.kg FM · 15.% der TM/);
  assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'passt in die Breite');
  await press('[data-more=food-limit-brewersGrains] > summary');
  await page.evaluate(`document.querySelector('${field}').value = ''`);
  await press(field);
  await typeText('9');
  await press('[data-action=food-limits-save]');
  await page.waitFor("/Höchstmengen gespeichert/.test(document.querySelector('.message')?.innerText ?? '')", 'gespeichert');
  await press('[data-action=food-limits-open]');
  await page.waitFor("/9.kg FM · 15.% der TM · geändert/.test(document.querySelector('[data-more=food-limit-brewersGrains] > summary')?.innerText ?? '')", 'geändert');
  await press('[data-action=food-limit-reset][data-id=brewersGrains]');
  await page.waitFor("/12.kg FM/.test(document.querySelector('[data-more=food-limit-brewersGrains] > summary')?.innerText ?? '')", 'Vorgabe');
  assert.equal(await page.has('[data-action=food-limits-defaults]'), false);
}));

test('Klicktest: Nährstoff-Richtwerte in den Einstellungen – ändern, wirkt in der Ration, Gruppe zurücksetzen', chromeSkip, () => withApp({ events: mixEvents() }, async ({ page, press, typeText }) => {
  const summary = () => page.text('[data-more=guide-proteinFat] > summary');
  await page.click('[data-action=open-settings]');
  await press('[data-action=settings-section][data-value=farm]');
  await press('[data-action=nutrient-guide-open]');
  await page.waitFor("document.querySelector('[data-more=guide-single]')", 'Seite');
  assert.match(await summary(), /Vorgabe/);
  await page.evaluate("document.querySelectorAll('details').forEach((d) => { d.open = true; })");
  assert.ok(await page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'passt in die Breite');
  await page.evaluate("document.querySelector('[data-bind=\"values.fatMax\"]').value = ''");
  await press('[data-bind="values.fatMax"]');
  await typeText('20');
  await press('[data-action=nutrient-guide-save]');
  await page.waitFor("/Richtwerte gespeichert/.test(document.querySelector('.message')?.innerText ?? '')", 'gespeichert');
  await press('[data-action=nutrient-guide-open]');
  await page.waitFor("/1 geändert/.test(document.querySelector('[data-more=guide-proteinFat] > summary')?.innerText ?? '')", 'geändert');
  await page.evaluate('history.back()');
  await page.waitFor("document.querySelector('[data-action=food-limits-open]')", 'Einstellungen');
  await page.evaluate('history.back()');
  await page.waitFor("document.querySelector('.settings-index')", 'Übersicht');
  await page.evaluate('history.back()');
  await page.waitFor("document.querySelector('[data-tab=master]')", 'Start');
  await page.click('[data-tab=master]');
  await page.click('[data-view=rations]');
  await page.evaluate("[...document.querySelectorAll('[data-action=edit-ration]')].find((b) => /Laktierend/.test(b.closest('.ration-group')?.innerText ?? ''))?.click()");
  await press('[data-action=ration-tab][data-value=rating]');
  assert.match(await page.text('[data-more=ration-nutrition] > summary'), /Rohfett zu hoch/);
  await page.evaluate("document.querySelector('[data-more=ration-nutrition]').open = true");
  await press('[data-action=nutrient-guide-open]');
  await page.waitFor("document.querySelector('[data-more=guide-proteinFat]')", 'Seite aus der Ration');
  await page.evaluate("document.querySelector('[data-more=guide-proteinFat]').open = true");
  await press('[data-action=nutrient-guide-reset][data-id=proteinFat]');
  await page.waitFor("/Vorgabe/.test(document.querySelector('[data-more=guide-proteinFat] > summary')?.innerText ?? '')", 'Vorgabe');
  await press('[data-action=nutrient-guide-save]');
  await page.waitFor("!/Rohfett zu hoch/.test(document.querySelector('[data-more=ration-nutrition] > summary')?.innerText ?? 'Rohfett zu hoch')", 'wieder im Richtwert');
}));

test('Klicktest: Einstellungen – Übersicht mit Stand, Schieber je Bereich, Vorgaben nur für die gezeigte Seite', chromeSkip, () => withApp({ events: mixEvents() }, async ({ page, press }) => {
  const status = (/** @type {string} */ key) => page.text(`[data-action=settings-section][data-value=${key}]`);
  const slide = (/** @type {string} */ path, /** @type {string} */ value) => page.evaluate(`(() => { const e = document.querySelector('[data-threshold="${path}"]'); e.value = '${value}'; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const saved = () => page.waitFor("document.querySelector('.message')?.innerText.includes('Gespeichert')", 'gespeichert');
  await press('[data-action=open-settings]');
  assert.equal(await page.evaluate("document.querySelectorAll('.settings-index .list-row').length"), 6);
  assert.match(await status('feeding'), /ab 2.% unter Soll, Waage in 5-kg/);
  await press('[data-action=settings-section][data-value=feeding]');
  await slide('load.below', '3');
  await press('[data-more=threshold-scale] > summary');
  await press('[data-action=threshold-step][data-value="10"]');
  await press('[data-action=threshold-scale][data-value=perStep]');
  await press('[data-action=threshold-save]');
  await saved();
  assert.match(await status('feeding'), /ab 3.% unter Soll, Waage in 10-kg/);
  assert.equal(await page.evaluate("import('/src/app/runtime.js').then(({ state }) => state.setup.scaleMode)"), 'perStep');

  // Zweite Seite: eigene Werte; „Vorgaben“ lässt die der ersten Seite stehen
  await press('[data-action=settings-section][data-value=farm]');
  await press('[data-action=thresholds-open]');
  assert.equal(await page.has('[data-threshold="load.below"]'), false);
  await slide('mixDm.diff', '4');
  await press('[data-action=threshold-defaults]');
  await press('[data-dialog=ok]');
  await slide('refusalAllowance', '5');
  await press('[data-action=threshold-save]');
  await saved();
  assert.deepEqual(await page.evaluate("import('/src/app/runtime.js').then(({ state, limits }) => [limits().load.below, limits().scaleStepKg, limits().mixDm.diff, state.master.setting.farmSetup.refusalAllowance])"), [0.03, 10, 0.02, 0.05]);
  // Löschen steht nur im letzten Bereich
  await press('[data-action=back]');
  await press('[data-action=settings-section][data-value=about]');
  assert.ok(await page.has('[data-action=wipe-open]'));
}));

test('Klicktest: Station und Weidegang an der Gruppe ändern, wirkt beim Anlegen der Ration', chromeSkip, () => withApp(null, async ({ page, press, typeText }) => {
  await press('[data-action=setup-start]');
  await press('[data-key=lactating]');
  await typeText('60');
  await press('[data-action=setup-next]');
  for (const f of ['station', 'pasture']) await press(`[data-field=${f}][data-value=false]`);
  await press('[data-action=setup-next]');
  for (const k of ['grassSilage1', 'mineral']) await press(`[data-key=${k}]`);
  await press('[data-action=setup-next]');
  await page.waitFor("document.querySelector('[data-action=new-ration]')", 'Rationen');
  await page.evaluate("import('/src/app/runtime.js').then((m) => m.goBackTimes(m.wizardDepth()))");
  await press('[data-tab=master]');
  const open = async () => { await press('[data-view=groups]'); await press('[data-action=edit-group]'); await page.waitFor("document.querySelector('[name=station]')", 'Formular'); };
  await open();
  assert.deepEqual(await page.evaluate("[document.querySelector('[name=station]').checked, document.querySelector('[name=pasture]').checked]"), [false, false]);
  await press('[name=station]');
  await press('[name=pasture]');
  // Meldung im Formular: Häkchen bleiben
  await page.evaluate("document.querySelector('[name=name]').value = ''");
  await press('[data-action=save-group]');
  await page.waitFor("document.querySelector('.message')", 'Meldung');
  assert.deepEqual(await page.evaluate("[document.querySelector('[name=station]').checked, document.querySelector('[name=pasture]').checked]"), [true, true]);
  await page.evaluate("document.querySelector('[name=name]').value = 'Kühe'");
  await press('[data-action=save-group]');
  await page.waitFor("document.querySelector('.message')?.innerText.includes('gespeichert')", 'gespeichert');
  assert.deepEqual(await page.evaluate("import('/src/app/runtime.js').then(({ state }) => { const s = state.master.setting.farmSetup; const g = Object.values(state.master.feedGroup)[0]; return [s.stationGroupIds.includes(g.id), s.pastureGroupIds.includes(g.id), 'station' in g, g.name]; })"), [true, true, false, 'Kühe']);
}));

test('Klicktest: Suche in den Einstellungen – jeder Treffer führt an eine sichtbare Stelle, zurück bleibt die Eingabe', chromeSkip, () => withApp({ events: mixEvents() }, async ({ page, press, typeText }) => {
  await press('[data-action=open-settings]');
  await press('[data-settings-search]');
  await typeText('toleranz');
  await page.waitFor("document.querySelectorAll('[data-action=settings-hit]').length >= 4", 'Treffer');
  assert.equal(await page.evaluate("document.activeElement.dataset.settingsSearch !== undefined"), true, 'Tastatur bleibt offen');
  await press('[data-action=settings-hit][data-id=load-below]');
  await page.waitFor("document.querySelector('.found [data-threshold=\"load.below\"]')", 'Stelle hervorgehoben');
  await page.evaluate('history.back()');
  await page.waitFor("document.querySelector('[data-settings-search]')?.value === 'toleranz' && document.querySelector('[data-action=settings-hit]')", 'Eingabe bleibt');

  const entries = await page.evaluate("import('/src/app/settings-search.js').then((m) => m.SETTINGS_SEARCH.map((e) => ({ id: e.id, title: e.title, to: e.to })))");
  for (const e of entries) {
    await page.evaluate(`(() => { const i = document.querySelector('[data-settings-search]'); i.value = ${JSON.stringify(e.title)}; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('[data-action=settings-hit][data-id="${e.id}"]').click(); })()`);
    if (e.to.action || e.to.view) await page.waitFor("!document.querySelector('[data-settings-search]') && document.querySelector('.card')", e.id);
    else await page.waitFor("(() => { const r = document.querySelector('.found')?.getBoundingClientRect(); return r && r.height > 0 && r.top < innerHeight && r.bottom > 0; })()", `${e.id} sichtbar`);
    await page.evaluate('history.back()');
    await page.waitFor("document.querySelector('[data-settings-search]')", `zurück von ${e.id}`);
  }
}));

test('Klicktest: ein beschädigter Eintrag legt die App nicht lahm', chromeSkip, () => withApp({}, async ({ page }) => {
  await page.evaluate(`(async () => {
    const db = await new Promise((r) => { const q = indexedDB.open('omr-main'); q.onsuccess = () => r(q.result); });
    const at = '2026-10-01T06:00:00.000Z';
    await new Promise((r) => { const t = db.transaction('events', 'readwrite'); t.oncomplete = r; t.objectStore('events').put({ id: 'kaputt2', type: 'batch.stored', schemaVersion: 1, deviceId: 'pc', occurredAt: at, recordedAt: at, payload: { feedId: 'x', storageId: 'y' } }); t.objectStore('events').put({ id: 'kaputt', type: 'masterdata.changed', schemaVersion: 1, deviceId: 'pc', occurredAt: at, recordedAt: at, payload: { entity: 'feed', entityId: 'x' } }); });
    db.close();
  })()`);
  await page.reload();
  await page.waitFor("document.querySelector('.message')?.innerText.includes('2 Einträge sind beschädigt') && document.querySelector('[data-action=open-setup][data-id=g-kuehe]')", 'Startseite mit Hinweis');
  await page.click('[data-tab=stock]');
  await page.waitFor("document.body.innerText.includes('Halle Test')", 'Lager');
}));

test('Klicktest: Nutzungshinweis – einmal je Gerät, nicht während der Beladung, bleibt nach dem Neuladen bestätigt', chromeSkip, async () => {
  const port = await freePort();
  const server = spawn(process.execPath, [new URL('../tools/serve.js', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
  const cdp = await launchChrome(/** @type {string} */ (chrome));
  const dir = mkdtempSync(join(tmpdir(), 'omr-ui-'));
  const file = join(dir, 'test.omr.json');
  writeFileSync(file, JSON.stringify(fixtureBackup()));
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`http://localhost:${port}/`); break; } catch { await sleep(100); } }
    const page = await openPage(cdp, { notice: true });
    await page.goto(`http://localhost:${port}/`);
    await page.waitFor("document.querySelector('#use-notice')", 'Hinweis beim ersten Start');
    // Daneben tippen und neu zeichnen ändern nichts
    await page.evaluate("document.querySelector('#use-notice').click(); import('/src/app/runtime.js').then((r) => r.update(() => {}))");
    assert.equal(await page.evaluate("document.querySelectorAll('#use-notice').length"), 1);
    await page.click('[data-notice=accept]');
    assert.equal(await page.evaluate("document.querySelector('#use-notice') === null"), true);
    await page.setFile('#backup-file', file);
    await page.waitFor("document.querySelector('.message')?.innerText.includes('Stand empfangen:')", 'Meldung nach dem Einlesen');
    await page.reload();
    await page.waitFor("document.querySelector('[data-action=open-setup]')", 'Startseite');
    assert.equal(await page.evaluate("document.querySelector('#use-notice') === null"), true, 'bleibt bestätigt');
    // Bestehender Nutzer mitten in der Beladung: erst danach
    await page.click('[data-action=open-setup][data-id=g-kuehe]');
    await page.waitFor("document.querySelector('[data-action=start]')", 'Neue Beladung');
    await page.click('[data-action=start]');
    await page.waitFor("document.body.classList.contains('loading')", 'Beladung läuft');
    await page.evaluate("localStorage.removeItem('omr-useNotice')");
    await page.reload();
    await page.waitFor("document.body.classList.contains('loading') && document.body.innerText.includes('Grassilage Test')", 'Beladung nach dem Neuladen');
    assert.equal(await page.evaluate("document.querySelector('#use-notice') === null"), true, 'nicht während der Beladung');
    await page.evaluate("import('/src/app/runtime.js').then((r) => r.update(() => { r.state.active = null; }))");
    await page.waitFor("document.querySelector('#use-notice')", 'nach der Beladung');
  } finally {
    await cdp.close();
    server.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Klicktest: Ration aus „Neue Beladung“ ändern – danach zurück zur Beladung, gewählte Stunden, Tierzahl und Gruppen bleiben', chromeSkip, () => withApp({}, async ({ page }) => {
  await page.click('[data-action=open-setup][data-id=g-kuehe]');
  await page.waitFor("document.querySelector('[data-action=start]')", 'Seite Neue Beladung');
  await page.click('[data-action=hours][data-value="36"]');
  await page.click('[data-action=animals-inc]');
  await page.click('input[data-cogroup="g-jung"]');
  const shown = () => page.evaluate("JSON.stringify([document.querySelector('[data-action=hours].on')?.innerText, document.querySelector('input[data-cogroup=\"g-jung\"]').checked, document.querySelector('[data-action=animals-inc]').parentElement.innerText, document.querySelector('.targets .total').innerText])");
  await page.waitFor("document.querySelector('input[data-cogroup=\"g-jung\"]').checked", 'Jungrinder eingeschaltet');
  const before = await shown();
  assert.match(before, /36 h/);
  // Der Startknopf nennt dieselbe Gesamtmenge wie die Tabelle
  const total = await page.evaluate("document.querySelector('.targets .total td:nth-child(2)').innerText.split('\\n')[0].trim()");
  assert.ok((await page.text('[data-action=start]')).endsWith(`· ${total}`), total);
  await page.click('[data-action=edit-ration]');
  await page.waitFor("document.querySelector('[data-action=ration-tab][data-value=info]') || document.querySelector('[data-action=ration-tab]')", 'Ration offen');
  const nameTab = await page.evaluate("[...document.querySelectorAll('[data-action=ration-tab]')].find((b) => /Angaben/.test(b.innerText))?.dataset.value");
  await page.click(`[data-action=ration-tab][data-value="${nameTab}"]`);
  await page.waitFor("document.querySelector('[data-bind=name]')", 'Name der Ration');
  await page.evaluate("(() => { const e = document.querySelector('[data-bind=name]'); e.value = 'Neuer Name'; e.dispatchEvent(new Event('input', { bubbles: true })); })()");
  await page.click('[data-action=save-ration]');
  await page.waitFor("document.querySelector('[data-action=start]') && /Ration: Neuer Name/.test(document.body.innerText)", 'zurück bei Neue Beladung');
  await sleep(300);
  assert.equal(await shown(), before);
}));

test('Klicktest: Englisch wählen – Beladen und Entladen übersetzt, bleibt nach dem Neuladen, zurück auf Deutsch auch mitten in der Beladung', chromeSkip, () => withApp({}, async ({ page }) => {
  await page.click('[data-action=open-settings]');
  await page.click('[data-action=settings-section][data-value=app]');
  await page.click('[data-action=language][data-value=en]');
  await page.waitFor("document.querySelector('[data-action=language][data-value=en].on')", 'Englisch gewählt');
  await page.reload();
  await page.waitFor("document.querySelector('[data-action=open-setup]')", 'Startseite');
  await page.click('[data-action=open-setup][data-id=g-kuehe]');
  await page.waitFor("document.querySelector('[data-action=start]')", 'Neue Beladung');
  const text = () => page.evaluate('document.body.innerText');
  assert.match(await text(), /New load[\s\S]*Feeding for[\s\S]*Start loading/);
  assert.doesNotMatch(await text(), /Tierzahl|Fütterung|Waage|Gesamt|Zielgewichte|Uhr/);
  await page.click('[data-action=start]');
  await page.waitFor("document.body.classList.contains('loading')", 'Beladung läuft');
  assert.match(await text(), /Load to/i);
  assert.match(await text(), /Complete step/);
  assert.doesNotMatch(await text(), /Laden bis|Schritt|Waage|Fehlt/i);
  await page.click('[data-action=key][data-key="5"]');
  await page.click('[data-action=ok]');
  await page.waitFor("document.body.innerText.includes('Scoop 1: +5,00 kg')", 'Schaufel auf Englisch, Zahl mit Komma');
  // Fehlermeldung aus dem Rechenkern wird bei der Anzeige übersetzt
  await page.evaluate("import('/src/app/runtime.js').then((r) => r.update(() => { throw new Error('Alle Schritte sind erledigt'); }))");
  await page.waitFor("document.querySelector('.message')?.innerText === 'All steps are done'", 'Meldung auf Englisch');
  // Alles laden und entladen: Übersichten
  for (const no of [2, 3, 4]) {
    await page.click('.dockrow [data-action=complete-step]');
    await page.waitFor(`document.querySelector('.chips .chip.current')?.getAttribute('aria-label') === 'Step ${no}'`, `Schritt ${no}`);
  }
  await page.click('[data-action=confirm-instruction]');
  await page.waitFor("document.querySelector('[data-action=start-unload]')", 'Frage zum Entladen');
  assert.match(await text(), /Loading completed/);
  await page.click('[data-action=start-unload]');
  await page.waitFor("/Unload to/i.test(document.body.innerText)", 'Entladen auf Englisch');
  await page.evaluate("import('/src/app/i18n.js').then((m) => m.setLanguage('de')).then(() => import('/src/app/runtime.js')).then((r) => r.render())");
  await page.waitFor("/Entladen bis/i.test(document.body.innerText)", 'wieder Deutsch');
}));

test('Klicktest: Verwurf auf Englisch – gespeichert wird der deutsche Grund, die Meldung ist grün', chromeSkip, () => withApp({}, async ({ page }) => {
  await page.evaluate("import('/src/app/i18n.js').then((m) => m.setLanguage('en')).then(() => import('/src/app/runtime.js')).then((r) => r.render())");
  await page.click('[data-action=fab-toggle]');
  await page.click('[data-action=new-discard]');
  await page.waitFor("document.querySelector('[data-action=save-discard]')", 'Verwurf erfassen');
  assert.match(await page.evaluate('document.body.innerText'), /Record waste[\s\S]*Mould[\s\S]*Heating/);
  await page.click('[data-action=save-discard]');
  await page.waitFor("document.body.innerText.includes('Please choose a batch.')", 'Prüfhinweis auf Englisch');
  await page.evaluate("(() => { const s = document.querySelector('select[data-bind=batchId]'); s.value = s.options[1].value; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); })()");
  await page.click('[data-action=discard-kg][data-value="25"]');
  await page.click('[data-action=discard-reason][data-value=Schimmel]');
  await page.click('[data-action=save-discard]');
  await page.waitFor("document.querySelector('.message.ok')?.innerText === '25 kg of waste recorded.'", 'grüne Meldung auf Englisch');
  assert.equal(await page.evaluate("import('/src/app/runtime.js').then((r) => r.state.events.filter((e) => e.type === 'discard.recorded').at(-1).payload.reason)"), 'Schimmel');
}));

test('Klicktest: Übersetzung prüfen – Einladung, bestätigen, verbessern mit Platzhalter, teilen', chromeSkip, () => withApp({}, async ({ page }) => {
  assert.equal(await page.evaluate("document.querySelector('[data-view=translation]')"), null);
  await page.evaluate("import('/src/app/i18n.js').then((m) => m.setLanguage('pl')).then(() => import('/src/app/runtime.js')).then((r) => r.render())");
  await page.click('[data-action=open-view][data-view=translation]');
  await page.waitFor("document.querySelector('#translation-list')", 'Liste der Texte');
  await page.click('[data-action=translation-ok][data-text="Laden bis"]');
  await page.waitFor("document.querySelector('[data-action=translation-ok][data-text=\"Laden bis\"].on')", 'bestätigt');
  await page.click('[data-action=translation-edit][data-text="Danach: {name}"]');
  const type = (/** @type {string} */ t) => page.evaluate(`(() => { const e = document.querySelector('textarea[data-bind=text]'); e.value = ${JSON.stringify(t)}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await page.waitFor("document.querySelector('textarea[data-bind=text]')", 'Vorschlag');
  await type('Potem');
  await page.click('[data-action=translation-save]');
  await page.waitFor("document.querySelector('.message')?.innerText.includes('{name}')", 'Platzhalter fehlt');
  await type('Potem: {name}');
  await page.click('[data-action=translation-save]');
  await page.waitFor("document.querySelector('[data-action=translation-edit][data-text=\"Danach: {name}\"].on')", 'Vorschlag gespeichert');
  await page.evaluate("Object.defineProperty(navigator, 'share', { configurable: true, value: async (d) => { window.shared = d.text; } })");
  await page.click('[data-action=translation-share]');
  await page.waitFor("window.shared?.includes('Vorschlag: Potem: {name}') && window.shared.includes('- Laden bis') && document.querySelector('.message.ok')", 'geteilt');
}));
