// Abgleich über einen Vermittlungsserver: Betriebscode, Verschlüsselung und Ablauf mit zwei Geräten und einem Server im Speicher.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clockDrift, relayAddress, relayNotice, parseRelayText, relayJoinText, relaySearchDue, relaySearchList, relaySetupLink, sharedRelayUrl, deriveFarmKeys, emptyRelayState, formatFarmCode, fromBase64, makeEvent, openPacket, parseFarmCode, pendingEvents, runRelaySync, sealPacket, splitForPackets, toBase64 } from '../src/core/index.js';

const secret = Uint8Array.from({ length: 16 }, (_, i) => i * 17);
const NOW = '2026-12-24T12:00:00.000Z';
let counter = 0;
const id = (/** @type {string} */ p) => `${p}-${String(++counter).padStart(6, '0')}`;
const iv = () => crypto.getRandomValues(new Uint8Array(12));
const event = (/** @type {string} */ deviceId, payload = {}) => makeEvent({ id: id('e'), type: 'discard.recorded', deviceId, occurredAt: NOW, recordedAt: NOW, payload });

/** Server im Speicher: nummeriert Pakete, gleiche ID wird nicht doppelt angelegt */
function server({ pageSize = 100 } = {}) {
  const s = { logId: id('log'), packets: /** @type {any[]} */ ([]), seq: 0,
    reset() { s.logId = id('log'); s.packets = []; s.seq = 0; },
    fetchPage: async (/** @type {number} */ after) => {
      const rest = s.packets.filter((p) => p.seq > after);
      return { logId: s.logId, lastSeq: s.seq, serverTime: NOW, packets: structuredClone(rest.slice(0, pageSize)), more: rest.length > pageSize };
    },
    sendPacket: async (/** @type {any} */ p) => {
      if (!s.packets.some((x) => x.id === p.id)) s.packets.push({ ...p, seq: ++s.seq });
      return { logId: s.logId, seq: s.packets.find((x) => x.id === p.id).seq };
    } };
  return s;
}

/** Gerät mit eigenem Speicher; `fail` lässt einzelne Schritte scheitern @param {any} srv @param {any[]} [events] */
function device(srv, events = [], code = secret) {
  const d = { events: [...events], relay: emptyRelayState(), fail: /** @type {Record<string, boolean>} */ ({}),
    async sync(options = {}) {
      const step = (/** @type {string} */ name, /** @type {(x: any) => Promise<any>} */ fn) => async (/** @type {any} */ x) => {
        if (d.fail[name]) throw new Error(`${name} abgebrochen`);
        const r = await fn(x);
        if (d.fail[`${name}Answer`]) throw new Error('Antwort verloren');
        return r;
      };
      return runRelaySync({ keys: await deriveFarmKeys(code), relay: d.relay, events: d.events, ...options, ports: {
        fetchPage: step('fetch', srv.fetchPage), sendPacket: step('send', srv.sendPacket),
        saveEvents: step('saveEvents', async (e) => { d.events.push(...structuredClone(e)); }), saveState: step('saveState', async (r) => { d.relay = structuredClone(r); }),
        newId: () => id('p'), newIv: iv, now: () => NOW } });
    } };
  return d;
}
const ids = (/** @type {any} */ d) => d.events.map((/** @type {any} */ e) => e.id).sort();

test('Betriebscode: 28 Zeichen in Vierergruppen, lesbar auch klein, ohne Striche und mit O statt 0', () => {
  const code = formatFarmCode(secret);
  assert.match(code, /^([0-9A-HJKMNP-TV-Z]{4}-){6}[0-9A-HJKMNP-TV-Z]{4}$/);
  for (const t of [code, code.toLowerCase(), ` ${code.replace(/-/g, ' ')} `, code.replace(/0/g, 'O').replace(/1/g, 'l')]) assert.deepEqual(/** @type {any} */ (parseFarmCode(t)).secret, secret);
  for (const fill of [0, 255]) assert.deepEqual(/** @type {any} */ (parseFarmCode(formatFarmCode(new Uint8Array(16).fill(fill)))).secret, new Uint8Array(16).fill(fill));
});

