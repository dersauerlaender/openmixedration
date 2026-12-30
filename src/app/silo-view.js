// Silomaße des Silostocks (Formular mit Querschnitt-Grafiken) und Prüfung der Restmenge aus der Restlänge. Nur Darstellung.

import { dateLocale, tr, trMessage } from './i18n.js';
import { esc } from './home.js';
import { actionBar } from './form.js';
import { formatStock, formatPercent } from './format.js';

/** @param {number|undefined} x */
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 100) / 100).replace('.', ',') : '');
/** Gerechnete Längen auf 10 cm, genauer lässt sich am Silo nicht messen @param {any} x */
const num1 = (x) => num(typeof x === 'number' ? Math.round(x * 10) / 10 : x);

const sectionLabels = () => /** @type {Record<string, {label:string, sub:string}>} */ ({
  chamber: { label: tr('Kammer'), sub: tr('feste Wände, leicht gewölbt') },
  heap: { label: tr('Freier Haufen'), sub: tr('schräge Seiten, gewölbt') },
  overfilled: { label: tr('Kammer überfüllt'), sub: tr('Haufen über der Wand') },
  bag: { label: tr('Siloschlauch'), sub: tr('liegender Schlauch') },
  area: { label: tr('Fläche direkt'), sub: tr('Querschnitt in m²') },
});

/** Umriss des Querschnitts (Boden y = 60), Wände dick, Silage gefüllt */
const SHAPES = /** @type {Record<string, string>} */ ({
  chamber: '<path class="fill" d="M20 60V28Q60 14 100 28V60Z"/><path class="wall" d="M20 60V22M100 60V22M10 60H110"/>',
  heap: '<path class="fill" d="M12 60L36 30Q60 16 84 30L108 60Z"/><path class="wall" d="M6 60H114"/>',
  overfilled: '<path class="fill" d="M24 60V40L40 26Q60 16 80 26L96 40V60Z"/><path class="wall" d="M24 60V34M96 60V34M10 60H110"/>',
  bag: '<ellipse class="fill" cx="60" cy="38" rx="42" ry="22"/>',
  area: '<rect class="fill" x="26" y="18" width="68" height="42"/><text x="60" y="44" text-anchor="middle" class="big">m²</text>',
});

/** Beschriftungen der Bemaßungsskizze: x, y, Text, Textanker */
const dimensions = () => /** @type {Record<string, [number, number, string, string][]>} */ ({
  chamber: [[60, 70, tr('Breite'), 'middle'], [16, 44, tr('Höhe'), 'end'], [60, 11, tr('Wölbung'), 'middle']],
  heap: [[60, 70, tr('Breite unten'), 'middle'], [60, 11, tr('Breite oben · Wölbung'), 'middle'], [104, 46, tr('Höhe'), 'start']],
  overfilled: [[60, 70, tr('Breite unten'), 'middle'], [60, 10, tr('Breite oben · Wölbung'), 'middle'], [20, 50, tr('Wand'), 'end'], [100, 31, tr('Höhe'), 'start']],
  bag: [[60, 70, tr('Durchmesser'), 'middle'], [106, 40, tr('Höhe'), 'start']],
  area: [[60, 70, tr('Fläche in m²'), 'middle']],
});

/**
 * Kleine 2D-Grafik des Querschnitts; mit labeled als Bemaßungsskizze
 * @param {string} section @param {boolean} [labeled]
 */
export function sectionSvg(section, labeled = false) {
  const labels = labeled ? (dimensions()[section] ?? []).map(([x, y, t, a]) => `<text x="${x}" y="${y}" text-anchor="${a}">${esc(t)}</text>`).join('') : '';
  return `<svg class="silo-svg ${labeled ? 'labeled' : ''}" viewBox="${labeled ? '-16 0 152 76' : '0 0 120 66'}" role="img" aria-label="${esc(sectionLabels()[section]?.label ?? '')}">${SHAPES[section] ?? ''}${labels}</svg>`;
}

