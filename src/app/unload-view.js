// Entladen und Mitfüttern: Gruppen statt Futtermittel, sonst wie beim Laden. Nur Darstellung; gerechnet wird im Kern.

import { esc } from './home.js';
import { formatKg, formatTarget, formatPercent, devBadge } from './format.js';
import { perAnimalDay } from '../core/index.js';

const SCALE_STEP = 5;
const SUGGESTION = {
  continue: 'weiter entladen',
  completeOrTopUp: 'fast erreicht – fertig oder etwas nachgeben',
  nextOrCorrect: 'Soll erreicht – nächste Gruppe wählen',
  overload: 'mehr als 5 % über Soll – Eingabe prüfen oder so lassen',
};

/**
 * Entladeschritt: Gruppen-Auswahl mit Restsoll, „Entladen bis“, Eingaben, Dock mit Ziffernblock.
 * @param {ReturnType<typeof import('../core/unloading.js').evaluateUnloading>} ev
 * @param {{groups: Record<string, {groupName:string, animalCount:number}>, selected: string, input: string, editingId?: string,
 *   scaleMode: 'cumulative'|'perStep', readings: {id:string, groupId:string, value:number}[], amounts: Map<string, number>, hours:number}} info
 */
export function renderUnload(ev, info) {
  const g = ev.groups.find((x) => x.groupId === info.selected) ?? ev.groups[0];
  const name = (id) => info.groups[id]?.groupName ?? id;
  const picker = `<div class="segmented feeds">${ev.groups.map((x) => `<button data-action="select-unload-group" data-group="${esc(x.groupId)}" class="${x.groupId === g.groupId ? 'on' : ''}">${esc(name(x.groupId))}<small>${x.unloadedFmKg > 0 && x.remainingTargetFmKg < 0.5 ? '✓' : `noch ${formatTarget(x.remainingTargetFmKg, SCALE_STEP)}`}</small></button>`).join('')}</div>`;
  const pct = g.targetFmKg > 0 ? Math.min(100, (g.unloadedFmKg / g.targetFmKg) * 100) : 0;
  const readings = info.readings.filter((r) => r.groupId === g.groupId).map((r, i) => `<button class="reading ${info.editingId === r.id ? 'editing' : ''}" data-action="edit-unload" data-reading="${esc(r.id)}">
      <span class="r-main">${i + 1}. Entladen ${formatKg(info.amounts.get(r.id) ?? 0)}</span><span class="r-sub">Waage ${formatKg(r.value)}</span><span class="edit">${info.editingId === r.id ? 'wird korrigiert' : 'ändern'}</span></button>`).reverse().join('');
  const hint = g.suggestion ? `<p class="message ${g.suggestion === 'nextOrCorrect' || g.suggestion === 'completeOrTopUp' ? 'ok' : ''}">${esc(name(g.groupId))}: ${esc(SUGGESTION[g.suggestion])} ${devBadge(g.deviation)}</p>` : '';
  const body = `
    <section class="step">
      <div class="step-head"><span class="step-no">Entladen</span><span class="step-next">Im Wagen: ${formatKg(ev.wagonFmKg)}</span></div>
      <h2 class="feed">${esc(name(g.groupId))}</h2>
      ${picker}
      <div class="goal"><span class="label">${info.scaleMode === 'cumulative' ? 'Entladen bis' : 'Waage bis'}</span><span class="goal-value">${formatTarget(Math.max(0, g.unloadUntil), SCALE_STEP)}</span></div>
      <div class="bar"><div class="bar-fill" style="width:${pct.toFixed(1)}%"></div></div>
      <div class="bar-legend"><span>Entladen<br><strong>${formatTarget(g.unloadedFmKg, SCALE_STEP)}</strong></span><span>Rest<br><strong>${formatTarget(g.remainingTargetFmKg, SCALE_STEP)}</strong></span><span>Soll<br><strong>${formatTarget(g.targetFmKg, SCALE_STEP)}</strong></span></div>
      ${hint}
      ${readings || '<p class="muted">Noch nichts entladen.</p>'}
    </section>`;
  const display = info.input
    ? `<span class="display-value">${esc(info.input)}</span>`
    : `<span class="display-value placeholder">${info.scaleMode === 'cumulative' ? esc(formatKg(ev.currentScale).replace(' kg', '')) : '0'}</span>`;
  const dock = `<div class="dock">
      <div class="display"><span class="label">${info.editingId ? 'Korrektur' : 'Waage'}</span>${display}<span class="unit">kg</span></div>
      <div class="dock-body">
        <div class="dockrow">
          <button class="secondary" data-action="undo-unload" ${info.readings.length ? '' : 'disabled'}>↶ Letzte löschen</button>
          <button class="secondary" data-action="finish-unload">Entladen fertig</button>
        </div>
        <div class="keypad">
          ${['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0'].map((k) => `<button data-action="key" data-key="${k}">${k}</button>`).join('')}
          <button data-action="key" data-key="⌫" aria-label="Zeichen löschen">⌫</button>
          <button class="ok" data-action="ok" ${info.input ? '' : 'disabled'}>OK</button>
        </div>
      </div>
    </div>`;
  return { body, dock };
}

