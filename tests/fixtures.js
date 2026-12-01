// Testdaten. Referenz-Testfall: Laktierende, Fütterung 09.10.26 (siehe docs/agent-referenz.md).
// TS-Gehalte außer Gras 2. Schnitt (28,5 %) sind für die Tests angenommen.

/** @type {Record<string, import('../src/core/types.js').Feed>} */
export const feeds = {
  fhk: { id: 'fhk', name: 'Frischhaltekonzentrat', dmFraction: 0.9 },
  gras2: { id: 'gras2', name: 'Gras 2. Schnitt', dmFraction: 0.285 },
  ps: { id: 'ps', name: 'Pressschnitzel', dmFraction: 0.22 },
  af: { id: 'af', name: 'Ausgleichsfutter', dmFraction: 0.88 },
  reste: { id: 'reste', name: 'Futterreste Milchvieh', dmFraction: 0.35 },
  gras3: { id: 'gras3', name: '3. Schnitt', dmFraction: 0.38 },
  gras5: { id: 'gras5', name: '5. Schnitt', dmFraction: 0.42 },
  ecken: { id: 'ecken', name: 'Grassilage Hauptsilo', dmFraction: 0.28 },
  ballen: { id: 'ballen', name: 'Ballensilage', dmFraction: 0.4 },
  stroh: { id: 'stroh', name: 'Stroh', dmFraction: 0.86 },
};

/**
 * Rinderration mit freier Beladung: Grassilage 300 kg TM für 30 Tiere aus Hauptsilo und Ballensilage
 * in beliebigem Wechsel, danach fest 25 kg FM Stroh.
 * @returns {import('../src/core/types.js').Ration}
 */
export function heiferRation() {
  return {
    id: 'r-rinder',
    groupId: 'g-rinder',
    name: 'Rinder',
    validFrom: '2026-11-01',
    refusalAllowance: 0,
    defaultIntervalHours: 24,
    items: [
      {
        kind: 'category',
        id: 'i-grassilage',
        categoryId: 'c-grassilage',
        target: { value: 300, basis: 'dm', per: 'group', referenceAnimalCount: 30 },
        feeds: [{ feedId: 'ecken' }, { feedId: 'ballen' }],
      },
      { kind: 'feed', id: 'i-stroh', feedId: 'stroh', amount: { value: 25, basis: 'fm', per: 'group', referenceAnimalCount: 30 } },
    ],
    sequence: {
      free: true,
      timing: false,
      steps: [
        { kind: 'load', id: 'r1', itemId: 'i-grassilage', quantity: { type: 'fixed' } },
        { kind: 'load', id: 'r2', itemId: 'i-stroh', quantity: { type: 'fixed' } },
      ],
    },
  };
}

/** Mengenangabe in kg FM für die Gruppe, angelegt für 60 Tiere */
const fmGroup60 = (value) => ({ value, basis: /** @type {const} */ ('fm'), per: /** @type {const} */ ('group'), referenceAnimalCount: 60 });

/**
 * Ration der Laktierenden. Beladereihenfolge wie im Konzept:
 * Grassilage 500–700 kg, Frischhaltekonzentrat, Rest Grassilage, Pressschnitzel, Ausgleichsfutter,
 * Anweisung Mischschnecke, Nachmischen 10 min.
 * @returns {import('../src/core/types.js').Ration}
 */
export function lactatingRation() {
  return {
    id: 'r-lakt',
    groupId: 'g-lakt',
    name: '2. Schnitt 26 Frischhaltekonzentrat',
    validFrom: '2026-08-13',
    refusalAllowance: 0.06,
    defaultIntervalHours: 24,
    items: [
      { kind: 'feed', id: 'i-fhk', feedId: 'fhk', amount: fmGroup60(3.3) },
      { kind: 'feed', id: 'i-gras', feedId: 'gras2', amount: fmGroup60(2358) },
      { kind: 'feed', id: 'i-ps', feedId: 'ps', amount: fmGroup60(840) },
      { kind: 'feed', id: 'i-af', feedId: 'af', amount: fmGroup60(218) },
    ],
    sequence: {
      free: false,
      timing: true,
      steps: [
        { kind: 'load', id: 's1', itemId: 'i-gras', quantity: { type: 'range', minFmKg: 500, maxFmKg: 700 } },
        { kind: 'load', id: 's2', itemId: 'i-fhk', quantity: { type: 'fixed' } },
        { kind: 'load', id: 's3', itemId: 'i-gras', quantity: { type: 'remainder' } },
        { kind: 'load', id: 's4', itemId: 'i-ps', quantity: { type: 'fixed' } },
        { kind: 'load', id: 's5', itemId: 'i-af', quantity: { type: 'fixed' } },
        { kind: 'instruction', id: 's6', text: 'Mischschnecke an, Zapfwelle 520 U/min' },
        { kind: 'timer', id: 's7', label: 'Nachmischen', targetSeconds: 600 },
      ],
    },
  };
}

/**
 * Kategorie-Position der Aufzuchtrinder: Grassilage 600 kg TM für die Gruppe (30 Tiere),
 * aktiv Futterreste (max. 100 kg TM), 3. Schnitt (min. 200 kg TM) und 5. Schnitt.
 * @param {{min3?:number, max5?:number}} [opts]
 * @returns {import('../src/core/types.js').CategoryRationItem}
 */
export function heiferGrassItem(opts = {}) {
  const dmGroup30 = (value) => ({ value, basis: /** @type {const} */ ('dm'), per: /** @type {const} */ ('group'), referenceAnimalCount: 30 });
  return {
    kind: 'category',
    id: 'i-grassilage',
    categoryId: 'c-grassilage',
    target: dmGroup30(600),
    feeds: [
      { feedId: 'reste', max: dmGroup30(100) },
      { feedId: 'gras3', min: dmGroup30(opts.min3 ?? 200) },
      opts.max5 === undefined ? { feedId: 'gras5' } : { feedId: 'gras5', max: dmGroup30(opts.max5) },
    ],
  };
}
