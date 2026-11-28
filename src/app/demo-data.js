// Beispieldaten für die Vorschau, solange es noch keine Stammdatenpflege gibt.
// Ration der Laktierenden, wie sie bisher in der alten App lief. TS-Gehalte außer Gras 2. Schnitt sind angenommen.

/** @type {Record<string, import('../core/types.js').Feed>} */
export const demoFeeds = {
  fhk: { id: 'fhk', name: 'Frischhaltekonzentrat', dmFraction: 0.9 },
  gras2: { id: 'gras2', name: 'Gras 2. Schnitt', dmFraction: 0.285 },
  ps: { id: 'ps', name: 'Pressschnitzel', dmFraction: 0.22 },
  af: { id: 'af', name: 'Ausgleichsfutter', dmFraction: 0.88 },
};

const fmGroup60 = (value) => ({ value, basis: /** @type {const} */ ('fm'), per: /** @type {const} */ ('group'), referenceAnimalCount: 60 });

/** @type {import('../core/types.js').Ration} */
export const demoRation = {
  id: 'demo-lakt',
  groupId: 'demo-lakt',
  name: 'Laktierende (Beispiel)',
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
      { kind: 'timer', id: 's7', label: 'Nachmischen', targetSeconds: 600, minSeconds: 540 },
    ],
  },
};