/** Auswahl des Querschnitts mit kleinen Grafiken @param {readonly string[]} sections @param {string} current */
function sectionPicker(sections, current) {
  return `<div class="section-picker">${sections.map((k) => `<button class="${k === current ? 'on' : ''}" data-action="silo-section" data-value="${k}">
      ${sectionSvg(k)}<strong>${esc(sectionLabels()[k].label)}</strong><span class="muted small">${esc(sectionLabels()[k].sub)}</span></button>`).join('')}</div>`;
}

/** @param {string} bind @param {string} label @param {number|undefined} value @param {string} unit @param {'number'|'cm'} [type] */
function field(bind, label, value, unit, type = 'number') {
  const shown = type === 'cm' && Number.isFinite(value) ? /** @type {number} */ (value) * 100 : value;
  return `<label class="input"><span class="label">${esc(label)}</span><span class="with-unit"><input data-bind="${bind}" data-type="${type}" type="text" inputmode="decimal" value="${num(shown)}"> ${unit}</span></label>`;
}

const seg = (/** @type {string} */ action, /** @type {string} */ value, /** @type {boolean} */ on, /** @type {string} */ label) => `<button data-action="${action}" data-value="${value}" class="${on ? 'on' : ''}">${label}</button>`;
/** Schlauch und „Fläche direkt“ haben kein Höhenprofil @param {any} g */
export const hasHeights = (g) => (g.section ?? 'chamber') !== 'bag' && g.section !== 'area';
/** @param {string} section */
export const sectionLabel = (section) => sectionLabels()[section]?.label ?? '';

/** Querschnitt wählen und seine Maße @param {any} g @param {readonly string[]} sections passend zur Lagerart */
export function siloShapeFields(g, sections) {
  const section = g.section ?? 'chamber';
  const shape = section === 'bag' ? `<div class="two">${field('geometry.diameterM', tr('Nenndurchmesser'), g.diameterM, 'm')}${field('geometry.bagHeightM', tr('Höhe liegend (optional)'), g.bagHeightM, 'm')}</div>
      <p class="muted small help-text">${tr('Ohne Höhe rechnet die App mit einem runden Schlauch, mit Höhe mit einer Ellipse gleichen Umfangs.')}</p>`
    : section === 'area' ? field('geometry.areaM2', tr('Querschnittsfläche'), g.areaM2, 'm²')
      : `<div class="two">${field('geometry.widthM', section === 'chamber' ? tr('Breite') : tr('Breite unten'), g.widthM, 'm')}${section === 'chamber' ? '' : field('geometry.topWidthM', tr('Breite oben (Schulter)'), g.topWidthM, 'm')}</div>
        ${section === 'overfilled' ? field('geometry.wallHeightM', tr('Wandhöhe'), g.wallHeightM, 'm') : ''}
        ${field('geometry.crownM', tr('Wölbung oben (optional)'), g.crownM, 'cm', 'cm')}
        <p class="muted small help-text">${tr('Die Höhe wird an der Wand bzw. an der Schulter gemessen, die Wölbung kommt obendrauf.')}</p>`;
  return `${sections.length > 1 ? `<div class="input"><span class="label">${tr('Querschnitt')}</span>${sectionPicker(sections, section)}</div>` : ''}
      ${sectionSvg(section, true)}
      ${shape}`;
}

