// Gespeicherte Fütterungen stornieren (Storno-Ereignis, das Original bleibt).

import { EVENT_TYPES, makeEvent } from '../core/index.js';
import { voidReasonDialog } from './dialog.js';
import { tr } from './i18n.js';
import { uuidv7 } from './ids.js';
import { now, reloadEvents, state, update } from './runtime.js';
import * as store from './store.js';

/** @param {string} feedingId */
export async function voidFeeding(feedingId) {
  const reason = await voidReasonDialog(tr('Fütterung stornieren?'));
  if (reason === null) return;
  try {
    const at = now();
    await store.addEvent(makeEvent({ id: uuidv7(), type: EVENT_TYPES.feedingVoided, deviceId: state.deviceId, occurredAt: at, recordedAt: at, payload: { feedingId, reason: reason.trim() || undefined } }));
    await reloadEvents();
    update(() => { state.message = 'Fütterung storniert. Sie bleibt in der Historie sichtbar.'; });
  } catch (err) {
    update(() => { state.message = tr('Stornieren fehlgeschlagen: {error}', { error: String(err) }); });
  }
}
