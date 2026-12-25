// Vermittlungsserver (server/relay.php) über echtes HTTP: Schnittstelle, Zugang, Grenzen und zwei Geräte mit dem Ablauf des Kerns.
// Ohne PHP übersprungen. Andere Datenbank: OMR_TEST_DSN, OMR_TEST_DB_USER, OMR_TEST_DB_PASSWORD (leere Testdatenbank).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { request } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deriveFarmKeys, emptyRelayState, helloProof, makeEvent, parseRelayText, runRelaySync } from '../src/core/index.js';

const php = spawnSync('php', ['-m'], { encoding: 'utf8' });
const skip = php.status !== 0 ? 'PHP nicht gefunden' : !/pdo_sqlite/i.test(php.stdout) ? 'PHP ohne pdo_sqlite' : false;
const ORIGIN = 'https://app.example';
const INVITE = 'einladung-0123456789';
const NOW = '2026-12-24T12:00:00.000Z';
const hex = (/** @type {number} */ bytes) => Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString('hex');

/** @type {string} */ let dir;
/** @type {string} */ let url;
/** @type {any} */ let proc;
let log = '';
const quote = (/** @type {any} */ x) => (Array.isArray(x) ? `[${x.map(quote).join(',')}]` : typeof x === 'number' ? String(x) : `'${String(x).replace(/[\\']/g, '\\$&')}'`);
const configure = (extra = {}) => writeFileSync(join(dir, 'config.php'), `<?php return [${Object.entries({
  dsn: process.env.OMR_TEST_DSN ?? `sqlite:${join(dir, 'relay.sqlite')}`, user: process.env.OMR_TEST_DB_USER ?? '', password: process.env.OMR_TEST_DB_PASSWORD ?? '',
  inviteCode: INVITE, origins: [ORIGIN], maxDevices: 3, ...extra }).map(([k, v]) => `${quote(k)} => ${quote(v)}`).join(', ')}];`);

before(async () => {
  if (skip) return;
  dir = mkdtempSync(join(tmpdir(), 'omr-relay-'));
  configure();
  const port = await new Promise((resolve) => { const s = createServer(); s.listen(0, () => { const { port: p } = /** @type {any} */ (s.address()); s.close(() => resolve(p)); }); });
  url = `http://127.0.0.1:${port}/`;
  // opcache aus: Der Test ändert config.php im Lauf
  proc = spawn('php', ['-d', 'opcache.enable=0', '-S', `127.0.0.1:${port}`, fileURLToPath(new URL('../server/relay.php', import.meta.url))], { env: { ...process.env, OMR_RELAY_CONFIG: join(dir, 'config.php'), PHP_CLI_SERVER_WORKERS: '4', OMR_RELAY_LAN_IP: '192.168.77.5' }, detached: true });
  proc.stderr.on('data', (/** @type {any} */ d) => { log += d; });
  for (let i = 0; i < 100; i++) { try { await fetch(url); return; } catch { await new Promise((r) => setTimeout(r, 50)); } }
  throw new Error(`Server startet nicht: ${log}`);
});
after(() => {
  if (skip) return;
  try { process.kill(-proc.pid); } catch { /* schon beendet */ }
  rmSync(dir, { recursive: true, force: true });
});

const post = async (/** @type {any} */ body, headers = {}) => {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  return { status: res.status, headers: res.headers, body: await res.json() };
};
/** Zugangsdaten eines neuen Betriebs mit erstem Gerät */
async function farm() {
  const secret = crypto.getRandomValues(new Uint8Array(16));
  const keys = await deriveFarmKeys(secret);
  const access = { farmId: keys.farmId, deviceId: `d-${hex(4)}`, deviceKey: hex(32) };
  const r = await post({ action: 'create', invite: INVITE, joinKey: keys.joinKey, ...access });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return { keys, access, logId: r.body.logId };
}
const packet = (data = 'QUJD', id = `p-${hex(8)}`) => ({ id, v: 1, data });
const send = (/** @type {any} */ access, p = packet()) => post({ action: 'send', ...access, packet: p });