/**
 * Abschluss nach dem Entladen: je Gruppe Soll, Ist, TM je Tier; Rest im Wagen.
 * @param {ReturnType<typeof import('../core/unloading.js').evaluateUnloading>} ev
 * @param {{groups: Record<string, {groupName:string, animalCount:number}>, dmFraction:number, hours:number}} info dmFraction = TM-Anteil der Mischung
 */
export function renderUnloadSummary(ev, info) {
  const rows = ev.groups.map((g) => {
    const gi = info.groups[g.groupId];
    const dm = perAnimalDay(g.unloadedFmKg * info.dmFraction, { animalCount: gi?.animalCount ?? 0, hours: info.hours });
    return `<tr><td>${esc(gi?.groupName ?? g.groupId)}<br><span class="muted small">Soll ${formatTarget(g.targetFmKg, SCALE_STEP)}</span></td>
      <td class="num">${formatKg(g.unloadedFmKg)}<br>${devBadge(g.deviation)}</td><td class="num">${dm === null ? '–' : formatKg(dm)}</td></tr>`;
  }).join('');
  return `
    <section class="card">
      <h2>Entladen</h2>
      <table class="summary"><thead><tr><th>Gruppe</th><th class="num">Ist FM</th><th class="num">TM/Tier</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="${ev.wagonFmKg > 0.5 ? 'message' : 'muted'}">Im Wagen ${ev.wagonFmKg > 0.5 ? 'bleiben' : 'bleibt'} <strong>${formatKg(Math.max(0, ev.wagonFmKg))}</strong>${ev.wagonFmKg > 0.5 ? ' als Restbeladung.' : '.'}</p>
      <button class="primary big" data-action="finish">Fütterung speichern</button>
      <button class="secondary big" data-action="resume-unload">Weiter entladen</button>
    </section>`;
}

/**
 * Mitgefütterte Gruppen auf dem Startbildschirm: Gruppen mit derselben Ration, je mit Tierzahl und Restfutter.
 * @param {{id:string, name:string}[]} candidates
 * @param {string[]} enabled
 * @param {Record<string, {animalCount:number, refusalAllowance:number}>} values
 * @param {Record<string, number>} targetFm Soll FM je Gruppe
 */
export function renderCoGroups(candidates, enabled, values, targetFm) {
  if (!candidates.length) return '';
  return `<div class="field cogroups"><span class="label">Mitfüttern (gleiche Ration)</span>
    ${candidates.map((g) => {
      const on = enabled.includes(g.id);
      const v = values[g.id];
      return `<div class="cogroup ${on ? 'on' : ''}">
        <label class="check"><input type="checkbox" data-cogroup="${esc(g.id)}" ${on ? 'checked' : ''}> ${esc(g.name)}${on && targetFm[g.id] !== undefined ? ` <span class="hint">· ${formatTarget(targetFm[g.id], SCALE_STEP)}</span>` : ''}</label>
        ${on ? `<div class="co-steppers">
            <span class="co-step"><button data-action="co-animals-dec" data-group="${esc(g.id)}" aria-label="Tierzahl ${esc(g.name)} verringern">−</button><output>${v.animalCount}</output><button data-action="co-animals-inc" data-group="${esc(g.id)}" aria-label="Tierzahl ${esc(g.name)} erhöhen">+</button><span class="hint">Tiere</span></span>
            <span class="co-step"><button data-action="co-refusal-dec" data-group="${esc(g.id)}" aria-label="Restfutter ${esc(g.name)} verringern">−</button><output>${formatPercent(v.refusalAllowance)}</output><button data-action="co-refusal-inc" data-group="${esc(g.id)}" aria-label="Restfutter ${esc(g.name)} erhöhen">+</button><span class="hint">Rest</span></span>
          </div>` : ''}
      </div>`;
    }).join('')}</div>`;
}
