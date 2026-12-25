// Nutzungsprotokoll für die Weiterentwicklung der Oberfläche: welche Knöpfe in welcher Ansicht wann getippt werden,
// wie weit gescrollt wird, wie lange eine Ansicht offen ist. Nur nach Einschalten in den Einstellungen, nur lokal auf
// diesem Gerät (eigene IndexedDB „omr-…-usage“), nie gesendet, nicht Teil der Sicherung. Keine eingegebenen Werte:
// von Feldern nur der Name, von Knöpfen nur die Aktion und Navigationsangaben (Ansicht, Reiter, Modus), keine IDs.

export const USAGE_FORMAT = 'openmixedration-usage';
export const USAGE_FORMAT_VERSION = 1;
/** Höchstzahl Einträge; ältere fallen weg */
export const USAGE_MAX_ENTRIES = 50_000;

/** Navigationsangaben, die mitgeschrieben werden dürfen (keine IDs, keine Mengen) */
const SAFE_DATA = ['mode', 'tab', 'view', 'kind', 'step'];

/**
 * Schlüssel der gezeigten Ansicht. Nur der Reiter „Verlauf“ hat eigene Bereiche (Fütterungen, Auswertung, Analyse, Protokoll).
 * @param {{view?:{kind:string, step?:string}|null, active?:any, tab:string, historyMode?:string}} s
 */
export const viewKeyOf = (s) => (s.view ? `${s.view.kind}${s.view.step ? `:${s.view.step}` : ''}` : null) ?? (s.active ? 'loading' : s.tab === 'history' ? `tab:history:${s.historyMode ?? ''}` : `tab:${s.tab}`);

/**
 * Eintrag für einen Tipp. Nur die Aktion und sichere Navigationsangaben, kein Text des Knopfs (könnte Namen enthalten).
 * @param {{action?:string, data?:Record<string,string|undefined>, tag:string, x:number, y:number, vw:number, vh:number, scrolled:boolean, fixed:boolean}} t
 * @param {{view:string, session:string, at:number}} ctx
 */
export function tapEntry(t, ctx) {
  /** @type {Record<string,string>} */
  const nav = {};
  for (const k of SAFE_DATA) {
    const v = t.data?.[k];
    if (typeof v === 'string' && v && v.length <= 40 && !/\d{3,}/.test(v)) nav[k] = v;
  }
  return {
    s: ctx.session, at: ctx.at, view: ctx.view, kind: 'tap',
    action: t.action ?? t.tag,
    ...(Object.keys(nav).length ? { nav } : {}),
    x: Math.round((t.x / Math.max(1, t.vw)) * 100), y: Math.round((t.y / Math.max(1, t.vh)) * 100),
    ...(t.scrolled ? { scrolled: true } : {}), ...(t.fixed ? { fixed: true } : {}),
  };
}

/**
 * Eintrag für eine geänderte Eingabe: nur der Name des Felds, nie der Wert.
 * @param {string} field @param {{view:string, session:string, at:number}} ctx
 */
export function inputEntry(field, ctx) {
  return { s: ctx.session, at: ctx.at, view: ctx.view, kind: 'input', field: String(field).replace(/\.\d+\./g, '.#.').slice(0, 60) };
}

/**
 * Eintrag beim Verlassen einer Ansicht: wie lange offen, wie tief gescrollt (in % der scrollbaren Höhe).
 * @param {{view:string, from:number, to:number, maxScroll:number, scrollable:number}} v @param {string} session
 */
export function viewEntry(v, session) {
  return {
    s: session, at: v.to, view: v.view, kind: 'view', ms: Math.max(0, v.to - v.from),
    depth: v.scrollable > 0 ? Math.min(100, Math.round((v.maxScroll / v.scrollable) * 100)) : 0,
  };
}

/**
 * Eintrag zu Beginn einer Sitzung (oder beim Einschalten): die App-Version, damit sich Vorher und Nachher trennen lassen.
 * @param {string} app @param {{view:string, session:string, at:number}} ctx
 */
export const startEntry = (app, ctx) => ({ s: ctx.session, at: ctx.at, view: ctx.view, kind: 'start', app });

/**
 * Tipp auf den Text neben einem Kästchen: Der Browser meldet danach von selbst einen zweiten Klick auf das Kästchen. Der zählt nicht.
 * @param {{el:any, at:number}|null} prev voriger Tipp @param {{el:any, at:number, tag:string}} cur
 */
export const isLabelEcho = (prev, cur) => cur.tag === 'label' && prev?.el === cur.el && cur.at - /** @type {any} */ (prev).at < 50;

/** Datei zum Exportieren @param {any[]} entries @param {{createdAt:string, appVersion:string}} info */
export function usageExport(entries, info) {
  return { format: USAGE_FORMAT, formatVersion: USAGE_FORMAT_VERSION, createdAt: info.createdAt, appVersion: info.appVersion, entryCount: entries.length, entries };
}

// ---------- Speicher und Ereignisse im Browser (nur nach initUsageLog) ----------

/** @type {{dbName:string, enabledKey:string, viewKey:() => string, appVersion:string}|null} */
let cfg = null;
/** @type {Promise<IDBDatabase>|undefined} */
let dbp;
/** @type {any[]} */
let buffer = [];
let session = '';
/** @type {{view:string, from:number, maxScroll:number, scrollable:number}|null} */
let current = null;

