// Nährstoffe der Ration und geschätzte Milch, im Rationsformular und in der Eingabehilfe. Nur Darstellung.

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
    ${s.alerts}${s.limits ? moreFields(s.limits, { title: 'Spurenelemente und Höchstgrenzen', key: 'ration-limits' }) : ''}
    ${moreFields(s.table, { title: 'Alle Nährstoffe der Ration', key: 'ration-nutrition' })}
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
  const milk = m ? `reicht für ${n(m.kg, 1)}\u00a0kg, knapp: ${m.limitedBy === 'energy' ? 'Energie' : 'Eiweiß'}${uncorrectedNote(r)?.major ? ', unvollständig gerechnet' : ''}` : info.lactating ? 'nicht berechenbar, Werte fehlen' : `${n(r.dmKg, 1)}\u00a0kg TM je Tier`;
  const hints = [...s.hints].map(([key, kind]) => `${HINT_NAMES[key]} ${kind === 'low' ? 'zu niedrig' : 'zu hoch'}`);
  const judged = info.lactating || info.dryPhase;
  const trace = info.limits?.trace ?? [];
  const names = (/** @type {typeof trace} */ list) => list.map((t) => TRACE_NAMES[t.key]).join(', ');
  const high = trace.filter((t) => t.high), low = info.lactating ? trace.filter((t) => t.low) : [];
  const shares = [...(info.limits?.shares ?? []), ...(info.limits?.amounts ?? [])].filter((x) => x.over);
  const limit = [shares.length ? `${[...new Set(shares.map((x) => x.name))].join(', ')} über der Herstellergrenze` : '', high.length ? `Hinweis: ${names(high)} rechnerisch hoch` : '', low.length ? `${names(low)} rechnerisch unter der Empfehlung` : ''].filter(Boolean);
  return {
    alerts: s.over,
    milk: resultRow(info.lactating ? 'Milch aus dem Futter' : 'Futteraufnahme', milk, `${s.intro}${s.help}`, 'rating-milk'),
    guide: resultRow('Nährstoffe und Richtwerte', hints.length ? hints.join(', ') : judged ? 'alle bekannten Werte passen' : '', s.table, 'ration-nutrition', hints.length > 0),
    limits: s.limits ? resultRow('Spurenelemente und Höchstgrenzen', limit.length ? limit.join('; ') : 'unauffällig', `${s.notes}${s.limits}`, 'ration-limits', shares.length > 0) : '',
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
    return g.min === undefined ? `bis ${n(g.max, d)} ${unit}` : g.max === undefined ? `ab ${n(g.min, d)} ${unit}` : `${n(g.min, d)} bis ${n(g.max, d)} ${unit}`;
  };
  const row = (/** @type {string} */ label, /** @type {number|undefined} */ x, /** @type {string} */ unit, /** @type {number} */ d, /** @type {string} */ key = '', /** @type {string} */ guide = '') => ({ label, value: x === undefined ? '–' : `${n(x, d)} ${unit}`, guide: guideOf(key, guide, unit, d), kind: hints.get(key) });
  const v = r.perKg;
  const g = rationGuideOf(r);
  const need = info.lactating ? mineralNeed(r) : undefined;
  const mineral = (/** @type {string} */ label, /** @type {import('../core/rationnutrients.js').MineralKey} */ key) => row(label, v[key], 'g', 1, key, need ? `ab ${n(need[key], 1)} g` : '');
  return { hints, dry, need, rows: [
    row('Energie (ME)', v.me, 'MJ', 1, 'me'),
    row('Dünndarmverdauliches Protein (sidP)', v.sidP, 'g', 0, 'sidP'),
    row('Stickstoffbilanz im Pansen (RMD)', v.rmd, 'g N', 1, 'rmd', `${n(r.rmdMin, 1)} bis ${plain(g.rmdMax)} g N`),
    row('Rohprotein', v.cp, 'g', 0, 'cp'),
    row('Grobfutter, Anteil an der TM', v.forage, '%', 1, 'forage', `ab ${plain(g.forageMin)} %`),
    row('Faser (aNDFom)', v.andfom, 'g', 0, 'andfom'),
    row('davon aus Grob- und Saftfutter', v.fibreFeedNdf, 'g', 0, 'fibre', `ab ${plain((v.rumenStarchSugar ?? Infinity) <= g.starchSugarLow ? g.fibreMinLowStarch : g.fibreMin)} g`),
    row('Stärke', v.starch, 'g', 0),
    row('Zucker', v.sugar, 'g', 0, 'sugar', `bis ${plain(g.sugarMax)} g`),
    row('Stärke und Zucker, im Pansen abbaubar', v.rumenStarchSugar, 'g', 0, 'starch', `bis ${plain(g.starchSugarMax)} g`),
    row('Rohfett', v.fat, 'g', 0, 'fat', `bis ${plain(g.fatMax)} g`),
    ...(v.nel === undefined ? [] : [row('NEL (älteres System)', v.nel, 'MJ', 2)]),
    mineral('Kalzium', 'ca'), mineral('Phosphor', 'p'), mineral('Magnesium', 'mg'), mineral('Natrium', 'na'), mineral('Kalium', 'k'), mineral('Chlor', 'cl'), mineral('Schwefel', 's'),
    ...(v.k === undefined || !v.na ? [] : [{ label: 'Kalium zu Natrium', value: `${n(v.k / v.na, 0)} : 1`, guide: '', ...(info.lactating ? { note: 'günstig etwa 12 : 1' } : {}) }]),
    row('DCAB', v.dcab, 'meq', 0, 'dcab'),
  ] };
}