test('Betriebscode: jeder einzelne Tippfehler und jede Vertauschung benachbarter Zeichen fällt auf', () => {
  const code = formatFarmCode(secret).replace(/-/g, '');
  for (let i = 0; i < code.length; i++) {
    for (const c of '0123456789ABCDEFGHJKMNPQRSTVWXYZ') if (c !== code[i]) assert.ok('error' in parseFarmCode(code.slice(0, i) + c + code.slice(i + 1)), `${i} ${c}`);
    if (i && code[i] !== code[i - 1]) assert.ok('error' in parseFarmCode(code.slice(0, i - 1) + code[i] + code[i - 1] + code.slice(i + 1)), `Tausch ${i}`);
  }
  assert.match(/** @type {any} */ (parseFarmCode('')).error, /eingeben/);
  assert.match(/** @type {any} */ (parseFarmCode(code.slice(1))).error, /28 Zeichen, eingegeben sind 27/);
  assert.match(/** @type {any} */ (parseFarmCode(`${code.slice(1)}?`)).error, /„\?“/);
});

test('Schlüssel: gleicher Code ergibt dieselben Schlüssel (fester Vergleichswert), anderer Code andere', async () => {
  const a = await deriveFarmKeys(secret);
  const b = await deriveFarmKeys(new Uint8Array(16));
  // Ändert sich dieser Wert, finden verbundene Geräte ihren Betrieb nicht mehr
  assert.equal(a.farmId, '9c75214500df89e25c0e9d16745250f4');
  assert.equal(a.joinKey, 'd4b66c05244aaca70050dadebeb3cab920d0e3009a132bef8305308c1c1340c0');
  assert.notEqual(a.farmId, b.farmId);
  assert.equal(a.dataKey.extractable, false);
});

test('Paket: lesbar nur mit dem richtigen Schlüssel, unverändert, unter seiner ID und in seinem Format', async () => {
  const keys = await deriveFarmKeys(secret);
  const packet = { id: 'p1', v: 1 };
  const data = await sealPacket(keys, packet, { events: [{ name: 'Grassilage ä€' }] }, iv());
  assert.deepEqual(await openPacket(keys, { ...packet, data }), { events: [{ name: 'Grassilage ä€' }] });
  assert.ok(!atob(data).includes('Grassilage'));
  const bent = fromBase64(data); bent[20] ^= 1;
  await assert.rejects(openPacket(keys, { ...packet, data: toBase64(bent) }));
  await assert.rejects(openPacket(keys, { ...packet, id: 'p2', data }));
  await assert.rejects(openPacket(keys, { ...packet, v: 0, data }));
  await assert.rejects(openPacket(await deriveFarmKeys(new Uint8Array(16)), { ...packet, data }));
});

test('Verteilen auf Pakete: Reihenfolge bleibt, Obergrenze gilt, ein einzelnes großes Ereignis geht allein', () => {
  const list = [event('a'), event('a'), event('a', { note: 'x'.repeat(900) }), event('a')];
  const size = JSON.stringify(list[0]).length + 1;
  assert.deepEqual(splitForPackets(list, 2 * size).map((c) => c.length), [2, 1, 1]);
  assert.deepEqual(splitForPackets(list, 2 * size).flat(), list);
  assert.deepEqual(splitForPackets([]), []);
});

test('Zwei Geräte haben nach dem Abgleich denselben Stand, ein weiterer Lauf überträgt nichts', async () => {
  const srv = server();
  const a = device(srv, [event('a'), event('a')]);
  const b = device(srv, [event('b')]);
  assert.equal((await a.sync()).sent, 2);
  const r = await b.sync();
  assert.deepEqual([r.added.length, r.sent, r.serverReset, r.unreadable], [2, 1, false, 0]);
  await a.sync();
  assert.deepEqual(ids(a), ids(b));
  assert.equal(a.events.length, 3);
  const count = srv.packets.length;
  for (const d of [a, b, a]) { const x = await d.sync(); assert.deepEqual([x.added.length, x.sent], [0, 0]); }
  assert.equal(srv.packets.length, count);
});

test('Viele Pakete über mehrere Seiten kommen vollständig an', async () => {
  const srv = server({ pageSize: 2 });
  const a = device(srv, Array.from({ length: 11 }, () => event('a')));
  await a.sync({ maxBytes: 300 });
  assert.ok(srv.packets.length > 4);
  const b = device(srv);
  assert.equal((await b.sync()).added.length, 11);
  assert.deepEqual(ids(b), ids(a));
});

