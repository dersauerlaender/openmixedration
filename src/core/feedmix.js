// Mischfutter: Text vom Lieferschein auslesen und Nährstoffe aus der Zusammensetzung rechnen. Lieferscheine nennen meist nur Rohnährstoffe und NEL;
// Energie (ME) und dünndarmverdauliches Protein nach GfE 2023 ergeben sich aus den Bestandteilen und der Futterwerttabelle.

/** @typedef {import('./feedtable.js').FeedValues} FeedValues */
/** @typedef {import('./feedtable.js').FeedTableEntry} FeedTableEntry */
/** @typedef {keyof FeedValues} FeedValueKey */

/**
 * @typedef {Object} FeedComponent Bestandteil eines Mischfutters
 * @property {number} percent Anteil am Futter in % (wie auf dem Lieferschein, Frischmasse)
 * @property {string} name wie auf dem Lieferschein
 * @property {{id:string, name:string, dmFraction?:number, values:FeedValues}} [entry] zugeordneter Eintrag mit seinen Werten; fehlt = ohne Werte
 */

/** Mineralische Bestandteile: Gehalte aus der chemischen Formel, g je kg. Keine organische Masse, daher ohne Energie und Eiweiß. */
const mineral = (/** @type {string} */ id, /** @type {string} */ name, /** @type {FeedValues} */ values) => ({
  id: `@${id}`, name, dmFraction: 1,
  values: { ash: 1000, cp: 0, fat: 0, starch: 0, resistantStarch: 0, sugar: 0, andfom: 0, adfom: 0, ge: 0, me: 0, sidP: 0, rmd: 0, sidLys: 0, sidMet: 0, ca: 0, p: 0, mg: 0, na: 0, k: 0, cl: 0, s: 0, dcab: 43.5 * (values.na ?? 0) - 28.2 * (values.cl ?? 0), ...values },
});
export const MINERAL_ENTRIES = [
  mineral('CaCO3', 'Calciumcarbonat (Futterkalk)', { ca: 400 }),
  mineral('NaCl', 'Natriumchlorid (Viehsalz)', { na: 393, cl: 607 }),
  mineral('MgO', 'Magnesiumoxid', { mg: 603 }),
  mineral('NaHCO3', 'Natriumbicarbonat', { na: 274 }),
];

/** Ab diesem bekannten Anteil wird gerechnet */
export const MIN_KNOWN_PERCENT = 90;

// ---------- Text auslesen ----------

const NUMBER = '(\\d{1,3}(?:[.,]\\d+)?)';
const VALUE_NAMES = /** @type {[FeedValueKey, string][]} */ ([['cp', 'Rohprotein'], ['fat', 'Rohfett|Rohöle und -fette'], ['crudeFibre', 'Rohfaser'], ['ash', 'Rohasche'], ['starch', 'Stärke'], ['sugar', 'Gesamtzucker|Zucker'],
  ['ca', 'Calcium|Kalzium'], ['p', 'Phosphor'], ['na', 'Natrium'], ['mg', 'Magnesium']]);
const toNumber = (/** @type {string} */ s) => Number(s.replace(',', '.'));
/** Name muss hier enden: „Natrium“, nicht „Natriumchlorid“ */
const END = '(?![\\wäöüß])';