test('Ohne Einladungscode kein neuer Betrieb; noch einmal anlegen verbindet nur', { skip }, async () => {
  const { keys, access, logId } = await farm();
  for (const invite of [undefined, '', 'falsch-0123456789', [INVITE]]) assert.equal((await post({ action: 'create', invite, joinKey: hex(32), farmId: hex(16), deviceId: 'd', deviceKey: hex(32) })).body.error, 'badInvite');
  assert.equal((await post({ action: 'create', invite: INVITE, joinKey: keys.joinKey, ...access })).body.logId, logId);
  // fremder Schlüssel übernimmt keinen vorhandenen Betrieb
  assert.equal((await post({ action: 'create', invite: INVITE, joinKey: hex(32), ...access })).body.error, 'unknownFarm');
});

test('Beitreten nur mit richtigem Schlüssel; jedes Gerät hat seinen eigenen Zugang; Obergrenze je Betrieb', { skip }, async () => {
  const { keys, access } = await farm();
  const second = { farmId: keys.farmId, deviceId: 'zweites', deviceKey: hex(32) };
  assert.deepEqual([(await send(second)).status, (await send(second)).body.error], [403, 'notConnected']);
  assert.deepEqual(await post({ action: 'join', joinKey: hex(32), ...second }).then((r) => [r.status, r.body.error]), [404, 'unknownFarm']);
  assert.deepEqual(await post({ action: 'join', joinKey: hex(32), ...second, farmId: hex(16) }).then((r) => [r.status, r.body.error]), [404, 'unknownFarm']);
  assert.equal((await post({ action: 'join', joinKey: keys.joinKey, ...second })).status, 200);
  assert.equal((await send(second)).status, 200);
  assert.equal((await send({ ...second, deviceKey: access.deviceKey })).status, 403);
  // dasselbe Gerät noch einmal zählt nicht doppelt
  assert.equal((await post({ action: 'join', joinKey: keys.joinKey, ...second })).status, 200);
  assert.equal((await post({ action: 'join', joinKey: keys.joinKey, ...second, deviceId: 'drittes' })).status, 200);
  assert.equal((await post({ action: 'join', joinKey: keys.joinKey, ...second, deviceId: 'viertes' })).body.error, 'tooManyDevices');
  assert.equal((await post({ action: 'leave', ...second })).status, 200);
  assert.equal((await send(second)).status, 403);
  assert.equal((await send(access)).status, 200);
});

test('Pakete: fortlaufend je Betrieb, dieselbe ID nur einmal, Abholen ab einer Nummer', { skip }, async () => {
  const a = await farm();
  const b = await farm();
  const p = packet();
  assert.equal((await send(a.access, p)).body.seq, 1);
  assert.equal((await send(b.access, p)).body.seq, 1);
  assert.equal((await send(a.access, { ...p, data: 'WFla' })).body.seq, 1);
  assert.equal((await send(a.access)).body.seq, 2);
  const all = (await post({ action: 'fetch', ...a.access, after: 0 })).body;
  assert.deepEqual(all.packets.map((/** @type {any} */ x) => x.seq), [1, 2]);
  assert.deepEqual(all.packets[0], { seq: 1, ...p });
  assert.deepEqual([all.lastSeq, all.more, all.logId], [2, false, a.logId]);
  assert.ok(Math.abs(Date.parse(all.serverTime) - Date.now()) < 5000);
  const rest = (await post({ action: 'fetch', ...a.access, after: 2 })).body;
  assert.deepEqual([rest.packets, rest.lastSeq], [[], 2]);
});

