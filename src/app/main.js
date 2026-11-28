// Einstieg der Oberfläche. Vorerst eine Vorschau, die zeigt, dass Rechenkern und Offline-Betrieb laufen.

import { feedingTargets, stepTargets } from '../core/index.js';
import { demoFeeds, demoRation } from './demo-data.js';
import { formatKg, formatKgRange, formatPercent } from './format.js';

const app = /** @type {HTMLElement} */ (document.getElementById('app'));

/** @param {string} text */
const esc = (text) => text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

async function storageStatus() {
  if (!navigator.storage?.persist) return 'Dieser Browser kann keinen dauerhaften Speicher zusichern.';
  const persisted = (await navigator.storage.persisted()) || (await navigator.storage.persist());
  return persisted
    ? 'Dauerhafter Speicher ist zugesichert.'
    : 'Dauerhafter Speicher wurde noch nicht zugesichert. Tipp: App installieren („Zum Startbildschirm hinzufügen“).';
}

function previewCard() {
  const animalCount = 60;
  const targets = feedingTargets(demoRation, demoFeeds, { animalCount });
  const steps = stepTargets(demoRation, targets, { s1: 640 });
  const itemName = (itemId) => {
    const item = demoRation.items.find((i) => i.id === itemId);
    return item && item.kind === 'feed' ? demoFeeds[item.feedId].name : itemId;
  };
  const rows = steps
    .map((s) => {
      const soll = s.type === 'range' ? formatKgRange(s.minFmKg ?? 0, s.maxFmKg ?? 0) : formatKg(s.fmKg ?? 0);
      const note = s.type === 'remainder' ? ' <span class="muted">(Rest)</span>' : '';
      return `<tr><td>${esc(itemName(s.itemId))}${note}</td><td class="num">${soll}</td></tr>`;
    })
    .join('');
  return `
    <section class="card">
      <h2>Vorschau: Beladung Laktierende</h2>
      <p class="muted">${animalCount} Tiere, ${formatPercent(demoRation.refusalAllowance)} Restfutter.
        Im ersten Schritt wurden 640 kg Grassilage geladen, der Rest passt sich daran an.</p>
      <table>
        <thead><tr><th>Schritt</th><th class="num">Soll FM</th></tr></thead>
        <tbody>${rows}
          <tr class="total"><td>Gesamt</td><td class="num">${formatKg(targets.totalFmKg)}</td></tr>
        </tbody>
      </table>
      <p class="muted">Gesamt in TM: ${formatKg(targets.totalDmKg)} (TS-Gehalte teils angenommen).</p>
    </section>`;
}

async function render() {
  app.innerHTML = `
    <section class="card">
      <h2>Stand der Entwicklung</h2>
      <p>Der Rechenkern für Rationen, Soll-Berechnung und Beladereihenfolge ist fertig und getestet.
        Als Nächstes kommt die Erfassung je Schaufel, danach die Stammdatenpflege.</p>
      <p class="muted" id="storage">Speicher wird geprüft …</p>
    </section>
    ${previewCard()}`;
  const el = document.getElementById('storage');
  if (el) el.textContent = await storageStatus();
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((err) => console.warn('Service Worker:', err));
}

render().catch((err) => {
  app.innerHTML = `<section class="card warn">Fehler beim Start: ${esc(String(err))}</section>`;
});
