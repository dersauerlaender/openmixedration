// Mischfutter-Empfehlung: Auswahl der erlaubten Futtermittel und Seite mit dem Rezept. Nur Darstellung.

import { trMessage } from './i18n.js';
import { renderDisclaimer } from './disclaimer.js';
import { PLAN_GOALS } from '../core/index.js';
import { limitText } from './food-limits-view.js';
import { actionBar, moreFields } from './form.js';
import { formatDate } from './format.js';
import { esc } from './home.js';
import { amountText } from './ration-view.js';
import { intakeBasis, intakeMoved, intakeSelect } from './intake-risk-view.js';
import { hintText, renderCompareBody } from './ration-compare.js';
import { HINT_NAMES } from './ration-nutrition.js';
import { GOALS, HEALTH_REASON } from './plan-view.js';

/** @typedef {import('../core/feedmix.js').FeedComponent} FeedComponent */
/** @typedef {{entry:NonNullable<FeedComponent['entry']>, name:string, priceDt?:number, priceDate?:string, minPercent?:number, maxPercent?:number}} MixRow Preis in € je dt FM */
/** @typedef {{replaces:string[], surchargeDt?:number, daily:boolean, name:string, rows:MixRow[], intake?:string}} MixDraft intake: gewählte Futteraufnahme, siehe `atIntake` */

const n = (/** @type {number} */ x, /** @type {number} */ d) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }).format(x);
/** Anteil: ganze Prozent ohne Nachkommastelle */
const share = (/** @type {number} */ x) => `${n(x, Number.isInteger(x) ? 0 : 1)}\u00a0%`;

/** Einstieg im Rationsformular */
export const renderMixEntry = () => `<h3>Mischfutter empfehlen</h3>
    <p class="muted small">Du wählst Getreide, Raps und andere Futtermittel aus. Die App sucht daraus ein Rezept, das den Rest der Ration ausgleicht.</p>
    <button class="secondary" data-action="mix-open">Rezept suchen</button>`;

/** @param {string} label @param {string} bind @param {number|undefined} value @param {string} unit @param {string} aria */
const field = (label, bind, value, unit, aria) => `<label class="mix-field"><span class="muted small">${label}</span><span class="with-unit"><input data-bind="${bind}" data-type="number" type="text" inputmode="decimal" value="${amountText(value)}" placeholder="–" aria-label="${esc(aria)}"><span class="unit">${unit}</span></span></label>`;

/**
 * @param {MixDraft} d
 * @param {{intake?:import('./intake-risk-view.js').IntakeChoice|null, options:{id:string, name:string, dmKg:number}[], hasTable:boolean, problems:string[], oldPrices:string|undefined, canCopy:boolean, foodLimits:readonly import('../core/mixrules.js').FoodLimit[]}} info oldPrices: ältestes Datum veralteter Preise
 */
