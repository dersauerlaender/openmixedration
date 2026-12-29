// Gesundheitsindex der Ration: Bereiche mit Punkten und Grund, in der Bewertung, beim Vergleich und im PDF. Nur Darstellung.

import { POINTS_AT_LIMIT } from '../core/index.js';
import { renderHealthInfo } from './health-info.js';
import { esc } from './home.js';

/** @typedef {import('../core/healthindex.js').Health} Health */
/** @typedef {import('../core/healthindex.js').HealthArea} HealthArea */

const n = (/** @type {number} */ x, /** @type {number} */ d) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }).format(Math.abs(x) < 0.5 * 10 ** -d ? 0 : x);
const plain = (/** @type {number} */ x, /** @type {number} */ d) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: d }).format(x);

export const AREA_NAMES = { rumen: 'Pansen und Struktur', forage: 'Grobfutter', nitrogen: 'Stickstoff im Pansen', minerals: 'Mengenelemente', fat: 'Fett' };
/** Name, Einheit, Nachkommastellen @type {Record<string, [string, string, number]>} */
const VALUES = { structure: ['Strukturindex', '', 0], fibre: ['Faser aus Grob- und Saftfutter', 'g', 0], starch: ['Abbaubare Stärke und Zucker', 'g', 0], sugar: ['Zucker', 'g', 0], forage: ['Anteil an der TM', '%', 1], rmd: ['RMD', 'g N', 1], fat: ['Rohfett', 'g', 0],
  ca: ['Kalzium', 'g', 2], p: ['Phosphor', 'g', 2], mg: ['Magnesium', 'g', 2], na: ['Natrium', 'g', 2], k: ['Kalium', 'g', 2], cl: ['Chlor', 'g', 2], s: ['Schwefel', 'g', 2] };

/** Entscheidender Wert mit Richtwert @param {HealthArea} a */
export function areaReason(a) {
  if (!a.worst) return a.open.length ? 'nicht bewertbar, Mineralstoffwerte fehlen' : 'nicht bewertbar, Werte fehlen';
  const [name, unit, d] = VALUES[a.worst.key];
  const { value, min, max } = a.worst;
  const u = unit ? `\u00a0${unit}` : '';
  const guide = min !== undefined && max !== undefined ? `${plain(min, d)} bis ${plain(max, d)}` : min !== undefined ? `ab ${plain(min, d)}` : `bis ${plain(Number(max), d)}`;
  return `${name} ${n(value, d)}${u}, Richtwert ${guide}${u}${a.open.length ? `; ohne vollständige Werte: ${a.open.map((k) => VALUES[k][0]).join(', ')}` : ''}`;
}
/** Zu hoch oder zu niedrig, nur neben dem Richtwert @param {HealthArea} a @returns {'low'|'high'|undefined} */
function sideOf(a) {
  if (!a.worst || a.points === null || a.points >= POINTS_AT_LIMIT - 1e-9) return undefined;
  return a.worst.min !== undefined && a.worst.value < a.worst.min ? 'low' : 'high';
}
/** Was das für die Kuh heißt. Quellen: Gruber Tabelle und LfL-Futtermittelblatt Futterfett; DLR Rheinland-Pfalz „Weniger N im Futter“ (2020); LGL Bayern, Harnstoff. Ohne Quelle steht nichts. @type {Record<string, string>} */
const MEANING = { rumen: 'Der Pansen kann übersäuern.', 'nitrogen:high': 'Die Leber muss überschüssigen Stickstoff abbauen, das kostet Energie und belastet das Tier.', 'nitrogen:low': 'Den Pansenmikroben fehlt Stickstoff.', 'fat:high': 'Zu viel Fett stört die Pansenmikroben, die Futteraufnahme kann sinken.' };
/** Bewertung in Worten, leer solange der Richtwert eingehalten ist @param {HealthArea} a */
export function areaJudgement(a) {
  const side = sideOf(a);
  return side ? `${side === 'low' ? 'Zu niedrig' : 'Zu hoch'}.${[MEANING[a.key], MEANING[`${a.key}:${side}`]].filter(Boolean).map((t) => ` ${t}`).join('')}` : '';
}
/** Grobfutter ohne Laborwerte, unmaskiert @param {Health} h */
export const untestedNote = (h) => (h.untested.length ? `Ohne Laborwerte gerechnet: ${h.untested.join(', ')}. Der Index kann sich mit einer Untersuchung deutlich ändern.` : '');

