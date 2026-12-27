// QR-Code erzeugen (ISO/IEC 18004, Byte-Modus, Fehlerkorrektur M, Version 1 bis 20). Ohne Abhängigkeiten, weil auch die
// Startseite des Servers diese Datei verwendet.
//
// Teile (Modulzahl, Reed-Solomon, Ausrichtungsmuster, Formatangaben) beruhen auf dem „QR Code generator library“ von Project Nayuki,
// hier angepasst. Dafür gilt dieser Hinweis, er muss in jeder Kopie stehen bleiben:
//
// Copyright (c) Project Nayuki. (MIT License)
// https://www.nayuki.io/page/qr-code-generator-library
//
// Permission is hereby granted, free of charge, to any person obtaining a copy of
// this software and associated documentation files (the "Software"), to deal in
// the Software without restriction, including without limitation the rights to
// use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
// the Software, and to permit persons to whom the Software is furnished to do so,
// subject to the following conditions:
// - The above copyright notice and this permission notice shall be included in
//   all copies or substantial portions of the Software.
// - The Software is provided "as is", without warranty of any kind, express or
//   implied, including but not limited to the warranties of merchantability,
//   fitness for a particular purpose and noninfringement. In no event shall the
//   authors or copyright holders be liable for any claim, damages or other
//   liability, whether in an action of contract, tort or otherwise, arising from,
//   out of or in connection with the Software or the use or other dealings in the
//   Software.

/** Fehlerkorrektur M je Version: Codewörter je Block und Zahl der Blöcke */
const ECC_WORDS = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26];
const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];

/** Module für Daten und Fehlerkorrektur @param {number} v */
function dataModules(v) {
  let n = (16 * v + 128) * v + 64;
  if (v >= 2) { const a = Math.floor(v / 7) + 2; n -= (25 * a - 10) * a - 55; if (v >= 7) n -= 36; }
  return n;
}
const codewords = (/** @type {number} */ v) => Math.floor(dataModules(v) / 8);
const dataWords = (/** @type {number} */ v) => codewords(v) - ECC_WORDS[v - 1] * BLOCKS[v - 1];

/** Multiplikation im Körper GF(2^8) mit dem Polynom 0x11D @param {number} a @param {number} b */
function gfMul(a, b) {
  let z = 0;
  for (let i = 7; i >= 0; i--) z = (z << 1) ^ ((z >>> 7) * 0x11D) ^ (((b >>> i) & 1) * a);
  return z;
}

/** Reed-Solomon-Rest @param {number[]} data @param {number} degree */
function eccOf(data, degree) {
  const divisor = Array(degree - 1).fill(0).concat(1);
  for (let i = 0, root = 1; i < degree; i++, root = gfMul(root, 2)) {
    for (let j = 0; j < degree; j++) divisor[j] = gfMul(divisor[j], root) ^ (divisor[j + 1] ?? 0);
  }
  const rest = Array(degree).fill(0);
  for (const b of data) {
    const factor = b ^ /** @type {number} */ (rest.shift());
    rest.push(0);
    divisor.forEach((d, i) => { rest[i] ^= gfMul(d, factor); });
  }
  return rest;
}

