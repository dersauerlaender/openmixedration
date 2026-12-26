// Laborbericht aus den Tabellenzeilen eines PDF deuten: Werte aus der Spalte „pro kg TS“, TS-Gehalt aus der Originalsubstanz, Probe und Datum.
// Was nicht sicher erkannt wird, fehlt im Ergebnis; der Nutzer prüft vor dem Speichern.

/** @typedef {{x:number, x2:number, text:string}} Cell */
/** @typedef {keyof import('./feedtable.js').FeedValues} FeedValueKey */

/** Bezeichnung im Bericht (klein, ohne Fußnotenzeichen) → Wert; `g`: Gehalt in g, steht er in %, wird umgerechnet */
const ROWS = /** @type {[FeedValueKey, RegExp, 'g'?][]} */ ([
  ['ash', /^rohasche\b/, 'g'], ['cp', /^rohprotein(\s*\((xp|cp|rp)\))?$/, 'g'], ['crudeFibre', /^rohfaser\b/, 'g'], ['fat', /^rohfett\b/, 'g'], ['starch', /^stärke\b/, 'g'], ['sugar', /^(gesamt)?zucker\b/, 'g'],
  ['andfom', /^a?-?ndf(om)?\b/, 'g'], ['adfom', /^adf(om)?\b/, 'g'], ['omd', /verdaulichkeit der organischen|^omd\b/], ['nel', /\bnel\b|netto-?energie/], ['nxp', /nutzbares rohprotein|\bnxp\b/], ['rnb', /ruminale (n|stickstoff)-?\s?bilanz|\brnb\b/],
  ['sidP', /dünndarmverdauliches (roh)?protein|\bsidp\b/], ['rmd', /\brmd\b|ruminale mikrobielle|ruminale rohproteinversorgung/],
  ['ca', /^calcium\b|^kalzium\b/, 'g'], ['p', /^phosphor\b/, 'g'], ['na', /^natrium\b/, 'g'], ['mg', /^magnesium\b/, 'g'], ['k', /^kalium\b/, 'g'], ['cl', /^chlorid?\b/, 'g'], ['s', /^schwefel\b/, 'g'], ['dcab', /^dcab\b|kationen-?\s?anionen/],
  ['cu', /^kupfer\b/], ['zn', /^zink\b/], ['mn', /^mangan\b/], ['fe', /^eisen\b/], ['se', /^selen\b/],
]);
const DRY = /^(trockensubstanz|trockenmasse|ts-?gehalt|tm-?gehalt|ts|tm)\b/;
const HEAD_DRY = /(\bkg|\bin|\bi\.?\s?d\.?|100\s?%|\bje|^)\s*(der\s+)?(ts|tm|trockenmasse|trockensubstanz)\)?$/i;
const HEAD_FRESH = /(\bkg|\bin|\bi\.?\s?d\.?|\bje|^)\s*(der\s+)?(os|fm|frischmasse|frischsubstanz|originalsubstanz|futter)\)?$/i;
const NUMBER = /^-?\d{1,4}([.,]\d+)?$/;
const toNumber = (/** @type {string} */ s) => Number(s.replace(',', '.'));
const mid = (/** @type {Cell} */ c) => (c.x + c.x2) / 2;

/** `TT.MM.JJJJ` irgendwo im Text → ISO @param {string} s */
function dateIn(s) {
  const m = /(?<!\d)(\d{1,2})\.(\d{1,2})\.(20\d{2})(?!\d)/.exec(s);
  const day = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
  return m && !Number.isNaN(Date.parse(`${day}T12:00:00Z`)) ? day : undefined;
}