/** Bereiche unter dem Richtwert @param {Health} h */
export const weakAreas = (h) => h.areas.filter((a) => a.points !== null && a.points < POINTS_AT_LIMIT - 1e-9);

/** Punkte zur Anzeige: Knapp unter dem Richtwert darf nicht wie „am Richtwert“ aussehen @param {number} x */
export const shownPoints = (x) => (x < POINTS_AT_LIMIT - 1e-9 ? Math.min(POINTS_AT_LIMIT - 1, Math.round(x)) : Math.round(x));

/** Ergebnis in einer Zeile @param {Health} h */
export function healthResult(h) {
  if (h.score === null) return 'nicht bewertbar, Werte fehlen';
  const weak = weakAreas(h);
  // Sonst der Bereich, der am meisten drückt
  const least = h.areas.filter((a) => a.points !== null && a.points < 99.5).sort((a, b) => Number(a.points) - Number(b.points))[0];
  return `${shownPoints(h.score)} von 100${h.complete ? '' : ', unvollständig'}${weak.length ? `, Richtwert verfehlt: ${weak.map((a) => AREA_NAMES[a.key]).join(', ')}` : least ? `, am knappsten: ${AREA_NAMES[least.key]}` : ''}`;
}

export const HEALTH_NOTE = 'Der Index bewertet die gerechnete Ration, nicht den Zustand der Kühe. Partikellänge, Selektion, Futterhygiene und die Versorgung frischer Kühe kennt er nicht. Gewichte und Punktestufen sind eigene Annahmen der App.';

/** Bereiche als Tabelle, darunter die Herangehensweise zum Aufklappen @param {Health} h @param {any} [r] Nährstoffe der Ration, aus denen der Index kommt */
export function renderHealth(h, r) {
  const rows = h.areas.map((a) => `<tr><td>${AREA_NAMES[a.key]}<br><span class="muted small">${areaReason(a)}</span>${areaJudgement(a) ? `<br><span class="small nutrition-warn">${areaJudgement(a)}</span>` : ''}</td><td class="num">${a.points === null ? '–' : a.points < POINTS_AT_LIMIT - 1e-9 ? `<strong class="nutrition-warn">${shownPoints(a.points)}</strong>` : shownPoints(a.points)}</td></tr>`).join('');
  return `<table class="summary compact"><thead><tr><th>Bereich</th><th class="num">Punkte</th></tr></thead><tbody>${rows}
      <tr class="total"><td><strong>Gesundheitsindex</strong></td><td class="num"><strong>${h.score === null ? '–' : shownPoints(h.score)}</strong></td></tr></tbody></table>
    ${h.untested.length ? `<p class="message small">${esc(untestedNote(h))}</p>` : ''}
    ${h.score === null ? '<p class="message small">Für den Index fehlen Angaben zu Faser, Stärke, Zucker oder Passagerate. Sie kommen aus dem Eintrag der Futterwerttabelle.</p>' : h.complete ? '' : '<p class="muted small">Unvollständig: Was sich nicht bewerten lässt, zählt nicht mit.</p>'}
    <p class="muted small help-text">70 Punkte heißt: genau am Richtwert. Mit Abstand sind es bis zu 100, darunter schnell weniger. In jedem Bereich zählt der schlechteste Wert. Der Index ist zur Hälfte der schlechteste Bereich und zur Hälfte das Mittel aller, damit gute Bereiche einen schlechten nicht verdecken; Mengenelemente zählen nur im Mittel. Der Strukturindex der LfL Bayern setzt die Faser aus Grobfutter ins Verhältnis zu Stärke und Zucker, unter 50 droht Pansenübersäuerung.</p>
    <p class="muted small">${HEALTH_NOTE}</p>
    ${r ? renderHealthInfo({ r, health: h }) : ''}`;
}

/** Bereiche, die sich beim Vergleich merklich ändern @param {Health} now @param {Health} before */
export function renderHealthChange(now, before) {
  const list = now.areas.flatMap((a) => {
    const old = before.areas.find((b) => b.key === a.key);
    return a.points === null || old?.points === null || old?.points === undefined || Math.abs(a.points - old.points) < 2 ? [] : [`${AREA_NAMES[a.key]} ${shownPoints(old.points)} → ${shownPoints(a.points)} (${areaReason(a)})`];
  });
  return list.length ? `<p class="small"><strong>Gesundheit ändert sich bei:</strong></p><ul class="small plan-why">${list.map((t) => `<li>${t}</li>`).join('')}</ul>` : '';
}