test('Abbruch an jeder Stelle: danach fehlt nichts und nichts ist doppelt', async () => {
  for (const where of ['fetch', 'fetchAnswer', 'saveEvents', 'saveEventsAnswer', 'saveState', 'saveStateAnswer', 'send', 'sendAnswer']) {
    const srv = server();
    const other = device(srv, [event('b'), event('b')]);
    await other.sync();
    const a = device(srv, [event('a')]);
    a.fail[where] = true;
    await assert.rejects(a.sync(), undefined, where);
    a.fail = {};
    await a.sync();
    await other.sync();
    assert.equal(a.events.length, 3, where);
    assert.deepEqual(ids(a), ids(other), where);
    assert.deepEqual(pendingEvents(a.events, a.relay), [], where);
  }
});

test('Antwort auf das Senden verloren: das Ereignis wird nicht noch einmal geschickt', async () => {
  const srv = server();
  const a = device(srv, [event('a')]);
  a.fail.sendAnswer = true;
  await assert.rejects(a.sync());
  a.fail = {};
  assert.equal((await a.sync()).sent, 0);
  assert.equal(srv.packets.length, 1);
});

test('Server neu angelegt oder auf älteren Stand zurückgesetzt: die Geräte füllen ihn wieder auf', async () => {
  const srv = server();
  const a = device(srv, [event('a')]);
  const b = device(srv, [event('b')]);
  await a.sync(); await b.sync(); await a.sync();
  srv.reset();
  const r = await a.sync();
  assert.deepEqual([r.serverReset, r.sent, r.added.length], [true, 2, 0]);
  // gleiche Kennung, aber das letzte Paket fehlt
  b.events.push(event('b'));
  await b.sync(); await a.sync();
  srv.packets.pop(); srv.seq -= 1;
  assert.equal((await a.sync()).serverReset, true);
  const c = device(srv);
  await c.sync();
  assert.deepEqual(ids(c), ids(a));
  assert.equal(c.events.length, 3);
});

test('Zurückgesetzt, bevor das Gerät sein eigenes Paket wieder geholt hat: es wird noch einmal geschickt', async () => {
  for (const restore of [(/** @type {any} */ s) => s.reset(), (/** @type {any} */ s) => { s.packets.pop(); s.seq -= 1; }]) {
    const srv = server();
    const a = device(srv, [event('a')]);
    await a.sync(); // gesendet, aber noch nicht wieder geholt
    restore(srv);
    const r = await a.sync();
    assert.deepEqual([r.serverReset, r.sent], [true, 1]);
    assert.equal(srv.packets.length, 1);
  }
});

test('Bestand wechselt zwischen Holen und Senden: noch im selben Lauf ist alles auf dem neuen Server', async () => {
  const srv = server();
  const a = device(srv, [event('a')]);
  await a.sync();
  a.events.push(event('a'));
  const send = srv.sendPacket;
  let once = true;
  srv.sendPacket = async (p) => { if (once) srv.reset(); once = false; return send(p); };
  const r = await a.sync();
  assert.equal(r.serverReset, true);
  const c = device(srv);
  await c.sync();
  assert.deepEqual(ids(c), ids(a));
});

test('Neueres Format: davor anhalten, Eigenes trotzdem senden, nach dem App-Update kommt das Paket an', async () => {
  const srv = server();
  const b = device(srv, [event('b')]);
  await b.sync();
  srv.packets[0].v = 2;
  const a = device(srv, [event('a')]);
  const r = await a.sync();
  assert.deepEqual([r.newerFormat, r.added.length, r.sent, a.relay.cursor], [true, 0, 1, 0]);
  srv.packets[0].v = 1; // steht hier für die neuere App, die das Format kennt
  const after = await a.sync();
  assert.deepEqual([after.newerFormat, after.added.length, a.relay.cursor], [false, 1, 2]);
});

test('Beschädigtes oder mit anderem Code verschlüsseltes Paket wird übergangen und gezählt, der Rest kommt an', async () => {
  const srv = server();
  await device(srv, [event('x')], new Uint8Array(16)).sync();
  await device(srv, [event('b')]).sync();
  srv.packets.push({ seq: ++srv.seq, id: 'kaputt', v: 1, data: 'kein base64!' });
  const a = device(srv);
  const r = await a.sync();
  assert.deepEqual([r.unreadable, r.added.length, a.relay.cursor], [2, 1, 3]);
});

