// Vorratsziele: Bis wann soll ein Futter reichen? Seite zum Eintragen und kurze Texte für Lager und Ration. Nur Darstellung.

import { tr, trMessage } from './i18n.js';
import { actionBar } from './form.js';
import { formatDate, formatStock } from './format.js';
import { esc } from './home.js';

/** Ziel in einer Zeile @param {string} until @param {number} missingFmKg */
export const goalText = (until, missingFmKg) => (missingFmKg > 0 ? tr('Ziel {date}: fehlen {amount}', { date: formatDate(until), amount: formatStock(missingFmKg) }) : tr('Ziel {date}: reicht', { date: formatDate(until) }));

/**
 * @param {{rows:{name:string, until:string}[]}} draft
 * @param {{ranges:{remainingFmKg:number, daysLeft:number|null, emptyOn:string|null, noStock?:boolean}[], minDate:string, problems:string[]}} info ranges: je Zeile in derselben Reihenfolge
 */
export function renderStockGoals(draft, info) {
  const row = (/** @type {typeof draft.rows[number]} */ r, /** @type {number} */ i) => {
    const x = info.ranges[i];
    const reach = x.noStock ? '' : x.emptyOn ? `, ${tr('reicht bis {date}', { date: formatDate(x.emptyOn) })}` : x.daysLeft === null ? `, ${tr('zurzeit kein Verbrauch')}` : '';
    return `<label class="input"><span class="label">${esc(r.name)}</span><input data-bind="rows.${i}.until" type="date" min="${info.minDate}" value="${esc(r.until)}">
        <span class="muted small">${x.noStock ? tr('Kein Bestand eingetragen') : tr('{amount} im Lager', { amount: esc(formatStock(x.remainingFmKg)) })}${esc(reach)}</span></label>`;
  };
  return `<section class="card"><h2>${tr('Bis wann soll das Futter reichen?')}</h2>
      ${info.problems.length ? `<div class="message"><strong>${tr('Bitte prüfen:')}</strong><br>${info.problems.map((/** @type {string} */ x) => esc(trMessage(x))).join('<br>')}</div>` : ''}
      <p class="muted small">${tr('Trage zum Beispiel ein, wann du die neue Silage öffnen willst. Leere Felder heißen: kein Ziel.')}</p>
      <p class="muted small help-text">${tr('Das Lager zeigt, ob der Bestand beim jetzigen Verbrauch bis dahin reicht. Die Vorschläge für die Ration nehmen nur so viel, dass es passt. Reicht die erlaubte Änderung nicht, sparen sie so viel wie möglich und nennen die Menge, die noch fehlt. Das Futter reicht bis zum Beginn des gewählten Tages.')}</p>
      <div class="form">${draft.rows.map(row).join('') || `<p class="muted">${tr('Noch kein Futter mit Bestand oder Verbrauch.')}</p>`}</div>
      ${actionBar({ ok: tr('Speichern'), okAction: 'stock-goals-save', cancel: tr('Abbrechen') })}
    </section>`;
}
