// Text aus einem PDF lesen, ohne Zusatzbibliothek und nur auf diesem Gerät: Seiten, Schriften und Textbefehle, entpackt vom Browser. Bilder (gescannte
// Seiten) enthalten keinen Text. Ergebnis sind Textstücke mit Lage, daraus Zeilen in der Reihenfolge des PDF und Tabellenzeilen nach Höhe.

import { WINDOWS_1252_HIGH } from './pdf-write.js';

/** @typedef {{page:number, x:number, x2:number, y:number, size:number, text:string}} PdfItem y von unten */
/** @typedef {{x:number, x2:number, text:string}} PdfCell */

/** Zeichen aus Windows-1252, mit fester Tabelle: Manche Laufzeiten (Node 22.16) lesen 128 bis 159 über TextDecoder als Steuerzeichen @param {number} c */
const windows1252 = (c) => { const x = WINDOWS_1252_HIGH[c - 128]; return x === undefined || x === '?' ? String.fromCharCode(c) : x; };

const MAX_BYTES = 40e6;
const MAX_PAGES = 30;

class Ref { /** @param {number} n */ constructor(n) { this.n = n; } }
class Name { /** @param {string} s */ constructor(s) { this.s = s; } }
class Op { /** @param {string} s */ constructor(s) { this.s = s; } }
/** @typedef {Record<string, any>} Dict */

const latin1 = (/** @type {Uint8Array} */ b) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return s; };
const isSpace = (/** @type {string} */ c) => c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === '\f' || c === '\0';
const isDelim = (/** @type {string} */ c) => '()<>[]{}/%'.includes(c);

/** Liest Werte und Befehle nacheinander aus dem Text eines PDF (ein Zeichen je Byte) */
class Lexer {
  /** @param {string} s @param {number} [at] */
  constructor(s, at = 0) { this.s = s; this.at = at; }
  skip() {
    const s = this.s;
    for (;;) {
      while (this.at < s.length && isSpace(s[this.at])) this.at++;
      if (s[this.at] !== '%') return;
      while (this.at < s.length && s[this.at] !== '\n' && s[this.at] !== '\r') this.at++;
    }
  }
  /** Nächster Wert; undefined am Ende @returns {any} */
  next() {
    this.skip();
    const s = this.s, c = s[this.at];
    if (c === undefined) return undefined;
    if (c === '/') {
      let i = ++this.at;
      while (i < s.length && !isSpace(s[i]) && !isDelim(s[i])) i++;
      const raw = s.slice(this.at, i); this.at = i;
      return new Name(raw.replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))));
    }
    if (c === '(') return this.string();
    if (c === '<' && s[this.at + 1] === '<') {
      this.at += 2;
      /** @type {Dict} */
      const d = {};
      for (;;) {
        this.skip();
        if (s.startsWith('>>', this.at)) { this.at += 2; return d; }
        const k = this.next();
        if (k === undefined) return d;
        if (!(k instanceof Name)) continue;
        this.skip();
        if (s.startsWith('>>', this.at)) { this.at += 2; return d; }
        d[k.s] = this.value();
      }
    }
    if (c === '<') {
      const end = s.indexOf('>', this.at);
      let h = s.slice(this.at + 1, end < 0 ? s.length : end).replace(/[^0-9a-f]/gi, '');
      this.at = end < 0 ? s.length : end + 1;
      if (h.length % 2) h += '0';
      return h.replace(/../g, (x) => String.fromCharCode(parseInt(x, 16)));
    }
    if (c === '[') {
      this.at++;
      const list = [];
      for (;;) {
        this.skip();
        if (this.at >= s.length) return list;
        if (s[this.at] === ']') { this.at++; return list; }
        list.push(this.value());
      }
    }
    if (isDelim(c)) { this.at++; return new Op(c); }
    let i = this.at;
    while (i < s.length && !isSpace(s[i]) && !isDelim(s[i])) i++;
    const w = s.slice(this.at, i); this.at = i;
    if (/^[+-]?(\d+\.?\d*|\.\d+)/.test(w)) return parseFloat(w);
    return w === 'true' ? true : w === 'false' ? false : w === 'null' ? null : new Op(w);
  }
  /** Wert, auch als Verweis „12 0 R“ */
  value() {
    const v = this.next();
    if (typeof v !== 'number' || !Number.isInteger(v)) return v;
    const m = /^[\s\0]+\d+[\s\0]+R(?![A-Za-z0-9])/.exec(this.s.slice(this.at, this.at + 24));
    if (!m) return v;
    this.at += m[0].length;
    return new Ref(v);
  }
  string() {
    const s = this.s;
    let out = '', depth = 1;
    for (this.at++; this.at < s.length; this.at++) {
      const c = s[this.at];
      if (c === '\\') {
        const n = s[++this.at];
        const octal = /^[0-7]{1,3}/.exec(s.slice(this.at, this.at + 3));
        if (octal) { out += String.fromCharCode(parseInt(octal[0], 8) & 255); this.at += octal[0].length - 1; } else if (n === '\r') { if (s[this.at + 1] === '\n') this.at++; } else if (n !== '\n') out += { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }[n] ?? n ?? '';
      } else if (c === '(') { depth++; out += c; } else if (c === ')') { if (--depth === 0) { this.at++; break; } out += c; } else out += c;
    }
    return out;
  }
}

