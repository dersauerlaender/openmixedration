// Nährstoff-Richtwerte: Vorgaben aus den Fachquellen, in den Einstellungen änderbar (Stammdaten `setting`/`nutrientGuide`, nur Abweichungen).
// Die Werte reisen mit den Kuhdaten (`cow.guide`) durch Bewertung und Vorschläge. Gesetzliche Höchstgehalte gehören nicht dazu.

import { DRY_GUIDE } from './dryguide.js';
import { HEALTH_GUIDE } from './healthindex.js';
import { TRACE_NEED } from './feedlimits.js';
import { MINERAL_NEED, RATION_GUIDE } from './rationnutrients.js';

/** @typedef {{ration:Record<keyof typeof RATION_GUIDE, number>, mineral:typeof MINERAL_NEED, trace:typeof TRACE_NEED, dry:import('./dryguide.js').DryGuide, health:{maxLoss:number}}} NutrientGuide */

/** @type {Readonly<NutrientGuide>} */
export const DEFAULT_GUIDE = Object.freeze({ ration: RATION_GUIDE, mineral: MINERAL_NEED, trace: TRACE_NEED, dry: DRY_GUIDE, health: HEALTH_GUIDE });

const DLG = 'DLG-Information 1/2025';
const GRUB = 'Gruber Tabelle 2026';
/** Gruppen in der Reihenfolge der Anzeige */
export const GUIDE_GROUPS = /** @type {const} */ ([
  { id: 'structure', herd: 'lactating', name: 'Struktur, Stärke und Zucker', unit: 'Angaben je kg TM', source: DLG },
  { id: 'proteinFat', herd: 'lactating', name: 'Eiweiß im Pansen und Fett', unit: 'Angaben je kg TM', source: `${DLG}, ${GRUB}` },
  { id: 'mineral', herd: 'lactating', name: 'Mengenelemente', unit: 'Bedarf je Kuh und Tag', source: `GfE 2023, ${GRUB}` },
  { id: 'trace', herd: 'lactating', name: 'Spurenelemente, Empfehlung', unit: 'Angaben je kg TM', source: GRUB },
  { id: 'health', herd: 'lactating', name: 'Gesundheitsindex bei Vorschlägen', unit: 'Angaben in Punkten von 100', source: 'eigene Festlegung der App' },
  { id: 'all', herd: 'dry', name: 'Alle Trockensteher', unit: 'Angaben je kg TM', source: DLG },
  { id: 'early', herd: 'dry', name: 'Frühe Zeit', unit: 'Angaben je kg TM', source: DLG },
  { id: 'close', herd: 'dry', name: 'Vorbereitung', unit: 'Angaben je kg TM', source: `${DLG}, ${GRUB}` },
  { id: 'single', herd: 'dry', name: 'Eine Ration für die ganze Zeit', unit: 'Angaben je kg TM', source: `${DLG}, ${GRUB}` },
]);

/** @typedef {{key:string, group:string, row:string, label:string, unit:string, path:string[], max:number, positive:boolean}} GuideField key: Name in den Stammdaten; row: Nährstoff; label: „mindestens“, „höchstens“ …; positive: 0 ist nicht erlaubt */

const NAMES = /** @type {Record<string, [string, string]>} */ ({ me: ['Energie (ME)', 'MJ'], sidP: ['Dünndarmverdauliches Protein (sidP)', 'g'], rmd: ['Stickstoffbilanz im Pansen (RMD)', 'g\u00a0N'], cp: ['Rohprotein', 'g'], andfom: ['Faser (aNDFom)', 'g'], fibre: ['Faser aus Grob- und Saftfutter', 'g'],
  starch: ['Abbaubare Stärke und Zucker', 'g'], sugar: ['Zucker', 'g'], fat: ['Rohfett', 'g'], ca: ['Kalzium', 'g'], p: ['Phosphor', 'g'], mg: ['Magnesium', 'g'], na: ['Natrium', 'g'], k: ['Kalium', 'g'], cl: ['Chlor', 'g'], s: ['Schwefel', 'g'], dcab: ['DCAB', 'meq'],
  cu: ['Kupfer', 'mg'], zn: ['Zink', 'mg'], mn: ['Mangan', 'mg'], se: ['Selen', 'mg'] });
const upper = (/** @type {string} */ s) => s[0].toUpperCase() + s.slice(1);
/** @param {string} group @param {string} key @param {string} row @param {string} label @param {string} unit @param {string[]} path @param {number} [max] @param {boolean} [positive] @returns {GuideField} */
const field = (group, key, row, label, unit, path, max = 1000, positive = false) => ({ key, group, row, label, unit, path, max, positive });