/** Länge und Höhenprofil @param {any} g */
export function siloLengthFields(g) {
  const points = g.mode === 'points';
  const rows = (g.heights ?? []).map((/** @type {any} */ h, /** @type {number} */ i) => `<div class="silo-row">
      ${points ? field(`geometry.heights.${i}.atM`, tr('bei'), h.atM, 'm') : `${field(`geometry.heights.${i}.fromM`, tr('von'), h.fromM, 'm')}${field(`geometry.heights.${i}.toM`, tr('bis'), h.toM, 'm')}`}
      ${field(`geometry.heights.${i}.heightM`, tr('Höhe'), h.heightM, 'm')}
      ${g.heights.length > 1 ? `<button class="icon" data-action="silo-remove-height" data-index="${i}" aria-label="${tr('Höhe entfernen')}">✕</button>` : ''}
    </div>`).join('');
  return `      <label class="input"><span class="label">${tr('Länge')}</span><span class="with-unit"><input data-bind="geometry.lengthM" data-type="number" type="text" inputmode="decimal" value="${num(g.lengthM)}"> m</span></label>
      ${hasHeights(g) ? `<div class="input"><span class="label">${tr('Höhen entlang der Länge')}</span><div class="segmented">${seg('silo-height-mode', 'sections', !points, tr('Abschnitte'))}${seg('silo-height-mode', 'points', points, tr('Messpunkte'))}</div></div>
      <p class="muted small">${points ? tr('Höhe an einzelnen Stellen; dazwischen wird linear gerechnet, vor dem ersten und nach dem letzten Punkt gleichbleibend.') : tr('Von–bis in m ab dem Siloanfang; die Höhe gilt im Abschnitt als Mittelwert. Die Abschnitte decken das Silo lückenlos von 0 m bis zur Länge ab.')}</p>
      ${rows}
      <button class="secondary" data-action="silo-add-height">＋ ${points ? tr('Messpunkt') : tr('Abschnitt')}</button>` : ''}`;
}

/** Anschnittseite, Lagerdichte und Datum @param {any} draft */
export function siloCutFields(draft) {
  const g = draft.geometry;
  return `      <div class="input"><span class="label">${tr('Angeschnitten wird')}</span><div class="segmented">${seg('silo-face', 'start', g.faceAt !== 'end', tr('am Anfang (0 m)'))}${seg('silo-face', 'end', g.faceAt === 'end', tr('am Ende'))}</div></div>
      <label class="input"><span class="label">${tr('Lagerdichte (optional)')}</span><span class="with-unit"><input data-bind="geometry.densityKgDmPerM3" data-type="number" type="text" inputmode="decimal" value="${num(g.densityKgDmPerM3)}"> ${tr('kg TM/m³')}</span></label>
      <p class="muted small help-text">${tr('Leer: aus der eingelagerten Menge ÷ Volumen des ganzen Silos. Das stimmt nur, wenn das Silo voll eingelagert wurde; sonst die Dichte eintragen.')}</p>
      <label class="input"><span class="label">${tr('Gilt ab')}</span><input data-bind="date" type="date" value="${esc(draft.date)}"></label>`;
}

/**
 * Formular „Silomaße“ des Silostocks: Querschnitt (Grafiken), Bemaßungsskizze, Länge, Höhenprofil, Anschnittseite, Dichte
 * @param {any} draft Entwurf {date, geometry} @param {{storageName:string, sections:readonly string[], prompt:boolean, problems:string[], canWizard?:boolean}} info `canWizard`: erste Maße, geht auch Schritt für Schritt
 */
export function renderSiloDims(draft, info) {
  const g = draft.geometry;
  return `<section class="card">
    <h2>${tr('Silomaße')} · ${esc(info.storageName)}</h2>
    ${info.prompt ? `<p class="message">${tr('Neu eingelagert: Ist das Silo jetzt länger oder höher? Dann hier die Maße anpassen.')}</p>` : `<p class="muted small">${tr('Die Maße gelten für alles, was jetzt im Silo liegt, und laufen aus, wenn es leer ist.')}</p>`}
    ${info.problems.length ? `<div class="message"><strong>${tr('Bitte prüfen:')}</strong><br>${info.problems.map((/** @type {string} */ x) => esc(trMessage(x))).join('<br>')}</div>` : ''}
    ${info.canWizard ? `<button class="link" data-action="form-as-wizard">${tr('Schritt für Schritt eintragen')}</button>` : ''}
    <div class="form silo-geometry">
      ${siloShapeFields(g, info.sections)}
${siloLengthFields(g)}
${siloCutFields(draft)}
      <p class="muted small" id="silo-dims-result"></p>
    </div>
    ${actionBar({ ok: tr('Maße speichern'), okAction: 'save-silo-dims', cancel: info.prompt ? tr('Unverändert lassen') : tr('Abbrechen') })}
  </section>`;
}

