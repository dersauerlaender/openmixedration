// Geteilte Datei: Was wurde erkannt, was soll damit geschehen? Dazu die Wahl des Futtermittels für einen Bericht. Nur Darstellung.

import { tr } from './i18n.js';
import { moreFields } from './form.js';
import { esc } from './home.js';
import { formatDate } from './format.js';

const KINDS = /** @type {Record<string, {title:string, action:string, hint:string}>} */ ({
  backup: { get title() { return tr('Sicherung von OpenMixedRation'); }, get action() { return tr('Stand zusammenführen'); }, get hint() { return tr('Neue Einträge kommen dazu, nichts wird überschrieben.'); } },
  robot: { get title() { return tr('Tabelle der Robotersoftware'); }, get action() { return tr('Milch und Kraftfutter einlesen'); }, get hint() { return tr('Vor dem Speichern siehst du eine Vorschau.'); } },
  lab: { get title() { return tr('Laborbericht'); }, get action() { return tr('Nährstoffe übernehmen'); }, get hint() { return tr('Danach wählst du das Futtermittel und prüfst die Werte.'); } },
  label: { get title() { return tr('Lieferschein oder Sackanhänger'); }, get action() { return tr('Nährstoffe übernehmen'); }, get hint() { return tr('Danach wählst du das Futtermittel und prüfst die Werte.'); } },
  feedtable: { get title() { return tr('Futterwerttabelle'); }, get action() { return tr('Als Futterwerttabelle speichern'); }, get hint() { return tr('Die Tabelle bleibt auf diesem Gerät.'); } },
});

/** @param {{items: import('./shared-actions.js').SharedItem[]}} v */
export function renderShared({ items }) {
  const button = (/** @type {number} */ i, /** @type {string} */ kind, /** @type {string} */ cls) => `<button class="${cls}" data-action="shared-use" data-index="${i}" data-kind="${kind}">${KINDS[kind].action}</button>`;
  return `${items.map((it, i) => {
    const k = it.kind && KINDS[it.kind];
    // Ein Laborbericht und ein Lieferschein führen zum selben Schritt
    const others = ['robot', 'lab', 'backup', 'feedtable'].filter((x) => x !== it.kind && !(x === 'lab' && it.kind === 'label'));
    return `<section class="card">
      <h2>${k ? k.title : tr('Geteilte Datei')}</h2>
      <p class="muted small">${esc(it.name)}${it.detail ? `<br>${esc(it.detail)}` : ''}</p>
      ${it.done && items.length > 1 ? `<p class="small">${tr('✓ Geöffnet')}</p>` : ''}
      ${k ? `${button(i, /** @type {string} */ (it.kind), 'primary big')}<p class="muted small">${k.hint}</p>
        ${moreFields(others.map((x) => button(i, x, 'secondary')).join(''), { title: tr('Etwas anderes damit machen'), key: 'shared-other' })}`
    : `<p class="message small">${esc(it.problem ?? tr('Der Inhalt wurde nicht erkannt.'))}</p><p>${tr('Was soll mit der Datei geschehen?')}</p><div class="form">${others.map((x) => button(i, x, 'secondary')).join('')}</div>`}
    </section>`;
  }).join('')}
  <button class="secondary" data-action="back">${items.length > 1 ? tr('Fertig') : tr('Datei verwerfen')}</button>`;
}

/** @param {{report: import('./shared-actions.js').Report, name:string}} v @param {{likely:any[], other:any[]}} feeds */
export function renderReportFeed({ report, name }, { likely, other }) {
  const lab = report.kind === 'lab' ? report.lab : undefined;
  const r = report.kind === 'lab' ? report.lab : report.label;
  const n = Object.keys(r.values).length;
  const facts = [lab?.sample, r.date && formatDate(r.date), lab?.dmPercent !== undefined && tr('TS {percent}\u00a0%', { percent: new Intl.NumberFormat('de-DE').format(lab.dmPercent) }), tr('{count} Werte', { count: n }), report.kind === 'label' && report.label.components.length && tr('{count} Bestandteile', { count: report.label.components.length })].filter(Boolean);
  const list = (/** @type {any[]} */ fs) => `<div class="list">${fs.map((f) => `<button class="list-row" data-action="report-feed" data-id="${esc(f.id)}"><span>${esc(f.name)}</span><span>›</span></button>`).join('')}</div>`;
  return `<section class="card"><h2>${lab ? tr('Laborbericht') : tr('Lieferschein')}</h2>
      <p><strong>${esc(facts.join(' · '))}</strong></p>
      <p class="muted small">${esc(name)}</p>
    </section>
    <section class="card"><h2>${tr('Zu welchem Futtermittel?')}</h2>
      ${likely.length ? `${other.length ? `<h3>${tr('Passt vielleicht')}</h3>` : ''}${list(likely)}` : ''}
      ${other.length ? `${likely.length ? `<h3>${tr('Weitere')}</h3>` : ''}${list(other)}` : ''}
      ${likely.length + other.length ? '' : `<p class="muted">${tr('Noch keine Futtermittel angelegt.')}</p>`}
    </section>`;
}
