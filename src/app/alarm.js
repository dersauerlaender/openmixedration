// Signal, wenn ein Zeitschritt (z. B. Nachmischen) sein Ziel erreicht: Vibration und kurzer Ton, wo der Browser es kann.
// Der Ton braucht einen vorherigen Tipp (Start des Zeitschritts), sonst bleibt der Browser stumm.

/** @type {AudioContext|null} */
let ctx = null;

/** Beim Tipp auf „Start“ aufrufen, damit der Ton später spielen darf. */
export function armAlarm() {
  try {
    const AC = /** @type {any} */ (window).AudioContext ?? /** @type {any} */ (window).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    /** @type {AudioContext} */ (ctx).resume?.().catch(() => {});
  } catch {
    ctx = null;
  }
}

/** Dreimal piepen und vibrieren. */
export function ringAlarm() {
  try { navigator.vibrate?.([400, 200, 400, 200, 400]); } catch { /* ohne Vibration */ }
  try {
    if (!ctx) return;
    const t0 = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, t0 + i * 0.6);
      gain.gain.exponentialRampToValueAtTime(0.5, t0 + i * 0.6 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.6 + 0.4);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0 + i * 0.6);
      osc.stop(t0 + i * 0.6 + 0.45);
    }
  } catch { /* ohne Ton */ }
}