/**
 * Entpacken. Manche Programme (Microsoft Reporting Services) geben im Kopf ein zu kleines Fenster an, daran scheitert `deflate`. Deshalb zuerst ohne Kopf
 * (2 Bytes) und Prüfsumme (4 Bytes); geht das nicht, der übliche Weg. Bei Fehlern zählt, was am meisten ergibt.
 * @param {Uint8Array} data
 */
async function inflate(data) {
  let best = new Uint8Array();
  for (const [format, part] of /** @type {[CompressionFormat, Uint8Array][]} */ ([['deflate-raw', data.subarray(2, Math.max(2, data.length - 4))], ['deflate', data], ['deflate-raw', data.subarray(2)]])) {
    const r = await unpack(format, part);
    if (r.ok) return r.out;
    if (r.out.length > best.length) best = r.out;
  }
  return best;
}

/** @param {CompressionFormat} format @param {Uint8Array} data */
async function unpack(format, data) {
  /** @type {Uint8Array[]} */
  const parts = [];
  let total = 0, ok = true;
  try {
    const reader = new Blob([/** @type {any} */ (data)]).stream().pipeThrough(new DecompressionStream(format)).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_BYTES) throw new Error('zu groß');
      parts.push(value);
    }
  } catch { ok = false; }
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return { out, ok };
}

