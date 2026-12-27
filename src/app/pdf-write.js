// Kleines PDF schreiben (A4, Text, Linien und Tabellen), ohne Abhängigkeiten. Schrift ist Helvetica, die jedes Anzeigeprogramm mitbringt.
// Dadurch gehen nur die Zeichen von Windows-1252; andere werden zu „?“. Gegenstück zum Lesen: `pdf.js`.

const PAGE = { width: 595, height: 842, margin: 48, bottom: 56 };

/** Zeichenbreiten ab Zeichen 32 in 1/1000 der Schriftgröße (Helvetica normal und fett, Windows-1252) */
const REGULAR = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,350,556,350,222,556,333,1000,556,556,333,1000,667,333,1000,350,611,350,350,222,222,333,333,350,556,1000,333,1000,500,333,944,350,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500];
const BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,350,556,350,278,556,500,1000,556,556,333,1000,667,333,1000,350,611,350,350,278,278,500,500,350,556,1000,333,1000,556,333,944,350,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556];
/** Zeichen 128 bis 159 in Windows-1252, „?“ = nicht belegt */
export const WINDOWS_1252_HIGH = '€?‚ƒ„…†‡ˆ‰Š‹Œ?Ž??‘’“”•–—˜™š›œ?žŸ';

/** Text als Zeichennummern in Windows-1252 @param {string} text @returns {number[]} */
export function encodeText(text) {
  return [...text.normalize('NFC').replace(/[\u2212\u2011]/g, (c) => (c === '\u2212' ? '–' : '-')).replace(/[\u2009\u202f]/g, '\u00a0').replace(/\s/g, (c) => (c === '\u00a0' ? c : ' '))].map((c) => {
    const code = /** @type {number} */ (c.codePointAt(0));
    if ((code >= 32 && code < 127) || (code >= 160 && code < 256)) return code;
    const high = c === '?' ? -1 : WINDOWS_1252_HIGH.indexOf(c);
    return high >= 0 ? 128 + high : 63;
  });
}

/** Breite in Punkt @param {string} text @param {number} size @param {boolean} [bold] */
export const textWidth = (text, size, bold = false) => (encodeText(text).reduce((s, c) => s + (bold ? BOLD : REGULAR)[c - 32], 0) * size) / 1000;

/** Umbrechen an Leerzeichen, zu lange Wörter mittendrin mit Trennstrich; geschützte Leerzeichen halten zusammen @param {string} text @param {number} width @param {number} size @param {boolean} [bold] @returns {string[]} */
export function wrapText(text, width, size, bold = false) {
  /** @type {string[]} */
  const lines = [];
  let line = '';
  for (let word of text.split(/[ \n\t]+/).filter(Boolean)) {
    if (line && textWidth(`${line} ${word}`, size, bold) <= width) { line += ` ${word}`; continue; }
    if (line) lines.push(line);
    while (textWidth(word, size, bold) > width && word.length > 1) {
      let n = word.length - 1;
      while (n > 1 && textWidth(`${word.slice(0, n)}-`, size, bold) > width) n--;
      lines.push(`${word.slice(0, n)}-`);
      word = word.slice(n);
    }
    line = word;
  }
  if (line || !lines.length) lines.push(line);
  return lines;
}

/** @typedef {{text:string, sub?:string, bold?:boolean, warn?:boolean}} Cell sub: kleine graue Zeile darunter; warn: fett und rot */
/** @typedef {{width:number, right?:boolean}} Column width: Anteil an der Breite */

const GREY = 0.4;
const num = (/** @type {number} */ x) => String(Math.round(x * 100) / 100);

/**
 * Neues Dokument. Alles wird untereinander gesetzt, bei vollem Blatt geht es auf dem nächsten weiter.
 * @param {{title:string, footer:string}} o footer steht mit der Seitenzahl unten auf jeder Seite
 */
