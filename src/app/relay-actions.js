// Automatischer Abgleich über einen Vermittlungsserver: einrichten, verbinden, beenden, laufen lassen. Den Ablauf eines Abgleichs
// und die Verschlüsselung macht der Kern. Betriebscode und Zugang liegen nur in der Datenbank dieses Geräts (kv), nie in
// Ereignissen, Sicherung, Nutzungsprotokoll oder Fehlermeldungen.

import { activeEntities, deriveFarmKeys, emptyRelayState, formatFarmCode, fromBase64, masterDataConflicts, parseFarmCode, parseRelayText, pendingEvents, qrSvg, relayAddress, relayJoinText, relayNotice, relaySearchDue, relaySearchList, runRelaySync, sharedRelayUrl, toBase64 } from '../core/index.js';
import { findRelay, localNetworkPermission, relayCall } from './relay-client.js';
import { canScanQr, detectQrSupport, scanQr } from './qr-scan.js';
import { confirmDialog } from './dialog.js';
import { uuidv7 } from './ids.js';
import { DATA_MODE, localKey } from './settings.js';
import { goBack, now, openView, reloadEvents, render, state, update } from './runtime.js';
import * as store from './store.js';

const CONFIG_KEY = localKey('relay');
const STATE_KEY = localKey('relayState');
const STATUS_KEY = localKey('relayStatus');
/** Neuer Betriebscode, solange der Server ihn noch nicht bestätigt hat */
const RENEW_KEY = localKey('relayRenew');

/**
 * @typedef {{url: string, secret: string, deviceKey: string, connectedAt: string, hints?: any}} RelayConfig secret = Betriebscode (Base64), hints = Name und Adressen des Servers im eigenen Netz
 * @typedef {{lastOkAt?: string, error?: string, errorKind?: string, newerFormat?: boolean, clockDriftMs?: number|null, unreadable?: number, conflicts?: number, failures?: number, lastSearchAt?: string}} RelayStatus
 */
export const relay = { config: /** @type {RelayConfig|null} */ (null), state: emptyRelayState(), status: /** @type {RelayStatus} */ ({}), running: false, searching: false, permission: /** @type {'granted'|'prompt'|'denied'} */ ('granted') };

let timer = /** @type {any} */ (null);
let again = false;
/** Nach dem laufenden Abgleich noch einmal mit Meldung, weil der Nutzer getippt hat */
let againManual = false;

