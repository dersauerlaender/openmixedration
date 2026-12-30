// Klicktest: automatischer Abgleich mit zwei Browsern und dem echten Server (server/relay.php mit SQLite).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { createServer as createHttpServer } from 'node:http';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findChrome, launchChrome, openPage } from '../tools/cdp.js';
import { createBackup, makeEvent } from '../src/core/index.js';

const chrome = findChrome();
const php = spawnSync('php', ['-m'], { encoding: 'utf8' });
const skip = !chrome ? 'Chrome nicht gefunden (CHROME_PATH setzen)' : php.status !== 0 || !/pdo_sqlite/i.test(php.stdout) ? 'PHP mit pdo_sqlite nicht gefunden' : false;
const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((resolve) => { const s = createServer(); s.listen(0, () => { const { port } = /** @type {any} */ (s.address()); s.close(() => resolve(port)); }); });
const INVITE = 'einladung-0123456789';

test('Klicktest: Abgleich einrichten, zweites Gerät per Betriebscode verbinden, Änderungen kommen an, Server aus und wieder an, neuer Betriebscode, löschen, beenden', { skip, timeout: 240_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'omr-relay-ui-'));
  const [port, relayPort] = [await freePort(), await freePort()];
  const app = `http://localhost:${port}/`;
  writeFileSync(join(dir, 'config.php'), `<?php return ['dsn' => 'sqlite:${join(dir, 'relay.sqlite')}', 'inviteCode' => '${INVITE}', 'origins' => ['http://localhost:${port}']];`);
  const at = '2026-12-20T06:00:00.000Z';
  const change = (/** @type {string} */ id, /** @type {string} */ entity, /** @type {string} */ entityId, /** @type {any} */ o) => makeEvent({ id, type: 'masterdata.changed', deviceId: 'alt', occurredAt: at, recordedAt: at, payload: { entity, entityId, changes: Object.entries(o).map(([field, to]) => ({ field, to })) } });
  const file = join(dir, 'a.omr.json');
  writeFileSync(file, JSON.stringify(createBackup({ deviceId: 'alt', createdAt: at, events: [change('m1', 'feedGroup', 'g', { name: 'Kuehe-Testbetrieb', animalCount: 40 }), change('m2', 'feed', 'f', { name: 'Gras', dmFraction: 0.3, stockTracked: false })] })));
  const server = spawn(process.execPath, [new URL('../tools/serve.js', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
  const startRelay = (host = '127.0.0.1') => spawn('php', ['-S', `${host}:${relayPort}`, fileURLToPath(new URL('../server/relay.php', import.meta.url))], { stdio: 'ignore', env: { ...process.env, OMR_RELAY_CONFIG: join(dir, 'config.php') } });
  let relay = startRelay();
  /** @type {any} */
  let impostor;
  const browsers = [await launchChrome(/** @type {string} */ (chrome)), await launchChrome(/** @type {string} */ (chrome))];
  try {
    for (const u of [app, `http://127.0.0.1:${relayPort}/`]) for (let i = 0; i < 80; i++) { try { await fetch(u); break; } catch { await sleep(100); } }
    const [a, b] = [await openPage(browsers[0]), await openPage(browsers[1])];
    const text = (/** @type {any} */ p) => p.evaluate("document.querySelector('.message')?.innerText ?? ''");
    const type = (/** @type {any} */ p, /** @type {string} */ field, /** @type {string} */ value) => p.evaluate(`(() => { const e = document.querySelector('[data-bind=${field}]'); e.value = ${JSON.stringify(value)}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    const openSetup = async (/** @type {any} */ p, /** @type {string} */ mode) => {
      await p.waitFor("document.querySelector('[data-action=open-settings]')", 'App geladen');
      await p.click('[data-action=open-settings]');
      await p.click('[data-action=settings-section][data-value=sync]');
      await p.click(`[data-action=relay-setup][data-mode=${mode}]`);
      await type(p, 'url', `127.0.0.1:${relayPort}`);
    };
    const count = (/** @type {any} */ p) => p.evaluate("import('/src/app/runtime.js').then(({ state }) => state.events.length)");
    const animals = (/** @type {any} */ p) => p.evaluate("import('/src/app/runtime.js').then(({ state }) => state.master.feedGroup.g?.animalCount ?? null)");

    // Erstes Gerät: falscher, dann richtiger Einladungscode
    await a.goto(app);
    await a.setFile('#backup-file', file);
    await a.waitFor("document.querySelector('.message')?.innerText.includes('Stand empfangen:')", 'Daten eingelesen');
    await openSetup(a, 'create');
    await type(a, 'invite', 'falsch-0123456789');
    await a.click('[data-action=relay-connect]');
    await a.waitFor("document.querySelector('.message')?.innerText.includes('Einladungscode stimmt nicht')", 'falscher Einladungscode');
    await type(a, 'invite', INVITE);
    await a.click('[data-action=relay-connect]');
    await a.waitFor("document.querySelector('.farm-code') && document.querySelector('.message')?.innerText.includes('2 gesendet')", 'Betriebscode und erster Abgleich');
    const code = await a.evaluate("[...document.querySelectorAll('.farm-code span')].map((e) => e.innerText).join('-')");
    assert.match(code, /^(\w{4}-){6}\w{4}$/);

    // Zweites Gerät: Tippfehler im Code, dann verbinden
    await b.goto(app);
    await openSetup(b, 'join');
    await type(b, 'code', `${code.slice(0, -1)}${code.endsWith('7') ? '8' : '7'}`);
    await b.click('[data-action=relay-connect]');
    await b.waitFor("document.querySelector('.message')?.innerText.includes('Tippfehler')", 'Tippfehler im Betriebscode');
    await type(b, 'code', code.toLowerCase().replace(/-/g, ' '));
    await b.click('[data-action=relay-connect]');
    await b.waitFor("document.querySelector('.message')?.innerText.includes('2 empfangen')", 'Daten vom ersten Gerät');
    assert.equal(await animals(b), 40);

    // Änderung am zweiten Gerät geht von selbst hinaus und kommt am ersten von selbst an
    const setAnimals = (/** @type {any} */ p, /** @type {number} */ n) => p.evaluate(`Promise.all([import('/src/app/runtime.js'), import('/src/app/masterdata-actions.js')]).then(async ([r, m]) => { const g = r.state.master.feedGroup.g; await m.saveMasterData('feedGroup', g, { ...g, animalCount: ${n} }); await r.reloadEvents(); })`);
    await setAnimals(b, 41);
    const pending = (/** @type {any} */ p) => p.evaluate("import('/src/app/relay-actions.js').then((m) => m.relayInfo().pending)");
    for (let i = 0; i < 60 && await pending(b); i++) await sleep(200);
    assert.equal(await pending(b), 0);
    await a.evaluate("document.dispatchEvent(new Event('visibilitychange'))");
    for (let i = 0; i < 60 && await animals(a) !== 41; i++) await sleep(200);
    assert.equal(await animals(a), 41);

    // Server aus: App arbeitet weiter, meldet es nur in den Einstellungen; danach wird nachgeholt
    relay.kill();
    await setAnimals(a, 42);
    await a.goto(app);
    await a.waitFor("document.querySelector('[data-action=open-settings]')", 'App ohne Server');
    assert.equal(await a.evaluate("document.querySelectorAll('.relay-notice').length"), 0);
    await a.click('[data-action=open-settings]');
    await a.click('[data-action=settings-section][data-value=sync]');
    await a.click('[data-action=relay-sync]');
    await a.waitFor("document.querySelector('.message')?.innerText.includes('nicht erreichbar')", 'Meldung ohne Server');
    assert.equal(await pending(a), 1);
    relay = startRelay();
    for (let i = 0; i < 80; i++) { try { await fetch(`http://127.0.0.1:${relayPort}/`); break; } catch { await sleep(100); } }
    await a.click('[data-action=relay-sync]');
    await a.waitFor("document.querySelector('.message')?.innerText.includes('1 gesendet')", 'nachgeholt');
    await b.goto(app);
    for (let i = 0; i < 60 && await animals(b) !== 42; i++) await sleep(200);
    assert.equal(await animals(b), 42);
    assert.equal(await count(a), await count(b));

    // Neue Adresse im selben Bereich: Die App findet den Server wieder. Ein fremder Server davor bekommt keinen Zugang
    relay.kill();
    /** @type {string[]} */
    const seen = [];
    impostor = createHttpServer((req, res) => {
      let body = '';
      req.on('data', (d) => { body += d; });
      req.on('end', () => { seen.push(body); res.writeHead(200, { 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify({ service: 'openmixedration-relay', api: 2, proof: 'f'.repeat(64), logId: 'x', lastSeq: 0, packets: [] })); });
    });
    await new Promise((r) => impostor.listen(relayPort, '127.0.0.3', () => r(undefined)));
    relay = startRelay('127.0.0.9');
    for (let i = 0; i < 80; i++) { try { await fetch(`http://127.0.0.9:${relayPort}/`); break; } catch { await sleep(100); } }
    await a.click('[data-action=relay-sync]');
    await a.waitFor("document.querySelector('[data-action=relay-search]:not([disabled])')", 'Knopf Server suchen');
    await setAnimals(a, 43);
    await a.click('[data-action=relay-search]');
    // Bekannte Adressen dürfen je 5 s brauchen, danach kommt das übrige Netz (findRelay)
    await a.waitFor("document.querySelector('.message')?.innerText.includes('1 gesendet')", 'Server an neuer Adresse gefunden', 20000);
    assert.equal(await a.evaluate("import('/src/app/relay-actions.js').then(({ relay }) => relay.config.url)"), `http://127.0.0.9:${relayPort}/`);
    const deviceKey = await a.evaluate("import('/src/app/relay-actions.js').then(({ relay }) => relay.config.deviceKey)");
    assert.ok(seen.some((x) => x.includes('hello')) && seen.every((x) => !x.includes(deviceKey) && !x.includes('deviceKey')));
    // Zweites Gerät von selbst: nach zwei Fehlversuchen
    for (let i = 0; i < 3 && await animals(b) !== 43; i++) await b.evaluate("import('/src/app/relay-actions.js').then((m) => m.runRelay(false))");
    for (let i = 0; i < 60 && await animals(b) !== 43; i++) await sleep(200);
    assert.equal(await animals(b), 43);

    // Auf dem Server steht nichts Lesbares; in den Ereignissen keine Zugangsdaten
    const stored = readdirSync(dir).filter((f) => f.startsWith('relay.sqlite')).map((f) => readFileSync(join(dir, f)).toString('latin1')).join('');
    assert.ok(stored.length > 1000);
    const secrets = await a.evaluate("import('/src/app/relay-actions.js').then(({ relay }) => JSON.stringify([relay.config.secret, relay.config.deviceKey]))").then(JSON.parse);
    for (const s of ['Testbetrieb', 'animalCount', code, code.replace(/-/g, ''), ...secrets]) assert.ok(!stored.includes(s), `auf dem Server lesbar: ${s}`);
    const events = await a.evaluate("import('/src/app/runtime.js').then(({ state }) => JSON.stringify(state.events))");
    for (const s of secrets) assert.ok(!events.includes(s));

    // Gerät verloren: Am ersten Gerät entsteht ein neuer Code, das zweite verliert den Zugang und kommt mit dem neuen Code wieder dazu
    await b.click('[data-action=open-settings]');
    await b.click('[data-action=settings-section][data-value=sync]');
    await setAnimals(b, 44);
    for (let i = 0; i < 60 && await pending(b); i++) await sleep(200);
    await a.click('.card details summary', 'Gerät verloren');
    assert.ok(await a.evaluate("document.querySelector('.card details[open]').innerText.includes('Entferne das verlorene Gerät auch dort')"), 'Hinweis auf den Ordnerabgleich');
    await a.click('[data-action=relay-renew]');
    await a.click('[data-dialog=ok]');
    await a.waitFor(`document.querySelector('.farm-code') && document.body.innerText.includes('der alte gilt nicht mehr') && document.querySelector('.message')?.innerText.includes('gesendet')`, 'neuer Betriebscode', 20_000);
    assert.equal(await animals(a), 44, 'vor dem Wechsel alles geholt');
    const newCode = await a.evaluate("[...document.querySelectorAll('.farm-code span')].map((e) => e.innerText).join('-')");
    assert.notEqual(newCode, code);
    for (let i = 0; i < 60 && await pending(a); i++) await sleep(200);
    assert.equal(await pending(a), 0);
    await setAnimals(b, 45);
    await b.evaluate("import('/src/app/relay-actions.js').then((m) => m.runRelay(true))");
    await b.waitFor("document.querySelector('.card .relay-notice')?.innerText.includes('neuen Betriebscode')", 'Hinweis am zweiten Gerät');
    assert.equal(await b.evaluate("document.querySelectorAll('[data-action=relay-sync]').length"), 0);
    await b.click('.card [data-action=relay-setup][data-mode=join]');
    await type(b, 'code', code);
    await b.click('[data-action=relay-connect]');
    await b.click('[data-dialog=ok]');
    await b.waitFor("document.querySelector('.message')?.innerText.includes('gilt nicht mehr')", 'alter Code abgelehnt');
    await type(b, 'code', newCode);
    await b.click('[data-action=relay-connect]');
    await b.click('[data-dialog=ok]');
    await b.waitFor("document.querySelector('.message')?.innerText.includes('1 gesendet')", 'mit neuem Code verbunden');
    await a.evaluate("document.dispatchEvent(new Event('visibilitychange'))");
    for (let i = 0; i < 60 && await animals(a) !== 45; i++) await sleep(200);
    assert.equal(await animals(a), 45);
    assert.equal(await count(a), await count(b));

    // Antwort des Servers verloren: Der neue Code ist trotzdem nicht weg
    await a.evaluate(`(() => { const real = window.fetch; window.fetch = async (url, o) => { const r = await real(url, o); if (String(o?.body).includes('"renew"')) { window.fetch = async (u, x) => { if (String(x?.body).includes('"join"')) { window.fetch = real; } throw new TypeError('weg'); }; throw new TypeError('weg'); } return r; }; })()`);
    const secretOf = (/** @type {any} */ p) => p.evaluate("import('/src/app/relay-actions.js').then(({ relay }) => relay.config?.secret ?? '')");
    const secretBefore = await secretOf(a);
    await a.click('[data-action=back]');
    await a.click('.card details summary', 'Gerät verloren');
    await a.click('[data-action=relay-renew]');
    await a.click('[data-dialog=ok]');
    await a.waitFor("document.querySelector('.message')?.innerText.includes('Kein neuer Betriebscode')", 'Antwort verloren', 20_000);
    await a.goto(app);
    for (let i = 0; i < 60 && ['', secretBefore].includes(await secretOf(a)); i++) await sleep(200);
    assert.ok(!['', secretBefore].includes(await secretOf(a)), 'neuer Code übernommen');
    for (let i = 0; i < 60 && await pending(a); i++) await sleep(200);
    assert.equal(await pending(a), 0);
    // Das zweite Gerät hat es vielleicht schon von selbst gemerkt
    await b.evaluate("import('/src/app/relay-actions.js').then((m) => m.runRelay(true))");
    await b.click('.card [data-action=relay-setup][data-mode=join]');
    await type(b, 'code', await a.evaluate("import('/src/app/relay-actions.js').then((m) => m.farmCode())"));
    await b.click('[data-action=relay-connect]');
    await b.click('[data-dialog=ok]');
    await b.waitFor("document.querySelector('.message')?.innerText.includes('Abgleich fertig')", 'noch einmal verbunden');

    // Daten auf dem Server löschen: Abgleich endet, die Daten bleiben auf beiden Geräten
    await a.click('[data-action=open-settings]');
    await a.click('[data-action=settings-section][data-value=sync]');
    await a.click('.card details summary', 'Gerät verloren');
    await a.click('[data-action=relay-delete]');
    await a.click('[data-dialog=ok]');
    await a.waitFor("document.querySelector('.message')?.innerText.includes('Auf dem Server gelöscht')", 'gelöscht');
    assert.equal(await animals(a), 45);
    await b.evaluate("import('/src/app/relay-actions.js').then((m) => m.runRelay(true))");
    await b.waitFor("document.querySelector('.card .relay-notice')?.innerText.includes('kennt deinen Betrieb nicht mehr')", 'zweites Gerät merkt es');
    assert.equal(await animals(b), 45);

    // Beenden: Daten bleiben, nichts wird mehr übertragen
    await b.click('[data-action=relay-disconnect]');
    await b.click('[data-dialog=ok]');
    await b.waitFor("document.querySelector('.message')?.innerText.includes('beendet')", 'beendet');
    assert.equal(await b.evaluate("document.querySelectorAll('[data-action=relay-setup]').length"), 2);
    assert.equal(await animals(b), 45);
    assert.ok(await text(b));
    assert.deepEqual([...(a.errors ?? []), ...(b.errors ?? [])].filter((/** @type {any} */ e) => !/ERR_CONNECTION|Failed to load/.test(String(e))), []);
  } finally {
    server.kill();
    relay.kill();
    impostor?.close();
    for (const x of browsers) await x.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Klicktest: erstes Gerät über den Link der Startseite, zweites per QR-Code; Kamera geht danach aus, Codes stehen nicht im Verlauf', { skip, timeout: 120_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'omr-relay-qr-'));
  const [port, relayPort] = [await freePort(), await freePort()];
  const app = `http://localhost:${port}/`;
  writeFileSync(join(dir, 'config.php'), `<?php return ['dsn' => 'sqlite:${join(dir, 'relay.sqlite')}', 'inviteCode' => '${INVITE}', 'origins' => ['http://localhost:${port}'], 'appUrl' => '${app}'];`);
  const server = spawn(process.execPath, [new URL('../tools/serve.js', import.meta.url).pathname, String(port)], { stdio: 'ignore' });
  const relay = spawn('php', ['-S', `0.0.0.0:${relayPort}`, fileURLToPath(new URL('../server/relay.php', import.meta.url))], { stdio: 'ignore', env: { ...process.env, OMR_RELAY_CONFIG: join(dir, 'config.php'), OMR_RELAY_LAN_IP: '192.168.77.5' } });
  const browsers = [await launchChrome(/** @type {string} */ (chrome)), await launchChrome(/** @type {string} */ (chrome))];
  try {
    for (const u of [app, `http://127.0.0.1:${relayPort}/`]) for (let i = 0; i < 80; i++) { try { await fetch(u); break; } catch { await sleep(100); } }
    const [a, b] = [await openPage(browsers[0]), await openPage(browsers[1])];
    await a.evaluate(`location.href = 'http://localhost:${relayPort}/start'`);
    await sleep(500);
    await a.waitFor("document.querySelector('#qr svg.qr')", 'QR-Code auf der Startseite');
    const link = await a.evaluate("document.querySelector('a.button').href");
    // Der Testrechner erreicht sich selbst sicher nur über 127.0.0.1
    await a.goto(link.replace(/url=[^&]+/, `url=${encodeURIComponent(`http://127.0.0.1:${relayPort}/`)}`));
    await a.waitFor("document.querySelector('[data-action=relay-connect]')", 'Formular aus dem Link');
    assert.equal(await a.evaluate('location.hash'), '');
    assert.equal(await a.evaluate("document.querySelector('[data-bind=invite]').value"), INVITE);
    await a.click('[data-action=relay-connect]');
    await a.waitFor("document.querySelector('.farm-code') && document.querySelector('.message')?.innerText.includes('Abgleich fertig')", 'eingerichtet');
    assert.equal(await a.evaluate("document.querySelectorAll('.join-qr').length"), 0);
    // Adresse im Netz statt 127.0.0.1 im QR-Code
    await a.click('[data-action=relay-qr]');
    await a.waitFor("document.querySelector('.join-qr svg.qr')", 'QR-Code zum Verbinden');
    const text = await a.evaluate("Promise.all([import('/src/app/relay-actions.js'), import('/src/core/index.js')]).then(([m, c]) => c.relayJoinText(c.sharedRelayUrl(m.relay.config.url, m.relay.config.hints), m.farmCode()))");
    assert.match(text, /^OMR1\|http:\/\/(?!127)[\d.]+:\d+\/\|[0-9A-Z]{28}$/);
    assert.ok(await a.evaluate(`import('/src/core/index.js').then((c) => document.querySelector('.join-qr').innerHTML === (() => { const d = document.createElement('div'); d.innerHTML = c.qrSvg(${JSON.stringify(text)}, 'QR-Code zum Verbinden'); return d.innerHTML; })())`));

    // Zweites Gerät: Kamera und Erkennung nachgestellt, erst ein fremder, dann der richtige Code
    await b.goto(app);
    await b.waitFor("document.querySelector('[data-action=open-settings]')", 'App geladen');
    const read = text.replace(/http:[^|]+/, `http://127.0.0.1:${relayPort}/`);
    await b.evaluate(`(async () => {
      let n = 0;
      window.BarcodeDetector = class { static async getSupportedFormats() { return ['qr_code']; } async detect() { return [{ rawValue: n++ < 3 ? 'https://fremd.example/' : ${JSON.stringify(read)} }]; } };
      const canvas = document.createElement('canvas'); canvas.getContext('2d').fillRect(0, 0, 9, 9);
      window.testStream = canvas.captureStream(5);
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => window.testStream } });
      await (await import('/src/app/qr-scan.js')).detectQrSupport();
      return true; })()`);
    await b.click('[data-action=open-settings]');
    await b.click('[data-action=settings-section][data-value=sync]');
    await b.click('[data-action=relay-scan]');
    await b.waitFor("document.querySelector('[data-scan-hint]')?.innerText.includes('kein QR-Code für den Abgleich')", 'fremder Code');
    await b.waitFor("document.querySelector('[data-bind=code]')?.value.length === 34", 'Formular aus dem QR-Code');
    assert.equal(await b.evaluate("window.testStream.getTracks().every((t) => t.readyState === 'ended') && !document.querySelector('video')"), true);
    await b.click('[data-action=relay-connect]');
    await b.waitFor("document.querySelector('.message')?.innerText.includes('Abgleich fertig')", 'per QR-Code verbunden');
    assert.ok(!(await b.evaluate('location.href')).includes('#'));
  } finally {
    server.kill();
    relay.kill();
    for (const x of browsers) await x.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