test('Gleiche ID mit anderem Inhalt: das eigene Ereignis bleibt, gezählt als Abweichung', async () => {
  const srv = server();
  const e = event('b', { fmKg: 5 });
  await device(srv, [{ ...e, payload: { fmKg: 9 } }]).sync();
  const a = device(srv, [e]);
  assert.equal((await a.sync()).conflicts, 1);
  assert.deepEqual(a.events, [e]);
});

test('Server antwortet unbrauchbar: Fehler statt stillem Weitermachen', async () => {
  const srv = server();
  const a = device(srv, [event('a')]);
  srv.fetchPage = async () => /** @type {any} */ ({ error: 'x' });
  await assert.rejects(a.sync(), /nicht wie erwartet/);
  srv.fetchPage = async () => ({ logId: 'l', lastSeq: 1, serverTime: NOW, more: true, packets: [{ seq: 0, id: 'p', v: 1, data: '' }] });
  await assert.rejects(a.sync(), /Reihenfolge/);
  assert.equal(srv.packets.length, 0);
  const s2 = server();
  const b = device(s2, [event('b')]);
  s2.sendPacket = async () => /** @type {any} */ ({});
  await assert.rejects(b.sync(), /nicht wie erwartet/);
  assert.equal(pendingEvents(b.events, b.relay).length, 1);
});

test('Uhr: Abweichung zur Serverzeit, gemessen an der Mitte der Anfrage', () => {
  assert.equal(clockDrift('2026-12-24T12:00:00.000Z', '2026-12-24T12:04:59.000Z', '2026-12-24T12:05:01.000Z'), 300_000);
  assert.equal(clockDrift('2026-12-24T12:00:00.000Z', '2026-12-24T11:59:59.000Z', '2026-12-24T12:00:01.000Z'), 0);
  assert.equal(clockDrift(undefined, NOW, NOW), null);
});

test('Serveradresse: im eigenen Netz ohne https, sonst nur mit https', () => {
  const ok = { '192.168.1.20:8787': 'http://192.168.1.20:8787/', ' http://10.0.0.5:8787/ ': 'http://10.0.0.5:8787/', 'stall-pc.local:8787': 'http://stall-pc.local:8787/', 'localhost:8787': 'http://localhost:8787/', '172.20.1.1': 'http://172.20.1.1/',
    'beispiel.de/abgleich/relay.php': 'https://beispiel.de/abgleich/relay.php', 'https://beispiel.de/relay.php': 'https://beispiel.de/relay.php', 'https://192.168.1.20/': 'https://192.168.1.20/' };
  for (const [text, url] of Object.entries(ok)) assert.deepEqual(relayAddress(text), { url, secure: url.startsWith('https') }, text);
  for (const text of ['http://beispiel.de', 'http://172.32.0.1', 'http://192.168.1.1.fremd.de', 'http://10.fremd.de']) assert.match(/** @type {any} */ (relayAddress(text)).error, /nur eine Adresse mit https/, text);
  for (const text of ['', 'server', 'ftp://beispiel.de', 'https://ich:geheim@beispiel.de', 'https://beispiel.de/?a=1', 'bei spiel.de', 'javascript:alert(1)']) assert.ok('error' in relayAddress(text), text);
});

test('Hinweis zum Abgleich: das Wichtigste zuerst, Erinnerung erst nach 24 Stunden mit offenen Einträgen', () => {
  const s = { now: NOW, connectedAt: '2026-12-01T00:00:00.000Z', lastOkAt: '2026-12-23T12:00:00.000Z', pending: 1 };
  assert.equal(relayNotice(s), 'stale');
  assert.equal(relayNotice({ ...s, pending: 0 }), null);
  assert.equal(relayNotice({ ...s, lastOkAt: '2026-12-23T12:00:01.000Z' }), null);
  assert.equal(relayNotice({ ...s, lastOkAt: undefined }), 'stale');
  assert.equal(relayNotice({ ...s, clockDriftMs: -120_000 }), 'clock');
  assert.equal(relayNotice({ ...s, pending: 0, clockDriftMs: 119_999 }), null);
  assert.equal(relayNotice({ ...s, clockDriftMs: 1e6, newerFormat: true }), 'newerFormat');
  assert.equal(relayNotice({ ...s, newerFormat: true, unknownFarm: true }), 'unknownFarm');
  assert.equal(relayNotice({ ...s, farmRenewed: true, newerFormat: true }), 'farmRenewed');
  assert.equal(relayNotice({ ...s, unknownFarm: true, needsPermission: true }), 'permission');
});

