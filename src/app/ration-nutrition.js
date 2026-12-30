// Nährstoffe der Ration und geschätzte Milch, im Rationsformular und in der Eingabehilfe. Nur Darstellung.

import { tr } from './i18n.js';
import { dryGuide, dryHints, MAX_UNKNOWN_SHARE, mineralNeed, perMilkedCow, rationGuideOf, rationHints } from '../core/index.js';
import { herdNote, uncorrectedHtml, uncorrectedNote } from './intake-milk-view.js';
import { moreFields, resultRow } from './form.js';
import { esc } from './home.js';

/** @typedef {NonNullable<ReturnType<typeof import('../core/rationnutrients.js').rationNutrition>>} Nutrition */
/** @typedef {import('../core/rationnutrients.js').Cow} Cow */

const n = (/** @type {number|undefined} */ x, /** @type {number} */ d) => (x === undefined ? '–' : new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }).format(Math.abs(x) < 0.5 * 10 ** -d ? 0 : x));
const plain = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(x);

/**
 * @param {Nutrition|null} r
 * @param {{cow:Cow, lactating:boolean, groupId:string, groupName:string, bodyMassKnown:boolean, recent?:{kg:number, days:number, delivered?:boolean, herd?:import('../core/rationnutrients.js').Herd}, eaten?:{dmKg:number, days:number},
 *   dryPhase?:import('../core/dryguide.js').DryPhase, planDmKg?:number, equalShares?:string[], limits?:ReturnType<typeof import('../core/feedlimits.js').rationLimits>, measured?:{feedId:string, name:string, fmKg:number, plannedFmKg:number, days:number, canTake:boolean}[]}} info measured: Zufütterung, bei der die gemessene statt der geplanten Menge gilt; equalShares: Kategorien mit freiem Verhältnis
 */
export function renderRationNutrition(r, info) {
  const s = nutritionSections(r, info);
  if (!s || !s.table) return s?.intro ?? '';
  return `${s.title}
    ${s.intro}${s.hintLine}
    ${s.alerts}${s.limits ? moreFields(s.limits, { title: tr('Spurenelemente und Höchstgrenzen'), key: 'ration-limits' }) : ''}
    ${moreFields(s.table, { title: tr('Alle Nährstoffe der Ration'), key: 'ration-nutrition' })}
    ${s.help}`;
}

/**
 * Dieselben Inhalte als Zeilen mit Ergebnis, für den Bereich „Bewertung“ am Handy
 * @param {Nutrition|null} r @param {Parameters<typeof renderRationNutrition>[1]} info
 * @returns {{alerts:string, milk:string, guide:string, limits:string}|null} null ohne Nährstoffe; alerts steht immer offen
 */
export function renderNutritionRows(r, info) {
  const s = nutritionSections(r, info);
  if (!r || !s?.table) return null;
  const m = r.milk && perMilkedCow(r.milk, info.recent?.herd);
  const milk = m ? `${m.limitedBy === 'energy' ? tr('reicht für {kg}\u00a0kg, knapp: Energie', { kg: n(m.kg, 1) }) : tr('reicht für {kg}\u00a0kg, knapp: Eiweiß', { kg: n(m.kg, 1) })}${uncorrectedNote(r)?.major ? tr(', unvollständig gerechnet') : ''}` : info.lactating ? tr('nicht berechenbar, Werte fehlen') : tr('{count}\u00a0kg TM je Tier', { count: n(r.dmKg, 1) });
  const hints = [...s.hints].map(([key, kind]) => (kind === 'low' ? tr('{name} zu niedrig', { name: HINT_NAMES[key] }) : tr('{name} zu hoch', { name: HINT_NAMES[key] })));
  const judged = info.lactating || info.dryPhase;
  const trace = info.limits?.trace ?? [];
  const names = (/** @type {typeof trace} */ list) => list.map((t) => TRACE_NAMES[t.key]).join(', ');
  const high = trace.filter((t) => t.high), low = info.lactating ? trace.filter((t) => t.low) : [];
  const shares = [...(info.limits?.shares ?? []), ...(info.limits?.amounts ?? [])].filter((x) => x.over);
  const limit = [shares.length ? tr('{name} über der Herstellergrenze', { name: [...new Set(shares.map((x) => x.name))].join(', ') }) : '', high.length ? tr('Hinweis: {name} rechnerisch hoch', { name: names(high) }) : '', low.length ? tr('{name} rechnerisch unter der Empfehlung', { name: names(low) }) : ''].filter(Boolean);
  return {
    alerts: s.over,
    milk: resultRow(info.lactating ? tr('Milch aus dem Futter') : tr('Futteraufnahme'), milk, `${s.intro}${s.help}`, 'rating-milk'),
    guide: resultRow(tr('Nährstoffe und Richtwerte'), hints.length ? hints.join(', ') : judged ? tr('alle bekannten Werte passen') : '', s.table, 'ration-nutrition', hints.length > 0),
    limits: s.limits ? resultRow(tr('Spurenelemente und Höchstgrenzen'), limit.length ? limit.join('; ') : tr('unauffällig'), `${s.notes}${s.limits}`, 'ration-limits', shares.length > 0) : '',
  };
}