/** Hinweis bei ungewöhnlicher Dichte aus dem Verbrauch (sie gilt trotzdem) @param {any} x Abschnitt oder gesamt */
export const implausibleText = (x) => (x?.implausible === 'high' ? tr('Dichte ungewöhnlich hoch – Messungen und Silomaße prüfen.')
  : x?.implausible === 'low' ? tr('Dichte ungewöhnlich niedrig – Messungen und Silomaße prüfen.') : '');

/** @param {string} source */
const densityNote = (source) => (source === 'measured' ? tr('Dichte aus dem Verbrauch') : source === 'given' ? tr('Dichte eingetragen') : source === 'stored' ? tr('Dichte aus der Einlagerung') : '');

/**
 * Längsschnitt des Silostocks (SVG): Profil entlang der Länge, Rest gefüllt, entnommener Teil hell, virtuelle Kante
 * gestrichelt mit Restlänge, zuletzt gemessene Kante durchgezogen mit Datum, Anschnittseite markiert.
 * @param {any} status Ergebnis von siloStatus @param {{id?:string, entered?:number}} [opts] entered: gerade eingegebene Restlänge
 */
export function renderSiloProfile(status, { id = 'p', entered } = {}) {
  const g = status.geometry; const face = status.face; const L = g.lengthM;
  const W = 304; const X0 = 8; const base = 70;
  const maxH = Math.max(0.1, ...status.profile.map((/** @type {any} */ p) => p.heightM));
  const sx = W / L; const sy = 50 / maxH;
  const pts = status.profile.map((/** @type {any} */ p) => `${(X0 + p.atM * sx).toFixed(1)},${(base - p.heightM * sy).toFixed(1)}`);
  const outline = `M${X0},${base} L${pts.join(' L')} L${X0 + W},${base} Z`;
  const xAt = (/** @type {number} */ m) => X0 + m * sx;
  const start = g.faceAt === 'end';
  /** Bereich von–bis in m des Rests (zwischen Kante und dem Ende, das zuletzt angeschnitten wird) */
  const rest = face.faceAtM === null ? null : start ? [0, face.faceAtM] : [face.faceAtM, L];
  const gone = face.faceAtM === null ? null : start ? [face.faceAtM, L] : [0, face.faceAtM];
  const clip = (/** @type {string} */ name, /** @type {number[]|null} */ r) => (r ? `<clipPath id="${id}-${name}"><rect x="${xAt(r[0]).toFixed(1)}" y="0" width="${Math.max(0, (r[1] - r[0]) * sx).toFixed(1)}" height="${base + 2}"/></clipPath>` : '');
  const line = (/** @type {number} */ m, /** @type {string} */ cls) => `<line class="${cls}" x1="${xAt(m).toFixed(1)}" y1="14" x2="${xAt(m).toFixed(1)}" y2="${base + 4}"/>`;
  const anchor = (/** @type {number} */ m) => (xAt(m) < 70 ? 'start' : xAt(m) > W - 60 ? 'end' : 'middle');
  const virtual = face.faceAtM === null ? '' : `${line(face.faceAtM, 'vface')}<text x="${xAt(face.faceAtM).toFixed(1)}" y="9" text-anchor="${anchor(face.faceAtM)}">${tr('Rest {value} m', { value: num1(face.remainingLengthM) })}${face.estimated ? ` (${tr('berechnet')})` : ''}</text>`;
  const last = face.lastMeasured;
  const measured = last ? `${line(last.faceAtM, 'mface')}<text x="${xAt(last.faceAtM).toFixed(1)}" y="${base + 24}" text-anchor="${anchor(last.faceAtM)}">${tr('gemessen {date}: {length} m', { date: day(last.at), length: num(last.remainingLengthM) })}</text>` : '';
  const typed = Number.isFinite(entered) && /** @type {number} */ (entered) >= 0 && /** @type {number} */ (entered) <= L
    ? `${line(g.faceAt === 'end' ? /** @type {number} */ (entered) : L - /** @type {number} */ (entered), 'eface')}` : '';
  const axis = `<text x="${X0}" y="${base + 13}" text-anchor="start">${start ? '0 m' : `0 m · ${tr('Anschnitt')} ▸`}</text><text x="${X0 + W}" y="${base + 13}" text-anchor="end">${start ? `◂ ${tr('Anschnitt')} · ` : ''}${num(L)} m</text>`;
  return `<svg class="silo-profile-svg" viewBox="0 0 320 ${base + 30}" role="img" aria-label="${tr('Längsschnitt des Silos')}">
    <defs>${clip('rest', rest)}${clip('gone', gone)}</defs>
    <path class="gone" d="${outline}" ${gone ? `clip-path="url(#${id}-gone)"` : ''}/>
    <path class="rest" d="${outline}" ${rest ? `clip-path="url(#${id}-rest)"` : ''}/>
    <path class="outline" d="${outline}"/>
    ${virtual}${measured}${typed}${axis}
  </svg>`;
}

