// „So entsteht der Gesundheitsindex“: Herangehensweise zum Nachlesen, mit den geltenden Richtwerten und der offenen Ration als Beispiel. Nur Darstellung.

import { HEALTH_WEIGHTS, healthBreakdown, healthSteps, POINTS_AT_LIMIT, structureSteps } from '../core/index.js';
import { moreFields } from './form.js';

/** @typedef {import('../core/healthindex.js').Health} Health */

const num = (/** @type {number} */ x, d = 0) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }).format(Math.abs(x) < 0.5 * 10 ** -d ? 0 : x);
const plain = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(x);
const NAMES = /** @type {Record<import('../core/healthindex.js').HealthKey, string>} */ ({ rumen: 'Pansen und Struktur', forage: 'Grobfutter', nitrogen: 'Stickstoff im Pansen', minerals: 'Mengenelemente', fat: 'Fett' });
/** Wert und Einheit je Stufe @type {Record<string, [string, string]>} */
const STEPS = { structure: ['Strukturindex der LfL', ''], fibre: ['Faser aus Grob- und Saftfutter', 'g'], starch: ['mit abbaubarer Stärke und Zucker', 'g'], fibreLow: ['oder: Faser bei wenig Stärke', 'g'], starchLow: ['mit abbaubarer Stärke und Zucker', 'g'],
  sugar: ['Zucker', 'g'], forage: ['Anteil an der TM', '%'], rmdHigh: ['RMD, Überschuss', 'g N'], rmdLow: ['RMD, Mangel', 'g N'], minerals: ['Gehalt, gemessen am Bedarf', '%'], fat: ['Rohfett', 'g'] };

/** Quellen mit dem, was die App daraus nimmt. Zuletzt abgeglichen am 29.12.2026 */
const SOURCES = [
  ['DLG-Information 1/2025, Rationsoptimierung und Fütterungskontrolle bei Milchkühen', 'https://www.dlg.org/fileadmin/downloads/Landwirtschaft/Tierhaltung/Futtermittel/Fachinfos/Rinder/DLG_Information_01_25.pdf', 'Faser mit Stärke und Zucker, Zucker, Grobfutteranteil, Strukturindex, Untergrenze beim Stickstoff'],
  ['LfL Bayern, Gruber Tabelle zur Milchviehfütterung, 49. Auflage 2026', 'https://www.lfl.bayern.de/mam/cms07/publikationen/daten/informationen/gruber_tabelle_milchviehfuetterung_lfl-information.pdf', 'Strukturindex, Zucker, Rohfett, Stickstoff im Pansen, Bedarf an Mengenelementen nach GfE 2023'],
  ['LfL Bayern, Strukturwirksamkeit und Kraftfutterniveau', 'https://www.lfl.bayern.de/mam/cms07/ite/dateien/strukturwirksamkeit_kraftfutterniveau_milchvieh.pdf', 'wie gut der Strukturindex im Versuch gepasst hat'],
  ['Zebeli u. a. 2008, Journal of Dairy Science 91', 'https://pubmed.ncbi.nlm.nih.gov/18420634/', 'ab welchem Pansen-pH eine Übersäuerung droht'],
];

/** Tabelle: Wert für 100, 70 und 0 Punkte @param {Parameters<typeof healthSteps>[0]} r */
function stepTable(r) {
  let area = '';
  const rows = healthSteps(r).map((s) => {
    const [name, unit] = STEPS[s.key];
    const head = s.area === area ? '' : `<tr><td colspan="4"><strong>${NAMES[s.area]}</strong> <span class="muted small">Gewicht ${num(HEALTH_WEIGHTS[s.area] * 100)}\u00a0%</span></td></tr>`;
    area = s.area;
    return `${head}<tr><td>${name}${unit ? ` <span class="muted small">${unit}</span>` : ''}</td><td class="num">${plain(s.full)}</td><td class="num">${plain(s.limit)}</td><td class="num">${plain(s.zero)}</td></tr>`;
  }).join('');
  return `<table class="summary compact"><thead><tr><th>Punkte</th><th class="num">100</th><th class="num">${POINTS_AT_LIMIT}</th><th class="num">0</th></tr></thead><tbody>${rows}</tbody></table>`;
}