test('Server suchen: Name und bekannte Adressen zuerst, dann der Adressbereich, nächste zuerst', () => {
  const { direct, range } = relaySearchList('http://192.168.1.20:8787/', { name: 'STALL-PC', ips: ['192.168.1.33', '10.0.0.4', '8.8.8.8', '192.168.1.999', 5] });
  assert.deepEqual(direct, ['http://192.168.1.20:8787/', 'http://stall-pc.local:8787/', 'http://192.168.1.33:8787/', 'http://10.0.0.4:8787/']);
  assert.deepEqual(range.slice(0, 3), ['http://192.168.1.19:8787/', 'http://192.168.1.21:8787/', 'http://192.168.1.18:8787/']);
  assert.equal(range.length, 2 * 254 - 3);
  assert.equal(new Set(range).size, range.length);
  // Über den Namen verbunden: Bereich aus den Angaben des Servers
  assert.equal(relaySearchList('http://stall-pc.local:8787/', { ips: ['192.168.1.33'] }).range.length, 253);
  assert.deepEqual(relaySearchList('http://stall-pc.local:8787/').range, []);
  for (const hints of [{ name: 'x.fremd.de/', ips: 'x' }, { name: 5 }, null]) assert.deepEqual(relaySearchList('http://192.168.1.20:8787/', /** @type {any} */ (hints)).direct, ['http://192.168.1.20:8787/']);
  assert.deepEqual(relaySearchList('https://beispiel.de/relay.php', { ips: ['192.168.1.33'] }), { direct: [], range: [] });
});

test('Von selbst suchen: erst nach zwei Fehlversuchen, höchstens stündlich, nicht beim Beladen, nicht über Mobilfunk', () => {
  const s = { now: NOW, failures: 2, loading: false, cellular: false };
  assert.equal(relaySearchDue(s), true);
  assert.equal(relaySearchDue({ ...s, failures: 1 }), false);
  assert.equal(relaySearchDue({ ...s, loading: true }), false);
  assert.equal(relaySearchDue({ ...s, cellular: true }), false);
  assert.equal(relaySearchDue({ ...s, lastSearchAt: '2026-12-24T11:00:01.000Z' }), false);
  assert.equal(relaySearchDue({ ...s, lastSearchAt: '2026-12-24T11:00:00.000Z' }), true);
});

test('QR-Codes: Einrichten und Verbinden lesen, Fremdes und Unvollständiges ablehnen', () => {
  const code = formatFarmCode(secret);
  const link = relaySetupLink('https://app.example/omr/', 'http://192.168.1.20:8787/', 'a4cf5-dfc42-8d71a-6fa70');
  assert.deepEqual(parseRelayText(link), { mode: 'create', url: 'http://192.168.1.20:8787/', invite: 'a4cf5-dfc42-8d71a-6fa70' });
  assert.deepEqual(parseRelayText(relayJoinText('https://beispiel.de/relay.php', code)), { mode: 'join', url: 'https://beispiel.de/relay.php', code });
  assert.ok(!relayJoinText('https://beispiel.de/relay.php', code).startsWith('http'));
  for (const text of ['', 'https://fremd.example/', link.replace('setup', 'x'), link.replace('192.168.1.20%3A8787', 'fremd.example'), link.replace(/invite=.*/, 'invite=<b>'), `OMR1|http://192.168.1.20|${code.slice(1)}`, `OMR1|http://fremd.example|${code}`, `OMR2|https://beispiel.de|${code}`]) assert.equal(parseRelayText(text), null, text);
});

test('Adresse für andere Geräte: localhost wird durch die Adresse im Netz ersetzt', () => {
  assert.equal(sharedRelayUrl('http://localhost:8787/', { name: 'STALL-PC', ips: ['192.168.1.20'] }), 'http://192.168.1.20:8787/');
  assert.equal(sharedRelayUrl('http://127.0.0.1:8787/', { name: 'STALL-PC' }), 'http://stall-pc.local:8787/');
  assert.equal(sharedRelayUrl('http://127.0.0.1:8787/'), null);
  assert.equal(sharedRelayUrl('http://192.168.1.33:8787/', { ips: ['192.168.1.20'] }), 'http://192.168.1.33:8787/');
});
