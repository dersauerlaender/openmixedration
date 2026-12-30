// Kalendertermin „Futter leer“ erstellen, verschieben und vergessen. Gemerkt am Futtermittel (`emptyAppointment`).

import { tr } from './i18n.js';
import { appointmentState, calendarFile, nextAppointment } from '../core/index.js';
import { formatDate, formatStock } from './format.js';
import { uuidv7 } from './ids.js';
import { saveMasterData } from './masterdata-actions.js';
import { now, reloadEvents, state, todayLocal, update } from './runtime.js';

/** An allen Futtermitteln der Zeile merken, undefined = vergessen @param {any} r @param {import('../core/appointment.js').EmptyAppointment|undefined} appointment */
async function remember(r, appointment) {
  for (const { feedId } of r.members ?? [r]) {
    const before = /** @type {any} */ (state.master.feed[feedId]);
    if (before) await saveMasterData('feed', before, { ...before, emptyAppointment: appointment });
  }
  await reloadEvents();
}

const failed = (/** @type {unknown} */ err) => update(() => { state.message = tr('Speichern fehlgeschlagen: {error}', { error: err instanceof Error ? err.message : String(err) }); });

/** @param {any} r Reichweite der offenen Seite */
export async function saveAppointment(r) {
  if (!r?.emptyOn || r.emptyOn <= todayLocal()) return;
  const name = r.name ?? state.master.feed[r.feedId]?.name ?? '';
  const known = appointmentState(r, state.master.feed, todayLocal());
  const appointment = nextAppointment(known && { date: known.date, uid: known.uid, sequence: known.sequence }, r.emptyOn, uuidv7());
  const createdAt = now();
  const text = calendarFile({ appointment, title: tr('Futter leer: {name}', { name }), createdAt,
    description: tr('Stand {date}: {amount} im Lager, {amount2} je Tag. Aus OpenMixedRation.', { date: formatDate(createdAt), amount: formatStock(r.remainingFmKg), amount2: formatStock(r.perDayFmKg) }) });
  try {
    await remember(r, appointment);
  } catch (err) { return failed(err); }
  // Teilen geht mit Kalenderdateien in Chrome nicht, deshalb immer als Download
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: `futter-leer-${appointment.date}.ics` });
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  update(() => { state.message = tr('Kalenderdatei unter Downloads gespeichert. Öffne sie, um den Termin zu übernehmen.'); });
}

/** @param {any} r */
export async function forgetAppointment(r) {
  if (!r) return;
  try {
    await remember(r, undefined);
    update(() => { state.message = tr('Termin wird nicht mehr verglichen. Im Kalender bleibt er stehen.'); });
  } catch (err) { failed(err); }
}