/** Text in verschachtelte Codewörter @param {Uint8Array} bytes @param {number} v */
function encode(bytes, v) {
  /** @type {number[]} */
  const bits = [];
  const put = (/** @type {number} */ value, /** @type {number} */ count) => { for (let i = count - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
  put(4, 4);
  put(bytes.length, v < 10 ? 8 : 16);
  for (const b of bytes) put(b, 8);
  const capacity = dataWords(v) * 8;
  put(0, Math.min(4, capacity - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xEC; bits.length < capacity; pad ^= 0xEC ^ 0x11) put(pad, 8);
  const words = Array.from({ length: bits.length / 8 }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((n, b) => n * 2 + b, 0));
  const count = BLOCKS[v - 1];
  const degree = ECC_WORDS[v - 1];
  const short = Math.floor(words.length / count);
  const longFrom = count - (words.length % count);
  const blocks = [];
  for (let i = 0, at = 0; i < count; i++) {
    const data = words.slice(at, at += short + (i >= longFrom ? 1 : 0));
    blocks.push({ data, ecc: eccOf(data, degree) });
  }
  const out = [];
  for (let i = 0; i <= short; i++) for (const b of blocks) if (i < b.data.length) out.push(b.data[i]);
  for (let i = 0; i < degree; i++) for (const b of blocks) out.push(b.ecc[i]);
  return out;
}

const MASKS = /** @type {((x:number, y:number) => boolean)[]} */ ([
  (x, y) => (x + y) % 2 === 0, (_x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
  (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0,
]);

/** Strafpunkte der Norm: gleichmäßige Muster lassen sich am besten lesen @param {boolean[][]} m */
function penalty(m) {
  const n = m.length;
  let score = 0;
  const lines = [...m, ...m.map((_, x) => m.map((row) => row[x]))];
  for (const line of lines) {
    for (let i = 0, run = 1; i < n; i++, run++) {
      if (i + 1 < n && line[i + 1] === line[i]) continue;
      if (run >= 5) score += run - 2;
      run = 0;
    }
    const s = line.map((b) => (b ? '1' : '0')).join('');
    for (const p of ['10111010000', '00001011101']) for (let i = s.indexOf(p); i >= 0; i = s.indexOf(p, i + 1)) score += 40;
  }
  for (let y = 0; y + 1 < n; y++) for (let x = 0; x + 1 < n; x++) if (m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) score += 3;
  const dark = m.flat().filter(Boolean).length / (n * n);
  return score + Math.floor(Math.abs(dark * 100 - 50) / 5) * 10;
}

/**
 * QR-Code als Raster, true = dunkel, ohne den hellen Rand (4 Module, muss beim Zeichnen dazu).
 * @param {string} text @param {number} [forceMask] nur für Tests @returns {boolean[][]}
 */
export function qrMatrix(text, forceMask) {
  const bytes = new TextEncoder().encode(text);
  let v = 1;
  while (v <= BLOCKS.length && 4 + (v < 10 ? 8 : 16) + bytes.length * 8 > dataWords(v) * 8) v++;
  if (v > BLOCKS.length) throw new Error('Zu viel Text für einen QR-Code.');
  const n = v * 4 + 17;
  const m = Array.from({ length: n }, () => Array(n).fill(false));
  const fixed = Array.from({ length: n }, () => Array(n).fill(false));
  const set = (/** @type {number} */ x, /** @type {number} */ y, /** @type {boolean} */ dark) => { if (x >= 0 && y >= 0 && x < n && y < n) { m[y][x] = dark; fixed[y][x] = true; } };
  const ring = (/** @type {number} */ dx, /** @type {number} */ dy) => Math.max(Math.abs(dx), Math.abs(dy));

  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) set(cx + dx, cy + dy, ring(dx, dy) !== 2 && ring(dx, dy) !== 4);
  if (v > 1) {
    const count = Math.floor(v / 7) + 2;
    const step = Math.floor((v * 8 + count * 3 + 5) / (count * 4 - 4)) * 2;
    const at = [6, ...Array.from({ length: count - 1 }, (_, i) => n - 7 - (count - 2 - i) * step)];
    at.forEach((cx, i) => at.forEach((cy, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === count - 1) || (i === count - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, ring(dx, dy) !== 1);
    }));
  }
  const format = (/** @type {number} */ mask) => {
    let rest = mask;
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
    const bits = ((mask << 10) | rest) ^ 0x5412;
    const bit = (/** @type {number} */ i) => ((bits >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
    set(8, n - 8, true);
  };
  format(0);
  if (v >= 7) {
    let rest = v;
    for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >>> 11) * 0x1F25);
    const bits = (v << 12) | rest;
    for (let i = 0; i < 18; i++) { const dark = ((bits >>> i) & 1) === 1; const a = n - 11 + (i % 3); const b = Math.floor(i / 3); set(a, b, dark); set(b, a, dark); }
  }

  const words = encode(bytes, v);
  for (let right = n - 1, i = 0; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) {
      const x = right - j;
      const y = ((right + 1) & 2) === 0 ? n - 1 - k : k;
      if (!fixed[y][x] && i < words.length * 8) { m[y][x] = ((words[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; }
    }
  }
  const apply = (/** @type {number} */ mask) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fixed[y][x] && MASKS[mask](x, y)) m[y][x] = !m[y][x]; };
  let best = forceMask ?? 0;
  if (forceMask === undefined) {
    let low = Infinity;
    for (let mask = 0; mask < 8; mask++) {
      apply(mask); format(mask);
      const p = penalty(m);
      if (p < low) { low = p; best = mask; }
      apply(mask);
    }
  }
  apply(best); format(best);
  return m;
}

/** QR-Code als SVG, immer dunkel auf weiß mit Rand, auch in der dunklen Darstellung @param {string} text @param {string} [label] */
export function qrSvg(text, label = 'QR-Code') {
  const m = qrMatrix(text);
  const size = m.length + 8;
  const path = m.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('');
  return `<svg class="qr" role="img" aria-label="${label}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${size}v${size}H0z"/><path fill="#000" d="${path}"/></svg>`;
}