export function renderMixForm(d, info) {
  if (!info.options.length) return `<section class="card"><h2>Mischfutter empfehlen</h2><p class="message small">In dieser Ration liegt kein Kraftfutter am Trog, das ein neues Mischfutter ersetzen könnte. Trage zuerst ein Futtermittel mit der gewünschten Menge ein.</p>${actionBar({ ok: 'Zurück', okAction: 'back' })}</section>`;
  const chosen = info.options.filter((o) => d.replaces.includes(o.id));
  const rows = d.rows.map((r, i) => `<div class="mix-row"><div class="mix-head"><button class="link component" data-action="component-pick" data-index="${i}">${esc(r.entry.name)}</button><button class="icon" data-action="mix-remove" data-index="${i}" aria-label="${esc(r.entry.name)} entfernen">✕</button></div>
        <div class="two">${field('Preis', `rows.${i}.priceDt`, r.priceDt, '€/dt', `Preis ${r.entry.name}`)}${field('Höchstens', `rows.${i}.maxPercent`, r.maxPercent, '%', `Höchstanteil ${r.entry.name}`)}</div></div>`).join('');
  const minimum = d.rows.map((r, i) => `<div class="value-row"><span class="component">${esc(r.entry.name)}</span><span class="with-unit"><input data-bind="rows.${i}.minPercent" data-type="number" type="text" inputmode="decimal" value="${amountText(r.minPercent)}" placeholder="–" aria-label="Mindestanteil ${esc(r.entry.name)}"><span class="unit">%</span></span></div>`).join('');
  const usual = info.foodLimits.filter((l) => d.rows.some((r) => l.re.test(r.entry.name)) && limitText(l) !== 'keine Grenze');
  return `<section class="card mix-form"><h2>Mischfutter empfehlen</h2>
      ${info.problems.length ? `<div class="message"><strong>Bitte prüfen:</strong><br>${info.problems.map((x) => esc(trMessage(x))).join('<br>')}</div>` : ''}
      <h3>Ersetzt am Trog</h3>
      <div class="segmented feeds stacked">${info.options.map((o) => `<button class="secondary${d.replaces.includes(o.id) ? ' on' : ''}" data-action="mix-replace" data-id="${esc(o.id)}" aria-pressed="${d.replaces.includes(o.id)}">${esc(o.name)}<small>${n(o.dmKg, 2)} kg TM je Tier</small></button>`).join('')}</div>
      ${info.intake ? `<div class="form">${intakeSelect(info.intake)}</div>` : ''}
      <p class="muted small">${intakeMoved(info.intake) ? 'Alle Mengen am Trog sind auf diese Futteraufnahme umgerechnet, die Menge des Mischfutters auch' : 'Die Menge bleibt gleich'}${chosen.length ? `: ${n(chosen.reduce((s, o) => s + o.dmKg, 0), 2)} kg TM je Tier und Tag` : ''}. Gesucht wird nur das Rezept.</p>
      <h3>Das darf hinein</h3>
      ${d.rows.length ? '' : '<p class="muted small">Noch nichts ausgewählt.</p>'}
      <div class="form">${rows}</div>
      <div class="row"><button class="secondary" data-action="component-add">＋ Futtermittel</button>${info.canCopy ? '<button class="secondary" data-action="mix-copy">Wie im heutigen Mischfutter</button>' : ''}</div>
      ${info.hasTable ? '' : '<p class="muted small">Für weitere Futtermittel muss auf diesem Gerät die DLG-Tabelle eingelesen sein (Stammdaten → Nährstoffe).</p>'}
      ${info.oldPrices ? `<p class="message small">Preise vom ${formatDate(info.oldPrices)} sind älter als 4 Wochen. <button class="link" data-action="mix-prices-ok">Gelten noch</button></p>` : ''}
      <p class="muted small help-text">Nimm am besten die Preise, die dir dein Händler anbietet, bei eigenem Getreide das, was der Verkauf bringen würde. Ohne Preise sucht die App nach der Milch statt nach dem IOFC. Kalk und Salz gehen auch ohne Preis, es sind nur kleine Mengen. Ein leerer Höchstanteil heißt: keine Grenze. Mineralisches nimmt die App nur, soweit der Bedarf es verlangt.</p>
      <div class="form">${field('Mahlen, Mischen, Fracht', 'surchargeDt', d.surchargeDt, '€/dt', 'Aufschlag für Mahlen, Mischen und Fracht')}</div>
      ${moreFields(`<div class="form">${minimum}</div>`, { title: 'Mindestanteile', key: 'mix-min', open: d.rows.some((r) => Number(r.minPercent) > 0) })}
      ${moreFields(`<label class="check"><input type="checkbox" data-bind="daily" data-type="check" ${d.daily ? 'checked' : ''}> Übliche Tagesmengen einhalten</label>
        <p class="muted small">Je Kuh, alles Futter zusammen. Raps und Getreide im Roboterfutter zählen mit, wenn dessen Zusammensetzung eingetragen ist.</p>
        ${usual.length ? `<ul class="small">${usual.map((l) => `<li>${esc(l.name)}: ${limitText(l)}</li>`).join('')}</ul>` : ''}
        <button type="button" class="link" data-action="food-limits-open">Höchstmengen ansehen oder ändern</button>`, { title: `Übliche Höchstmengen: ${d.daily ? 'an' : 'aus'}`, key: 'mix-daily' })}
      ${actionBar({ ok: 'Rezept suchen', okAction: 'mix-run', cancel: 'Abbrechen' })}</section>`;
}

/** Was einen besseren Vorschlag aufhält @param {import('../core/rationplan.js').Binding[]} binding */
const reasons = (binding) => binding.map((b) => (b.type === 'health' ? HEALTH_REASON : b.type === 'share' ? `${b.kind === 'high' ? 'Höchstanteil' : 'Mindestanteil'} bei ${esc(b.name)}` : b.type === 'daily' ? `übliche Tagesmenge: ${esc(b.name)}` : b.type === 'guide' ? `Richtwert für ${HINT_NAMES[b.key] ?? esc(b.key)}` : `deine Höchstmenge bei ${esc(b.name)}`));

/**
 * @typedef {{status:'ok'|'short', goal:import('../core/rationplan.js').PlanGoal, intake?:import('./intake-risk-view.js').IntakeChoice, name:string, recipe:import('../core/mixplan.js').MixRecipe, values:import('../core/feedtable.js').FeedValues, dmFraction:number, compare:{now:any, before:any, diff:any},
 *   worse:string[], unhealthy?:boolean, binding:import('../core/rationplan.js').Binding[], animals:number, replaced:string[], notes:string[]}
 *   |{status:'nutrients'|'price', goal:import('../core/rationplan.js').PlanGoal, names:string[]}|{status:'milkPrice'|'healthy'|'none', goal:import('../core/rationplan.js').PlanGoal}} MixView
 */