const randomBytes = (/** @type {number} */ n) => crypto.getRandomValues(new Uint8Array(n));
const toHex = (/** @type {Uint8Array} */ bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const access = (/** @type {RelayConfig} */ config, /** @type {string} */ farmId) => ({ farmId, deviceId: state.deviceId, deviceKey: config.deviceKey });

export function scheduleRelaySync(delay = 3000) {
  if (!relay.config) return;
  clearTimeout(timer);
  timer = setTimeout(() => runRelay(false), delay);
}

/** Neu zeichnen, ohne beim Tippen zu stören: Steht der Cursor in einem Feld, erst nach dem Verlassen */
let renderLater = false;
function renderQuietly() {
  const typing = () => !!document.activeElement?.matches('input:not([type=checkbox]):not([type=radio]), select, textarea');
  if (!typing()) return render();
  if (renderLater) return;
  renderLater = true;
  const later = () => setTimeout(() => {
    if (typing()) return;
    document.removeEventListener('focusout', later);
    renderLater = false;
    render();
  }, 300);
  document.addEventListener('focusout', later);
}

/** Einmal abgleichen @param {boolean} manual nach einem Tipp des Nutzers: Meldung zeigen, Browser darf nach der Erlaubnis fragen */
export async function runRelay(manual) {
  const config = relay.config;
  if (!config) return;
  if (relay.running || relay.searching) { again = true; againManual ||= manual; return; }
  relay.running = true;
  if (manual) render();
  let changed = false;
  try {
    relay.permission = await localNetworkPermission(config.url);
    if (!manual && relay.permission !== 'granted') return;
    const keys = await deriveFarmKeys(fromBase64(config.secret));
    // Inzwischen beendet oder neu verbunden: nichts mehr speichern
    const current = () => { if (relay.config !== config) throw new Error('beendet'); };
    const call = async (/** @type {any} */ body) => { current(); const r = await relayCall(config.url, { ...access(config, keys.farmId), ...body }); current(); return r; };
    // Ein zweites Fenster der App könnte inzwischen weiter sein
    relay.state = (await store.get(STATE_KEY)) ?? emptyRelayState();
    const run = () => runRelaySync({ keys, relay: relay.state, events: state.events, ports: {
      fetchPage: async (after) => {
        const page = await call({ action: 'fetch', after });
        if (page.hints && JSON.stringify(page.hints) !== JSON.stringify(config.hints)) { config.hints = page.hints; await store.set(CONFIG_KEY, config); }
        return page;
      },
      sendPacket: (packet) => call({ action: 'send', packet }),
      saveEvents: async (events) => { current(); await store.addEvents(events); changed = true; },
      saveState: async (next) => { current(); await store.set(STATE_KEY, next); relay.state = next; },
      newId: uuidv7, newIv: () => randomBytes(12), now } });
    const conflictsBefore = masterDataConflicts(state.events).length;
    let result;
    try {
      result = await run();
    } catch (err) {
      // Gerät dort unbekannt (z. B. Datenbank des Servers älter): mit dem Betriebscode neu anmelden
      if (/** @type {any} */ (err).kind !== 'notConnected') throw err;
      // Neuer Betriebscode war schon angenommen, nur die Antwort kam nicht an
      if (await adoptRenewed()) {
        again = true;
        changed = true;
        state.message = 'Der neue Betriebscode gilt jetzt. Er steht unter Einstellungen → Automatischer Abgleich → Betriebscode.';
        return;
      }
      await call({ action: 'join', joinKey: keys.joinKey });
      if (changed) await reloadEvents();
      result = await run();
    }
    if (relay.permission !== 'granted') relay.permission = 'granted';
    relay.status = { lastOkAt: now(), newerFormat: result.newerFormat, clockDriftMs: result.clockDriftMs, unreadable: (relay.status.unreadable ?? 0) + result.unreadable, conflicts: (relay.status.conflicts ?? 0) + result.conflicts };
    if (changed) await reloadEvents();
    if (manual) {
      const newConflicts = masterDataConflicts(state.events).length - conflictsBefore;
      state.message = `Abgleich fertig: ${result.added.length} empfangen, ${result.sent} gesendet.${newConflicts > 0 ? ` ${newConflicts} ${newConflicts === 1 ? 'Konflikt' : 'Konflikte'} bei Stammdaten, bitte prüfen.` : ''}`;
    }
  } catch (err) {
    if (relay.config === config) {
      const e = /** @type {any} */ (err);
      relay.status = { ...relay.status, error: e instanceof Error ? e.message : String(e), errorKind: e.kind, failures: e.kind === 'unreachable' ? (relay.status.failures ?? 0) + 1 : 0 };
      if (changed) await reloadEvents().catch(() => {});
      if (manual) state.message = `Abgleich nicht möglich: ${relay.status.error}`;
    }
  } finally {
    relay.running = false;
    if (relay.config === config) store.set(STATUS_KEY, relay.status).catch(() => {});
    // Nur zeichnen, wenn es etwas zu sehen gibt: sonst ginge jede Minute ein Tipp ins Leere
    if (manual) render(); else if (changed || state.view?.kind === 'settings') renderQuietly();
    if (again) {
      const tapped = againManual;
      again = againManual = false;
      if (tapped) setTimeout(() => runRelay(true)); else scheduleRelaySync(1000);
    }
  }
  if (!manual && relay.config === config && relaySearchDue({ now: now(), failures: relay.status.failures ?? 0, lastSearchAt: relay.status.lastSearchAt, loading: !!state.active,
    cellular: /** @type {any} */ (navigator).connection?.type === 'cellular' || !navigator.onLine })) await searchRelay(false);
}

/** Kann die App den Server suchen? Nur im eigenen Netz, bei https mit Domain ändert sich die Adresse nicht */
const searchable = (/** @type {RelayConfig|null} */ c) => !!c && relaySearchList(c.url, c.hints).direct.length > 0;

/** Server nach einem Adresswechsel im eigenen Netz suchen und mit der neuen Adresse weitermachen @param {boolean} manual */
export async function searchRelay(manual) {
  const config = relay.config;
  if (!config || relay.running || relay.searching || !searchable(config)) return;
  relay.searching = true;
  relay.status = { ...relay.status, lastSearchAt: now() };
  store.set(STATUS_KEY, relay.status).catch(() => {});
  if (manual) render(); else if (state.view?.kind === 'settings') renderQuietly();
  let found;
  try {
    const { farmId } = await deriveFarmKeys(fromBase64(config.secret));
    found = await findRelay(relaySearchList(config.url, config.hints), access(config, farmId));
    if (relay.config !== config) return;
    if (found.url && found.url !== config.url) {
      relay.config = { ...config, url: found.url };
      await store.set(CONFIG_KEY, relay.config);
    }
  } finally {
    relay.searching = false;
  }
  if (found.url) return runRelay(manual);
  if (manual) update(() => { state.message = found.outdated ? 'Ein Server wurde gefunden, aber seine Fassung ist zu alt für die Suche. Bitte den Server neu herunterladen.' : 'Kein Server gefunden. Ist der PC an, läuft dort das Server-Fenster und ist dieses Gerät im selben WLAN?'; });
  else if (state.view?.kind === 'settings') renderQuietly();
}

/**
 * Formular öffnen: neuen Betrieb anlegen oder mit einem vorhandenen verbinden.
 * @param {'create'|'join'} mode @param {{url?: string, invite?: string, code?: string}} [given] Angaben aus QR-Code oder Link; der Nutzer bestätigt sie
 */
export function openRelaySetup(mode, given) {
  // Kennt der Server den Betrieb nicht mehr, mit demselben Betriebscode neu anlegen: Die anderen Geräte bleiben verbunden
  const c = relay.config;
  update(() => openView(/** @type {any} */ ({ kind: 'relay', mode, given: !!given, draft: { url: c?.url ?? '', invite: '', code: '', ...given }, secret: c?.secret ?? toBase64(randomBytes(16)), deviceKey: c?.deviceKey ?? toHex(randomBytes(32)), problems: [], busy: false })));
}

/** QR-Code vom Server oder von einem verbundenen Gerät scannen und das Formular damit füllen */
export async function scanRelayCode() {
  try {
    const found = await scanQr({ title: 'QR-Code für den Abgleich scannen', read: parseRelayText, wrong: 'Das ist kein QR-Code für den Abgleich.' });
    if (found) { const { mode, ...given } = found; openRelaySetup(mode, given); }
  } catch (err) {
    update(() => { state.message = err instanceof Error ? err.message : String(err); });
  }
}

/** App über den Link des Servers geöffnet: Angaben übernehmen und sofort aus der Adresse entfernen */
function openFromLink() {
  if (!location.hash.startsWith('#relay=')) return;
  const found = parseRelayText(location.hash);
  history.replaceState(history.state, '', location.pathname + location.search);
  const refuse = (/** @type {string} */ text) => update(() => { state.message = text; });
  if (DATA_MODE === 'demo') return refuse('Der Abgleich geht nicht im Demo-Modus. Bitte in den Einstellungen auf „Echte Daten“ umschalten und den Link noch einmal öffnen.');
  if (!found) return refuse('Der Link zum Einrichten ist unvollständig.');
  if (relay.config && relay.status.errorKind !== 'unknownFarm') return refuse('Dieses Gerät ist schon mit einem Server verbunden.');
  if (state.active) return refuse('Bitte zuerst die laufende Fütterung abschließen und dann den Link noch einmal öffnen.');
  const { mode, ...given } = found;
  openRelaySetup(mode, given);
}

/** Verbinden mit den Angaben im Formular. Wiederholen nach verlorener Antwort legt nichts doppelt an */
export async function connectRelay() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'relay' || v.busy || DATA_MODE === 'demo') return;
  const fail = (/** @type {string} */ text) => update(() => { v.busy = false; v.problems = [text]; window.scrollTo(0, 0); });
  const address = relayAddress(v.draft.url);
  if ('error' in address) return fail(address.error);
  let secret = v.secret;
  if (v.mode === 'join') {
    const code = parseFarmCode(v.draft.code);
    if ('error' in code) return fail(code.error);
    secret = toBase64(code.secret);
    if (state.events.length) {
      const groups = activeEntities(state.master.feedGroup).map((g) => g.name);
      const ok = await confirmDialog(`Auf diesem Gerät sind schon ${state.events.length} Einträge${groups.length ? ` (Gruppen: ${groups.join(', ')})` : ''}. Sie werden mit den Daten des anderen Geräts zusammengeführt, das lässt sich nicht rückgängig machen. Gehören beide zum selben Betrieb?`, { ok: 'Ja, zusammenführen' });
      if (!ok) return;
    }
  } else if (!String(v.draft.invite ?? '').trim()) return fail('Bitte den Einladungscode eingeben. Er steht im Fenster des Servers.');
  update(() => { v.busy = true; v.problems = []; });
  try {
    const keys = await deriveFarmKeys(fromBase64(secret));
    const config = { url: address.url, secret, deviceKey: v.deviceKey, connectedAt: now() };
    const body = { ...access(config, keys.farmId), joinKey: keys.joinKey };
    await relayCall(address.url, v.mode === 'join' ? { action: 'join', ...body } : { action: 'create', invite: String(v.draft.invite).trim(), ...body });
    await store.set(STATE_KEY, emptyRelayState());
    await store.set(STATUS_KEY, {});
    await store.set(CONFIG_KEY, config);
    await store.set(RENEW_KEY, undefined);
    Object.assign(relay, { config, state: emptyRelayState(), status: {} });
    // Betrieb neu angelegt: erst den Code zeigen, damit er aufgeschrieben wird
    if (v.mode === 'create') update(() => { state.view = /** @type {any} */ ({ kind: 'relay-code', fresh: true }); });
    else goBack();
    await runRelay(true);
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err));
  }
}