/** Zugesetzte Spurenelemente in mg je kg Futter, mehrere Verbindungen eines Elements zusammen („62 mg Kupfer als …, 42 mg Kupfer als …“) @param {string} text */
function parseAdditives(text) {
  /** @type {Partial<Record<'cu'|'zn'|'mn'|'se', number>>} */
  const out = {};
  const names = /** @type {Record<string, 'cu'|'zn'|'mn'|'se'>} */ ({ kupfer: 'cu', zink: 'zn', mangan: 'mn', selen: 'se' });
  for (const m of text.matchAll(/([1-9]\d{0,2}(?:[ .]\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)\s*mg\s+[^\d,;]{0,20}?(Kupfer|Zink|Mangan|Selen)/gi)) {
    const x = /^[1-9]\d{0,2}(?:[ .]\d{3})+/.test(m[1]) ? toNumber(m[1].replace(/[ .]/g, '')) : toNumber(m[1]);
    const key = names[m[2].toLowerCase()];
    out[key] = Math.round(((out[key] ?? 0) + x) * 1000) / 1000;
  }
  return out;
}

/** Höchstanteil laut Fütterungshinweis („nur bis 20 % der Ration“) @param {string} text */
function parseMaxPercent(text) {
  const m = /(?:bis(?:\s+zu)?|höchstens|maximal|max\.?)\s+(\d{1,3}(?:[.,]\d+)?)\s*%\s+(?:(?:der|an\s+der)\s+(?:Trockenmasse|Trockensubstanz|TM|TS)\s+)?(?:in\s+)?(?:der|zur)\s+(?:gesamten\s+|täglichen\s+)?(?:Gesamt-?|Tages-?|Futter-?)?ration/i.exec(text);
  const x = m ? toNumber(m[1]) : NaN;
  return x > 0 && x <= 100 ? x : undefined;
}

/**
 * Höchstmenge laut Fütterungshinweis in kg FM je Tier und Tag („max. 5 kg je Tier und Tag“, „nicht mehr als 200 g je Kuh und Tag“). Nur mit einem Wort für die Obergrenze: „150 g je Tier und Tag“ und „100 bis 200 g“
 * sind Empfehlungen. Stehen mehrere verschiedene da, etwa für Kühe und Jungvieh, bleibt es offen. @param {string} text
 */
function parseMaxFmKg(text) {
  const re = /(?<!\d\s*(?:kg|g)?\s*)(?:bis(?:\s+zu)?|höchstens|maximal|max\.?|nicht\s+mehr\s+als)\s+(\d{1,4}(?:[.,]\d+)?)\s*(kg|g)\s+(?:(?:je|pro)\s+(?:Tier|Kuh|Milchkuh|Rind)\s*(?:und|\/|je|pro)\s*Tag|(?:je|pro)\s+(?:Tier|Kuh|Milchkuh|Rind)\s+täglich|(?:täglich|am\s+Tag|(?:je|pro)\s+Tag)\s+(?:und|je|pro)\s+(?:Tier|Kuh|Milchkuh|Rind))(?![\wäöüß])/gi;
  const found = new Set([...text.matchAll(re)].map((m) => (m[2].toLowerCase() === 'g' ? toNumber(m[1]) / 1000 : toNumber(m[1]))));
  const x = found.size === 1 ? [...found][0] : NaN;
  return x > 0 && x <= 100 ? x : undefined;
}

/** Steht die Zahl vor dem Namen („18 % Rohprotein“) oder dahinter („Rohprotein 18 %“)? @param {string} text @param {string} names */
function numberFirst(text, names) {
  const before = text.search(new RegExp(`${NUMBER}\\s*%\\s*(?:${names})${END}`, 'i'));
  const after = text.search(new RegExp(`(?:${names})${END}\\s*:?\\s*${NUMBER}\\s*%`, 'i'));
  return after < 0 || (before >= 0 && before < after);
}

/**
 * Text eines Lieferscheins oder Sackanhängers auslesen: Gehalte und Zusammensetzung. Was nicht erkannt wird, fehlt im Ergebnis.
 * @param {string} text
 * @returns {{values: Partial<Record<FeedValueKey, number>>, components: {percent:number, name:string}[], date?:string, additives:Partial<Record<'cu'|'zn'|'mn'|'se', number>>, maxPercent?:number, maxFmKg?:number}} Werte wie gedruckt (% bzw. MJ, g und mg je kg Futter)
 */
export function parseLabelText(text) {
  const all = text.replace(/\u00a0/g, ' ');
  const heading = [...all.matchAll(/Zusammensetzung\s*:/gi)].at(-1);
  const start = heading ? Number(heading.index) + heading[0].length : -1;
  const analytic = heading ? all.slice(0, heading.index) : all;
  /** @type {Partial<Record<FeedValueKey, number>>} */
  const values = {};
  const names = VALUE_NAMES.map(([, n]) => n).join('|');
  const first = numberFirst(analytic, names);
  for (const [key, name] of VALUE_NAMES) {
    const m = new RegExp(first ? `${NUMBER}\\s*%\\s*(?:${name})${END}` : `(?:${name})${END}\\s*:?\\s*${NUMBER}\\s*%`, 'i').exec(analytic);
    if (m) values[key] = toNumber(m[1]);
  }
  for (const [key, unit, name] of /** @type {[FeedValueKey, string, string][]} */ ([['nel', 'MJ', 'NEL'], ['me', 'MJ', 'ME'], ['nxp', 'g', 'nXP'], ['sidP', 'g', 'sidP']])) {
    const m = new RegExp(`${NUMBER}\\s*${unit}\\s*${name}\\b`, 'i').exec(all) ?? new RegExp(`\\b${name}\\s*:?\\s*${NUMBER}\\s*${unit}\\b`, 'i').exec(all);
    if (m) values[key] = toNumber(m[1]);
  }
  // Ohne Überschrift ist der Text die Zusammensetzung selbst, sofern er keine Gehalte nennt
  const list = heading ? all.slice(start) : Object.keys(values).length ? '' : all;
  const date = deliveryDate(all);
  const maxPercent = parseMaxPercent(all.replace(/\s+/g, ' '));
  const maxFmKg = parseMaxFmKg(all.replace(/\s+/g, ' '));
  return { values, components: parseComposition(list.split(/Fütterungshinweis|Zusatzstoffe|Analytische|Hinweis|Nettomasse|Hersteller/i)[0]), ...(date ? { date } : {}), additives: parseAdditives(all), ...(maxPercent === undefined ? {} : { maxPercent }), ...(maxFmKg === undefined ? {} : { maxFmKg }) };
}

/** Lieferdatum: das häufigste Datum, bei Gleichstand das früheste (Haltbarkeit steht nur einmal und liegt später) @param {string} text */
function deliveryDate(text) {
  /** @type {Map<string, number>} */
  const count = new Map();
  for (const m of text.replace(/halt\s*bar\s*bis\s*:?\s*\d{1,2}\.\d{1,2}\.\d{2,4}/gi, '').matchAll(/(?<!\d)(\d{2})\.(\d{2})\.(20\d{2})(?!\d)/g)) {
    const day = `${m[3]}-${m[2]}-${m[1]}`;
    if (!Number.isNaN(Date.parse(`${day}T12:00:00Z`))) count.set(day, (count.get(day) ?? 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0];
}

/** „38,1 % Mais, 27,5 % Rapsextraktionsschrot, geschützt“ oder „Mais 38,1 %, …“ @param {string} text */
function parseComposition(text) {
  const parts = [...text.matchAll(new RegExp(`${NUMBER}\\s*%`, 'g'))];
  const clean = (/** @type {string} */ s) => s.replace(/\s+/g, ' ').replace(/^[\s,;:.]+|[\s,;:.]+$/g, '');
  const leading = parts.length > 0 && clean(text.slice(0, parts[0].index)) !== '';
  return parts.map((m, i) => {
    const at = Number(m.index);
    const name = leading ? text.slice(i ? Number(parts[i - 1].index) + parts[i - 1][0].length : 0, at) : text.slice(at + m[0].length, parts[i + 1]?.index);
    return { percent: toNumber(m[1]), name: clean(name) };
  }).filter((c) => c.name && c.percent > 0 && c.percent <= 100);
}

// ---------- Bestandteile zuordnen ----------

/** Name auf dem Lieferschein (klein, ohne Leerzeichen) → Mineral oder Name in der Tabelle; die erste passende Zeile gilt */
const RULES = /** @type {[RegExp, RegExp|string][]} */ ([
  [/calciumcarbonat|kalziumkarbonat|kohlensaurerfutterkalk|futterkalk/, '@CaCO3'], [/natriumchlorid|viehsalz/, '@NaCl'], [/magnesiumoxid/, '@MgO'], [/natriumbicarbonat|natriumbikarbonat|natriumhydrogencarbonat/, '@NaHCO3'],
  [/raps.*extraktions?schrot.*(geschützt|pansenstabil|behandelt)|geschützt.*raps.*schrot/, /^rapsextraktionsschrot, gezielt/], [/raps(extraktions?)?schrot/, /^rapsextraktionsschrot unbehandelt$/],
  [/raps(presskuchen|kuchen|expeller)/, /^rapskuchen/], [/rapsöl/, /^rapsöl/], [/rapssaat/, /^rapssaat/],
  [/soja.*schrot.*(geschützt|pansenstabil|behandelt)/, /^sojaextraktionsschrot, gezielt/], [/soja.*schrot.*(geschält|entschält)/, /^sojaextraktionsschrot aus geschälter/], [/soja(bohnen)?schalen/, /^sojabohnenschalen/],
  [/soja.*schrot/, /^sojaextraktionsschrot unbehandelt$/], [/soja(bohnen)?(press)?kuchen|soja.*expeller/, /^sojabohnenpresskuchen/], [/sojaöl/, /^sojaöl/], [/sojabohne/, /^sojabohne$/],
  [/sonnenblumen.*schrot/, /^sonnenblumenextraktionsschrot, teilgeschälte/], [/sonnenblumen.*(kuchen|expeller)/, /^sonnenblumenpresskuchen/],
  [/mais.*(schlempe|ddgs)/, ''], [/schlempe|ddgs/, /^getreidetrockenschlempe/], [/melasseschnitzel|trockenschnitzel|rübenschnitzel/, /^melasseschnitzel/],
  [/weizenkleber/, /^weizenkleberfutter/], [/maiskleberfutter|maiskleberfeed/, /^maiskleberfutter/], [/weizengrie(ß|ss)kleie/, /^weizengrießkleie/], [/weizenkleie/, /^weizenkleie/], [/roggenkleie/, /^roggenkleie/],
  [/haferschälkleie|haferschalen/, /^haferschälkleie/], [/malzkeime/, /^malzkeime/], [/palmkern/, /^palmkernkuchen/], [/kokos/, /^kokospresskuchen/], [/leinextraktions?schrot/, /^leinextraktionsschrot/],
  [/lein(kuchen|expeller)/, /^leinkuchen/], [/leinsa/, /^leinsamen/], [/zuckerrohrmelasse/, /^melasse, zuckerrohr/], [/melasse/, /^melasse, zuckerrübe/], [/vinasse/, /^zuckerrübenvinasse/], [/harnstoff/, /^futterharnstoff/],
  [/zitrus/, /^zitrustrester/], [/kartoffel(eiweiß|protein)/, /^kartoffel(eiweiß|protein)/], [/ackerbohnen/, /^ackerbohnen$/], [/erbsen/, /^erbsen$/], [/lupine.*weiß|weiße.*lupine/, /^süßlupinen, weiß/], [/lupine/, /^süßlupinen, blau/],
  [/propylenglykol/, /^propylenglykol/], [/(mais|weizen|roggen|gersten?|hafer)(keim|stärke|schalen|öl|mehl)/, ''], [/^(körner)?mais/, /^körnermais/], [/^(winter|futter)?weizen/, /^weizen$/], [/gerste/, /^gerste$/],
  [/triticale/, /^triticale/], [/^roggen/, /^roggen$/], [/^hafer/, /^hafer$/],
]);

/**
 * Eintrag für einen Bestandteil. Zeilenumbrüche mitten im Wort stören nicht. Was nicht sicher passt (z. B. Molke), bleibt ohne Zuordnung.
 * @param {string} name @param {FeedTableEntry[]} entries @returns {FeedComponent['entry']}
 */
export function matchComponent(name, entries) {
  const compact = name.toLocaleLowerCase('de').replace(/[\s-]+/g, '');
  const target = RULES.find(([re]) => re.test(compact))?.[1];
  if (!target) return undefined;
  if (typeof target === 'string') return MINERAL_ENTRIES.find((e) => e.id === target);
  const found = entries.filter((e) => target.test(e.name.toLocaleLowerCase('de')));
  // Im Mischfutter steckt getrocknete Ware (Maiskleberfutter gibt es auch siliert)
  const e = found.find((x) => /trocken/i.test(x.conservation ?? '')) ?? found[0];
  return e && componentEntry(e);
}

/** Tabelleneintrag als Teil eines Mischfutters @param {{id:string, name:string, dmFraction?:number, values:FeedValues}} e */
export const componentEntry = (e) => ({ id: e.id, name: e.name, dmFraction: e.dmFraction, values: { ...e.values } });

// ---------- Rechnen ----------

/**
 * Passagerate in %/h beim Futteraufnahmeniveau; die Futterart ergibt sich aus der Rate bei Erhaltung: Grobfutter 2,6, Saftfutter 2,9, Kraftfutter 3,5
 * @param {number} rate @param {number} fan
 */
export const passageRateAt = (rate, fan) => (rate < 2.75 ? 1.7286 + 0.8857 * fan : rate < 3.2 ? 1.9607 + 0.9643 * fan : 2.2357 + 1.2429 * fan);

/**
 * Effektiver Abbau des Rohproteins in %, aus den Abbauwerten genauer als die gerundete Angabe
 * @param {FeedValues} v @param {number} [fan] Futteraufnahmeniveau; ohne Angabe wie in der Tabelle (Erhaltung)
 */
export function degradationOf(v, fan) {
  const { degA: a, degB: b, degC: c } = v;
  const k = v.passageRate === undefined || fan === undefined ? v.passageRate : passageRateAt(v.passageRate, fan);
  if (a === undefined || b === undefined || c === undefined || k === undefined || !(c + k > 0)) return v.edg;
  return a + ((b * c) / (c + k)) * Math.exp((-k * (v.degLag ?? 0)) / 100);
}

/** Ob sich der Abbau aufs Futteraufnahmeniveau umrechnen lässt; mit der fertigen Angabe allein geht es nur bei vollem Abbau @param {FeedValues} v */
export const degradationScales = (v) => [v.degA, v.degB, v.degC, v.passageRate].every((x) => x !== undefined) || (v.edg ?? 0) >= 100;

/** Dasselbe für ein Mischfutter: Bis zu einem Zehntel des Rohproteins darf ohne Abbauwerte sein, wie bei den übrigen Werten @param {FeedComponent[]} components */
export function mixDegradationScales(components) {
  const parts = components.flatMap((c) => (c.entry ? [{ protein: c.percent * (c.entry.dmFraction ?? 0.88) * (c.entry.values.cp ?? 0), v: c.entry.values }] : []));
  const sum = (/** @type {typeof parts} */ list) => list.reduce((s, p) => s + p.protein, 0);
  return sum(parts.filter((p) => !degradationScales(p.v))) <= sum(parts) * 0.1;
}

/** Nach Trockenmasse gemittelt */
const BY_DM = /** @type {const} */ (['ge', 'me', 'sidP', 'rmd', 'cp', 'fat', 'ash', 'starch', 'resistantStarch', 'sugar', 'andfom', 'adfom', 'ca', 'p', 'mg', 'na', 'k', 'cl', 's', 'dcab', 'cu', 'zn', 'mn', 'fe', 'se', 'sidLys', 'sidMet']);

/**
 * Werte eines Mischfutters je kg TM aus seinen Bestandteilen. Verdaulichkeiten zählen nach der Menge, auf die sie sich beziehen (organische Masse,
 * Faser, Rohprotein, UDP). Ein Wert entfällt, wenn er bei mehr als einem Zehntel der Mischung unbekannt ist.
 * @param {FeedComponent[]} components @param {number} [fan] Futteraufnahmeniveau für den Abbau des Rohproteins
 * @returns {{sum:number, known:number, values?:FeedValues}} sum: Summe der Anteile, known: davon mit Werten, je in %; ohne `values` ist zu wenig bekannt
 */
export function mixValues(components, fan) {
  const sum = components.reduce((s, c) => s + c.percent, 0);
  const parts = components.flatMap((c) => (c.entry ? [{ percent: c.percent, dm: c.percent * (c.entry.dmFraction ?? 0.88), v: c.entry.values }] : []));
  const known = parts.reduce((s, p) => s + p.percent, 0);
  if (known < MIN_KNOWN_PERCENT) return { sum, known };
  /** @type {FeedValues} */
  const values = {};
  /** @param {(p: typeof parts[number]) => number|undefined} valueOf @param {(p: typeof parts[number]) => number} weightOf */
  const mean = (valueOf, weightOf) => {
    let total = 0;
    let missing = 0;
    let weighted = 0;
    for (const p of parts) {
      const w = weightOf(p);
      const x = valueOf(p);
      total += w;
      if (x === undefined) missing += w; else weighted += w * x;
    }
    return total > 0 && missing <= total * 0.1 ? weighted / (total - missing) : undefined;
  };
  const put = (/** @type {FeedValueKey} */ key, /** @type {number|undefined} */ x) => { if (x !== undefined) values[key] = x; };
  for (const key of BY_DM) put(key, mean((p) => p.v[key], (p) => p.dm));
  put('omd', mean((p) => p.v.omd, (p) => p.dm * (1000 - (p.v.ash ?? 0))));
  put('ndfd', mean((p) => p.v.ndfd, (p) => p.dm * (p.v.andfom ?? 0)));
  const protein = (/** @type {typeof parts[number]} */ p) => p.dm * (p.v.cp ?? 0);
  put('edg', mean((p) => degradationOf(p.v, fan), protein));
  put('siDUdp', mean((p) => p.v.siDUdp, (p) => protein(p) * (100 - (degradationOf(p.v, fan) ?? 100))));
  return { sum, known, values };
}

/** Speicherform: nur vollständige Zeilen @param {{percent?:number, name:string, entry?:FeedComponent['entry']|null}[]|undefined} rows @returns {FeedComponent[]|undefined} */
export function cleanComponents(rows) {
  const out = (rows ?? []).filter((c) => Number.isFinite(c.percent) && Number(c.percent) !== 0).map((c) => ({ percent: Number(c.percent), name: c.name, ...(c.entry ? { entry: c.entry } : {}) }));
  return out.length ? out : undefined;
}