/** Annahme bei freien Kategorien, für Anzeige und PDF; Namen unmaskiert @param {string[]} [names] */
export const equalShareNote = (names) => (names?.length ? `${names.join(', ')}: Das Verhältnis der Futtermittel ist frei. Gerechnet ist mit gleichen Anteilen an der TM. Lädst du anders, weichen die Nährstoffe ab.` : '');

/** Bausteine beider Darstellungen @param {Nutrition|null} r @param {Parameters<typeof renderRationNutrition>[1]} info */
function nutritionSections(r, info) {
  if (!r) return null;
  const title = `<h3>${info.lactating ? 'Nährstoffe und Milch' : 'Nährstoffe'}</h3>`;
  const known = r.dmKg - r.unknown.reduce((s, x) => s + x.dmKg, 0);
  const open = `<button class="secondary" data-action="open-view" data-view="nutrients">Nährstoffe eintragen</button>`;
  if (!(known > 0)) return { intro: `${title}<p class="muted small">Für die Futtermittel dieser Ration sind noch keine Nährstoffe hinterlegt.</p>${open}` };
  const missing = r.unknown.length ? `<p class="${r.meMj === undefined || r.sidPG === undefined ? 'message small' : 'muted small'}">Ohne Werte für ME oder sidP: ${r.unknown.map((x) => `${esc(x.name)} (${n(x.dmKg, x.dmKg < 0.1 ? 2 : 1)} kg\u00a0TM)`).join(', ')}.${r.meMj === undefined || r.sidPG === undefined ? ` Geschätzt wird, wenn höchstens ${n(MAX_UNKNOWN_SHARE * 100, 0)} % der TM ohne Werte sind.` : ''}</p>${r.meMj === undefined || r.sidPG === undefined ? open : ''}` : '';
  const tile = (/** @type {string} */ label, /** @type {string} */ value, /** @type {string} */ note = '') => `<div class="tile"><span class="label">${label}</span><strong>${value}</strong>${note ? `<span class="muted small">${note}</span>` : ''}</div>`;
  const m = r.milk && perMilkedCow(r.milk, info.recent?.herd);
  const herd = m ? herdNote(info.recent?.herd) : '';
  const tiles = m ? `<div class="tiles nutrition-tiles">
      ${tile('Milch geschätzt', `${n(m.kg, 1)} kg`, `${info.cow.assumed && !info.cow.recorded ? '' : `${n(m.ecmKg, 1)}\u00a0kg ECM · `}knapp: ${m.limitedBy === 'energy' ? 'Energie' : 'Eiweiß'}`)}
      ${tile(info.recent?.delivered ? 'Zuletzt abgeliefert' : 'Zuletzt gemolken', info.recent ? `${n(info.recent.kg, 1)} kg` : '–', info.recent ? `je Kuh, ${info.recent.days === 1 ? '1 Tag' : `Mittel aus ${info.recent.days} Tagen`}${info.recent.delivered ? ', ohne separierte Milch' : ''}` : 'noch keine Milch eingetragen')}
      ${tile('Energie reicht für', `${n(m.fromEnergy, 1)} kg`)}
      ${tile('Eiweiß reicht für', `${n(m.fromProtein, 1)} kg`)}
    </div>` : '';
  const { cow } = info;
  const cowText = info.lactating ? `${plain(cow.bodyMassKg)} kg je Kuh, Milch mit ${plain(cow.fatPercent)}\u00a0% Fett und ${plain(cow.proteinPercent)}\u00a0% Eiweiß${cow.recorded ? ' (zuletzt eingetragen unter „Milch“)' : ''}` : `${plain(cow.bodyMassKg)} kg je Tier`;
  const cowLine = info.lactating || info.bodyMassKnown
    ? `<p class="small">Gerechnet für ${cowText}${info.lactating && cow.assumed ? ' <strong>(mit Annahmen, weil Angaben bei der Gruppe fehlen)</strong>' : ''}. <button class="link" data-action="edit-group" data-id="${esc(info.groupId)}">${esc(info.groupName)} ändern</button></p>` : '';
  const eaten = info.eaten ? `<p class="small">Zuletzt gefressen: <strong>${n(info.eaten.dmKg, 1)} kg TM</strong> je Tier und Tag (${info.eaten.days === 1 ? '1 Tag' : `Mittel aus ${info.eaten.days} Tagen`}, ohne Futterreste). In dieser Ration sind es ${n(info.planDmKg ?? r.dmKg, 1)} kg.</p>` : '';
  const measured = (info.measured ?? []).filter((x) => Math.abs(x.fmKg - x.plannedFmKg) >= 0.05).map((x) => `<p class="small">${esc(x.name)}: gerechnet mit <strong>${n(x.fmKg, 1)} kg</strong> je Tier und Tag, so viel wurde zuletzt wirklich gefressen (${x.days === 1 ? '1 Tag' : `Mittel aus ${x.days} Tagen`}). In der Ration stehen ${n(x.plannedFmKg, 1)} kg.${x.canTake ? ` <button class="link" data-action="ration-take-measured" data-id="${esc(x.feedId)}" data-value="${Math.round(x.fmKg * 10) / 10}">${n(x.fmKg, 1)} kg übernehmen</button>` : ''}</p>`).join('');
  const { hints, dry, need, rows } = nutrientRows(r, info);
  const noMinerals = need || dry ? [...new Set(Object.values(r.missing).flat())] : [];
  const main = `<table class="summary compact"><tbody>
      ${rows.map((x) => `<tr><td>${x.label}${x.guide ? `<br><span class="muted small">Richtwert ${x.guide}</span>` : x.note ? `<br><span class="muted small">${x.note}</span>` : ''}</td><td class="num">${x.value}${x.kind ? `<br><strong class="small nutrition-warn">${x.kind === 'low' ? 'zu niedrig' : 'zu hoch'}</strong>` : ''}</td></tr>`).join('')}
    </tbody></table>
    ${noMinerals.length ? `<p class="muted small">Für ${noMinerals.map(esc).join(', ')} fehlen Mineralstoffwerte. Bis sie da sind, meldet die App bei diesen Stoffen kein „zu niedrig“.</p>` : ''}
    ${need ? '<p class="muted small help-text">Der Bedarf an Mineralstoffen richtet sich nach der geschätzten Milch: Je mehr Milch die Ration hergibt, desto höher muss der Gehalt sein. Die Vorgabe von 45 g Rohfett gilt ohne geschütztes Fett. Quellen der Vorgaben: GfE 2023, DLG und Gruber Tabelle 2026.</p>' : ''}
    ${dry ? '<p class="muted small help-text">Magnesium: zur Vorbeuge gegen Milchfieber besser 3 bis 4,5 g. Kalium möglichst unter 12 g. Wie viel Kalzium erlaubt ist, hängt an der DCAB: Je niedriger sie ist, desto mehr. Ob die Energie passt, zeigt am besten die Körperkondition der Kühe. Quellen: DLG-Information 1/2025 und Gruber Tabelle 2026. Bei saurer Fütterung (Anionen) gelten andere Werte, dann bitte mit der Beratung planen.</p>' : ''}`;
  const drySummary = dry ? `<p class="small">Richtwerte für Trockensteher${info.dryPhase === 'early' ? ', frühe Zeit' : info.dryPhase === 'close' ? ', Vorbereitung' : ''}.${hints.size ? '' : ' Alle bekannten Werte liegen darin.'}</p>` : '';
  const l = info.limits ? limitsHtml(info.limits, info.lactating) : { over: '', notes: '', table: '' };
  return {
    title, hints, over: l.over, notes: l.notes, alerts: `${l.over}${l.notes}\n    `, limits: l.table,
    intro: `${tiles}${missing}${uncorrectedHtml(r)}${info.equalShares?.length ? `<p class="muted small">${esc(equalShareNote(info.equalShares))}</p>` : ''}${herd ? `<p class="muted small">${herd}</p>` : ''}${measured}${eaten}${cowLine}${drySummary}`,
    hintLine: hints.size ? `<p class="small">Außerhalb der Richtwerte: ${[...hints].map(([key, kind]) => `${HINT_NAMES[key]} ${kind === 'low' ? 'zu niedrig' : 'zu hoch'}`).join(', ')}.</p>` : '',
    table: `<p class="muted small">Je kg TM, bei ${n(r.dmKg, 1)} kg TM je Tier und Tag.</p>${main}<p class="muted small">${LAB_ADVICE}</p>${info.lactating || dry ? '<button class="secondary" data-action="nutrient-guide-open">Richtwerte ansehen oder ändern</button>' : ''}`,
    help: `<p class="muted small help-text">${info.lactating ? 'Nach GfE 2023, für die geplante Menge ohne Restfutter-Zuschlag. Gibt es für die Zufütterung Ist-Werte, zum Beispiel vom Roboter, zählen sie, bis du die Menge in der Ration änderst. Es zählt der kleinere Wert aus Energie und Eiweiß. Die Schätzung rechnet mit gleichbleibendem Gewicht und ohne Trächtigkeit und Wachstum: Nehmen Kühe ab, geben sie mehr Milch, als das Futter hergibt; wachsende und tragende geben weniger. Fressen sie mehr oder weniger als geplant, stimmt die Zahl ebenfalls nicht. ' : 'Nach GfE 2023, für die geplante Menge. '}Bei hoher Futteraufnahme verdauen Tiere das Futter schlechter, deshalb liegt die Energie etwas unter den Werten der einzelnen Futtermittel. Bei der Weide gelten die Nährstoffe, die heute eingetragen sind.</p>`,
  };
}