/**
 * Nährstoffe je kg TM mit Richtwert und Bewertung, für Anzeige und PDF. Texte ohne Maskierung nötig: Es kommen keine Namen vor.
 * @param {Nutrition} r @param {{lactating:boolean, dryPhase?:import('../core/dryguide.js').DryPhase, cow:Cow}} info
 * @returns {{hints:Map<string, 'low'|'high'>, dry?:ReturnType<typeof dryGuide>, need?:ReturnType<typeof mineralNeed>, rows:{label:string, value:string, guide:string, note?:string, kind?:'low'|'high'}[]}}
 */
export function nutrientRows(r, info) {
  const { bodyMassKg } = info.cow;
  /** @type {Map<string, 'low'|'high'>} */
  const hints = new Map((info.lactating ? rationHints(r) : info.dryPhase ? dryHints(r, info.dryPhase, bodyMassKg) : []).map((h) => [h.key, h.kind]));
  const dry = !info.lactating && info.dryPhase ? dryGuide(r, info.dryPhase, bodyMassKg) : undefined;
  /** Richtwert der Zeile: für Trockensteher aus der Tabelle, sonst der übergebene @param {string} key @param {string} guide @param {string} unit @param {number} d */
  const guideOf = (key, guide, unit, d) => {
    if (info.lactating) return guide;
    const g = dry?.[/** @type {import('../core/dryguide.js').DryKey} */ (key)];
    if (!g) return '';
    return g.min === undefined ? tr('bis {count} {value}', { count: n(g.max, d), value: unit }) : g.max === undefined ? tr('ab {count} {value}', { count: n(g.min, d), value: unit }) : tr('{count} bis {count2} {value}', { count: n(g.min, d), count2: n(g.max, d), value: unit });
  };
  const row = (/** @type {string} */ label, /** @type {number|undefined} */ x, /** @type {string} */ unit, /** @type {number} */ d, /** @type {string} */ key = '', /** @type {string} */ guide = '') => ({ label, value: x === undefined ? '–' : `${n(x, d)} ${unit}`, guide: guideOf(key, guide, unit, d), kind: hints.get(key) });
  const v = r.perKg;
  const g = rationGuideOf(r);
  const need = info.lactating ? mineralNeed(r) : undefined;
  const mineral = (/** @type {string} */ label, /** @type {import('../core/rationnutrients.js').MineralKey} */ key) => row(label, v[key], 'g', 1, key, need ? tr('ab {count} g', { count: n(need[key], 1) }) : '');
  return { hints, dry, need, rows: [
    row(tr('Energie (ME)'), v.me, 'MJ', 1, 'me'),
    row(tr('Dünndarmverdauliches Protein (sidP)'), v.sidP, 'g', 0, 'sidP'),
    row(tr('Stickstoffbilanz im Pansen (RMD)'), v.rmd, 'g N', 1, 'rmd', tr('{count} bis {value} g N', { count: n(r.rmdMin, 1), value: plain(g.rmdMax) })),
    row(tr('Rohprotein'), v.cp, 'g', 0, 'cp'),
    row(tr('Grobfutter, Anteil an der TM'), v.forage, '%', 1, 'forage', tr('ab {value} %', { value: plain(g.forageMin) })),
    row(tr('Faser (aNDFom)'), v.andfom, 'g', 0, 'andfom'),
    row(tr('davon aus Grob- und Saftfutter'), v.fibreFeedNdf, 'g', 0, 'fibre', tr('ab {value} g', { value: plain((v.rumenStarchSugar ?? Infinity) <= g.starchSugarLow ? g.fibreMinLowStarch : g.fibreMin) })),
    row(tr('Stärke'), v.starch, 'g', 0),
    row(tr('Zucker'), v.sugar, 'g', 0, 'sugar', tr('bis {value} g', { value: plain(g.sugarMax) })),
    row(tr('Stärke und Zucker, im Pansen abbaubar'), v.rumenStarchSugar, 'g', 0, 'starch', tr('bis {value} g', { value: plain(g.starchSugarMax) })),
    row(tr('Rohfett'), v.fat, 'g', 0, 'fat', tr('bis {value} g', { value: plain(g.fatMax) })),
    ...(v.nel === undefined ? [] : [row(tr('NEL (älteres System)'), v.nel, 'MJ', 2)]),
    mineral(tr('Kalzium'), 'ca'), mineral(tr('Phosphor'), 'p'), mineral(tr('Magnesium'), 'mg'), mineral(tr('Natrium'), 'na'), mineral(tr('Kalium'), 'k'), mineral(tr('Chlor'), 'cl'), mineral(tr('Schwefel'), 's'),
    ...(v.k === undefined || !v.na ? [] : [{ label: tr('Kalium zu Natrium'), value: `${n(v.k / v.na, 0)} : 1`, guide: '', ...(info.lactating ? { note: tr('günstig etwa 12 : 1') } : {}) }]),
    row('DCAB', v.dcab, 'meq', 0, 'dcab'),
  ] };
}

