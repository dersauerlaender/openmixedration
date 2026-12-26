// Kleines PDF für Tests bauen: Textstücke mit Lage, eine oder mehrere Seiten, wahlweise gepackt. Nur Hilfsfunktion, keine Tests.
import { deflateSync } from 'node:zlib';

const escape = (/** @type {string} */ s) => s.replace(/([\\()])/g, '\\$1');

/**
 * @param {{x:number, y:number, text:string}[][]} pages @param {{pack?:boolean, window?:number, cid?:boolean}} [o] window: falsche Fenstergröße im Kopf wie bei Microsoft; cid: Zeichen als Nummern mit Umsetzungstabelle
 * @returns {ArrayBuffer}
 */
export function buildPdf(pages, { pack = true, window: small = 0, cid = false } = {}) {
  /** @type {Buffer[]} */
  const parts = [Buffer.from('%PDF-1.4\n')];
  const obj = (/** @type {number} */ n, /** @type {string} */ dict, /** @type {Buffer} */ stream = undefined) => parts.push(Buffer.from(`${n} 0 obj\n${dict}\n`, 'latin1'), ...(stream ? [Buffer.from('stream\r\n'), stream, Buffer.from('\r\nendstream\n')] : []), Buffer.from('endobj\n'));
  const packed = (/** @type {string} */ s) => { const b = Buffer.from(s, 'latin1'); if (!pack) return b; const d = deflateSync(b); if (small) { d[0] = (small << 4) | 8; d[1] = 0; d[1] = 31 - ((d[0] * 256) % 31); } return d; };
  const filter = pack ? '/Filter /FlateDecode ' : '';
  const chars = [...new Set(pages.flat().flatMap((t) => [...t.text]))];
  const show = (/** @type {string} */ s) => (cid ? `<${[...s].map((c) => (chars.indexOf(c) + 1).toString(16).padStart(4, '0')).join('')}> Tj` : `(${escape(Buffer.from(s, 'latin1').toString('latin1'))}) Tj`);
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${10 + i * 2} 0 R`).join(' ')}] /Resources << /Font << /F1 3 0 R >> >> >>`);
  if (cid) {
    const map = packed(`begincmap 1 begincodespacerange <0000> <FFFF> endcodespacerange ${chars.length} beginbfchar ${chars.map((c, i) => `<${(i + 1).toString(16).padStart(4, '0')}> <${c.charCodeAt(0).toString(16).padStart(4, '0')}>`).join('\n')} endbfchar endcmap`);
    obj(3, '<< /Type /Font /Subtype /Type0 /BaseFont /X /Encoding /Identity-H /DescendantFonts [<< /Type /Font /Subtype /CIDFontType2 /DW 500 >>] /ToUnicode 4 0 R >>');
    obj(4, `<< ${filter}/Length ${map.length} >>`, map);
  } else obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  pages.forEach((items, i) => {
    const s = packed(items.map((t) => `q BT /F1 10 Tf 1 0 0 1 ${t.x} ${t.y} Tm ${show(t.text)} ET Q`).join('\n'));
    obj(10 + i * 2, `<< /Type /Page /Parent 2 0 R /Contents ${11 + i * 2} 0 R >>`);
    obj(11 + i * 2, `<< ${filter}/Length ${s.length} >>`, s);
  });
  parts.push(Buffer.from('trailer << /Root 1 0 R >>\n%%EOF'));
  const all = Buffer.concat(parts);
  return /** @type {ArrayBuffer} */ (all.buffer.slice(all.byteOffset, all.byteOffset + all.length));
}

/** Tabelle: je Zeile [Name, Einheit, OS, TS, Richtwert], leere Zellen fehlen @param {string[][]} rows @param {number} [top] */
export const table = (rows, top = 700) => rows.flatMap((r, i) => r.map((text, c) => ({ x: [40, 250, 330, 420, 500][c], y: top - i * 14, text })).filter((t) => t.text));

/** Erfundener Laborbericht */
export const LAB_ROWS = [
  ['Probenart:', 'Maissilage Test'], ['Probennahme:', '03.09.2026'], ['Prüfbericht-Nr.: 4711-1'],
  ['Analytischer Befund', 'Einheit', 'pro kg OS', 'pro kg TS', 'Richtwerte'],
  ['Trockensubstanz', 'g', '325', '1000', '280-350'], ['Rohasche', 'g', '13', '40', '<45'], ['Rohprotein', 'g', '26', '80', '<90'], ['Rohprotein+NH3-N*', 'g', '27', '84', '<90'],
  ['Stärke', 'g', '104', '320', '>300'], ['aNDFom', '%', '12,7', '39,1', '35-40'], ['Natrium', 'g', '<0,1', '<0,2'], ['pH-Wert', '', '3,9', '', '<4,2'],
  ['Umsetzbare Energie Rind°', 'MJ', '3,6', '11,0'], ['Umsetzbare Energie Rind (GfE_2023)', 'MJ', '3,6', '11,2'], ['Ruminale Rohproteinversorgung (RMD)', 'g N', '', '-6,5'],
  ['dünndarmverdauliches Protein (sidP)', 'g', '25', '77,5'], ['Dünndarmverdaulichkeit d. UDP (SIDUDP)', '% UDP', '', '83,0'],
];