/** Diese Ration Schritt für Schritt @param {Health} h @param {any} r */
function example(h, r) {
  const b = healthBreakdown(h.areas);
  if (!b) return '';
  const s = structureSteps(r);
  return `<h4>Diese Ration nachgerechnet</h4>
    <table class="summary compact"><tbody>${b.rows.map((x) => `<tr><td>${NAMES[x.key]}<br><span class="muted small">${num(x.points, 1)} Punkte × ${num(x.weight * 100, 1)}\u00a0%</span></td><td class="num">${num(x.points * x.weight, 1)}</td></tr>`).join('')}
      <tr><td>Mittel aller Bereiche</td><td class="num">${num(b.mean, 1)}</td></tr>
      <tr><td>Schlechtester Bereich<br><span class="muted small">${NAMES[b.worst.key]}</span></td><td class="num">${num(b.worst.points, 1)}</td></tr>
      <tr class="total"><td>Index<br><span class="muted small">(${num(b.mean, 1)} + ${num(b.worst.points, 1)}) ÷ 2</span></td><td class="num">${num(b.score, 1)}</td></tr></tbody></table>
    ${s ? `<p class="small">Strukturindex: ${num(s.forageNdfKg, 1)}\u00a0kg Faser aus Grobfutter, ${num(s.carbohydratesKg, 1)}\u00a0kg abbaubare Stärke und Zucker je Kuh und Tag. ${s.convertedKg > 0
    ? `(${num(s.carbohydratesKg, 1)} − 2,8) ÷ 0,36 = ${num(s.convertedKg, 1)}. ${num(s.forageNdfKg, 1)} ÷ (${num(s.forageNdfKg, 1)} + ${num(s.convertedKg, 1)}) × 100 = ${num(s.index)}.` : 'Bis 2,8\u00a0kg Stärke und Zucker sagt er laut DLG nichts aus, die App rechnet dann mit 100.'}</p>` : ''}`;
}

/**
 * Ausführliche Erklärung zum Aufklappen
 * @param {{r:any, health?:Health}} info r: Nährstoffe der Ration oder nur die Richtwerte (`guide`); mit health wird die Ration nachgerechnet
 */