/** @param {MixView} r @param {{milkCt:number|null, provisional:boolean, milkFactor:number, problems?:string[], draft?:{name:string}}} info */
export function renderMixResult(r, info) {
  const head = `<div class="plan-goals">${PLAN_GOALS.map((g) => `<button class="secondary${g === r.goal ? ' on' : ''}" data-action="mix-goal" data-value="${g}" aria-pressed="${g === r.goal}">${GOALS[g].name}</button>`).join('')}</div><p class="muted small">${GOALS[r.goal].text}</p>`;
  const page = (/** @type {string} */ body) => `<section class="card"><h2>Rezept</h2>${head}${body}${actionBar({ ok: 'Zurück', okAction: 'back' })}</section>`;
  if (r.status === 'nutrients') return page(`<p class="message small">Es fehlen Nährstoffe: ${r.names.map(esc).join(', ')}. Ohne sie lässt sich kein Rezept rechnen. Bei Futter der Ration trägst du sie unter Stammdaten → Nährstoffe ein, bei der Auswahl hilft ein anderer Eintrag der Tabelle.</p>`);
  if (r.status === 'price') return page(`<p class="message small">Für dieses Ziel fehlt der Preis bei: ${r.names.map(esc).join(', ')}. „Mehr Milch“ geht auch ohne.</p>`);
  if (r.status === 'milkPrice') return page('<p class="message small">Es fehlt der Milchpreis (unter „Milch eintragen“). „Mehr Milch“ geht auch ohne.</p>');
  if (r.status === 'healthy') return page('<p class="message ok small">Alle Richtwerte sind schon eingehalten. Wähle ein anderes Ziel.</p>');
  if (r.status === 'none' || !('recipe' in r)) return page('<p class="message small">Damit lässt sich kein Rezept bilden. Meist ergeben die Höchstanteile zusammen weniger als 100 %, die Mindestanteile mehr, oder die Tagesmengen lassen keinen Platz.</p>');
  const { recipe } = r;
  const table = `<table class="summary mix-recipe"><thead><tr><th>Rezept</th><th class="num">Anteil</th><th class="num">kg je t</th></tr></thead><tbody>${recipe.components.map((c) => `<tr><td>${esc(c.name)}</td><td class="num"><strong>${share(c.percent)}</strong></td><td class="num">${n(c.percent * 10, 0)}</td></tr>`).join('')}</tbody></table>`;
  const v = r.values;
  const perKg = `<p class="small">${[v.cp === undefined ? '' : `${n((v.cp * r.dmFraction) / 10, 1)} % Rohprotein`, v.me === undefined ? '' : `${n(v.me * r.dmFraction, 1)} MJ ME je kg`, v.sidP === undefined ? '' : `${n(v.sidP * r.dmFraction, 0)} g sidP je kg`, recipe.eurPerKg === null ? '' : `${n(recipe.eurPerKg * 100, 2)} €/dt`].filter(Boolean).join(' · ')}</p>
      <p class="muted small">${n(recipe.fmKg, 2)} kg FM je Tier und Tag, für ${r.animals} Tiere ${n(recipe.fmKg * r.animals, 0)} kg.</p>`;
  const short = r.status === 'short' ? `<p class="message small"><strong>Mit dieser Auswahl geht nicht alles auf:</strong> ${[...r.worse.map(hintText), ...(r.unhealthy ? ['Gesundheitsindex sinkt zu stark'] : [])].join(', ')}. Das ist das Rezept, das am nächsten herankommt. Erlaube weitere Futtermittel oder höhere Anteile.</p>` : '';
  const why = reasons(r.binding);
  return `<section class="card"><h2>Rezept</h2>${head}${short}${table}${perKg}
      <div class="row"><button class="secondary" data-action="mix-share">Rezept teilen</button></div>
      ${r.notes.length ? `<ul class="small plan-why">${r.notes.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      <h3>Veränderung der Ration</h3>${intakeBasis(r.intake)}${renderCompareBody(r.compare, { lactating: true, milkCt: info.milkCt, provisional: info.provisional, milkFactor: info.milkFactor, words: [intakeMoved(r.intake) ? 'bisher' : 'jetzt', 'neu'] })}
      ${why.length ? `<p class="small"><strong>Weiter geht es nicht wegen:</strong></p><ul class="small plan-why">${why.map((t) => `<li>${t}</li>`).join('')}</ul>` : ''}
      <p class="muted small help-text">Gerechnet wird mit mittleren Tabellenwerten. Sprich das Rezept mit deinem Händler oder Berater durch und stelle langsam um.</p>
      <h3>In die Ration übernehmen</h3>
      ${info.problems?.length ? `<div class="message">${info.problems.map((x) => esc(trMessage(x))).join('<br>')}</div>` : ''}
      <div class="form"><label class="input"><span class="label">Name des neuen Futtermittels</span><input data-bind="name" type="text" value="${esc(info.draft?.name ?? '')}" autocomplete="off"></label></div>
      <p class="muted small">Legt das Futtermittel mit dieser Zusammensetzung an und setzt es im Entwurf für ${r.replaced.map(esc).join(', ')} ein. Die Ration speicherst du danach selbst.</p>
      ${renderDisclaimer()}
      ${actionBar({ ok: 'Anlegen und einsetzen', okAction: 'mix-apply', cancel: 'Zurück' })}</section>`;
}
