// QR-Code mit der Kamera lesen. Das Bild wird nur auf dem Gerät ausgewertet (BarcodeDetector des Browsers), nie gespeichert oder gesendet.
// Liegt wie eine Rückfrage über der App, damit das Neuzeichnen die Kamera nicht unterbricht.

import { tr } from './i18n.js';
import { esc } from './home.js';

/** @type {boolean|null} */
let supported = null;

/** Kann dieser Browser QR-Codes lesen? Chrome auf Android ja, iPhone, Firefox und Chrome unter Windows nicht */
export async function detectQrSupport() {
  try {
    const formats = await /** @type {any} */ (window).BarcodeDetector?.getSupportedFormats?.();
    supported = !!formats?.includes('qr_code') && !!navigator.mediaDevices?.getUserMedia;
  } catch { supported = false; }
  return supported;
}
export const canScanQr = () => supported === true;

/**
 * Kamera öffnen, bis ein passender Code gefunden oder abgebrochen ist.
 * @template T
 * @param {{title: string, read: (text: string) => T|null, wrong: string}} o read: null = gehört nicht hierher, weiter suchen
 * @returns {Promise<T|null>} null = abgebrochen. Wirft mit verständlichem Text, wenn die Kamera nicht geht
 */
export async function scanQr(o) {
  /** @type {MediaStream} */
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
  } catch (err) {
    const name = /** @type {any} */ (err)?.name;
    throw new Error(name === 'NotAllowedError' ? tr('Die Kamera ist für diese App nicht erlaubt. Bitte in den Einstellungen des Browsers erlauben oder die Angaben von Hand eingeben.')
      : name === 'NotFoundError' ? tr('Dieses Gerät hat keine Kamera.') : tr('Die Kamera lässt sich gerade nicht öffnen.'));
  }
  const detector = new /** @type {any} */ (window).BarcodeDetector({ formats: ['qr_code'] });
  const wrap = document.createElement('div');
  wrap.className = 'dialog-scrim';
  wrap.innerHTML = `<div class="dialog scan" role="dialog" aria-modal="true" aria-labelledby="scan-title">
    <p id="scan-title">${esc(o.title)}</p>
    <video playsinline muted></video>
    <p class="muted small" role="status" data-scan-hint>${tr('QR-Code ins Bild halten.')}</p>
    <div class="dialog-actions"><button class="secondary big" data-dialog="cancel">${tr('Abbrechen')}</button></div></div>`;
  const video = /** @type {HTMLVideoElement} */ (wrap.querySelector('video'));
  const hint = /** @type {HTMLElement} */ (wrap.querySelector('[data-scan-hint]'));
  document.body.append(wrap);
  return new Promise((resolve) => {
    let done = false;
    const finish = (/** @type {any} */ result) => {
      if (done) return;
      done = true;
      document.removeEventListener('visibilitychange', onHide);
      for (const t of stream.getTracks()) t.stop();
      wrap.remove();
      resolve(result);
    };
    // Kamera nie im Hintergrund weiterlaufen lassen
    const onHide = () => { if (document.visibilityState === 'hidden') finish(null); };
    document.addEventListener('visibilitychange', onHide);
    wrap.addEventListener('click', (ev) => { if (ev.target === wrap || /** @type {HTMLElement} */ (ev.target).closest('[data-dialog]')) finish(null); });
    const look = async () => {
      if (done) return;
      try {
        for (const code of await detector.detect(video)) {
          const result = o.read(code.rawValue);
          if (result) return finish(result);
          hint.textContent = o.wrong;
        }
      } catch { /* Bild noch nicht bereit */ }
      setTimeout(look, 200);
    };
    video.srcObject = stream;
    video.play().catch(() => {});
    look();
  });
}