test('Gleichzeitiges Senden: jede Nummer genau einmal, keine Lücke', { skip }, async () => {
  const { access } = await farm();
  const same = packet();
  const answers = await Promise.all(Array.from({ length: 24 }, (_, i) => send(access, i % 6 === 0 ? same : packet())));
  assert.deepEqual([...new Set(answers.map((r) => r.status))], [200], JSON.stringify(answers.find((r) => r.status !== 200)?.body) + log.slice(-500));
  const { packets, lastSeq } = (await post({ action: 'fetch', ...access, after: 0 })).body;
  assert.deepEqual(packets.map((/** @type {any} */ x) => x.seq), Array.from({ length: 21 }, (_, i) => i + 1));
  assert.equal(lastSeq, 21);
});

test('Große Bestände kommen seitenweise', { skip }, async () => {
  const { access } = await farm();
  for (let i = 0; i < 5; i++) assert.equal((await send(access, packet('A'.repeat(400_000)))).status, 200);
  const sizes = [];
  for (let after = 0, more = true; more;) {
    const page = (await post({ action: 'fetch', ...access, after })).body;
    sizes.push(page.packets.length);
    after = page.packets.at(-1).seq;
    more = page.more;
  }
  assert.deepEqual(sizes, [2, 2, 1]);
});

test('Ungültiges wird abgewiesen, ohne etwas zu speichern', { skip }, async () => {
  const { access } = await farm();
  for (const p of [{ ...packet(), id: "x' OR 1=1" }, { ...packet(), id: 5 }, { ...packet(), v: '1' }, { ...packet(), v: 0 }, packet(''), packet('kein base64!'), null, 'x']) assert.equal((await send(access, /** @type {any} */ (p))).status, 400, JSON.stringify(p));
  assert.equal((await send(access, packet('A'.repeat(1_000_001)))).status, 413);
  for (const body of ['', '{', '[]', '"x"', { action: 'x' }, { action: ['send'] }, { action: 'fetch', ...access, after: -1 }, { action: 'fetch', ...access, after: '0' }, { action: 'fetch', ...access, farmId: 'x' }]) assert.equal((await post(body)).status, 400, JSON.stringify(body));
  assert.equal((await post({ action: 'fetch', ...access, after: 0 })).body.lastSeq, 0);
});

test('Grenzen je Betrieb: Pakete am Tag und Speicherplatz', { skip }, async () => {
  const { access } = await farm();
  try {
    configure({ maxPacketsPerDay: 1 });
    const p = packet();
    assert.equal((await send(access, p)).status, 200);
    assert.deepEqual([(await send(access)).status, (await send(access, p)).body.seq], [429, 1]);
    configure({ maxFarmBytes: 6 });
    assert.equal((await send(access)).status, 507);
    // Abgewiesenes hinterlässt keine Lücke
    configure();
    assert.equal((await send(access)).body.seq, 2);
  } finally { configure(); }
});

test('Zugriff aus dem Browser nur für die eingetragene Adresse der App', { skip }, async () => {
  assert.equal((await post({ action: 'x' }, { Origin: ORIGIN })).headers.get('access-control-allow-origin'), ORIGIN);
  assert.equal((await post({ action: 'x' }, { Origin: 'https://fremd.example' })).headers.get('access-control-allow-origin'), null);
  assert.equal((await fetch(url, { method: 'OPTIONS', headers: { Origin: ORIGIN } })).status, 204);
  assert.deepEqual(await (await fetch(url)).json(), { service: 'openmixedration-relay', api: 3 });
});

test('Datenbankfehler: allgemeine Meldung ohne Einzelheiten', { skip }, async () => {
  try {
    configure({ dsn: 'sqlite:/gibt/es/nicht/geheim.sqlite' });
    const r = await post({ action: 'fetch' });
    assert.deepEqual([r.status, r.body], [500, { error: 'server', message: 'Der Server hat gerade ein Problem.' }]);
  } finally { configure(); }
});

