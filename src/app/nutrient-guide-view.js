// Einstellungen: Nährstoff-Richtwerte nach Gruppen ansehen, ändern und auf die Vorgabe zurücksetzen. Nur Darstellung.

import { tr, trMessage } from './i18n.js';
import { GUIDE_FIELDS, GUIDE_GROUPS, guideDefault } from '../core/index.js';
import { actionBar, resultRow } from './form.js';
import { renderHealthInfo } from './health-info.js';
import { esc } from './home.js';
import { amountText } from './ration-view.js';

const num = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(x);

/** Karte in den Einstellungen */
export const renderGuideCard = () => `<section class="card">
      <h2>${tr('Nährstoff-Richtwerte')}</h2>
      <p class="muted small">${tr('Ab wann die App Faser, Stärke, Fett oder Mineralstoffe einer Ration als zu niedrig oder zu hoch meldet.')}</p>
      <button class="secondary big" data-action="nutrient-guide-open">${tr('Ansehen und ändern')}</button>
    </section>`;

/** „Gruppe, Zeile (Feld): Meldung“ in der eingestellten Sprache @param {string} text */
function problemText(text) {
  const m = /^(.+?), (.+?)(?: \((.+)\))?: (.+)$/.exec(text);
  return m && GUIDE_GROUPS.some((g) => g.name === m[1]) ? `${trMessage(m[1])}, ${trMessage(m[2])}${m[3] ? ` (${trMessage(m[3])})` : ''}: ${trMessage(m[4])}` : trMessage(text);
}

/** Zusätzliche Hinweise je Gruppe @type {Record<string, string>} */
const NOTES = {
  get structure() { return tr('Grobfutter: Gras, Mais und andere Silagen aus ganzen Pflanzen, Heu, Stroh und Weide. Pressschnitzel und anderes Saftfutter zählen nicht. Die DLG empfiehlt 55 bis 65 %; 50 % gelten bei sehr hoher Leistung und viel faserreichem Nebenfutter. 0 schaltet die Prüfung aus. Liegen abbaubare Stärke und Zucker höchstens bei der Grenze für „wenig“, reicht der kleinere Faserwert.'); },
  get proteinFat() { return tr('Mangel: So viel Prozent weniger abgebautes Eiweiß, als die Mikroben im Pansen nutzen könnten, gelten noch als unbedenklich; das gilt auch für Trockensteher. Die Vorgabe für Rohfett gilt ohne geschütztes Fett.'); },
  get mineral() { return tr('Eine Kuh braucht am Tag den ersten Wert mal kg TM plus den zweiten mal kg Milch. Ist beides 0, prüft die App den Mineralstoff nicht.'); },
  get trace() { return tr('Die gesetzlichen Höchstgehalte (Kupfer, Zink, Mangan, Selen) stehen in der Ration nur als Hinweis und lassen sich nicht ändern.'); },
  get health() { return tr('Gilt für alle Vorschläge: Mengen, Mischfutter und „Futter ersetzen oder prüfen“. Nur Vorratsziele gehen vor. Liegt er schon unter 70 Punkten, darf er gar nicht sinken. 0 heißt: nie sinken, 100 schaltet die Grenze aus.'); },
  get close() { return tr('Wie viel Kalzium höchstens erlaubt ist, rechnet die App aus der DCAB.'); },
  get single() { return tr('Wie viel Kalzium höchstens erlaubt ist, rechnet die App aus der DCAB.'); },
};

/** @param {{values:Record<string, number>}} draft @param {string[]} problems @param {import('../core/nutrientguide.js').NutrientGuide} [guide] gespeicherte Richtwerte, für die Erklärung zum Index */
export function renderNutrientGuide({ values }, problems, guide) {
  const isChanged = (/** @type {import('../core/nutrientguide.js').GuideField} */ f) => values[f.key] !== guideDefault(f);
  const group = (/** @type {typeof GUIDE_GROUPS[number]} */ g) => {
    const fields = GUIDE_FIELDS.filter((f) => f.group === g.id);
    const rows = [...new Set(fields.map((f) => f.row))].map((name) => {
      const own = fields.filter((f) => f.row === name);
      return `<h4>${esc(trMessage(name))}</h4><div class="limit-row pair">${own.map((f) => `<label class="input"><span class="label">${esc(trMessage(f.label))}</span><span class="with-unit"><input data-bind="values.${f.key}" data-type="number" data-rerender type="text" inputmode="${f.path.includes('dcab') ? 'text' : 'decimal'}" value="${Number.isFinite(values[f.key]) ? amountText(values[f.key]) : ''}" aria-label="${esc(`${trMessage(name)}: ${trMessage(f.label)}`)}"><span class="unit">${esc(f.unit)}</span></span>${isChanged(f) ? `<span class="muted small">${tr('Vorgabe {value}', { value: num(guideDefault(f)) })}</span>` : ''}</label>`).join('')}</div>`;
    }).join('');
    const changed = fields.filter(isChanged).length;
    return resultRow(trMessage(g.name), changed ? tr('{value} geändert', { value: changed }) : tr('Vorgabe'), `<p class="muted small">${tr('{value}. Vorgabe: {value2}.', { value: esc(trMessage(g.unit)), value2: esc(trMessage(g.source)) })}</p>${rows}
        ${NOTES[g.id] ? `<p class="muted small">${NOTES[g.id]}</p>` : ''}
        ${g.id === 'health' && guide ? renderHealthInfo({ r: { guide } }) : ''}
        ${changed ? `<button class="secondary" data-action="nutrient-guide-reset" data-id="${g.id}">${tr('Gruppe auf Vorgabe zurücksetzen')}</button>` : ''}`, `guide-${g.id}`);
  };
  const part = (/** @type {'lactating'|'dry'} */ herd, /** @type {string} */ title) => `<h3>${title}</h3>${GUIDE_GROUPS.filter((g) => g.herd === herd).map(group).join('')}`;
  return `<section class="card form"><h2>${tr('Nährstoff-Richtwerte')}</h2>
      ${problems.length ? `<div class="message">${problems.map((x) => esc(problemText(x))).join('<br>')}</div>` : ''}
      <p class="muted small">${tr('Tippe eine Gruppe an, um ihre Werte zu ändern.')}</p>
      ${part('lactating', tr('Laktierende'))}
      ${part('dry', tr('Trockensteher'))}
      <p class="muted small help-text">${tr('Gilt auf allen Geräten, für die Bewertung der Ration und für alle Vorschläge: Mengen, Mischfutter und „Futter ersetzen oder prüfen“. Die Vorschläge halten die Richtwerte ein, lockere Werte lassen also auch einseitigere Rationen zu. Ändere sie am besten zusammen mit deiner Fütterungsberatung. Die geschätzte Milch hängt nicht daran.')}</p>
      ${GUIDE_FIELDS.some(isChanged) ? `<button class="secondary" data-action="nutrient-guide-defaults">${tr('Alle auf Vorgabe zurücksetzen')}</button>` : ''}
      ${actionBar({ ok: tr('Speichern'), okAction: 'nutrient-guide-save', cancel: tr('Abbrechen') })}</section>`;
}