export function createPdf({ title, footer }) {
  /** @type {string[][]} */
  const pages = [];
  /** @type {string[]} */
  let ops = [];
  let y = 0;
  const full = PAGE.width - 2 * PAGE.margin;
  const newPage = () => { ops = []; pages.push(ops); y = PAGE.height - PAGE.margin; };
  /** Reicht der Platz nicht, beginnt eine neue Seite @param {number} height */
  const room = (height) => { if (y - height >= PAGE.bottom) return false; newPage(); return true; };
  const hex = (/** @type {string} */ s) => encodeText(s).map((c) => c.toString(16).padStart(2, '0')).join('');
  const put = (/** @type {string[]} */ to, /** @type {string} */ s, /** @type {number} */ x, /** @type {number} */ base, /** @type {number} */ size, { bold = false, grey = false, warn = false } = {}) => {
    if (s) to.push(`${warn ? '0.7 0.1 0.1 rg' : `${grey ? GREY : 0} g`} BT /${bold ? 'F2' : 'F1'} ${size} Tf ${num(x)} ${num(base)} Td <${hex(s)}> Tj ET`);
  };
  const rule = (/** @type {number} */ at, /** @type {number} */ grey, /** @type {number} */ width) => ops.push(`${grey} G ${width} w ${PAGE.margin} ${num(at)} m ${PAGE.width - PAGE.margin} ${num(at)} l S`);
  newPage();
  const doc = {
    /** Auf einem neuen Blatt weiter */
    pageBreak() { if (ops.length) newPage(); },
    /** Was jetzt kommt, bleibt bis zu dieser Höhe zusammen @param {number} height */
    keep(height) { room(height); },
    /** Absatz @param {string} s @param {{size?:number, bold?:boolean, grey?:boolean, warn?:boolean, gap?:number}} [o] gap: Abstand danach */
    text(s, { size = 10, bold = false, grey = false, warn = false, gap = 4 } = {}) {
      for (const line of wrapText(s, full, size, bold)) { room(size * 1.35); y -= size * 1.35; put(ops, line, PAGE.margin, y + size * 0.3, size, { bold, grey, warn }); }
      y -= gap;
    },
    /** Zwischenüberschrift; bleibt mit dem Anfang des Inhalts auf einer Seite @param {string} s */
    heading(s) {
      if (!room(90)) y -= 10;
      doc.text(s, { size: 13, bold: true, gap: 3 });
    },
    /** @param {Column[]} columns @param {string[]} head @param {{cells:(string|Cell)[], total?:boolean}[]} rows @param {boolean} [compact] kleinere Schrift, engere Zeilen */
    table(columns, head, rows, compact = false) {
      const size = compact ? 8.5 : 9.5, sub = 8, pad = compact ? 2.2 : 3.5;
      const sum = columns.reduce((s, c) => s + c.width, 0);
      let left = PAGE.margin;
      const cols = columns.map((c) => { const width = (c.width / sum) * full; const at = { x: left, width: width - 8, right: !!c.right }; left += width; return at; });
      // Rechtsbündige Spalten schließen mit dem Rand ab
      const lay = (/** @type {(string|Cell)[]} */ cells, /** @type {boolean} */ bold) => {
        const parts = cells.map((c, i) => {
          const cell = typeof c === 'string' ? { text: c } : c;
          const b = bold || !!cell.bold || !!cell.warn;
          return { cell, bold: b, main: wrapText(cell.text, cols[i].width, size, b), small: cell.sub ? wrapText(cell.sub, cols[i].width, sub) : [] };
        });
        return { parts, height: Math.max(...parts.map((p) => p.main.length * size * 1.25 + p.small.length * sub * 1.25)) + 2 * pad };
      };
      const draw = (/** @type {ReturnType<typeof lay>} */ row, /** @type {boolean} */ grey) => {
        row.parts.forEach((p, i) => {
          const c = cols[i];
          let at = y - pad;
          for (const [lines, s, small] of /** @type {const} */ ([[p.main, size, false], [p.small, sub, true]])) for (const line of lines) {
            at -= s * 1.25;
            const x = c.right ? c.x + c.width + 8 - textWidth(line, s, !small && p.bold) : c.x;
            put(ops, line, x, at + s * 0.3, s, { bold: !small && p.bold, grey: grey || small, warn: !small && !!p.cell.warn });
          }
        });
        y -= row.height;
      };
      const header = lay(head, false);
      const drawHead = () => { draw(header, true); rule(y, 0.4, 0.8); };
      room(header.height + 40);
      drawHead();
      for (const r of rows) {
        const row = lay(r.cells, !!r.total);
        if (room(row.height)) drawHead();
        if (r.total) rule(y, 0.4, 0.8);
        draw(row, false);
        rule(y, 0.85, 0.5);
      }
      y -= 6;
    },
    /** @returns {Uint8Array} */
    bytes() {
      /** @type {string[]} */
      const objects = [];
      const kids = pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ');
      const font = (/** @type {string} */ name) => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`;
      const utf16 = [...`\ufeff${title}`].flatMap((c) => c.split('')).map((c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('');
      objects.push('<< /Type /Catalog /Pages 2 0 R /Lang (de-DE) /ViewerPreferences << /DisplayDocTitle true >> >>',
        `<< /Type /Pages /Count ${pages.length} /Kids [${kids}] /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> >>`,
        font('Helvetica'), font('Helvetica-Bold'), `<< /Title <${utf16}> /Creator (OpenMixedRation) >>`);
      pages.forEach((page, i) => {
        /** @type {string[]} */
        const foot = [];
        const no = `Seite ${i + 1} von ${pages.length}`;
        put(foot, footer, PAGE.margin, 32, 8, { grey: true });
        put(foot, no, PAGE.width - PAGE.margin - textWidth(no, 8), 32, 8, { grey: true });
        const stream = [...page, ...foot].join('\n');
        objects.push(`<< /Type /Page /Parent 2 0 R /Contents ${7 + i * 2} 0 R >>`, `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      });
      // Nur ASCII: Länge des Textes = Länge der Datei
      let out = '%PDF-1.4\n';
      const offsets = objects.map((o, i) => { const at = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
      const xref = out.length;
      out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
      return new TextEncoder().encode(out);
    },
  };
  return doc;
}