/** Gerät, das mit dem Ablauf des Kerns über HTTP abgleicht @param {any} keys @param {any} access @param {any[]} events */
function device(keys, access, events) {
  const call = async (/** @type {any} */ body) => { const r = await post({ ...access, ...body }); if (r.status !== 200) throw new Error(r.body.error); return r.body; };
  const d = { events, relay: emptyRelayState(), sync: () => runRelaySync({ keys, relay: d.relay, events: d.events, maxBytes: 600, ports: {
    fetchPage: (after) => call({ action: 'fetch', after }), sendPacket: (p) => call({ action: 'send', packet: p }),
    saveEvents: async (e) => { d.events = [...d.events, ...e]; }, saveState: async (s) => { d.relay = s; },
    newId: () => crypto.randomUUID(), newIv: () => crypto.getRandomValues(new Uint8Array(12)), now: () => new Date().toISOString() } }) };
  return d;
}
const events = (/** @type {string} */ deviceId, /** @type {number} */ n) => Array.from({ length: n }, (_, i) => makeEvent({ id: `${deviceId}-${i}`, type: 'discard.recorded', deviceId, occurredAt: NOW, recordedAt: NOW, payload: { note: 'Grassilage ä' } }));

test('Zwei Geräte über den Server: gleicher Stand, nach Wiederherstellung (neue Generation) wird aufgefüllt, Löschen entfernt alles', { skip }, async () => {
  const { keys, access } = await farm();
  const other = { farmId: keys.farmId, deviceId: 'b', deviceKey: hex(32) };
  await post({ action: 'join', joinKey: keys.joinKey, ...other });
  const a = device(keys, access, events('a', 9));
  const b = device(keys, other, events('b', 4));
  await a.sync(); await b.sync(); await a.sync();
  const ids = (/** @type {any} */ d) => d.events.map((/** @type {any} */ e) => e.id).sort();
  assert.equal(a.events.length, 13);
  assert.deepEqual(ids(a), ids(b));
  try {
    configure({ generation: '2' });
    const r = await a.sync();
    assert.deepEqual([r.serverReset, r.sent, r.added.length], [true, 0, 0]);
  } finally { configure(); }
  assert.equal((await post({ action: 'delete', joinKey: hex(32), ...access })).status, 404);
  assert.equal((await post({ action: 'delete', joinKey: keys.joinKey, ...access })).status, 200);
  await assert.rejects(b.sync(), /notConnected/);
  assert.equal((await post({ action: 'join', joinKey: keys.joinKey, ...other })).body.error, 'unknownFarm');
});

test('Gerät verloren: neuer Betriebscode, alte Zugänge und Pakete sind weg, das andere Gerät kommt nur mit dem neuen Code wieder hinein', { skip }, async () => {
  const { keys, access } = await farm();
  const lost = { farmId: keys.farmId, deviceId: 'verloren', deviceKey: hex(32) };
  await post({ action: 'join', joinKey: keys.joinKey, ...lost });
  const a = device(keys, access, events('a', 5));
  const l = device(keys, lost, events('l', 3));
  await a.sync();
  await l.sync();
  const newKeys = await deriveFarmKeys(crypto.getRandomValues(new Uint8Array(16)));
  const next = { farmId: newKeys.farmId, joinKey: newKeys.joinKey, deviceKey: hex(32) };
  const renew = (/** @type {any} */ extra = {}) => post({ action: 'renew', joinKey: keys.joinKey, after: a.relay.cursor, next, ...access, ...extra });
  // Nicht alles geholt, falscher Schlüssel, unvollständig: nichts ändert sich
  assert.deepEqual(await renew().then((r) => [r.status, r.body.error]), [409, 'notCurrent']);
  await a.sync();
  assert.equal(a.events.length, 8);
  assert.equal((await renew({ joinKey: hex(32) })).status, 404);
  assert.equal((await renew({ deviceKey: hex(32) })).status, 403);
  assert.equal((await renew({ next: { ...next, joinKey: 'x' } })).status, 400);
  assert.equal((await renew({ next: { ...next, farmId: keys.farmId } })).status, 409);
  assert.equal((await send(access)).status, 200);
  await a.sync();
  assert.equal((await renew()).status, 200);

  // Verlorenes Gerät: weder Zugang noch neu anmelden noch den alten Betrieb neu anlegen
  assert.equal((await post({ action: 'fetch', ...lost, after: 0 })).body.error, 'notConnected');
  assert.deepEqual(await post({ action: 'join', joinKey: keys.joinKey, ...lost }).then((r) => [r.status, r.body.error]), [410, 'farmRenewed']);
  assert.equal((await post({ action: 'create', invite: INVITE, joinKey: keys.joinKey, ...lost })).body.error, 'farmRenewed');
  assert.equal((await post({ action: 'join', joinKey: hex(32), ...lost })).body.error, 'unknownFarm');

  const newAccess = { farmId: next.farmId, deviceId: access.deviceId, deviceKey: next.deviceKey };
  const a2 = device(newKeys, newAccess, a.events);
  assert.equal((await a2.sync()).sent, a.events.length);
  const other = { farmId: next.farmId, deviceId: 'zweites', deviceKey: hex(32) };
  assert.equal((await post({ action: 'join', joinKey: newKeys.joinKey, ...other })).status, 200);
  const b = device(newKeys, other, events('b', 2));
  await b.sync();
  assert.equal(b.events.length, a.events.length + 2);
});