/** Zeile unter dem Längsschnitt: Kante, Restlänge, Vorschub und Herkunft @param {any} status */
export function renderSiloLine(status) {
  const f = status.face;
  if (f.faceAtM === null) return `<span class="muted small">${tr('Für die Anschnittkante fehlt die Lagerdichte. Bei den Silomaßen eintragen oder eine Restlänge messen.')}</span>`;
  const adv = f.advanceCmPerDay === null ? '' : ` · ${tr('Vorschub {value} cm/Tag', { value: Math.round(f.advanceCmPerDay) })}`;
  const how = f.estimated ? tr('geschätzt, {value}', { value: densityNote(f.densitySource) }) : densityNote(f.densitySource);
  const odd = f.densitySource === 'measured' ? implausibleText(status.density?.overall) : '';
  return `<span class="small"><strong>${tr('Kante bei {value} m', { value: num1(f.faceAtM) })}</strong> · ${tr('Rest {length} m', { length: num1(f.remainingLengthM) })}${adv}</span><br><span class="muted small">${f.basis === 'measured' ? `${lengthSource(f)} · ` : ''}${esc(how)}${f.clamped ? ` · ${tr('mehr als das Silo fasst, Dichte prüfen')}` : ''}</span>${odd ? `<br><span class="small warn-text">${esc(odd)}</span>` : ''}`;
}

/** Herkunft der Restlänge: gemessen, von der Messung aus weitergerechnet oder aus dem Bestand @param {any} f */
function lengthSource(f) {
  const last = f.lastMeasured;
  if (!last) return tr('aus dem Bestand berechnet');
  if (f.basis !== 'measured') return tr('aus dem Bestand berechnet, zuletzt gemessen {date}', { date: day(last.at) });
  return Math.abs(f.remainingLengthM - last.remainingLengthM) < 0.05 ? tr('gemessen {date}', { date: day(last.at) }) : tr('ab {length} m ({date}) gerechnet', { length: num(last.remainingLengthM), date: day(last.at) });
}

/** Karte „Silos“ in der Reichweite: Restlänge und Vorschub je Silo mit Maßen ein Tipp öffnet „Restlänge messen“ @param {{id:string, name:string, status:any}[]} silos */
export function renderSiloRanges(silos) {
  const rows = silos.filter((x) => x.status.face.remainingLengthM !== null).map((x) => {
    const f = x.status.face;
    return `<button class="range-row mini-row" data-action="silo-check" data-id="${esc(x.id)}">
      <span class="row-main"><span class="row-name">${esc(x.name)}</span><span class="row-sub">${lengthSource(f)}</span></span>
      <span class="num">${num1(f.remainingLengthM)} m ›<small>${f.advanceCmPerDay === null ? tr('Vorschub unbekannt') : tr('{value} cm/Tag', { value: Math.round(f.advanceCmPerDay) })}</small></span></button>`;
  }).join('');
  return rows ? `<section class="card"><h2>${tr('Silos: Restlänge und Vorschub')}</h2>${rows}</section>` : '';
}

const m3 = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }).format(x);
const day = (/** @type {string} */ iso) => new Intl.DateTimeFormat(dateLocale(), { day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));
/** @param {string} source */
const densitySource = (source) => (source === 'measured' ? tr('(aus Verbrauch)') : source === 'given' ? tr('(eingetragen)') : source === 'stored' ? tr('(aus Einlagerung)') : '');

