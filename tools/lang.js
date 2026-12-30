// Übersetzungsdateien pflegen: node tools/lang.js [Sprache …], ohne Angabe alle vorhandenen.
// Legt src/app/lang/<Sprache>.json an oder gleicht sie mit dem Code ab: neue Texte leer dazu, nicht mehr benutzte weg.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { FOOD_LIMITS, GUIDE_FIELDS, GUIDE_GROUPS } from '../src/core/index.js';
import { SETTINGS_SEARCH } from '../src/app/settings-search.js';

const root = new URL('../', import.meta.url);
const read = (/** @type {string} */ f) => readFileSync(new URL(f, root), 'utf8');

/** Dateien, deren feste Meldungen und Prüfhinweise erst bei der Anzeige übersetzt werden (`trMessage`) */
const MESSAGE_FILES = ['src/core/loading.js', 'src/core/unloading.js', 'src/core/trough.js', 'src/core/wagon.js', 'src/core/bales.js', 'src/core/stock.js', 'src/core/dm.js', 'src/core/mixdm.js', 'src/app/loading-actions.js', 'src/app/feeding-start.js', 'src/app/wagon-actions.js', 'src/app/bale-actions.js', 'src/core/manual.js', 'src/app/manual-actions.js', 'src/app/feeding-actions.js',
  'src/core/silo.js', 'src/core/consumption.js', 'src/core/supplements.js', 'src/core/masterdata.js', 'src/core/appointment.js', 'src/core/analysis.js', 'src/core/milk.js', 'src/core/milkcontents.js', 'src/core/robotimport.js', 'src/core/weather.js',
  'src/core/farmsetup.js', 'src/core/amountlimits.js', 'src/core/backup.js', 'src/core/thresholds.js', 'src/core/nutrientguide.js', 'src/core/mixrules.js', 'src/core/foldersync.js', 'src/core/relay.js', 'src/core/relaycode.js',
  'src/core/balerations.js', 'src/core/feedtable.js', 'src/core/nutrients.js', 'src/core/pasture.js', 'src/core/rationedit.js', 'src/core/rationnutrients.js'];
/** Dateien mit festen Listen, deren Bezeichnungen (`label: '…'`) bei der Anzeige übersetzt werden (`trMessage`) */
const LABEL_FILES = ['src/core/analysis.js'];
/** Feste Listen, die erst bei der Anzeige übersetzt werden, und Prüfhinweise, die der Kern zusammensetzt */
const listTexts = () => [
  ...SETTINGS_SEARCH.flatMap((e) => [e.title, ...e.where.split(' › '), e.words]),
  // Quellenangaben sind Titel und bleiben, wie sie sind
  ...FOOD_LIMITS.map((l) => l.name),
  ...GUIDE_GROUPS.flatMap((g) => [g.name, g.unit]), 'eigene Festlegung der App', ...GUIDE_FIELDS.flatMap((f) => [f.row, f.label]),
  // Übliche Höchstmenge neben einem Futtermittel (`limitHint`)
  ...['', 'Getreide zusammen '].flatMap((x) => [`${x}bis {1} kg FM oder {2} % der TM`, `${x}bis {1} kg FM`, `${x}bis {1} % der TM`]),
  'Tagesmenge 0 bis 100 kg FM.', 'Anteil 0 bis 100 %.', 'Bitte einen Wert eintragen.', 'Der Wert muss größer als 0 und höchstens {1} sein.', 'Der Wert muss zwischen {1} und {2} liegen.', 'Der Mindestwert ist größer als der Höchstwert.',
];

const unquote = (/** @type {string} */ s) => s.replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\n/g, '\n').replace(/\\(.)/g, '$1');

/** Alle deutschen Texte, die übersetzt werden können, in der Reihenfolge im Code */
export function usedTexts() {
  const found = new Set();
  const collect = (/** @type {string} */ f, /** @type {RegExp} */ re) => { for (const m of read(f).matchAll(re)) found.add(unquote(m[1])); };
  for (const f of readdirSync(new URL('src/app', root)).filter((x) => x.endsWith('.js') && x !== 'i18n.js').sort()) collect(`src/app/${f}`, /\btr\('((?:[^'\\]|\\.)*)'/g);
  for (const f of MESSAGE_FILES) collect(f, /(?:new Error\(|problems\.push\(|\.problems = \[|return \[|\[\.\.\.problems, |state\.message = )'((?:[^'\\]|\\.)*)'/g);
  // Zwei Fassungen einer Meldung: problems.push(x ? 'eine' : 'andere')
  for (const f of MESSAGE_FILES) for (const m of read(f).matchAll(/problems\.push\([^'\n]+\? '((?:[^'\\]|\\.)*)' : '((?:[^'\\]|\\.)*)'\)/g)) { found.add(unquote(m[1])); found.add(unquote(m[2])); }
  for (const f of LABEL_FILES) collect(f, /\blabel: '((?:[^'\\]|\\.)*)'/g);
  // Ersatzliste: x ? [] : ['Meldung']
  for (const f of MESSAGE_FILES) collect(f, /: \['([A-ZÄÖÜ](?:[^'\\]|\\.)*)'\]/g);
  // Mit Abschnitt: add('amount', 'Meldung'), auch zwei Fassungen
  for (const f of MESSAGE_FILES) collect(f, /\badd\('\w+', '((?:[^'\\]|\\.)*)'\)/g);
  // Mit Werten: problems.push(`Schritt ${i + 1}: …`) wird zu „Schritt {1}: …“ (Gegenstück: `trMessage`)
  for (const f of MESSAGE_FILES) for (const m of read(f).matchAll(/(?:problems\.push\(|\badd\('\w+', |new Error\()`((?:[^`$]|\$\{[^`{}]*\})*)`\)/g)) {
    let n = 0;
    const text = m[1].replace(/\$\{[^}]*\}/g, () => `{${++n}}`);
    // Nur Platzhalter und Satzzeichen („{1}: {2}.“) würde auf jede Meldung passen
    if (n && /[A-Za-zÄÖÜäöü]/.test(text.replace(/\{\d+\}/g, ''))) found.add(text);
  }
  for (const t of listTexts()) found.add(t);
  return [...found];
}

/** Aufrufe von `tr` ohne festen Text; die fände das Werkzeug nicht. Für Meldungen gibt es `trMessage` */
export function dynamicCalls() {
  return readdirSync(new URL('src/app', root)).filter((f) => f.endsWith('.js') && f !== 'i18n.js')
    .flatMap((f) => [...read(`src/app/${f}`).matchAll(/\btr\((?!')[^)]*\)/g)].map((m) => `${f}: ${m[0]}`));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = new URL('src/app/lang/', root);
  const langs = process.argv.length > 2 ? process.argv.slice(2) : readdirSync(dir).map((f) => f.replace(/\.json$/, ''));
  const texts = usedTexts();
  for (const lang of langs) {
    if (!/^[a-z]{2}$/.test(lang)) throw new Error(`Sprache als zwei Kleinbuchstaben angeben, z. B. pl (nicht „${lang}“)`);
    const file = new URL(`${lang}.json`, dir);
    const old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
    writeFileSync(file, `${JSON.stringify(Object.fromEntries(texts.map((t) => [t, old[t] ?? ''])), null, 2)}\n`);
    console.log(`${lang}: ${texts.filter((t) => old[t]).length} von ${texts.length} Texten übersetzt`);
  }
}