/** Alle Objekte des PDF; die letzte Fassung gilt */
class Doc {
  /** @param {Uint8Array} bytes */
  constructor(bytes) {
    this.bytes = bytes;
    this.s = latin1(bytes);
    /** @type {Map<number, any>} */
    this.objects = new Map();
    /** @type {Map<any, {start:number}>} */
    this.streams = new Map();
  }
  async load() {
    const head = /(?:^|[\s\0]|endobj)(\d+)[\s\0]+(\d+)[\s\0]+obj(?![a-z])/g;
    for (let m = head.exec(this.s); m; m = head.exec(this.s)) {
      const lex = new Lexer(this.s, m.index + m[0].length);
      const v = lex.value();
      this.objects.set(Number(m[1]), v);
      lex.skip();
      if (this.s.startsWith('stream', lex.at)) {
        let start = lex.at + 6;
        if (this.s[start] === '\r') start++;
        if (this.s[start] === '\n') start++;
        if (v && typeof v === 'object') this.streams.set(v, { start });
        const length = typeof v?.Length === 'number' ? v.Length : 0;
        const end = this.s.indexOf('endstream', start + length);
        head.lastIndex = end < 0 ? this.s.length : end;
      } else head.lastIndex = Math.max(head.lastIndex, lex.at);
    }
    if (/\/Encrypt[\s\0]*(\d|<<)/.test(this.s)) throw new Error('Das PDF ist geschützt und lässt sich nicht auslesen.');
    for (const o of [...this.objects.values()]) {
      if (!(o?.Type instanceof Name) || o.Type.s !== 'ObjStm') continue;
      const text = latin1(await this.data(o));
      const lex = new Lexer(text);
      const count = this.get(o.N) ?? 0, first = this.get(o.First) ?? 0;
      const list = [];
      for (let i = 0; i < count; i++) list.push([lex.next(), lex.next()]);
      for (const [n, at] of list) if (typeof n === 'number' && !this.objects.has(n)) this.objects.set(n, new Lexer(text, first + at).value());
    }
  }
  /** Verweis auflösen @param {any} v @returns {any} */
  get(v) { for (let i = 0; v instanceof Ref && i < 20; i++) v = this.objects.get(v.n); return v; }
  /** Entpackter Inhalt @param {any} dict @returns {Promise<Uint8Array>} */
  async data(dict) {
    const at = this.streams.get(dict);
    if (!at) return new Uint8Array();
    const length = this.get(dict.Length);
    let end = at.start + (typeof length === 'number' ? length : 0);
    if (typeof length !== 'number' || !/^[\s\0]*endstream/.test(this.s.slice(end, end + 20))) { end = this.s.indexOf('endstream', at.start); if (end < 0) end = this.s.length; }
    let data = this.bytes.slice(at.start, end);
    for (const f of [this.get(dict.Filter)].flat().filter(Boolean).map((x) => this.get(x)?.s)) {
      if (f === 'FlateDecode' || f === 'Fl') data = await inflate(data);
      else return new Uint8Array(); // Bilder und seltene Verfahren
    }
    return data;
  }
  /** Seiten in Lesereihenfolge */
  pages() {
    /** @type {Dict[]} */
    const out = [];
    const seen = new Set();
    const walk = (/** @type {any} */ ref, /** @type {any} */ resources) => {
      const node = this.get(ref);
      if (!node || typeof node !== 'object' || seen.has(node)) return;
      seen.add(node);
      const res = this.get(node.Resources) ?? resources;
      if (node.Kids) for (const k of this.get(node.Kids) ?? []) walk(k, res);
      else out.push({ ...node, Resources: res });
    };
    for (const o of this.objects.values()) if (o?.Type instanceof Name && o.Type.s === 'Catalog') walk(o.Pages, {});
    if (!out.length) for (const o of this.objects.values()) if (o?.Type instanceof Name && o.Type.s === 'Page') out.push({ ...o, Resources: this.get(o.Resources) ?? {} });
    return out;
  }
}