const openDb = () => {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(/** @type {any} */ (cfg).dbName, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('log', { autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
};

/** @template T @param {IDBTransactionMode} mode @param {(s: IDBObjectStore) => IDBRequest<T>|void} fn @returns {Promise<T>} */
async function run(mode, fn) {
  const d = await openDb();
  return new Promise((resolve, reject) => {
    const tx = d.transaction('log', mode);
    const req = fn(tx.objectStore('log'));
    tx.oncomplete = () => resolve(/** @type {T} */ (req ? req.result : undefined));
    tx.onerror = () => reject(tx.error);
  });
}

/** Ist das Protokoll eingeschaltet? */
export function usageEnabled() {
  try { return !!cfg && localStorage.getItem(cfg.enabledKey) === '1'; } catch { return false; }
}

/** Ein- oder ausschalten @param {boolean} on */
export function setUsageEnabled(on) {
  if (!cfg) return;
  try { if (on) localStorage.setItem(cfg.enabledKey, '1'); else localStorage.removeItem(cfg.enabledKey); } catch { /* egal */ }
  if (on) logStart(); else { buffer = []; current = null; }
}

/** Puffer in die Datenbank schreiben, Überzähliges (älteste) löschen */
export async function flushUsage() {
  if (!buffer.length || !usageEnabled()) return;
  const items = buffer; buffer = [];
  try {
    await run('readwrite', (s) => { for (const e of items) s.add(e); });
    const count = await usageCount();
    if (count > USAGE_MAX_ENTRIES) {
      await run('readwrite', (s) => {
        let extra = count - USAGE_MAX_ENTRIES;
        const c = s.openCursor();
        c.onsuccess = () => { const cur = c.result; if (cur && extra-- > 0) { cur.delete(); cur.continue(); } };
      });
    }
  } catch { /* Protokoll ist nur eine Hilfe: Fehler nie an die Bedienung weitergeben */ }
}

/** Anzahl gespeicherter Einträge */
export const usageCount = () => (cfg ? run('readonly', (s) => s.count()).catch(() => 0) : Promise.resolve(0));
/** Alle Einträge (für den Export) */
export const usageEntries = () => (cfg ? run('readonly', (s) => s.getAll()).catch(() => []) : Promise.resolve([]));
/** Alles löschen; das neue Protokoll beginnt wieder mit der App-Version */
export const clearUsage = () => { buffer = []; return cfg ? run('readwrite', (s) => s.clear()).then(logStart) : Promise.resolve(); };

const log = (/** @type {any} */ e) => { if (usageEnabled()) buffer.push(e); };

const logStart = () => { if (cfg) log(startEntry(cfg.appVersion, { view: cfg.viewKey(), session, at: Date.now() })); };

/** Ansichtswechsel melden (nach jedem Zeichnen aufrufen); schließt die vorige Ansicht ab */
export function usageView() {
  // Im Hintergrund zählt keine Zeit; beim Wiederkommen beginnt die Ansicht neu
  if (!cfg || !usageEnabled() || document.visibilityState === 'hidden') return;
  const view = cfg.viewKey();
  if (current?.view === view) return;
  const at = Date.now();
  if (current) log(viewEntry({ ...current, to: at }, session));
  current = { view, from: at, maxScroll: scrollY, scrollable: document.documentElement.scrollHeight - innerHeight };
}

/**
 * Protokoll vorbereiten: Ereignisse abhören (zeichnen nur, wenn eingeschaltet).
 * @param {{dbName:string, enabledKey:string, viewKey:() => string, appVersion:string}} c
 */
export function initUsageLog(c) {
  cfg = c;
  session = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  logStart();
  /** @type {{el:any, at:number}|null} */
  let lastTap = null;
  document.addEventListener('click', (ev) => {
    if (!usageEnabled()) return;
    const el = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (ev.target)?.closest?.('[data-action], button, summary, a, label'));
    if (!el) return;
    const tap = { el, at: Date.now(), tag: el.tagName.toLowerCase() };
    const echo = isLabelEcho(lastTap, tap);
    lastTap = tap;
    if (echo) return;
    log(tapEntry({
      action: el.dataset.action ?? (el.tagName === 'SUMMARY' ? 'summary' : undefined),
      data: { ...el.dataset }, tag: el.tagName.toLowerCase(),
      x: ev.clientX, y: ev.clientY, vw: innerWidth, vh: innerHeight,
      scrolled: scrollY > 8, fixed: !!el.closest('.action-bar, .dock, .navbar, .fab-menu, .fab-main, .topbar'),
    }, { view: /** @type {any} */ (cfg).viewKey(), session, at: Date.now() }));
  }, true);
  document.addEventListener('change', (ev) => {
    if (!usageEnabled()) return;
    const el = /** @type {HTMLInputElement} */ (ev.target);
    const field = el?.dataset?.bind ?? el?.name ?? el?.id;
    if (field) log(inputEntry(field, { view: /** @type {any} */ (cfg).viewKey(), session, at: Date.now() }));
  }, true);
  addEventListener('scroll', () => {
    if (current) { current.maxScroll = Math.max(current.maxScroll, scrollY); current.scrollable = Math.max(current.scrollable, document.documentElement.scrollHeight - innerHeight); }
  }, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return usageView();
    if (current && usageEnabled()) log(viewEntry({ ...current, to: Date.now() }, session));
    current = null;
    flushUsage();
  });
  setInterval(flushUsage, 5000);
}
