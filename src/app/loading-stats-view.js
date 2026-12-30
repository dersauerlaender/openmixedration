// Karten „Beladestatistik“ und „Schaufeln“ der Auswertung. Nur Darstellung; gerechnet wird im Kern (loadingStats, scoopStats)

import { tr } from './i18n.js';
import { esc } from './home.js';
import { formatPercent } from './format.js';

const nf = (/** @type {number} */ d) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: d, minimumFractionDigits: 0 });

/** Zeit als m:ss @param {number|null} sec */
const mmss = (sec) => (sec === null ? '–' : `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`);

/** @param {ReturnType<typeof import('../core/analysis.js').scoopStats>} s */
export function renderScoopStats(s) {
  if (!s.scoops) return '';
  const kg = (/** @type {number|null} */ x) => (x === null ? '–' : nf(0).format(x));
  const rows = s.feeds.map((f) => `<tr><td>${esc(f.name)}<br><span class="muted small">${tr('{count} Schaufeln', { count: f.scoops })} · ${tr('Ø {value} je Beladung', { value: nf(1).format(f.scoopsPerLoading) })}${f.topUps ? ` · ${tr('{count}× nachgelegt', { count: f.topUps })}` : ''}</span></td>
      <td class="num">${kg(f.meanFullKg ?? f.meanKg)}<br><span class="muted small">Ø ${kg(f.meanKg)}</span></td>
      <td class="num">${kg(f.maxKg)}</td>
      <td class="num">${mmss(f.meanSeconds)}<br><span class="muted small">${f.kgPerMinute === null ? '' : `${kg(f.kgPerMinute)} kg/min`}</span></td></tr>`).join('');
  return `<section class="card">
    <h2>${tr('Schaufeln')}</h2>
    <p class="muted small">${tr('{count} Schaufeln in {feedings} Fütterungen.', { count: s.scoops, feedings: s.feedings })}</p>
    <table class="summary compact"><thead><tr><th>${tr('Futtermittel')}</th><th class="num">${tr('volle kg')}</th><th class="num">${tr('max kg')}</th><th class="num">${tr('Zeit')}</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="muted small help-text">${tr('„volle kg“: mittleres Gewicht ohne Nachlegen (letzte Schaufel eines Schritts unter der Hälfte der größten), darunter der Mittelwert aller Schaufeln. „Zeit“: im Mittel je Schaufel, gemessen ab der vorigen Eingabe oder Bestätigung; Abstände über 20 Minuten gelten als Pause. Feinwaage zählt nicht.')}</p>
  </section>`;
}

/** @param {ReturnType<typeof import('../core/analysis.js').loadingStats>} s */
export function renderLoadingStats(s) {
  if (!s.feedings) return '';
  const rows = s.feeds.map((f) => `<tr><td>${esc(f.name)}<br><span class="muted small">${tr('{count}× geladen', { count: f.count })}</span></td>
      <td class="num">${formatPercent(f.meanDeviation, true)}</td><td class="num">${formatPercent(f.meanAbsDeviation)}</td><td class="num">${formatPercent(f.withinShare)}</td></tr>`).join('');
  return `<section class="card">
    <h2>${tr('Beladestatistik')}</h2>
    <p class="muted small">${tr('{count} Fütterungen mit Mischwagen im Zeitraum', { count: s.feedings })}${s.meanLoadMinutes !== null ? ` · ${tr('Beladedauer im Mittel {value} min', { value: nf(0).format(s.meanLoadMinutes) })}` : ''}.</p>
    <table class="summary compact"><thead><tr><th>${tr('Futtermittel')}</th><th class="num">${tr('Ø Abw.')}</th><th class="num">${tr('Ø Betrag')}</th><th class="num">${tr('bis 3 %')}</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="muted small">${tr('Ø Abw. mit Vorzeichen zeigt, ob eher zu viel oder zu wenig geladen wird; Ø Betrag, wie genau. „bis 3 %“: Anteil der Beladungen höchstens 3 % daneben.')}</p>
  </section>`;
}
