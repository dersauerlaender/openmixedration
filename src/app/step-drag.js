// Beladereihenfolge per Ziehen am Griff ändern, mit Finger oder Maus. Verschiebt während des Ziehens nur die Anzeige und meldet am Ende, welche
// Stelle wohin soll. Die Pfeile daneben bleiben für alle, die nicht ziehen können oder wollen.

/** So nah am Rand (unter Titelleiste, über den Knöpfen unten) scrollt die Seite mit, in px */
const EDGE = 130;

/**
 * Wohin kommt die gezogene Zeile? Eine Nachbarzeile macht Platz, sobald die gezogene ihre Mitte erreicht.
 * @param {{top:number, bottom:number}[]} rows Lage beim Anfassen @param {number} from @param {number} dy Verschiebung
 */
export function dropIndex(rows, from, dy) {
  const top = rows[from].top + dy;
  const bottom = rows[from].bottom + dy;
  const middle = (/** @type {{top:number, bottom:number}} */ r) => (r.top + r.bottom) / 2;
  if (dy > 0) return from + rows.slice(from + 1).filter((r) => bottom > middle(r)).length;
  return from - rows.slice(0, from).filter((r) => top < middle(r)).length;
}

/** @param {HTMLElement} root @param {(from:number, to:number) => void} onMove */
export function initStepDrag(root, onMove) {
  root.addEventListener('pointerdown', (ev) => {
    const grip = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (ev.target).closest('[data-drag-step]'));
    const list = grip?.closest('.sequence');
    if (!grip || !list || !ev.isPrimary || ev.button !== 0) return;
    ev.preventDefault();
    const items = /** @type {HTMLElement[]} */ ([...list.children]);
    const from = Number(grip.dataset.dragStep);
    const rows = items.map((e) => { const r = e.getBoundingClientRect(); return { top: r.top + scrollY, bottom: r.bottom + scrollY }; });
    const space = rows.length > 1 ? rows[1].top - rows[0].bottom : 0;
    const height = rows[from].bottom - rows[from].top + space;
    const startY = ev.clientY + scrollY;
    let y = ev.clientY;
    let to = from;
    let frame = 0;
    const draw = () => {
      // Nicht über das Ende der Liste hinaus
      const dy = Math.max(rows[0].top - rows[from].top, Math.min(rows[rows.length - 1].bottom - rows[from].bottom, y + scrollY - startY));
      to = dropIndex(rows, from, dy);
      items.forEach((e, i) => {
        const shift = i === from ? dy : i > from && i <= to ? -height : i < from && i >= to ? height : 0;
        e.style.transform = shift ? `translateY(${shift}px)` : '';
      });
    };
    const tick = () => {
      const speed = y < EDGE ? (y - EDGE) / 6 : y > innerHeight - EDGE ? (y - innerHeight + EDGE) / 6 : 0;
      if (speed) { scrollBy(0, speed); draw(); }
      frame = requestAnimationFrame(tick);
    };
    const move = (/** @type {PointerEvent} */ e) => { if (e.pointerId === ev.pointerId) { y = e.clientY; draw(); } };
    const end = (/** @type {PointerEvent} */ e) => {
      if (e.pointerId !== ev.pointerId) return;
      cancelAnimationFrame(frame);
      for (const [type, fn] of /** @type {const} */ ([['pointermove', move], ['pointerup', end], ['pointercancel', end]])) grip.removeEventListener(type, fn);
      list.classList.remove('dragging');
      items[from].classList.remove('dragged');
      for (const x of items) x.style.transform = '';
      if (e.type === 'pointerup' && to !== from) onMove(from, to);
    };
    grip.setPointerCapture(ev.pointerId);
    for (const [type, fn] of /** @type {const} */ ([['pointermove', move], ['pointerup', end], ['pointercancel', end]])) grip.addEventListener(type, fn);
    list.classList.add('dragging');
    items[from].classList.add('dragged');
    frame = requestAnimationFrame(tick);
  });
}