/**
 * Gespeicherte Messungen und die Lagerdichte daraus
 * @param {{id:string, at:string, remainingLengthM:number}[]} measurements
 * @param {ReturnType<typeof import('../core/silo.js').siloDensity>} density
 * @param {string|null} [since] letztes Nachfüllen oder Umlagern
 */
function renderDensity(measurements, density, since) {
  if (!measurements.length) {
    return `<h3>${tr('Lagerdichte aus dem Verbrauch')}</h3>
      <p class="muted small">${tr('Noch keine Messung gespeichert. Am besten zuerst die ganze Silolänge mit dem Tag des Anschnitts speichern, dann ab und zu die Restlänge. Aus dem Verbrauch dazwischen (Fütterungen und Verwurf) und dem entnommenen Volumen rechnet die App die tatsächliche Dichte.')}</p>`;
  }
  const rows = density.sections.map((x) => `<tr><td>${day(x.from)} → ${day(x.to)}<br><span class="muted small">${num(x.fromLengthM)} → ${num(x.toLengthM)} m · ${m3(x.volumeM3)} m³ · ${tr('{amount} TM', { amount: formatStock(x.dmKg) })}</span></td>
      <td class="num">${x.densityKgDmPerM3 === null ? '–' : `${Math.round(x.densityKgDmPerM3)} kg/m³${x.implausible ? ' ⚠' : ''}`}</td></tr>`).join('');
  const o = density.overall;
  return `<h3>${tr('Lagerdichte aus dem Verbrauch')}</h3>
    <p class="muted small">${tr('Gespeichert: {list}', { list: measurements.map((m) => `${day(m.at)} ${num(m.remainingLengthM)} m`).join(' · ') })}</p>
    ${since && measurements.some((m) => m.at < since) ? `<p class="muted small">${tr('Am {date} wurde nachgefüllt oder umgelagert. Für die Dichte zählen nur Messungen danach.', { date: day(since) })}</p>` : ''}
    ${rows ? `<table class="summary compact"><tbody>${rows}
      ${o ? `<tr class="total"><td>${tr('Gesamt {from} → {to}', { from: day(o.from), to: day(o.to) })}</td><td class="num">${tr('{value} kg TM/m³', { value: Math.round(/** @type {number} */ (o.densityKgDmPerM3)) })}</td></tr>` : ''}</tbody></table>` : ''}
    ${o && o.implausible ? `<p class="message">${esc(implausibleText(o))} ${tr('Die App rechnet trotzdem mit {value} kg TM/m³.', { value: Math.round(/** @type {number} */ (o.densityKgDmPerM3)) })}</p>` : ''}
    ${density.pending ? `<p class="muted small">${tr('Seit {date} ({length} m) {advance} m Vorschub, {percent} des Silos. Die Dichte aus dem Verbrauch zählt erst ab {min} m und {minPercent} zwischen erster und letzter Messung.', { date: day(density.pending.fromAt), length: num(density.pending.fromLengthM), advance: num(density.pending.advanceM), percent: formatPercent(density.pending.volumeShare), min: num(density.pending.minAdvanceM), minPercent: formatPercent(density.pending.minVolumeShare) })}</p>` : ''}
    <p class="muted small">${o ? tr('Die Restmenge oben rechnet mit der Gesamtdichte von der ersten bis zur letzten Messung, deine Eingabe zählt schon mit. Einzelne Abschnitte dienen nur der Orientierung.') : tr('Für eine Dichte braucht es zwei Messungen mit genug Vorschub und Verbrauch dazwischen; bis dahin gilt die eingetragene Dichte. Deine Eingabe oben zählt schon mit.')}</p>`;
}

