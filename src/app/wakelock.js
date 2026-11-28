// Bildschirm während der Beladung anlassen, wo der Browser es kann.

/** @type {any} */
let lock = null;
let wanted = false;

async function acquire() {
  try {
    if (wanted && !lock && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      lock = await /** @type {any} */ (navigator).wakeLock.request('screen');
      lock.addEventListener('release', () => { lock = null; });
    }
  } catch {
    lock = null; // z. B. Energiesparmodus: dann eben ohne
  }
}

document.addEventListener('visibilitychange', acquire);

/** @param {boolean} on */
export function keepScreenOn(on) {
  wanted = on;
  if (on) acquire();
  else if (lock) lock.release().catch(() => {});
}