/** Betriebscode dieses Geräts zum Anzeigen */
export const farmCode = () => (relay.config ? formatFarmCode(fromBase64(relay.config.secret)) : '');

const QR_VISIBLE_MS = 60_000;

/** QR-Code zum Verbinden zeigen, nach einer Minute von selbst wieder ausblenden */
export function showJoinQr() {
  const v = /** @type {any} */ (state.view);
  const c = relay.config;
  if (v?.kind !== 'relay-code' || !c) return;
  const url = sharedRelayUrl(c.url, c.hints);
  if (!url) return update(() => { state.message = 'Die Adresse dieses PCs im WLAN ist noch nicht bekannt. Bitte einmal abgleichen und noch einmal versuchen.'; });
  update(() => { v.qr = qrSvg(relayJoinText(url, farmCode()), 'QR-Code zum Verbinden'); });
  setTimeout(() => { if (v.qr) { v.qr = undefined; if (state.view === v) render(); } }, QR_VISIBLE_MS);
}

export async function copyFarmCode() {
  try {
    await navigator.clipboard.writeText(farmCode());
    update(() => { state.message = 'Betriebscode kopiert. Nur an Geräte deines Betriebs weitergeben.'; });
  } catch {
    update(() => { state.message = 'Kopieren ging nicht. Bitte den Code abschreiben.'; });
  }
}

