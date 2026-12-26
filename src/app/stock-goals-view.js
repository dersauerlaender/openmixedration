// Vorratsziele: Bis wann soll ein Futter reichen? Seite zum Eintragen und kurze Texte für Lager und Ration. Nur Darstellung.

import { actionBar } from './form.js';
import { formatDate, formatStock } from './format.js';
import { esc } from './home.js';

/** Ziel in einer Zeile @param {string} until @param {number} missingFmKg */
export const goalText = (until, missingFmKg) => `Ziel ${formatDate(until)}: ${missingFmKg > 0 ? `fehlen ${formatStock(missingFmKg)}` : 'reicht'}`;

/**
 * @param {{rows:{name:string, until:string}[]}} draft
 * @param {{ranges:{remainingFmKg:number, daysLeft:number|null, emptyOn:string|null, noStock?:boolean}[], minDate:string, problems:string[]}} info ranges: je Zeile in derselben Reihenfolge
 */
export function renderStockGoals(draft, info) {
  const row = (/** @type {typeof draft.rows[number]} */ r, /** @type {number} */ i) => {
    const x = info.ranges[i];
    const reach = x.noStock ? '' : x.emptyOn ? `, reicht bis ${formatDate(x.emptyOn)}` : x.daysLeft === null ? ', zurzeit kein Verbrauch' : '';
    return `<label class="input"><span class="label">${esc(r.name)}</span><input data-bind="rows.${i}.until" type="date" min="${info.minDate}" value="${esc(r.until)}">
        <span class="muted small">${x.noStock ? 'Kein Bestand eingetragen' : `${esc(formatStock(x.remainingFmKg))} im Lager`}${esc(reach)}</span></label>`;
  };
  return `<section class="card"><h2>Bis wann soll das Futter reichen?</h2>
      ${info.problems.length ? `<div class="message"><strong>Bitte prüfen:</strong><br>${info.problems.map(esc).join('<br>')}</div>` : ''}
      <p class="muted small">Trage zum Beispiel ein, wann du die neue Silage öffnen willst. Leere Felder heißen: kein Ziel.</p>
      <p class="muted small help-text">Das Lager zeigt, ob der Bestand beim jetzigen Verbrauch bis dahin reicht. Die Vorschläge für die Ration nehmen nur so viel, dass es passt. Reicht die erlaubte Änderung nicht, sparen sie so viel wie möglich und nennen die Menge, die noch fehlt. Das Futter reicht bis zum Beginn des gewählten Tages.</p>
      <div class="form">${draft.rows.map(row).join('') || '<p class="muted">Noch kein Futter mit Bestand oder Verbrauch.</p>'}</div>
      ${actionBar({ ok: 'Speichern', okAction: 'stock-goals-save', cancel: 'Abbrechen' })}
    </section>`;
}
