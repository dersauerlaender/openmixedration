// Chrome über das DevTools-Protokoll steuern, ohne Abhängigkeiten: Node ≥ 22 bringt WebSocket und fetch mit.
// Für den Klicktest (tests/ui.test.js). Chrome wird gesucht: CHROME_PATH, sonst übliche Namen im Suchpfad.

import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Pfad zu Chrome oder Chromium, sonst null */
export function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    try {
      const path = execFileSync('which', [name], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      if (path) return path;
    } catch { /* nicht vorhanden */ }
  }
  const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  return existsSync(mac) ? mac : null;
}

/**
 * Startet Chrome ohne Fenster mit leerem Profil und verbindet sich mit dem ersten Tab.
 * @param {string} chromePath
 */
export async function launchChrome(chromePath) {
  const dir = mkdtempSync(join(tmpdir(), 'omr-chrome-'));
  const proc = spawn(chromePath, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-component-update', '--disable-sync', `--user-data-dir=${dir}`, '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' });
  // Chrome schreibt den Port in diese Datei; unter Last kann das dauern, und die Datei kann kurz halb geschrieben sein
  const portFile = join(dir, 'DevToolsActivePort');
  const readPort = () => { try { const [p, path] = readFileSync(portFile, 'utf8').split('\n'); return p && path ? p : ''; } catch { return ''; } };
  let port = '';
  for (let i = 0; i < 300 && !(port = readPort()); i++) await sleep(100);
  if (!port) { proc.kill(); throw new Error('Chrome ist nicht gestartet (kein DevTools-Port nach 30 s)'); }
  // Auf den ersten Tab warten; jeder Versuch ohne Tab wartet (früher lief die Schleife ohne Pause durch und gab zu früh auf)
  /** @type {any} */
  let target;
  for (let i = 0; i < 150 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((/** @type {any} */ t) => t.type === 'page'); } catch { /* noch nicht bereit */ }
    if (!target) await sleep(100);
  }
  // Notfalls selbst einen Tab öffnen
  if (!target) { try { target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(); } catch { /* unten Fehler */ } }
  if (!target?.webSocketDebuggerUrl) { proc.kill(); throw new Error('Chrome hat keinen Tab geöffnet (nach 15 s)'); }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let seq = 0;
  /** @type {Map<number, {resolve:(v:any)=>void, reject:(e:Error)=>void}>} */
  const pending = new Map();
  /** @type {((msg:any)=>void)[]} */
  const listeners = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(String(m.data));
    const p = msg.id ? pending.get(msg.id) : undefined;
    if (p) {
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message)); else p.resolve(msg.result);
    } else if (msg.method) listeners.forEach((l) => l(msg));
  };
  /** @param {string} method @param {object} [params] @returns {Promise<any>} */
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const close = async () => {
    try { ws.close(); } catch { /* schon zu */ }
    proc.kill();
    await sleep(300);
    try { rmSync(dir, { recursive: true, force: true }); } catch { /* Chrome räumt noch */ }
  };
  return { send, on: (/** @type {(msg:any)=>void} */ fn) => listeners.push(fn), close };
}

/** Die App ist gestartet und hat gezeichnet (`render` setzt `data-view`). „Lädt …“ aus index.html zählt nicht: Sonst zeichnet der Start später noch einmal, mitten in einen Tipp */
const DRAWN = "document.readyState === 'complete' && document.body.dataset.view !== undefined";

/**
 * Bequeme Seitenbefehle für Tests: warten, klicken, lesen. Gewartet wird immer auf einen Zustand, nie blind.
 * @param {Awaited<ReturnType<typeof launchChrome>>} cdp
 */
export async function openPage(cdp, { notice = false } = {}) {
  /** @type {string[]} */
  const errors = [];
  cdp.on((msg) => {
    if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push(msg.params.args.map((/** @type {any} */ a) => a.value ?? a.description).join(' '));
  });
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  await cdp.send('DOM.enable');
  // Nutzungshinweis gilt als bestätigt, außer ein Test will ihn sehen
  if (!notice) await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.setItem('omr-useNotice', JSON.stringify({ version: 1, at: '2026-12-27T10:00:00.000Z' })); } catch {}" });
  // Handy im Hochformat, Zeitzone des Betriebs
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await cdp.send('Emulation.setTimezoneOverride', { timezoneId: 'Europe/Berlin' });
  // Downloads (Sicherung) nicht auf die Platte schreiben
  await cdp.send('Page.setDownloadBehavior', { behavior: 'deny' }).catch(() => {});

  /** @param {string} expression */
  const evaluate = async (expression) => {
    const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  /** Wartet, bis der Ausdruck wahr ist @param {string} expression @param {string} what */
  const waitFor = async (expression, what, ms = 5000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) {
      if (await evaluate(`!!(${expression})`)) return;
    }
    const body = await evaluate('document.body.innerText.slice(0, 1500)');
    throw new Error(`Zeitüberschreitung: ${what}\n--- Seite ---\n${body}`);
  };
  /** CSS-Selektor, optional mit sichtbarem Text @param {string} selector @param {string} [text] */
  const find = (selector, text) => `[...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => ${text === undefined ? 'true' : `e.innerText.includes(${JSON.stringify(text)})`})`;

  return {
    errors,
    evaluate,
    waitFor,
    /** @param {string} url */
    async goto(url) {
      await cdp.send('Page.navigate', { url });
      await waitFor(DRAWN, `Laden von ${url}`, 10000);
    },
    async reload() {
      await cdp.send('Page.reload', { ignoreCache: true });
      await sleep(200);
      await waitFor(DRAWN, 'Neuladen', 10000);
    },
    /** @param {string} selector @param {string} [text] */
    async click(selector, text) {
      await waitFor(find(selector, text), `${selector}${text ? ` „${text}“` : ''} zum Antippen`);
      await evaluate(`${find(selector, text)}.click()`);
      await sleep(30);
    },
    /** @param {string} selector @param {string} [text] */
    has: (selector, text) => evaluate(`!!${find(selector, text)}`),
    /** @param {string} selector */
    async text(selector) {
      await waitFor(find(selector), selector);
      return evaluate(`${find(selector)}.innerText`);
    },
    /** Datei in ein verstecktes Dateifeld legen (löst „change“ aus) @param {string} selector @param {string} path */
    async setFile(selector, path) {
      const { root } = await cdp.send('DOM.getDocument');
      const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
      await cdp.send('DOM.setFileInputFiles', { nodeId, files: [path] });
    },
  };
}
