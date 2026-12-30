// Suche in den Einstellungen: feste Liste mit Alltagswörtern und dem Ziel je Einstellung. Sucht nur in dieser Liste, nicht in Betriebsdaten.

import { FOOD_LIMITS } from '../core/index.js';
import { trMessage } from './i18n.js';

/**
 * Ziel: `path` = Schieber, `more` = aufzuklappendes Thema, `h2` = Überschrift der Karte in einem Bereich, `action` = eigene Seite, `view` = Seite der Stammdaten
 * @typedef {{part?:'feeding'|'farm', more?:string, path?:string, section?:import('./settings-view.js').SettingsSection, h2?:string, action?:string, view?:'groups', real?:true}} SearchTarget
 * @typedef {{id:string, title:string, where:string, words:string, to:SearchTarget}} SearchEntry `real`: nicht im Demo-Modus
 */

const feeding = (/** @type {string} */ id, /** @type {string} */ title, /** @type {string} */ topic, /** @type {string} */ words, /** @type {SearchTarget} */ to) => ({ id, title, where: `Beladen und Füttern › ${topic}`, words, to: { part: /** @type {'feeding'} */ ('feeding'), ...to } });
const farm = (/** @type {string} */ id, /** @type {string} */ title, /** @type {string} */ words, /** @type {SearchTarget} */ to) => ({ id, title, where: 'Betrieb', words, to: { ...(to.more ? { part: /** @type {'farm'} */ ('farm') } : {}), ...to } });
const card = (/** @type {string} */ id, /** @type {string} */ title, /** @type {string} */ where, /** @type {import('./settings-view.js').SettingsSection} */ section, /** @type {string} */ h2, /** @type {string} */ words) => ({ id, title, where, words, to: { section, h2 } });

