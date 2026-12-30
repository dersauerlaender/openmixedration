// Ration als PDF teilen oder herunterladen. Daten sammeln, Aufbau in `ration-pdf.js`.

import { pastureOf, rationNutrition, rationStatus } from '../core/index.js';
import { inGerman, tr } from './i18n.js';
import { choiceDialog } from './dialog.js';
import { formatDate } from './format.js';
import { herdData, milkPriceNow, nutritionInfo, rationFigures, rationParts } from './ration-assess.js';
import { rationPdf } from './ration-pdf.js';
import { state, todayLocal, update } from './runtime.js';
import { DATA_MODE } from './settings.js';
import { APP_VERSION } from './version.js';

/** Reihenfolge der Felder egal @param {any} x @returns {string} */
const stable = (x) => JSON.stringify(x, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));

/** Offene Ration als PDF. Gibt es Preise, fragt die App vorher, ob Futterkosten, IOFC und Milchpreis mit hineinsollen. */
export async function shareRationPdf() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'ration') return;
  const { draft } = v;
  const parts = rationParts(draft);
  if (!parts) return update(() => { state.message = tr('Für das PDF fehlt noch mindestens ein Futtermittel mit Menge.'); });
  const { group, feeds, overview } = parts;
  let withCosts = false;
  if (parts.costs.some((c) => c.eur !== null)) {
    const without = await choiceDialog(group.lactating ? tr('Sollen Futterkosten, IOFC und Milchpreis mit ins PDF?') : tr('Sollen die Futterkosten mit ins PDF?'), tr('Ohne Kosten'), tr('Mit Kosten'));
    if (without === null) return;
    withCosts = !without;
  }
  const herd = herdData(group);
  const today = todayLocal();
  const saved = state.master.ration[draft.id];
  const status = rationStatus(state.master.ration, saved ?? draft, today);
  const price = milkPriceNow();
  const figures = rationFigures(draft);
  // Das Blatt bleibt deutsch: für Beratung und Unterlagen, und die Schrift im PDF kennt nur westeuropäische Zeichen
  const bytes = inGerman(() => rationPdf({
    rationName: draft.name || 'Ohne Namen', groupName: group.name, animalCount: group.animalCount, validFrom: draft.validFrom,
    statusText: { active: 'gilt heute', future: 'gilt noch nicht', past: 'abgelöst', archived: 'archiviert' }[status] ?? '',
    changed: !saved || stable(saved) !== stable(draft), demo: DATA_MODE === 'demo', createdOn: today, appVersion: APP_VERSION, refusalAllowance: draft.refusalAllowance ?? 0,
    overview, nameOf: (x) => (x.feedId ? feeds[x.feedId]?.name : `${state.master.feedCategory[x.categoryId ?? '']?.name ?? 'Kategorie'} (frei)`) ?? '?',
    pastureDmKg: pastureOf(draft, draft.groupId), nutrition: rationNutrition(parts.parts, { cow: herd.cow, lactating: !!group.lactating }), info: nutritionInfo(parts, herd), feedParts: parts.parts,
    ...(withCosts ? { costs: { eur: figures?.eur ?? null, iofcEur: figures?.iofcEur ?? null, milkCt: price.ctPerKg, provisional: !!price.provisional } } : {}),
  }));
  const slug = group.name.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const name = `ration-${slug || 'gruppe'}-${today}.pdf`;
  const file = new File([/** @type {any} */ (bytes)], name, { type: 'application/pdf' });
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: `Ration ${draft.name} (${formatDate(today)})` }); return; }
  } catch (err) { if (err instanceof DOMException && err.name === 'AbortError') return; }
  // Teilen geht hier nicht, zum Beispiel am PC: herunterladen
  const url = URL.createObjectURL(file);
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  update(() => { state.message = tr('„{name}“ unter Downloads gespeichert.', { name }); });
}