/** Annahme bei freien Kategorien, für Anzeige und PDF; Namen unmaskiert @param {string[]} [names] */
export const equalShareNote = (names) => (names?.length ? tr('{name}: Das Verhältnis der Futtermittel ist frei. Gerechnet ist mit gleichen Anteilen an der TM. Lädst du anders, weichen die Nährstoffe ab.', { name: names.join(', ') }) : '');

/** Bausteine beider Darstellungen @param {Nutrition|null} r @param {Parameters<typeof renderRationNutrition>[1]} info */
function nutritionSections(r, info) {
  if (!r) return null;
  const title = `<h3>${info.lactating ? tr('Nährstoffe und Milch') : tr('Nährstoffe')}</h3>`;
  const known = r.dmKg - r.unknown.reduce((s, x) => s + x.dmKg, 0);
  const open = `<button class="secondary" data-action="open-view" data-view="nutrients">${tr('Nährstoffe eintragen')}</button>`;
  if (!(known > 0)) return { intro: `${title}<p class="muted small">${tr('Für die Futtermittel dieser Ration sind noch keine Nährstoffe hinterlegt.')}</p>${open}` };
  const missing = r.unknown.length ? `<p class="${r.meMj === undefined || r.sidPG === undefined ? 'message small' : 'muted small'}">${tr('Ohne Werte für ME oder sidP:')} ${r.unknown.map((x) => tr('{name} ({count} kg\u00a0TM)', { name: esc(x.name), count: n(x.dmKg, x.dmKg < 0.1 ? 2 : 1) })).join(', ')}.${r.meMj === undefined || r.sidPG === undefined ? ` ${tr('Geschätzt wird, wenn höchstens {count} % der TM ohne Werte sind.', { count: n(MAX_UNKNOWN_SHARE * 100, 0) })}` : ''}</p>${r.meMj === undefined || r.sidPG === undefined ? open : ''}` : '';
  const tile = (/** @type {string} */ label, /** @type {string} */ value, /** @type {string} */ note = '') => `<div class="tile"><span class="label">${label}</span><strong>${value}</strong>${note ? `<span class="muted small">${note}</span>` : ''}</div>`;
  const m = r.milk && perMilkedCow(r.milk, info.recent?.herd);
  const herd = m ? herdNote(info.recent?.herd) : '';
  const tiles = m ? `<div class="tiles nutrition-tiles">
      ${tile(tr('Milch geschätzt'), `${n(m.kg, 1)} kg`, `${info.cow.assumed && !info.cow.recorded ? '' : `${tr('{count}\u00a0kg ECM', { count: n(m.ecmKg, 1) })} · `}${m.limitedBy === 'energy' ? tr('knapp: Energie') : tr('knapp: Eiweiß')}`)}
      ${tile(info.recent?.delivered ? tr('Zuletzt abgeliefert') : tr('Zuletzt gemolken'), info.recent ? `${n(info.recent.kg, 1)} kg` : '–', info.recent ? `${tr('je Kuh, {days}', { days: info.recent.days === 1 ? tr('1 Tag') : tr('Mittel aus {value} Tagen', { value: info.recent.days }) })}${info.recent.delivered ? tr(', ohne separierte Milch') : ''}` : tr('noch keine Milch eingetragen'))}
      ${tile(tr('Energie reicht für'), `${n(m.fromEnergy, 1)} kg`)}
      ${tile(tr('Eiweiß reicht für'), `${n(m.fromProtein, 1)} kg`)}
    </div>` : '';
  const { cow } = info;
  const cowText = info.lactating ? `${tr('{value} kg je Kuh, Milch mit {percent}\u00a0% Fett und {percent2}\u00a0% Eiweiß', { value: plain(cow.bodyMassKg), percent: plain(cow.fatPercent), percent2: plain(cow.proteinPercent) })}${cow.recorded ? ` (${tr('zuletzt eingetragen unter „Milch“')})` : ''}` : tr('{value} kg je Tier', { value: plain(cow.bodyMassKg) });
  const cowLine = info.lactating || info.bodyMassKnown
    ? `<p class="small">${tr('Gerechnet für {value}', { value: cowText })}${info.lactating && cow.assumed ? ` <strong>${tr('(mit Annahmen, weil Angaben bei der Gruppe fehlen)')}</strong>` : ''}. <button class="link" data-action="edit-group" data-id="${esc(info.groupId)}">${tr('{name} ändern', { name: esc(info.groupName) })}</button></p>` : '';
  const eaten = info.eaten ? `<p class="small">${tr('Zuletzt gefressen:')} <strong>${tr('{count} kg TM', { count: n(info.eaten.dmKg, 1) })}</strong> ${tr('je Tier und Tag ({days}, ohne Futterreste). In dieser Ration sind es {kg} kg.', { days: info.eaten.days === 1 ? tr('1 Tag') : tr('Mittel aus {value} Tagen', { value: info.eaten.days }), kg: n(info.planDmKg ?? r.dmKg, 1) })}</p>` : '';
  const measured = (info.measured ?? []).filter((x) => Math.abs(x.fmKg - x.plannedFmKg) >= 0.05).map((x) => `<p class="small">${tr('{name}: gerechnet mit', { name: esc(x.name) })} <strong>${n(x.fmKg, 1)} kg</strong> ${tr('je Tier und Tag, so viel wurde zuletzt wirklich gefressen ({days}). In der Ration stehen {kg} kg.', { days: x.days === 1 ? tr('1 Tag') : tr('Mittel aus {value} Tagen', { value: x.days }), kg: n(x.plannedFmKg, 1) })}${x.canTake ? ` <button class="link" data-action="ration-take-measured" data-id="${esc(x.feedId)}" data-value="${Math.round(x.fmKg * 10) / 10}">${tr('{count} kg übernehmen', { count: n(x.fmKg, 1) })}</button>` : ''}</p>`).join('');
  const { hints, dry, need, rows } = nutrientRows(r, info);
  const noMinerals = need || dry ? [...new Set(Object.values(r.missing).flat())] : [];
  const main = `<table class="summary compact"><tbody>
      ${rows.map((x) => `<tr><td>${x.label}${x.guide ? `<br><span class="muted small">${tr('Richtwert {value}', { value: x.guide })}</span>` : x.note ? `<br><span class="muted small">${x.note}</span>` : ''}</td><td class="num">${x.value}${x.kind ? `<br><strong class="small nutrition-warn">${x.kind === 'low' ? tr('zu niedrig') : tr('zu hoch')}</strong>` : ''}</td></tr>`).join('')}
    </tbody></table>
    ${noMinerals.length ? `<p class="muted small">${tr('Für {list} fehlen Mineralstoffwerte. Bis sie da sind, meldet die App bei diesen Stoffen kein „zu niedrig“.', { list: noMinerals.map(esc).join(', ') })}</p>` : ''}
    ${need ? `<p class="muted small help-text">${tr('Der Bedarf an Mineralstoffen richtet sich nach der geschätzten Milch: Je mehr Milch die Ration hergibt, desto höher muss der Gehalt sein. Die Vorgabe von 45 g Rohfett gilt ohne geschütztes Fett. Quellen der Vorgaben: GfE 2023, DLG und Gruber Tabelle 2026.')}</p>` : ''}
    ${dry ? `<p class="muted small help-text">${tr('Magnesium: zur Vorbeuge gegen Milchfieber besser 3 bis 4,5 g. Kalium möglichst unter 12 g. Wie viel Kalzium erlaubt ist, hängt an der DCAB: Je niedriger sie ist, desto mehr. Ob die Energie passt, zeigt am besten die Körperkondition der Kühe. Quellen: DLG-Information 1/2025 und Gruber Tabelle 2026. Bei saurer Fütterung (Anionen) gelten andere Werte, dann bitte mit der Beratung planen.')}</p>` : ''}`;
  const drySummary = dry ? `<p class="small">${info.dryPhase === 'early' ? tr('Richtwerte für Trockensteher, frühe Zeit.') : info.dryPhase === 'close' ? tr('Richtwerte für Trockensteher, Vorbereitung.') : tr('Richtwerte für Trockensteher.')}${hints.size ? '' : ` ${tr('Alle bekannten Werte liegen darin.')}`}</p>` : '';
  const l = info.limits ? limitsHtml(info.limits, info.lactating) : { over: '', notes: '', table: '' };
  return {
    title, hints, over: l.over, notes: l.notes, alerts: `${l.over}${l.notes}\n    `, limits: l.table,
    intro: `${tiles}${missing}${uncorrectedHtml(r)}${info.equalShares?.length ? `<p class="muted small">${esc(equalShareNote(info.equalShares))}</p>` : ''}${herd ? `<p class="muted small">${herd}</p>` : ''}${measured}${eaten}${cowLine}${drySummary}`,
    hintLine: hints.size ? `<p class="small">${tr('Außerhalb der Richtwerte:')} ${[...hints].map(([key, kind]) => (kind === 'low' ? tr('{name} zu niedrig', { name: HINT_NAMES[key] }) : tr('{name} zu hoch', { name: HINT_NAMES[key] }))).join(', ')}.</p>` : '',
    table: `<p class="muted small">${tr('Je kg TM, bei {count} kg TM je Tier und Tag.', { count: n(r.dmKg, 1) })}</p>${main}<p class="muted small">${labAdvice()}</p>${info.lactating || dry ? `<button class="secondary" data-action="nutrient-guide-open">${tr('Richtwerte ansehen oder ändern')}</button>` : ''}`,
    help: `<p class="muted small help-text">${info.lactating ? `${tr('Nach GfE 2023, für die geplante Menge ohne Restfutter-Zuschlag. Gibt es für die Zufütterung Ist-Werte, zum Beispiel vom Roboter, zählen sie, bis du die Menge in der Ration änderst. Es zählt der kleinere Wert aus Energie und Eiweiß. Die Schätzung rechnet mit gleichbleibendem Gewicht und ohne Trächtigkeit und Wachstum: Nehmen Kühe ab, geben sie mehr Milch, als das Futter hergibt; wachsende und tragende geben weniger. Fressen sie mehr oder weniger als geplant, stimmt die Zahl ebenfalls nicht.')} ` : `${tr('Nach GfE 2023, für die geplante Menge.')} `}${tr('Bei hoher Futteraufnahme verdauen Tiere das Futter schlechter, deshalb liegt die Energie etwas unter den Werten der einzelnen Futtermittel. Bei der Weide gelten die Nährstoffe, die heute eingetragen sind.')}</p>`,
  };
}