/** Verbindung auf diesem Gerät vergessen */
async function forget() {
  Object.assign(relay, { config: null, status: {}, state: emptyRelayState() });
  clearTimeout(timer);
  for (const key of [CONFIG_KEY, STATE_KEY, STATUS_KEY, RENEW_KEY]) await store.set(key, undefined);
}

/** Mit dem neuen Betriebscode weitermachen, wenn der Server ihn kennt. Alles, was dort noch fehlt, geht beim nächsten Abgleich hinaus @returns {Promise<boolean>} */
async function adoptRenewed() {
  const next = await store.get(RENEW_KEY);
  const config = relay.config;
  if (!next || !config) return false;
  const keys = await deriveFarmKeys(fromBase64(next.secret));
  const fresh = { ...config, secret: next.secret, deviceKey: next.deviceKey, connectedAt: now() };
  try { await relayCall(config.url, { action: 'join', ...access(fresh, keys.farmId), joinKey: keys.joinKey }); } catch { return false; }
  await store.set(STATE_KEY, emptyRelayState());
  await store.set(STATUS_KEY, {});
  await store.set(CONFIG_KEY, fresh);
  await store.set(RENEW_KEY, undefined);
  Object.assign(relay, { config: fresh, state: emptyRelayState(), status: {} });
  return true;
}

