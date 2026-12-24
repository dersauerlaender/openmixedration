// QR-Code: Vergleichswerte aus einer unabhängigen Bibliothek (Python „qrcode“ 8, Fehlerkorrektur M, Byte-Modus, feste Maske).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { qrMatrix, qrSvg } from '../src/core/index.js';

/** Länge, Maske, erwartete Version, Prüfwert des Rasters */
const REFERENCE = [
  [1, 0, 1, 'ad65f877bf9411d1'],
  [26, 1, 2, '35815557a3ebf271'],
  [42, 2, 3, 'fc96cbaae3546ffc'],
  [84, 3, 5, '4ce7a6ec424af33a'],
  [122, 4, 7, 'c67a1ed90d54a1bd'],
  [214, 5, 11, '50f66f4e4791cd2a'],
  [331, 6, 13, 'aaedc593f428623c'],
  [560, 7, 18, 'dd520178f5df7eaa'],
  [666, 2, 20, 'aabee9354ccdaa84'],
];

test('QR-Code stimmt Modul für Modul mit der Referenz überein (Version 1 bis 20)', () => {
  for (const [length, mask, version, hash] of REFERENCE) {
    const text = Array.from({ length: Number(length) }, (_, i) => String.fromCharCode(97 + (i * 7 + Number(mask)) % 26)).join('');
    const m = qrMatrix(text, Number(mask));
    assert.equal(m.length, Number(version) * 4 + 17);
    assert.equal(createHash('sha256').update(m.map((r) => r.map((x) => (x ? '1' : '0')).join('')).join('\n')).digest('hex').slice(0, 16), hash, `Länge ${length}`);
  }
});

test('QR-Code: zu langer Text wird abgelehnt; SVG mit hellem Rand', () => {
  assert.throws(() => qrMatrix('x'.repeat(667)), /Zu viel Text/);
  assert.match(qrSvg('a'), /viewBox="0 0 29 29"/);
});