export const TRACE_NAMES = { cu: 'Kupfer', zn: 'Zink', mn: 'Mangan', se: 'Selen' };

/** Steht immer bei den Mineralstoffen, auch im PDF */
export const LAB_ADVICE = 'Mineralstoffe aus der Futterwerttabelle sind nur eine Orientierung. Lass dein Futter im Labor untersuchen, bevor du die Mineralstoffe änderst. Auch Laborwerte können innerhalb eines Silos schwanken.';

/** Spurenelemente als Hinweis, Höchstanteile laut Hersteller als Grenze @param {ReturnType<typeof import('../core/feedlimits.js').rationLimits>} l @param {boolean} lactating Empfehlungen gelten für Milchkühe */
function limitsHtml({ trace, shares, amounts }, lactating) {
  if (!trace.length && !shares.length && !amounts.length) return { over: '', notes: '', table: '' };
  const mg = (/** @type {{key:string}} */ t, /** @type {number} */ x) => n(x, t.key === 'se' ? 2 : 0);
  const over = [...shares.filter((s) => s.over).map((s) => `${esc(s.name)}: ${n(s.percent, 1)}\u00a0% der Ration, laut Hersteller höchstens ${plain(s.max)}\u00a0%.`),
    ...amounts.filter((s) => s.over).map((s) => `${esc(s.name)}: ${n(s.fmKg, 2)}\u00a0kg FM je Tier und Tag, laut Hersteller höchstens ${plain(s.max)}\u00a0kg.`)];
  const high = trace.filter((t) => t.high).map((t) => `${TRACE_NAMES[t.key]}: rechnerisch ${t.missing.length ? 'mindestens ' : ''}${mg(t, t.mgPerKg)}\u00a0mg je kg Futter, der gesetzliche Höchstgehalt mit Zusätzen ist ${mg(t, t.max)}\u00a0mg. ${t.high === 'added'
    ? `Davon sind ${mg(t, t.addedPerKg)}\u00a0mg zugesetzt.` : 'Ein Zusatz ist nicht eingetragen, dann kommt der Gehalt aus dem Futter selbst. Mehr davon zusetzen ist nicht nötig.'}`);
  const low = lactating ? trace.filter((t) => t.low) : [];
  const missing = [...new Set(trace.flatMap((t) => t.missing))];
  const warn = '<br><strong class="small nutrition-warn">zu hoch</strong>';
  const note = (/** @type {string} */ text) => `<br><strong class="small">${text}</strong>`;
  return {
    over: over.length ? `<p class="message small"><strong>Höchstgrenze überschritten</strong><br>${over.join('<br>')}</p>` : '',
    notes: `${high.length ? `<p class="small"><strong>Hinweis: Spurenelemente rechnerisch hoch</strong><br>${high.join('<br>')}</p>` : ''}${low.length ? `<p class="small">Rechnerisch unter der Empfehlung: ${low.map((t) => TRACE_NAMES[t.key]).join(', ')}.</p>` : ''}`,
    table: `${trace.length ? `<table class="summary compact"><thead><tr><th>mg je kg Futter</th><th class="num">Ration</th><th class="num">Höchstgehalt</th></tr></thead><tbody>${trace.map((t) => `<tr><td>${TRACE_NAMES[t.key]}${lactating ? `<br><span class="muted small">empfohlen ab ${n(t.min, t.key === 'se' ? 2 : 0)}</span>` : ''}</td><td class="num">${t.missing.length ? 'ab ' : ''}${mg(t, t.mgPerKg)}${lactating && t.low ? note('eher niedrig') : ''}${t.high ? note(t.high === 'added' ? 'eher hoch' : 'von Natur aus hoch') : ''}</td><td class="num">${mg(t, t.max)}</td></tr>`).join('')}</tbody></table><p class="muted small">${LAB_ADVICE}</p>` : ''}
      ${missing.length ? `<p class="muted small">„ab“ heißt: Es kann mehr sein. Es fehlen Angaben für ${missing.map(esc).join(', ')}. Bei Mischfutter gehören die Zusätze und die Zusammensetzung vom Lieferschein dazu.</p>` : ''}
      ${shares.length ? `<table class="summary compact"><thead><tr><th>Anteil an der TM</th><th class="num">Ration</th><th class="num">höchstens</th></tr></thead><tbody>${shares.map((s) => `<tr><td>${esc(s.name)}</td><td class="num">${n(s.percent, 1)} %${s.over ? warn : ''}</td><td class="num">${plain(s.max)} %</td></tr>`).join('')}</tbody></table>` : ''}
      ${amounts.length ? `<table class="summary compact"><thead><tr><th>kg FM je Tier und Tag</th><th class="num">Ration</th><th class="num">höchstens</th></tr></thead><tbody>${amounts.map((s) => `<tr><td>${esc(s.name)}</td><td class="num">${n(s.fmKg, 2)}${s.over ? warn : ''}</td><td class="num">${plain(s.max)}</td></tr>`).join('')}</tbody></table>` : ''}
      <p class="muted small help-text">Spurenelemente sind hier nur Hinweise. Der gesetzliche Höchstgehalt gilt für die ganze Tagesration wiederkäuender Rinder, nicht für ein einzelnes Kraftfutter: je kg Futter mit 88 % TS, Gehalt des Futters und Zusätze zusammen (EU-Verordnungen 2018/1039, 2016/1095, 2017/1490 und 2019/49). Er hängt an den Zusätzen; ohne Zusatz ist ein hoher Gehalt keine Überschreitung. Höchstanteil und Höchstmenge kommen vom Lieferschein. Jod, Kobalt, Vitamine und Futter, das nicht in der Ration steht, prüft die App nicht.</p>`,
  };
}

/** @type {Record<string, string>} */
export const HINT_NAMES = { forage: 'Grobfutteranteil', rmd: 'Stickstoffbilanz (RMD)', fibre: 'Faser aus Grob- und Saftfutter', sugar: 'Zucker', starch: 'Stärke und Zucker', fat: 'Rohfett', ca: 'Kalzium', p: 'Phosphor', mg: 'Magnesium', na: 'Natrium', k: 'Kalium', cl: 'Chlor', s: 'Schwefel', dm: 'Futteraufnahme', me: 'Energie', sidP: 'Dünndarmverdauliches Protein', cp: 'Rohprotein', andfom: 'Faser (aNDFom)', dcab: 'DCAB' };