/** @type {readonly GuideField[]} */
export const GUIDE_FIELDS = Object.freeze([
  field('structure', 'forageMin', 'Grobfutter, Anteil an der TM', 'mindestens', '%', ['ration', 'forageMin'], 100),
  field('structure', 'fibreMin', NAMES.fibre[0], 'mindestens', 'g', ['ration', 'fibreMin']),
  field('structure', 'fibreMinLowStarch', NAMES.fibre[0], 'bei wenig Stärke', 'g', ['ration', 'fibreMinLowStarch']),
  field('structure', 'starchSugarMax', NAMES.starch[0], 'höchstens', 'g', ['ration', 'starchSugarMax'], 1000, true),
  field('structure', 'starchSugarLow', NAMES.starch[0], '„wenig“ heißt bis', 'g', ['ration', 'starchSugarLow']),
  field('structure', 'sugarMax', NAMES.sugar[0], 'höchstens', 'g', ['ration', 'sugarMax'], 1000, true),
  field('proteinFat', 'rmdMax', NAMES.rmd[0], 'höchstens', 'g\u00a0N', ['ration', 'rmdMax'], 50),
  field('proteinFat', 'rmdLowPercent', NAMES.rmd[0], 'Mangel bis', '%', ['ration', 'rmdLowPercent'], 100),
  field('proteinFat', 'fatMax', NAMES.fat[0], 'höchstens', 'g', ['ration', 'fatMax'], 1000, true),
  ...Object.keys(MINERAL_NEED).flatMap((k) => [field('mineral', `${k}Base`, NAMES[k][0], 'je kg TM', 'g', ['mineral', k, '0'], 100), field('mineral', `${k}Milk`, NAMES[k][0], 'dazu je kg Milch', 'g', ['mineral', k, '1'], 20)]),
  ...Object.keys(TRACE_NEED).map((k) => field('trace', `${k}Min`, NAMES[k][0], 'mindestens', 'mg', ['trace', k], 500)),
  field('health', 'healthMaxLoss', 'Gesundheitsindex', 'darf sinken um höchstens', 'Punkte', ['health', 'maxLoss'], 100),
  field('all', 'dryIntakePercent', 'Futteraufnahme', 'mindestens, vom Gewicht', '%', ['dry', 'intakePercent'], 5),
  ...['all', 'early', 'close', 'single'].flatMap((phase) => Object.entries(/** @type {any} */ (DRY_GUIDE)[phase]).flatMap(([k, range]) => Object.keys(/** @type {any} */ (range))
    .map((side) => field(phase, `${phase === 'all' ? 'dry' : phase}${upper(k)}${upper(side)}`, NAMES[k][0], side === 'min' ? 'mindestens' : 'höchstens', NAMES[k][1], ['dry', phase, k, side])))),
]);

const at = (/** @type {any} */ guide, /** @type {string[]} */ path) => path.reduce((x, k) => x[k], guide);
/** Vorgabe eines Feldes @param {GuideField} f @returns {number} */
export const guideDefault = (f) => at(DEFAULT_GUIDE, f.path);

/** Gültige Richtwerte aus den Stammdaten @param {any} master @returns {NutrientGuide} */
export function nutrientGuideOf(master) {
  const saved = master?.setting?.nutrientGuide ?? {};
  const out = JSON.parse(JSON.stringify(DEFAULT_GUIDE));
  for (const f of GUIDE_FIELDS) if (Number.isFinite(saved[f.key])) at(out, f.path.slice(0, -1))[/** @type {string} */ (f.path.at(-1))] = saved[f.key];
  return out;
}

/** Alle Felder als flache Liste für das Formular @param {NutrientGuide} guide @returns {Record<string, number>} */
export const guideValues = (guide) => Object.fromEntries(GUIDE_FIELDS.map((f) => [f.key, at(guide, f.path)]));

/** Formular → Speicherform: nur Abweichungen, `undefined` = Vorgabe @param {Record<string, number>} values @returns {Record<string, number|undefined>} */
export const guideChanges = (values) => Object.fromEntries(GUIDE_FIELDS.map((f) => [f.key, values[f.key] === guideDefault(f) ? undefined : values[f.key]]));

/** @param {Record<string, number|undefined>} values @returns {string[]} */
export function validateGuide(values) {
  const nameOf = (/** @type {GuideField} */ f) => `${GUIDE_GROUPS.find((g) => g.id === f.group)?.name}, ${f.row} (${f.label})`;
  const problems = GUIDE_FIELDS.flatMap((f) => {
    const x = values[f.key];
    // DCAB darf negativ sein
    const min = f.path.includes('dcab') ? -1000 : 0;
    if (typeof x !== 'number' || !Number.isFinite(x)) return [`${nameOf(f)}: Bitte einen Wert eintragen.`];
    if (x < min || x > f.max || (f.positive && x === 0)) return [`${nameOf(f)}: Der Wert muss ${f.positive ? 'größer als 0 und höchstens' : `zwischen ${min} und`} ${f.max} ${f.positive ? 'sein' : 'liegen'}.`];
    return [];
  });
  if (problems.length) return problems;
  const v = /** @type {Record<string, number>} */ (values);
  if (v.fibreMinLowStarch > v.fibreMin) problems.push('Faser: Der Wert bei wenig Stärke darf nicht höher sein als der normale.');
  if (v.starchSugarLow > v.starchSugarMax) problems.push('Stärke und Zucker: „Wenig“ darf nicht über dem Höchstwert liegen.');
  for (const f of GUIDE_FIELDS) {
    if (!f.key.endsWith('Max') || f.path[0] !== 'dry') continue;
    const low = v[f.key.replace(/Max$/, 'Min')];
    if (low !== undefined && low > v[f.key]) problems.push(`${GUIDE_GROUPS.find((g) => g.id === f.group)?.name}, ${f.row}: Der Mindestwert ist größer als der Höchstwert.`);
  }
  return problems;
}