export function renderHealthInfo({ r, health }) {
  const link = (/** @type {string[]} */ [name, url, use]) => `<li><a href="${url}" target="_blank" rel="noopener noreferrer">${name}</a>: ${use}</li>`;
  return moreFields(`<div class="small">
    <h4>Was der Index sagt</h4>
    <p>Er zeigt, wie viel Abstand die gerechnete Ration zu den Richtwerten hat, bei denen Fachstellen Probleme erwarten. Er ist kein Messwert und keine Diagnose. Ob es den Kühen gut geht, siehst du an Wiederkauen, Kot, Fressen und Milchinhaltsstoffen.</p>
    <h4>In vier Schritten</h4>
    <ol>
      <li>Aus den Futterwerten und Mengen rechnet die App die Gehalte je kg TM der ganzen Ration, mit Zufütterung und Weide.</li>
      <li>Jeder Wert bekommt Punkte: ${POINTS_AT_LIMIT} genau am Richtwert, 100 mit sicherem Abstand, 0 deutlich daneben. Dazwischen geht es geradlinig.</li>
      <li>In jedem Bereich zählt der schlechteste Wert. Bei der Faser gibt es zwei erlaubte Fälle, der bessere zählt.</li>
      <li>Der Index ist zur Hälfte das gewichtete Mittel aller Bereiche und zur Hälfte der schlechteste Bereich. So kann zum Beispiel viel Struktur einen Stickstoffüberschuss nicht verdecken. Mengenelemente zählen nur im Mittel, weil ihre Werte unsicher sind und sich mit Mineralfutter leicht ausgleichen lassen.</li>
    </ol>
    <p>Was sich nicht bewerten lässt, zählt nicht mit, die übrigen Gewichte steigen im gleichen Verhältnis. Dann steht „unvollständig“ dabei.</p>
    <h4>Punkte je Wert</h4>
    ${stepTable(r)}
    <p class="muted">Angaben in g und g\u00a0N je kg TM, mit deinen Richtwerten aus den Einstellungen.${r.rmdMin === undefined ? ' Die Untergrenze beim Stickstoff rechnet die App je Ration.' : ''}</p>
    ${health ? example(health, r) : ''}
    <h4>Was belegt ist</h4>
    <p>Das gilt für die Vorgaben der App, nicht für Richtwerte, die du selbst geändert hast.</p>
    <ul>
      <li><strong>Strukturindex ab 50:</strong> DLG und LfL. Darunter erwarten sie im Pansen einen pH-Wert unter 6,15 bis 6,2. Eine Auswertung vieler Versuche sieht das Risiko einer Übersäuerung bei einem Tagesmittel unter 6,16.</li>
      <li><strong>Faser und Stärke:</strong> DLG: mindestens 280\u00a0g Faser bei höchstens 250\u00a0g abbaubarer Stärke und Zucker, bei höchstens 210\u00a0g reichen 200\u00a0g Faser. <strong>Zucker</strong> höchstens 75\u00a0g: DLG und LfL.</li>
      <li><strong>Grobfutter ab 50\u00a0%:</strong> Das ist bei der DLG die Untergrenze für sehr hohe Leistung oder viel faserreiches Nebenfutter. Üblich sind 55 bis 65\u00a0% (DLG) oder 60 bis 70\u00a0% (LfL). Volle Punkte gibt es deshalb erst ab 60\u00a0%.</li>
      <li><strong>Stickstoff im Pansen (RMD):</strong> LfL: −2 bis 0\u00a0g bei hoher Leistung, 0 bis 2\u00a0g bei Altmelkern und frisch abgekalbten Kühen. Die App unterscheidet nicht nach Laktationstag: Bis 2\u00a0g ist es in Ordnung, das Beste ist 0 oder etwas darunter. Einen Mangel bis 10\u00a0% toleriert die DLG bei gut abgestimmten Rationen.</li>
      <li><strong>Rohfett bis 45\u00a0g:</strong> LfL: 40 bis 45\u00a0g bei langsamer Gewöhnung. Die DLG nennt 40\u00a0g, etwa dort gibt es volle Punkte. Geschütztes Fett darf darüber gehen, das erkennt die App nicht.</li>
      <li><strong>Mengenelemente:</strong> Bedarf nach GfE 2023, für die Milch, die die Ration hergibt.</li>
    </ul>
    <h4>Was wir selbst festgelegt haben</h4>
    <p>Für die Gewichte, die Abstände für 100 und 0 Punkte und die Mischung aus Mittel und schlechtestem Bereich gibt es keine Quelle. Der Pansen wiegt am meisten, weil wir eine Übersäuerung für das größte Risiko halten.</p>
    <p>Wir haben an 5.000 erfundenen Rationen geprüft, wie viel daran hängt. Mit gleichen Gewichten für alle Bereiche ändert sich der Index im Schnitt um 3 Punkte, selten um mehr als 7. Viel wichtiger ist, dass der schlechteste Bereich zur Hälfte zählt: Nur mit dem Mittel läge der Index im Schnitt um 12 Punkte anders. Unterschiede von wenigen Punkten sagen also wenig.</p>
    <h4>Grenzen</h4>
    <ul>
      <li>Er kennt keine Partikellänge, kein Aussortieren am Trog, keine Futterhygiene, keine Fütterungszeiten und keine Einzelkuh.</li>
      <li>Der Strukturindex beschreibt ein Risiko. In einem Versuch der LfL unterschied er die Fütterungsgruppen, sagte das Wiederkauen einzelner Kühe aber kaum voraus.</li>
      <li>Er ist so gut wie die Futterwerte. Ohne Laborwerte der Silage kann er deutlich daneben liegen.</li>
    </ul>
    <h4>Wirkung auf Vorschläge</h4>
    <p>Vorschläge dürfen den Index höchstens um so viele Punkte senken, wie in den Einstellungen steht (Vorgabe 3), unter ${POINTS_AT_LIMIT} Punkten gar nicht. Nur Vorratsziele und nicht erfüllbare Richtwerte gehen vor. In Euro umgerechnet wird er nie.</p>
    <h4>Quellen</h4>
    <ul>${SOURCES.map(link).join('')}</ul>
    <p class="muted">Abgeglichen am 29.12.2026.</p></div>`, { title: 'So entsteht der Index', key: 'health-info' });
}
