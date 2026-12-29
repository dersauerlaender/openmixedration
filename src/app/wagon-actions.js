// Rest im Wagen: bei einer Gruppe entladen, verwerfen oder ins Zwischenlager; Zwischenlager anlegen.
// Was im Wagen ist, rechnet der Kern aus den Fütterungen (wagon.js).

import { activeEntities, EVENT_TYPES, restLots, validateWagonAction } from '../core/index.js';
import { formatKg } from './format.js';
import { uuidv7 } from './ids.js';
import { saveMasterData } from './masterdata-actions.js';
import { goBack, recordEvent, reloadEvents, state, update } from './runtime.js';
import * as store from './store.js';
import { tr } from './i18n.js';

/** Zwischenlager anlegen (aus dem Formular „Rest ins Zwischenlager“) */
export async function createTemporaryStorage() {
  try {
    const id = uuidv7();
    await saveMasterData('storage', undefined, { id, name: 'Zwischenlager', kind: 'temporary' });
    await reloadEvents();
    update(() => { const v = /** @type {any} */ (state.view); if (v?.kind === 'wagon' || v?.kind === 'trough') v.draft.storageId = id; });
  } catch (err) {
    update(() => { state.message = `Zwischenlager konnte nicht angelegt werden: ${err}`; });
  }
}

/** Lager vom Typ Zwischenlager */
export const temporaryStorages = () => activeEntities(state.master.storage).filter((st) => st.kind === 'temporary');

/** Rest entladen oder verwerfen speichern */
export async function saveWagonAction() {
  const v = state.view;
  if (v?.kind !== 'wagon') return;
  const d = v.draft;
  const rest = restLots(state.events).find((w) => w.sourceFeedingId === d.sourceFeedingId && (w.storageId ?? '') === (d.fromStorageId ?? ''));
  if (!rest) return update(() => { v.problems = ['Dieser Rest ist nicht mehr da.']; });
  const fmKg = Number(d.fmKg);
  const problems = validateWagonAction(rest, d.mode === 'unload' ? { fmKg, groupId: d.groupId ?? '' } : { fmKg });
  if (d.mode === 'store' && !d.storageId) problems.push('Bitte ein Zwischenlager wählen.');
  if (problems.length) return update(() => { v.problems = problems; });
  // „Alles“ eingegeben (gerundet angezeigt): genau den Rest buchen
  const amount = Math.abs(fmKg - rest.fmKg) < 0.5 ? rest.fmKg : fmKg;
  try {
    const from = d.fromStorageId ? { storageId: d.fromStorageId } : {};
    if (d.mode === 'unload') {
      const g = state.master.feedGroup[d.groupId ?? ''];
      await recordEvent(EVENT_TYPES.wagonUnloaded, { sourceFeedingId: rest.sourceFeedingId, ...from, groupId: d.groupId, groupName: g?.name, animalCount: g?.animalCount ?? 0, fmKg: amount });
    } else if (d.mode === 'store') {
      await recordEvent(EVENT_TYPES.wagonStored, { sourceFeedingId: rest.sourceFeedingId, storageId: d.storageId, fmKg: amount });
    } else {
      await recordEvent(EVENT_TYPES.wagonDiscarded, { sourceFeedingId: rest.sourceFeedingId, ...from, fmKg: amount, reason: d.reason?.trim() || undefined });
    }
    const text = d.mode === 'unload' ? tr('{kg} Rest bei {name} entladen.', { kg: formatKg(amount), name: state.master.feedGroup[d.groupId ?? '']?.name ?? '' })
      : d.mode === 'store' ? tr('{kg} Rest ins {name} gebracht.', { kg: formatKg(amount), name: state.master.storage[d.storageId ?? '']?.name ?? tr('Zwischenlager') }) : tr('{kg} Rest verworfen.', { kg: formatKg(amount) });
    update(() => { state.message = text; goBack(); });
  } catch (err) {
    update(() => { state.message = tr('Speichern fehlgeschlagen: {error}', { error: String(err) }); });
  }
}