const GLYPHS = /** @type {Record<string, string>} */ ({ space: ' ', adieresis: 'ä', odieresis: 'ö', udieresis: 'ü', Adieresis: 'Ä', Odieresis: 'Ö', Udieresis: 'Ü', germandbls: 'ß', comma: ',', period: '.', colon: ':', semicolon: ';', hyphen: '-', endash: '–', emdash: '—', slash: '/',
  percent: '%', parenleft: '(', parenright: ')', less: '<', greater: '>', plus: '+', equal: '=', asterisk: '*', degree: '°', mu: 'µ', zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', underscore: '_', ampersand: '&', at: '@', fi: 'fi', fl: 'fl', nbspace: ' ' });
const hexText = (/** @type {string} */ raw) => { let s = ''; for (let i = 0; i + 1 < raw.length; i += 2) s += String.fromCharCode((raw.charCodeAt(i) << 8) | raw.charCodeAt(i + 1)); return s; };
const codeOf = (/** @type {string} */ raw) => [...raw].reduce((n, c) => n * 256 + c.charCodeAt(0), 0);

/** Zeichencode → Text laut PDF @param {string} s */
function parseToUnicode(s) {
  /** @type {Map<number, string>} */
  const map = new Map();
  for (const m of s.matchAll(/begin(bfchar|bfrange)([\s\S]*?)end\1/g)) {
    const lex = new Lexer(m[2]);
    for (let a = lex.next(); a !== undefined; a = lex.next()) {
      const b = lex.next();
      if (typeof a !== 'string') break;
      if (m[1] === 'bfchar') { if (typeof b === 'string') map.set(codeOf(a), hexText(b)); continue; }
      const to = lex.next(), from = codeOf(a), last = Math.min(codeOf(String(b)), from + 65535);
      for (let c = from; c <= last; c++) {
        if (Array.isArray(to)) { if (typeof to[c - from] === 'string') map.set(c, hexText(to[c - from])); } else if (typeof to === 'string') { const t = hexText(to); map.set(c, t.slice(0, -1) + String.fromCharCode(t.charCodeAt(t.length - 1) + c - from)); }
      }
    }
  }
  return map;
}

/** @typedef {{wide:boolean, text:(code:number) => string, width:(code:number) => number}} Font width in Tausendsteln der Schriftgröße */

/** @param {Doc} doc @param {any} f @returns {Promise<Font>} */
async function loadFont(doc, f) {
  const wide = doc.get(f.Subtype)?.s === 'Type0';
  const stream = doc.get(f.ToUnicode);
  const unicode = stream && doc.streams.has(stream) ? parseToUnicode(latin1(await doc.data(stream))) : new Map();
  /** @type {Map<number, number>} */
  const widths = new Map();
  let missing = 500;
  if (wide) {
    const d = doc.get((doc.get(f.DescendantFonts) ?? [])[0]) ?? {};
    missing = doc.get(d.DW) ?? 1000;
    const w = doc.get(d.W) ?? [];
    for (let i = 0; i < w.length;) {
      const first = doc.get(w[i]), next = doc.get(w[i + 1]);
      if (Array.isArray(next)) { next.forEach((x, k) => widths.set(first + k, doc.get(x))); i += 2; } else { const x = doc.get(w[i + 2]); for (let c = first; c <= next && c - first < 65536; c++) widths.set(c, x); i += 3; }
    }
    return { wide, text: (c) => unicode.get(c) ?? '', width: (c) => widths.get(c) ?? missing };
  }
  const first = doc.get(f.FirstChar) ?? 0;
  (doc.get(f.Widths) ?? []).forEach((/** @type {any} */ x, /** @type {number} */ i) => widths.set(first + i, doc.get(x)));
  missing = doc.get(doc.get(f.FontDescriptor)?.MissingWidth) || missing;
  const enc = doc.get(f.Encoding);
  const mac = (enc instanceof Name ? enc.s : doc.get(enc?.BaseEncoding)?.s) === 'MacRomanEncoding' ? new TextDecoder('macintosh') : null;
  /** @type {Map<number, string>} */
  const differences = new Map();
  let code = 0;
  for (const x of doc.get(enc?.Differences) ?? []) {
    if (typeof x === 'number') { code = x; continue; }
    if (x instanceof Name) { const g = GLYPHS[x.s] ?? (x.s.length === 1 ? x.s : /^uni[0-9A-F]{4}$/.test(x.s) ? String.fromCharCode(parseInt(x.s.slice(3), 16)) : undefined); if (g !== undefined) differences.set(code, g); }
    code++;
  }
  return { wide, text: (c) => unicode.get(c) ?? differences.get(c) ?? (mac ? mac.decode(new Uint8Array([c])) : windows1252(c)), width: (c) => widths.get(c) ?? missing };
}

/** Lage: [a b c d e f]; `m` wird vor `n` angewendet @param {number[]} m @param {number[]} n */
const mul = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];

/**
 * Textbefehle eines Inhalts ausführen.
 * @param {Doc} doc @param {string} content @param {Dict} resources @param {number[]} start @param {{page:number, items:PdfItem[], fonts:Map<any, Font>, depth:number}} ctx
 */
async function run(doc, content, resources, start, ctx) {
  const lex = new Lexer(content);
  /** @type {any[]} */
  let args = [];
  let g = { ctm: start, font: /** @type {Font|undefined} */ (undefined), size: 0, char: 0, word: 0, scale: 1, lead: 0, rise: 0 };
  /** @type {(typeof g)[]} */
  const stack = [];
  let tm = [1, 0, 0, 1, 0, 0], line = tm;
  const fonts = doc.get(resources?.Font) ?? {}, forms = doc.get(resources?.XObject) ?? {};
  const show = (/** @type {any[]} */ parts) => {
    const f = g.font;
    if (!f) return;
    const begin = mul([1, 0, 0, 1, 0, g.rise], mul(tm, g.ctm));
    let text = '', dx = 0;
    for (const p of parts) {
      if (typeof p === 'number') {
        // Große Lücken stehen für Leerzeichen
        if (p < -180 && text && !text.endsWith(' ')) text += ' ';
        dx -= (p / 1000) * g.size * g.scale;
        continue;
      }
      if (typeof p !== 'string') continue;
      for (let i = 0; i < p.length; i += f.wide ? 2 : 1) {
        const code = f.wide ? (p.charCodeAt(i) << 8) | (p.charCodeAt(i + 1) || 0) : p.charCodeAt(i);
        text += f.text(code);
        dx += ((f.width(code) / 1000) * g.size + g.char + (!f.wide && code === 32 ? g.word : 0)) * g.scale;
      }
    }
    tm = mul([1, 0, 0, 1, dx, 0], tm);
    const end = mul(tm, g.ctm);
    if (text.trim()) ctx.items.push({ page: ctx.page, x: begin[4], x2: end[4], y: begin[5], size: Math.abs(g.size) * Math.hypot(begin[2], begin[3]), text });
  };
  const newLine = (/** @type {number} */ x, /** @type {number} */ y) => { line = mul([1, 0, 0, 1, x, y], line); tm = line; };
  for (let t = lex.next(); t !== undefined; t = lex.next()) {
    if (!(t instanceof Op)) { args.push(t); if (args.length > 400) args = args.slice(-200); continue; }
    const [a, b] = args;
    switch (t.s) {
      case 'q': stack.push({ ...g }); break;
      case 'Q': g = stack.pop() ?? g; break;
      case 'cm': if (args.length >= 6) g.ctm = mul(args.slice(-6), g.ctm); break;
      case 'BT': tm = line = [1, 0, 0, 1, 0, 0]; break;
      case 'Tf': {
        const font = a instanceof Name ? doc.get(fonts[a.s]) : undefined;
        if (font && !ctx.fonts.has(font)) ctx.fonts.set(font, await loadFont(doc, font));
        g.font = font ? ctx.fonts.get(font) : undefined; g.size = Number(b) || 0; break;
      }
      case 'Td': newLine(a, b); break;
      case 'TD': g.lead = -b; newLine(a, b); break;
      case 'Tm': if (args.length >= 6) tm = line = args.slice(-6); break;
      case 'T*': newLine(0, -g.lead); break;
      case 'TL': g.lead = a; break;
      case 'Tc': g.char = a; break;
      case 'Tw': g.word = a; break;
      case 'Tz': g.scale = a / 100; break;
      case 'Ts': g.rise = a; break;
      case 'Tj': show([a]); break;
      case 'TJ': show(Array.isArray(a) ? a : []); break;
      case "'": newLine(0, -g.lead); show([a]); break;
      case '"': g.word = a; g.char = b; newLine(0, -g.lead); show([args[2]]); break;
      case 'Do': {
        const form = a instanceof Name ? doc.get(forms[a.s]) : undefined;
        if (form && doc.get(form.Subtype)?.s === 'Form' && ctx.depth < 6) {
          await run(doc, latin1(await doc.data(form)), doc.get(form.Resources) ?? resources, mul(doc.get(form.Matrix) ?? [1, 0, 0, 1, 0, 0], g.ctm), { ...ctx, depth: ctx.depth + 1 });
        }
        break;
      }
      case 'BI': { // Bild im Text: bis zum Ende überspringen
        const end = /\sEI(?=[\s\0]|$)/g; end.lastIndex = lex.at;
        lex.at = end.exec(content) ? end.lastIndex : content.length; break;
      }
      default:
    }
    args = [];
  }
}

/** Textstücke in der Reihenfolge des PDF @param {ArrayBuffer} buffer @returns {Promise<PdfItem[]>} */
export async function readPdfItems(buffer) {
  const doc = new Doc(new Uint8Array(buffer));
  if (!doc.s.slice(0, 1024).includes('%PDF')) throw new Error('Das ist kein PDF.');
  await doc.load();
  /** @type {PdfItem[]} */
  const items = [];
  const fonts = new Map();
  for (const [i, page] of doc.pages().slice(0, MAX_PAGES).entries()) {
    const parts = [];
    for (const c of [doc.get(page.Contents)].flat()) { const s = doc.get(c); if (s) parts.push(latin1(await doc.data(s))); }
    await run(doc, parts.join('\n'), page.Resources, [1, 0, 0, 1, 0, 0], { page: i, items, fonts, depth: 0 });
  }
  return items;
}

/** Fließtext in der Reihenfolge des PDF: Spalten bleiben zusammen @param {PdfItem[]} items */
export function pdfText(items) {
  let out = '';
  /** @type {PdfItem|undefined} */
  let last;
  for (const it of items) {
    if (last) {
      const size = Math.max(last.size, it.size, 1);
      if (it.page !== last.page || Math.abs(it.y - last.y) > size * 0.5 || it.x < last.x2 - size * 2) out += '\n';
      else if (it.x - last.x2 > size * 0.15 && !/\s$/.test(out) && !/^\s/.test(it.text)) out += ' ';
    }
    out += it.text;
    last = it;
  }
  return out;
}

/** Tabellenzeilen: Textstücke gleicher Höhe, von links nach rechts; dicht beieinander liegende gehören zusammen @param {PdfItem[]} items @returns {PdfCell[][]} */
export function pdfRows(items) {
  /** @type {{page:number, y:number, size:number, items:PdfItem[]}[]} */
  const rows = [];
  for (const it of [...items].sort((a, b) => a.page - b.page || b.y - a.y)) {
    const row = rows.at(-1);
    if (row && row.page === it.page && Math.abs(row.y - it.y) <= Math.max(1, Math.min(row.size, it.size) * 0.35)) row.items.push(it);
    else rows.push({ page: it.page, y: it.y, size: it.size, items: [it] });
  }
  return rows.map((r) => {
    /** @type {PdfCell[]} */
    const cells = [];
    for (const it of r.items.sort((a, b) => a.x - b.x)) {
      const have = cells.at(-1), gap = have ? it.x - have.x2 : 0;
      if (have && gap < it.size * 0.6) { have.text += (gap > it.size * 0.15 && !have.text.endsWith(' ') && !it.text.startsWith(' ') ? ' ' : '') + it.text; have.x2 = Math.max(have.x2, it.x2); } else cells.push({ x: it.x, x2: it.x2, text: it.text });
    }
    return cells.map((c) => ({ ...c, text: c.text.replace(/\s+/g, ' ').trim() })).filter((c) => c.text);
  }).filter((r) => r.length);
}