/** @type {SearchEntry[]} */
export const SETTINGS_SEARCH = [
  feeding('load-below', 'Fast am Ziel beim Beladen', 'Beladen', 'Toleranz Abweichung zu wenig unter Soll fertig Meldung Schwelle Grenzwert', { more: 'threshold-load', path: 'load.below' }),
  feeding('load-above', 'Zu viel geladen: ab wann warnen', 'Beladen', 'Toleranz Abweichung über Soll überladen Warnung Ziel erreicht Schwelle Grenzwert', { more: 'threshold-load', path: 'load.above' }),
  feeding('unload-below', 'Entladen: unter Soll der Gruppe', 'Entladen', 'Toleranz Abweichung zu wenig abladen verteilen Gruppe', { more: 'threshold-unload', path: 'unload.below' }),
  feeding('unload-above', 'Entladen: über Soll der Gruppe', 'Entladen', 'Toleranz Abweichung zu viel abladen verteilen Gruppe', { more: 'threshold-unload', path: 'unload.above' }),
  feeding('scale', 'Waage: Anzeige und Stufen', 'Waage', 'Waagenschritt Waagenstufe Rundung runden kg Schritte Gesamtgewicht Null tarieren Mischwagen', { more: 'threshold-scale' }),
  feeding('fine-scale', 'Feinwaage für kleine Mengen', 'Waage', 'Mineralfutter Kleinmengen Eimer genau', { more: 'threshold-scale', path: 'fineScaleLimitKg' }),
  feeding('refusal-mean', 'Restfutter-Regelung: Mittel über Fütterungen', 'Restfutter-Regelung', 'Reste Futterreste Zuschlag anpassen Durchschnitt', { more: 'threshold-refusal', path: 'refusalControl.feedings' }),
  feeding('refusal-step', 'Restfutter-Regelung: größte Änderung', 'Restfutter-Regelung', 'Reste Futterreste Zuschlag anpassen je Fütterung', { more: 'threshold-refusal', path: 'refusalControl.maxStep' }),
  feeding('refusal-suggest', 'Ration anpassen vorschlagen ab', 'Restfutter-Regelung', 'Reste Futterreste Zuschlag Vorschlag', { more: 'threshold-refusal', path: 'refusalControl.suggestAbove' }),
  feeding('refusal-suggest-after', 'Ration anpassen nach so vielen Fütterungen', 'Restfutter-Regelung', 'Reste Futterreste Zuschlag Vorschlag in Folge', { more: 'threshold-refusal', path: 'refusalControl.suggestAfter' }),
  feeding('grades', 'Farben im Verlauf und in der Auswertung', 'Bewertung', 'Abweichung Ampel rot gelb grün orange sehr gut mittel schlecht Mischgenauigkeit', { more: 'threshold-grades' }),
  farm('food-limits', 'Höchstmengen je Futter', 'maximal Grenze Obergrenze Vorschlag Milchkuh Futterarten', { action: 'food-limits-open' }),
  farm('nutrient-guide', 'Nährstoff-Richtwerte', 'Faser NDF Struktur Stärke Zucker Fett Eiweiß Mineralstoffe Kalzium Phosphor Magnesium Natrium Spurenelemente Trockensteher Bewertung Ration', { action: 'nutrient-guide-open' }),
  farm('allowance', 'Restfutter-Zuschlag für neue Rationen', 'Reste Futterreste Prozent mehr laden Vorgabe', { more: 'threshold-ration', path: 'refusalAllowance' }),
  farm('dm-diff', 'Erinnerung zum TS-Messen', 'Trockensubstanz Trockenmasse Mischung Probe Abweichung', { more: 'threshold-mixDm', path: 'mixDm.diff' }),
  farm('dm-limit', 'TS-Messen: nur nasse Futtermittel', 'Trockensubstanz Trockenmasse Mischung Silage Kraftfutter Heu Stroh', { more: 'threshold-mixDm', path: 'mixDm.feedLimit' }),
  farm('silo-advance', 'Lagerdichte: Vorschub zwischen Messungen', 'Silo Restlänge messen Dichte Anschnitt', { more: 'threshold-silo', path: 'silo.minAdvanceM' }),
  farm('silo-volume', 'Lagerdichte: Anteil am Silovolumen', 'Silo Restlänge messen Dichte', { more: 'threshold-silo', path: 'silo.minVolumeShare' }),
  farm('silo-min', 'Lagerdichte: üblich ab', 'Silo Dichte Verdichtung kg TM m³', { more: 'threshold-silo', path: 'silo.minDensity' }),
  farm('silo-max', 'Lagerdichte: üblich bis', 'Silo Dichte Verdichtung kg TM m³', { more: 'threshold-silo', path: 'silo.maxDensity' }),
  farm('clock', 'Zeitumstellung', 'Sommerzeit Winterzeit Uhr Stunden sanft', { action: 'clock-open' }),
  { id: 'group-station', title: 'Kraftfutter an der Station', where: 'Stammdaten › Gruppen', words: 'Melkroboter Roboter Kraftfutterstation Transponder Abrufstation Gruppe', to: { view: 'groups' } },
  { id: 'group-pasture', title: 'Weidegang', where: 'Stammdaten › Gruppen', words: 'Weide draußen Sommer Gruppe', to: { view: 'groups' } },
  { id: 'group-count', title: 'Tierzahl, Gewicht, Fett und Eiweiß der Gruppe', where: 'Stammdaten › Gruppen', words: 'Tiere Kühe Anzahl Milch laktierend trocken', to: { view: 'groups' } },
  card('backup', 'Sicherung senden und empfangen', 'Abgleich und Sicherung', 'sync', 'Abgleich und Sicherung', 'Backup speichern einlesen Datei Export Import WhatsApp neues Handy übertragen Stand'),
  card('relay', 'Automatischer Abgleich', 'Abgleich und Sicherung', 'sync', 'Automatischer Abgleich', 'Server Betriebscode QR-Code zweites Gerät Handy PC verbinden synchronisieren Sync WLAN'),
  card('folder', 'Ordnerabgleich', 'Abgleich und Sicherung', 'sync', 'Ordnerabgleich (automatisch)', 'Cloud Ordner PC synchronisieren Sync'),
  card('device', 'Name dieses Geräts', 'Abgleich und Sicherung', 'sync', 'Dieses Gerät', 'Gerätename Handy Stall-PC umbenennen'),
  card('weather', 'Wetter und Wetterstation', 'Wetter', 'weather', 'Wetter', 'Regen Verdunstung Ecowitt Open-Meteo DWD Bright Sky Station Standort Koordinaten Silo nass'),
  card('theme', 'Hell oder dunkel', 'App und Anzeige', 'app', 'Darstellung', 'Farben Dunkelmodus Nachtmodus Design Anzeige Aussehen'),
  card('language', 'Sprache', 'App und Anzeige', 'app', 'Sprache · Language', 'Language English Englisch Polski Polnisch Română Rumänisch Übersetzung Fremdsprache Mitarbeiter'),
  card('install', 'App installieren', 'App und Anzeige', 'app', 'App', 'Startbildschirm Symbol Vollbild offline'),
  card('update', 'Nach Updates suchen', 'App und Anzeige', 'app', 'App', 'Version neu aktualisieren Speicher Speicherplatz'),
  card('demo', 'Demo oder echte Daten', 'App und Anzeige', 'app', 'Daten', 'Beispielbetrieb Beispieldaten ausprobieren testen Demo-Modus'),
  card('usage', 'Nutzung protokollieren', 'App und Anzeige', 'app', 'Nutzung protokollieren', 'Protokoll Klicks Aufzeichnung'),
  card('about', 'Version und Lizenz', 'Über und Datenschutz', 'about', 'Über OpenMixedRation', 'Versionshinweise Neuerungen GitHub Open Source Datenschutz'),
  { id: 'wipe', title: 'Alle Daten löschen', where: 'Über und Datenschutz', words: 'zurücksetzen leeren entfernen neu anfangen', to: { section: 'about', h2: 'Alle Daten löschen', real: true } },
];

/** Umlaute und Groß/Klein angleichen @param {string} s */
const fold = (s) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Eintrag in der eingestellten Sprache; die deutschen Suchwörter gelten weiter @param {SearchEntry} e @returns {SearchEntry} */
const translated = (e) => {
  const names = e.id === 'food-limits' ? FOOD_LIMITS.map((l) => l.name) : [];
  return { ...e, title: trMessage(e.title), where: e.where.split(' › ').map(trMessage).join(' › '), words: [e.words, ...names].flatMap((w) => [w, trMessage(w)]).join(' ') };
};
/** Passt das eingegebene Wort? Auch mit Endung: „Toleranzen“ findet „Toleranz“ @param {string} token @param {string} text */
const matches = (token, text) => text.includes(token) || (token.length > 5 && text.split(/[^a-z0-9]+/).some((w) => w.length >= 5 && token.startsWith(w)));

/**
 * Treffer zur Eingabe: alle Wörter müssen vorkommen, Treffer im Namen zuerst.
 * @param {string} q @param {boolean} [demo] @returns {SearchEntry[]}
 */
export function searchSettings(q, demo = false) {
  const tokens = fold(q).split(/[^a-z0-9]+/).filter(Boolean);
  if (!tokens.length) return [];
  return SETTINGS_SEARCH.map(translated).filter((e) => !(demo && e.to.real) && tokens.every((t) => matches(t, fold(`${e.title} ${e.where} ${e.words}`))))
    .map((e) => ({ e, hits: tokens.filter((t) => matches(t, fold(e.title))).length }))
    .sort((a, b) => b.hits - a.hits).map((x) => x.e);
}