test('Ausweis des Servers: passt nur zum Zugang dieses Geräts und zu dieser Zufallszahl', { skip }, async () => {
  const { access } = await farm();
  const hello = { farmId: access.farmId, deviceId: access.deviceId, nonce: hex(32) };
  const { proof } = (await post({ action: 'hello', ...hello })).body;
  assert.equal(proof, await helloProof(access.deviceKey, hello));
  assert.notEqual(proof, await helloProof(hex(32), hello));
  assert.notEqual(proof, await helloProof(access.deviceKey, { ...hello, nonce: hex(32) }));
  assert.equal((await post({ action: 'hello', ...hello, deviceId: 'fremd' })).status, 403);
  assert.equal((await post({ action: 'hello', ...hello, nonce: 'x' })).status, 400);
  const { hints } = (await post({ action: 'fetch', ...access, after: 0 })).body;
  assert.equal(typeof hints.name, 'string');
  assert.ok(Array.isArray(hints.ips));
});

/** GET mit frei wählbarem Rechnernamen @param {string} host */
const start = (/** @type {string} */ host, headers = {}) => new Promise((resolve, reject) => {
  const u = new URL(url);
  request({ host: u.hostname, port: u.port, path: '/start', headers: { Host: host, ...headers } }, (res) => { let body = ''; res.on('data', (d) => { body += d; }); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body })); }).on('error', reject).end();
});

test('Startseite: nur am PC selbst, Link passt zur App, fremder Rechnername bekommt nichts', { skip }, async () => {
  const port = new URL(url).port;
  const r = /** @type {any} */ (await start(`localhost:${port}`, { Origin: ORIGIN }));
  assert.equal(r.status, 200);
  assert.equal(r.headers['access-control-allow-origin'], undefined);
  assert.match(r.headers['content-security-policy'], /default-src 'none'.*frame-ancestors 'none'/);
  const link = /href="([^"]+)"/.exec(r.body)?.[1].replace(/&amp;/g, '&') ?? '';
  const given = parseRelayText(link);
  assert.deepEqual([given?.mode, given?.invite], ['create', INVITE]);
  assert.match(given?.url ?? '', new RegExp(`^http://(10|172|192)\\.[\\d.]+:${port}/$`));
  assert.ok(r.body.includes('function qrSvg'));
  for (const host of ['fremd.example', `192.168.77.5:${port}`, `fremd.example:${port}`]) {
    const x = /** @type {any} */ (await start(host));
    assert.equal(x.status, 404, host);
    assert.ok(!x.body.includes(INVITE));
  }
});