/** Ergebnis der Prüfung (wird bei der Eingabe ohne Neuzeichnen der Seite ersetzt) @param {any} info */
export function renderSiloResult(info) {
  const c = info.check;
  const result = !c || c.estimatedFmKg === null
    ? `<p class="muted">${c?.densitySource === 'none' ? tr('Ohne Lagerdichte und ohne eingelagerte Menge lässt sich keine Restmenge rechnen. Bitte beim Lagerort eine Dichte eintragen.') : tr('Restlänge eingeben.')}</p>`
    : `<table class="summary compact"><tbody>
        <tr><td>${tr('Restvolumen')}</td><td class="num">${m3(c.remainingVolumeM3)} m³</td></tr>
        <tr><td>${tr('Lagerdichte {value}', { value: densitySource(c.densitySource) })}</td><td class="num">${tr('{value} kg TM/m³', { value: Math.round(/** @type {number} */ (c.densityKgDmPerM3)) })}</td></tr>
        <tr><td><strong>${tr('Restmenge laut Maß')}</strong></td><td class="num"><strong>${formatStock(c.estimatedFmKg)}</strong></td></tr>
        <tr><td>${tr('Bestand laut App')}</td><td class="num">${formatStock(info.stockFmKg)}</td></tr>
        ${info.face && info.face.remainingLengthM !== null && Number.isFinite(info.enteredLengthM) ? `<tr><td>${tr('Restlänge laut App')}</td><td class="num">${num(info.face.remainingLengthM)} m (${info.enteredLengthM - info.face.remainingLengthM > 0 ? '+' : ''}${num(info.enteredLengthM - info.face.remainingLengthM)} m)</td></tr>` : ''}
        <tr class="total"><td>${tr('Abweichung')}</td><td class="num">${(c.diffFmKg ?? 0) > 0 ? '+' : ''}${formatStock(/** @type {number} */ (c.diffFmKg))} (${formatPercent(/** @type {number} */ (c.diffShare), true)})${c.diffDmKg !== null ? `<br><span class="muted small">${tr('{amount} TM', { amount: `${c.diffDmKg > 0 ? '+' : ''}${esc(formatStock(c.diffDmKg))}` })}</span>` : ''}</td></tr>
      </tbody></table>
      <p class="muted small">${tr('Verglichen wird in TM; die FM von Maß und Bestand stehen mit dem aktuellen TS-Gehalt.')}</p>
      ${info.canInventory ? `<button class="secondary big" data-action="silo-inventory">${tr('Restmenge als Inventur übernehmen')}</button>` : `<p class="muted small">${tr('Mehrere Chargen im Silo: eine Inventur bitte je Charge eintragen.')}</p>`}`;
  return result;
}

/**
 * Restlänge messen und mit dem Bestand vergleichen.
 * @param {any} draft {remainingLengthM, date}
 * @param {{storageName:string, lengthM:number, check: ReturnType<typeof import('../core/silo.js').siloCheck>|null, stockFmKg:number, canInventory:boolean, problems:string[],
 *   measurements:any[], density:any, today:string}} info
 */
export function renderSiloCheck(draft, info) {
  return `<section class="card">
    <h2>${tr('Restlänge messen')} · ${esc(info.storageName)}</h2>
    ${info.problems?.length ? `<div class="message">${info.problems.map((/** @type {string} */ x) => esc(trMessage(x))).join('<br>')}</div>` : ''}
    <div class="form"><label class="input"><span class="label">${tr('Restlänge vom Anschnitt bis zum Siloende')}</span>
      <span class="with-unit"><input data-bind="remainingLengthM" data-type="number" type="text" inputmode="decimal" value="${num(draft.remainingLengthM)}"> m</span></label>
      <label class="input"><span class="label">${tr('Gemessen am')}</span><input type="date" data-bind="date" max="${esc(info.today)}" value="${esc(draft.date ?? '')}"></label></div>
    ${info.status ? renderSiloProfile(info.status, { id: 'chk', entered: draft.remainingLengthM }) : ''}
    <p class="muted small">${tr('Silo {length} m lang. Die Restmenge erscheint nach der Eingabe.', { length: num(info.lengthM) })}${info.status ? ` ${tr('Gestrichelt: Kante laut Bestand der App, grün: deine Eingabe.')}` : ''}</p>
    <div id="silo-result">${renderSiloResult(info)}</div>
    ${actionBar({ ok: tr('Speichern'), okAction: 'silo-measure', cancel: tr('Abbrechen') })}
    ${renderDensity(info.measurements, info.density, info.densitySince)}
  </section>`;
}