/** Gerade laufenden Abgleich abwarten und dann einmal abgleichen; wirft, wenn es nicht klappt @param {string} nextSecret schon übernommen = fertig */
async function syncNow(nextSecret) {
  while (relay.running || relay.searching) await new Promise((r) => setTimeout(r, 200));
  await runRelay(true);
  if (relay.config?.secret === nextSecret) return;
  if (!relay.status.lastOkAt || relay.status.error) throw new Error(relay.status.error ?? 'Der Abgleich hat nicht geklappt.');
  if (relay.status.newerFormat) throw new Error('Ein anderes Gerät hat eine neuere App-Version. Bitte zuerst diese App aktualisieren.');
}

/** Gerät verloren: neuer Betriebscode, alle anderen Geräte verlieren ihren Zugang. Vorher holt dieses Gerät alles vom Server */
export async function renewFarmCode() {
  if (!relay.config) return;
  if (!(await confirmDialog('Neuen Betriebscode erzeugen? Alle anderen Geräte verlieren den Zugang, auch das verlorene. Die übrigen verbindest du danach mit dem neuen Code neu. Was auf dem verlorenen Gerät schon gespeichert ist, bleibt dort lesbar. Nutzt du auch den Ordnerabgleich, entferne das Gerät dort ebenfalls, z. B. in Syncthing.', { ok: 'Neuer Code' }))) return;
  try {
    // Zuerst merken: Kommt die Antwort des Servers nicht an, geht der neue Code nicht verloren
    const next = (await store.get(RENEW_KEY)) ?? { secret: toBase64(randomBytes(16)), deviceKey: toHex(randomBytes(32)) };
    await store.set(RENEW_KEY, next);
    const nextKeys = await deriveFarmKeys(fromBase64(next.secret));
    for (let round = 0; relay.config && relay.config.secret !== next.secret; round++) {
      await syncNow(next.secret);
      const config = relay.config;
      if (config.secret === next.secret) break;
      const keys = await deriveFarmKeys(fromBase64(config.secret));
      try {
        await relayCall(config.url, { action: 'renew', ...access(config, keys.farmId), joinKey: keys.joinKey, after: relay.state.cursor, next: { farmId: nextKeys.farmId, joinKey: nextKeys.joinKey, deviceKey: next.deviceKey } });
      } catch (err) {
        const kind = /** @type {any} */ (err).kind;
        // Eigene Einträge gerade erst gesendet oder andere dazugekommen: noch einmal holen
        if (kind === 'notCurrent' && round < 3) continue;
        if (kind === 'badRequest') throw new Error('Der Server ist zu alt dafür. Bitte den Server neu herunterladen, die Daten bleiben.');
        throw err;
      }
      if (!(await adoptRenewed())) throw new Error('Der Server ist nicht erreichbar. Bitte noch einmal abgleichen.');
    }
    update(() => openView(/** @type {any} */ ({ kind: 'relay-code', fresh: true, renewed: true })));
    await runRelay(true);
  } catch (err) {
    update(() => { state.message = `Kein neuer Betriebscode: ${err instanceof Error ? err.message : String(err)}`; });
  }
}