/** Angabe hinter einer Überschrift, in derselben Zelle („Probenart: Heu“) oder der nächsten @param {Cell[][]} rows @param {RegExp} name */
function after(rows, name) {
  for (const r of rows) for (const [i, c] of r.entries()) {
    const m = name.exec(c.text);
    if (!m) continue;
    const rest = c.text.slice(m[0].length).replace(/^[\s:.]+/, '');
    const text = rest || r[i + 1]?.text || '';
    if (text && !/^keine angabe$/i.test(text)) return text;
  }
  return undefined;
}

/**
 * @param {Cell[][]} rows Tabellenzeilen mit Lage
 * @returns {{values: Partial<Record<FeedValueKey, number>>, dmPercent?:number, date?:string, sample?:string, number?:string, oldMe:boolean}} Werte je kg TS, wie im Bericht;
 *   oldMe: Es gibt nur eine ME ohne Hinweis auf GfE 2023, sie wird nicht übernommen
 */
export function parseLabReport(rows) {
  /** @type {Partial<Record<FeedValueKey, number>>} */
  const values = {};
  let dmPercent, oldMe = false;
  /** Mitte der Spalten @type {number|undefined} */
  let dry;
  /** @type {number|undefined} */
  let fresh;
  for (const r of rows) {
    const numbers = r.slice(1).filter((c) => NUMBER.test(c.text));
    const head = numbers.length ? undefined : r.find((c) => HEAD_DRY.test(c.text));
    if (head && r.length > 1) { dry = mid(head); const f = r.find((c) => HEAD_FRESH.test(c.text)); fresh = f && mid(f); continue; }
    if (dry === undefined || !numbers.length) continue;
    const at = (/** @type {number|undefined} */ column, /** @type {number|undefined} */ other) => {
      if (column === undefined) return undefined;
      const best = numbers.map((c) => ({ c, d: Math.abs(mid(c) - column) })).sort((a, b) => a.d - b.d)[0];
      return best.d <= 40 && (other === undefined || best.d <= Math.abs(mid(best.c) - other)) ? toNumber(best.c.text) : undefined;
    };
    const name = r[0].text.toLowerCase().replace(/[°*¹²³]+/g, '').trim();
    const unit = r.slice(1).find((c) => /^(g|mg|µg|mj|meq|%)/i.test(c.text) && !NUMBER.test(c.text))?.text ?? '';
    if (DRY.test(name)) {
      const x = at(fresh, dry) ?? (fresh === undefined ? at(dry, undefined) : undefined);
      if (x !== undefined && dmPercent === undefined) { const p = /^%/.test(unit) || x <= 100 ? x : x / 10; if (p > 0 && p < 100) dmPercent = Math.round(p * 1000) / 1000; }
      continue;
    }
    const x = at(dry, fresh);
    if (x === undefined) continue;
    if (/umsetzbare energie|^me\b/.test(name)) {
      if (/2023/.test(name)) values.me ??= x; else oldMe = true;
      continue;
    }
    const hit = ROWS.find(([, re]) => re.test(name));
    if (hit && values[hit[0]] === undefined) values[hit[0]] = hit[2] && /^%/.test(unit) ? Math.round(x * 1e4) / 1e3 : x;
  }
  const date = dateIn(after(rows, /^prob(e|en)?-?(n?ahme|enahme)(datum|tag)?\s*(am)?\s*:?/i) ?? '') ?? dateIn(after(rows, /^(probeneingang|eingang(sdatum)?)\s*:?/i) ?? '') ?? dateIn(after(rows, /^(attestdatum|berichtsdatum|datum)\s*:?/i) ?? '');
  const sample = after(rows, /^(probenart|futterart|futtermittel|probenbezeichnung|bezeichnung|material)\s*:/i);
  const number = after(rows, /^(prüfberichts?|berichts?|attest|untersuchungs)-?\s?nr\.?\s*:?/i)?.split(/\s/)[0];
  return { values, ...(dmPercent === undefined ? {} : { dmPercent }), ...(date ? { date } : {}), ...(sample ? { sample } : {}), ...(number ? { number } : {}), oldMe: oldMe && values.me === undefined };
}