export const TRACE_NAMES = { get cu() { return tr('Kupfer'); }, get zn() { return tr('Zink'); }, get mn() { return tr('Mangan'); }, get se() { return tr('Selen'); } };

/** Steht immer bei den Mineralstoffen, auch im PDF */
export const labAdvice = () => tr('Mineralstoffe aus der Futterwerttabelle sind nur eine Orientierung. Lass dein Futter im Labor untersuchen, bevor du die Mineralstoffe änderst. Auch Laborwerte können innerhalb eines Silos schwanken.');

/** Spurenelemente als Hinweis, Höchstanteile laut Hersteller als Grenze @param {ReturnType<typeof import('../core/feedlimits.js').rationLimits>} l @param {boolean} lactating Empfehlungen gelten für Milchkühe */
function limitsHtml({ trace, shares, amounts }, lactating) {
  if (!trace.length && !shares.length && !amounts.length) return { over: '', notes: '', table: '' };
  const mg = (/** @type {{key:string}} */ t, /** @type {number} */ x) => n(x, t.key === 'se' ? 2 : 0);
  const over = [...shares.filter((s) => s.over).map((s) => tr('{name}: {percent}\u00a0% der Ration, laut Hersteller höchstens {value}\u00a0%.', { name: esc(s.name), percent: n(s.percent, 1), value: plain(s.max) })),
    ...amounts.filter((s) => s.over).map((s) => tr('{name}: {count}\u00a0kg FM je Tier und Tag, laut Hersteller höchstens {value}\u00a0kg.', { name: esc(s.name), count: n(s.fmKg, 2), value: plain(s.max) }))];
  const high = trace.filter((t) => t.high).map((t) => `${t.missing.length ? tr('{name}: rechnerisch mindestens {value}\u00a0mg je kg Futter, der gesetzliche Höchstgehalt mit Zusätzen ist {max}\u00a0mg.', { name: TRACE_NAMES[t.key], value: mg(t, t.mgPerKg), max: mg(t, t.max) }) : tr('{name}: rechnerisch {value}\u00a0mg je kg Futter, der gesetzliche Höchstgehalt mit Zusätzen ist {max}\u00a0mg.', { name: TRACE_NAMES[t.key], value: mg(t, t.mgPerKg), max: mg(t, t.max) })} ${t.high === 'added'
    ? tr('Davon sind {value}\u00a0mg zugesetzt.', { value: mg(t, t.addedPerKg) }) : tr('Ein Zusatz ist nicht eingetragen, dann kommt der Gehalt aus dem Futter selbst. Mehr davon zusetzen ist nicht nötig.')}`);
  const low = lactating ? trace.filter((t) => t.low) : [];
  const missing = [...new Set(trace.flatMap((t) => t.missing))];
  const warn = `<br><strong class="small nutrition-warn">${tr('zu hoch')}</strong>`;
  const note = (/** @type {string} */ text) => `<br><strong class="small">${text}</strong>`;
  return {
    over: over.length ? `<p class="message small"><strong>${tr('Höchstgrenze überschritten')}</strong><br>${over.join('<br>')}</p>` : '',
    notes: `${high.length ? `<p class="small"><strong>${tr('Hinweis: Spurenelemente rechnerisch hoch')}</strong><br>${high.join('<br>')}</p>` : ''}${low.length ? `<p class="small">${tr('Rechnerisch unter der Empfehlung: {list}.', { list: low.map((t) => TRACE_NAMES[t.key]).join(', ') })}</p>` : ''}`,
    table: `${trace.length ? `<table class="summary compact"><thead><tr><th>${tr('mg je kg Futter')}</th><th class="num">${tr('Ration')}</th><th class="num">${tr('Höchstgehalt')}</th></tr></thead><tbody>${trace.map((t) => `<tr><td>${TRACE_NAMES[t.key]}${lactating ? `<br><span class="muted small">${tr('empfohlen ab {count}', { count: n(t.min, t.key === 'se' ? 2 : 0) })}</span>` : ''}</td><td class="num">${t.missing.length ? tr('ab ') : ''}${mg(t, t.mgPerKg)}${lactating && t.low ? note(tr('eher niedrig')) : ''}${t.high ? note(t.high === 'added' ? tr('eher hoch') : tr('von Natur aus hoch')) : ''}</td><td class="num">${mg(t, t.max)}</td></tr>`).join('')}</tbody></table><p class="muted small">${labAdvice()}</p>` : ''}
      ${missing.length ? `<p class="muted small">${tr('„ab“ heißt: Es kann mehr sein. Es fehlen Angaben für {list}. Bei Mischfutter gehören die Zusätze und die Zusammensetzung vom Lieferschein dazu.', { list: missing.map(esc).join(', ') })}</p>` : ''}
      ${shares.length ? `<table class="summary compact"><thead><tr><th>${tr('Anteil an der TM')}</th><th class="num">${tr('Ration')}</th><th class="num">${tr('höchstens')}</th></tr></thead><tbody>${shares.map((s) => `<tr><td>${esc(s.name)}</td><td class="num">${n(s.percent, 1)} %${s.over ? warn : ''}</td><td class="num">${plain(s.max)} %</td></tr>`).join('')}</tbody></table>` : ''}
      ${amounts.length ? `<table class="summary compact"><thead><tr><th>${tr('kg FM je Tier und Tag')}</th><th class="num">${tr('Ration')}</th><th class="num">${tr('höchstens')}</th></tr></thead><tbody>${amounts.map((s) => `<tr><td>${esc(s.name)}</td><td class="num">${n(s.fmKg, 2)}${s.over ? warn : ''}</td><td class="num">${plain(s.max)}</td></tr>`).join('')}</tbody></table>` : ''}
      <p class="muted small help-text">${tr('Spurenelemente sind hier nur Hinweise. Der gesetzliche Höchstgehalt gilt für die ganze Tagesration wiederkäuender Rinder, nicht für ein einzelnes Kraftfutter: je kg Futter mit 88 % TS, Gehalt des Futters und Zusätze zusammen (EU-Verordnungen 2018/1039, 2016/1095, 2017/1490 und 2019/49). Er hängt an den Zusätzen; ohne Zusatz ist ein hoher Gehalt keine Überschreitung. Höchstanteil und Höchstmenge kommen vom Lieferschein. Jod, Kobalt, Vitamine und Futter, das nicht in der Ration steht, prüft die App nicht.')}</p>`,
  };
}

/** @type {Record<string, string>} */
export const HINT_NAMES = { get forage() { return tr('Grobfutteranteil'); }, get rmd() { return tr('Stickstoffbilanz (RMD)'); }, get fibre() { return tr('Faser aus Grob- und Saftfutter'); }, get sugar() { return tr('Zucker'); }, get starch() { return tr('Stärke und Zucker'); }, get fat() { return tr('Rohfett'); }, get ca() { return tr('Kalzium'); }, get p() { return tr('Phosphor'); }, get mg() { return tr('Magnesium'); }, get na() { return tr('Natrium'); }, get k() { return tr('Kalium'); }, get cl() { return tr('Chlor'); }, get s() { return tr('Schwefel'); }, get dm() { return tr('Futteraufnahme'); }, get me() { return tr('Energie'); }, get sidP() { return tr('Dünndarmverdauliches Protein'); }, get cp() { return tr('Rohprotein'); }, get andfom() { return tr('Faser (aNDFom)'); }, get dcab() { return tr('DCAB'); } };