/** Alles zu diesem Betrieb auf dem Server löschen. Die Daten auf den Geräten bleiben */
export async function deleteRelayData() {
  const config = relay.config;
  if (!config) return;
  if (!(await confirmDialog('Alle Daten deines Betriebs auf dem Server löschen? Der Abgleich endet damit auf allen Geräten. Die Daten auf den Geräten bleiben.', { ok: 'Löschen', danger: true }))) return;
  try {
    const keys = await deriveFarmKeys(fromBase64(config.secret));
    await relayCall(config.url, { action: 'delete', ...access(config, keys.farmId), joinKey: keys.joinKey });
    await forget();
    update(() => { state.message = 'Auf dem Server gelöscht, der Abgleich ist beendet.'; });
  } catch (err) {
    update(() => { state.message = `Nicht gelöscht: ${err instanceof Error ? err.message : String(err)}`; });
  }
}

export async function disconnectRelay() {
  const config = relay.config;
  if (!config) return;
  if (!(await confirmDialog('Automatischen Abgleich auf diesem Gerät beenden? Die Daten auf diesem Gerät und auf den anderen Geräten bleiben. Zum erneuten Verbinden brauchst du den Betriebscode.', { ok: 'Beenden' }))) return;
  await forget();
  update(() => { state.message = 'Automatischer Abgleich beendet.'; });
  // Zugang auf dem Server entfernen, wenn er gerade erreichbar ist
  deriveFarmKeys(fromBase64(config.secret)).then((keys) => relayCall(config.url, { action: 'leave', ...access(config, keys.farmId) })).catch(() => {});
}

export async function initRelaySync() {
  window.addEventListener('hashchange', openFromLink);
  if (DATA_MODE === 'demo') return openFromLink();
  detectQrSupport().then((ok) => { if (ok && state.view?.kind === 'settings') render(); });
  try {
    relay.config = (await store.get(CONFIG_KEY)) ?? null;
    relay.state = (await store.get(STATE_KEY)) ?? emptyRelayState();
    relay.status = (await store.get(STATUS_KEY)) ?? {};
  } catch { /* ohne gespeicherte Verbindung kein Abgleich */ }
  if (relay.config) {
    relay.permission = await localNetworkPermission(relay.config.url);
    render();
    scheduleRelaySync(500);
  }
  openFromLink();
  setInterval(() => { if (document.visibilityState === 'visible') scheduleRelaySync(0); }, 60_000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') scheduleRelaySync(500); });
  window.addEventListener('online', () => scheduleRelaySync(1000));
}

/** Stand für Einstellungen und Startseite */
export function relayInfo() {
  const c = relay.config;
  const pending = c ? pendingEvents(state.events, relay.state).length : 0;
  const unknownFarm = relay.status.errorKind === 'unknownFarm';
  const farmRenewed = relay.status.errorKind === 'farmRenewed';
  return { demo: DATA_MODE === 'demo', connected: !!c, host: c ? new URL(c.url).host : '', secure: !!c?.url.startsWith('https:'), running: relay.running, searching: relay.searching, searchable: searchable(c), canScan: canScanQr(), permission: relay.permission, pending, unknownFarm, ...relay.status,
    notice: c ? relayNotice({ ...relay.status, now: now(), connectedAt: c.connectedAt, pending, unknownFarm, farmRenewed, needsPermission: relay.permission === 'prompt' }) : null };
}
