// Futterwerttabelle: Datei lesen, Natrium/Magnesium richtigstellen, suchen, vorschlagen. Alle Werte hier sind erfunden, keine Tabellenwerte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { DLG_TABLE_NAME, effectiveNutrients, masterDataChange, nutrientsFromEntry, parseFeedTable, projectMasterData, searchFeedTable, sodiumMagnesiumSwapped, suggestFeedTableEntries } from '../src/core/index.js';
import { readFromZip } from '../src/app/zip.js';
import { renderEntryList, renderFeedNutrients, renderNutrients } from '../src/app/nutrient-view.js';

const cell = (value, unit = 'g/kg TM') => ({ value: value === null ? null : String(value), unit });
/** DCAB passend zu den Mineralstoffen @param {number} na @param {number} k @param {number} cl @param {number} s */
const dcab = (na, k, cl, s) => Math.round(43.5 * na + 25.6 * k - 28.2 * cl - 62.4 * s);
/** Zeile wie in der Datei; `swap`: Natrium und Magnesium vertauscht */
function row(id, name, conservation, { growth = null, tm = 350, me = 9.9, cp = 111, na = 0.5, mg = 2.5, swap = false, ...more } = {}) {
  return {
    FUTTERART: 'Grundfutter, Grobfutter', LID: '1', KURZBEZEICHNUNG: name, AUFWUCHS: growth, FUTTERMITTELBEZEICHNUNG: name, KONSERVIERUNG: conservation, TMGEHALT: cell(tm, 'g/kg'),
    CA: cell(101), CP: cell(cp), CL: cell(22), CAMIN: cell(5.5), CLMIN: cell(6), MEFAN1: cell(me, 'MJ/kg TM'), NA: cell(swap ? mg : na), MG: cell(swap ? na : mg), K: cell(20), S: cell(2),
    DCAB: cell(dcab(na, 20, 6, 2)), SIDPFAN1: cell(77), ...more, PRIMARYID: id,
  };
}
const TABLE = [
  row('10000010', 'Dauergrünland', 'frisch', { growth: '2', tm: 175 }), row('10000020', 'Dauergrünland', 'siliert', { growth: '2' }), row('10000030', 'Dauergrünland', 'trocken', { growth: '2', tm: 860 }),
  row('10010020', 'Dauergrünland', 'siliert', { growth: '4' }), row('10020020', 'Dauergrünland', 'siliert', { growth: '>1' }), row('10030020', 'Kleegras-Silage, Folgeaufwüchse', 'siliert', { growth: '>1' }),
  row('10040020', 'Maissilage, Verdaulichkeit mittel', 'siliert', { STAERKE: cell(299) }), row('10050010', 'Dauergrünland, Weide, Frühjahr, jung', 'frisch', { tm: 160 }),
  row('20000012', 'Rübenpressschnitzel', 'frisch/siliert', { tm: 250 }), row('30000030', 'Rapsextraktionsschrot unbehandelt', 'trocken', { tm: 890 }), row('30010030', 'Rapsöl', 'trocken', { tm: 990 }),
  row('30020030', 'Körnermais', 'trocken', { tm: 880 }), row('30030000', 'Stroh, Gerste', 'trocken ', { tm: 860 }), row('30040030', 'Milchzuckermelasse', 'feucht', { tm: 430 }),
];
const parse = (rows) => parseFeedTable(JSON.stringify(rows));
const names = (es) => es.map((e) => `${e.name} ${e.conservation ?? ''}`.trim());

test('Datei lesen: Felder, Einheiten, Aufwuchs im Namen', () => {
  const { entries, fixedSodium } = parse(TABLE);
  assert.equal(entries.length, TABLE.length);
  assert.equal(fixedSodium, false);
  const e = entries[1];
  assert.equal(e.name, 'Dauergrünland, 2. Aufwuchs');
  assert.equal(e.conservation, 'siliert');
  assert.equal(e.dmFraction, 0.35);
  // Rohasche und Kalzium, Rohfett und Chlor heißen in der Datei fast gleich
  assert.deepEqual([e.values.ash, e.values.ca, e.values.fat, e.values.cl], [101, 5.5, 22, 6]);
  assert.deepEqual([e.values.me, e.values.sidP, e.values.na, e.values.mg], [9.9, 77, 0.5, 2.5]);
  assert.equal(entries[4].name, 'Dauergrünland, Folgeaufwüchse');
  assert.equal(entries[5].name, 'Kleegras-Silage, Folgeaufwüchse', 'Aufwuchs nicht doppelt');
});

test('Fehlende Werte bleiben unbekannt, nicht 0; echte 0 bleibt 0', () => {
  const [e] = parse([row('1', 'A', null, { STAERKE: cell(0), ZUCKER: cell(null), SE: null, SIDPFAN1: cell('') })]).entries;
  assert.equal(e.values.starch, 0);
  assert.ok(!('sugar' in e.values) && !('se' in e.values) && !('sidP' in e.values));
  assert.equal(e.conservation, undefined);
});

test('Natrium und Magnesium vertauscht: über die DCAB erkannt und in allen Zeilen richtiggestellt', () => {
  const swapped = TABLE.map((r) => ({ ...r, NA: r.MG, MG: r.NA }));
  swapped.push(row('40', 'Ohne Bilanz', 'trocken', { swap: true, DCAB: cell(null) }), row('41', 'Nur Magnesium', 'trocken', { swap: true, MG: cell(null) }));
  const { entries, fixedSodium } = parse(swapped);
  assert.equal(fixedSodium, true);
  for (const e of entries.slice(0, -1)) assert.deepEqual([e.values.na, e.values.mg], [0.5, 2.5], e.name);
  const last = entries.at(-1);
  assert.equal(last?.values.mg, 2.5);
  assert.ok(last && !('na' in last.values));
});

test('Berichtigte Ausgabe wird nicht vertauscht, ohne Bilanz bleibt es, wie es in der Datei steht', () => {
  assert.equal(sodiumMagnesiumSwapped(parse(TABLE).entries.map((e) => e.values)), false);
  assert.equal(sodiumMagnesiumSwapped([{ na: 3, mg: 0.1 }]), false);
  assert.equal(sodiumMagnesiumSwapped([]), false);
});

test('Falsche Dateien werden mit verständlicher Meldung abgelehnt', () => {
  assert.throws(() => parseFeedTable('%PDF-1.4'), /keine lesbare JSON-Datei/);
  assert.throws(() => parseFeedTable('{"format":"openmixedration-backup"}'), /nicht die Futterwerttabelle/);
  assert.throws(() => parse([]), /nicht die Futterwerttabelle/);
  assert.throws(() => parse([{ KURZBEZEICHNUNG: 'X', MEFAN1: null, CP: null, PRIMARYID: 1 }]), /keine Futterwerte/);
});

test('Doppelte Schlüssel und Zeilen ohne Namen entfallen, Zeichen am Dateianfang stört nicht', () => {
  const text = `\ufeff${JSON.stringify([TABLE[0], TABLE[0], { ...TABLE[1], KURZBEZEICHNUNG: null }, null])}`;
  assert.equal(parseFeedTable(text).entries.length, 1);
});

test('Suche: alle Wörter, auch mit den Namen vom Betrieb', () => {
  const { entries } = parse(TABLE);
  assert.deepEqual(names(searchFeedTable(entries, 'Grassilage 2. Schnitt')), ['Dauergrünland, 2. Aufwuchs siliert', 'Dauergrünland, Folgeaufwüchse siliert']);
  assert.deepEqual(names(searchFeedTable(entries, 'rapsschrot')), ['Rapsextraktionsschrot unbehandelt trocken']);
  assert.equal(searchFeedTable(entries, '  ').length, entries.length);
  assert.equal(searchFeedTable(entries, 'gibtesnicht').length, 0);
});

test('Vorschlag: Schnitt, Konservierung nach TS-Gehalt, Mais, Schnitzel, Raps', () => {
  const { entries } = parse(TABLE);
  const first = (/** @type {any} */ feed, category = '') => names(suggestFeedTableEntries(feed, category, entries))[0];
  assert.equal(first({ name: 'Gras 2. Schnitt', dmFraction: 0.285 }), 'Dauergrünland, 2. Aufwuchs siliert');
  assert.equal(first({ name: '4. Schnitt 2026', dmFraction: 0.45 }, 'Grundfutter › Grassilage'), 'Dauergrünland, 4. Aufwuchs siliert');
  assert.equal(first({ name: 'Heu 2. Schnitt', dmFraction: 0.86 }), 'Dauergrünland, 2. Aufwuchs trocken');
  assert.equal(first({ name: 'Maissilage 26', dmFraction: 0.34 }), 'Maissilage, Verdaulichkeit mittel siliert');
  assert.equal(first({ name: 'Körnermais', dmFraction: 0.88 }), 'Körnermais trocken');
  assert.equal(first({ name: 'Pressschnitzel', dmFraction: 0.22, feedType: 'maize' }), 'Rübenpressschnitzel frisch/siliert');
  assert.equal(first({ name: 'Rapsschrot', dmFraction: 0.88 }), 'Rapsextraktionsschrot unbehandelt trocken');
  assert.equal(first({ name: 'Stroh', dmFraction: 0.86 }), 'Stroh, Gerste trocken');
});

test('Vorschlag: nichts für Misch- und Mineralfutter', () => {
  const { entries } = parse(TABLE);
  for (const name of ['Ausgleichsfutter', 'Milchleistungsfutter 19/4', 'Mineralfutter', 'Frischhaltekonzentrat']) assert.deepEqual(suggestFeedTableEntries({ name, dmFraction: 0.88 }, 'Kraftfutter', entries), [], name);
});

test('Zuordnung steht als Stammdatum am Futtermittel und lässt sich entfernen', () => {
  const entry = parse(TABLE).entries[1];
  const feed = { id: 'f', name: 'Gras', dmFraction: 0.3 };
  const event = (/** @type {string} */ id, /** @type {any} */ before, /** @type {any} */ after) => /** @type {any} */ ({ id, type: 'masterdata.changed', recordedAt: id, payload: masterDataChange({ entity: 'feed', before, after }) });
  const withValues = { ...feed, nutrients: nutrientsFromEntry(entry) };
  const events = [event('1', undefined, feed), event('2', feed, withValues)];
  const stored = projectMasterData(events).feed.f;
  assert.equal(stored.nutrients?.table, DLG_TABLE_NAME);
  assert.equal(stored.nutrients?.values.me, 9.9);
  assert.equal(stored.dmFraction, 0.3, 'TS-Gehalt bleibt');
  assert.equal(projectMasterData([...events, event('3', withValues, { ...feed, nutrients: undefined })]).feed.f.nutrients, undefined);
});

/** Kleines ZIP bauen @param {[string, string, boolean][]} files Name, Inhalt, gepackt */
function zip(files) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const [name, text, packed] of files) {
    const raw = Buffer.from(text);
    const data = packed ? deflateRawSync(raw) : raw;
    const n = Buffer.from(name);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(packed ? 8 : 0, 8); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(packed ? 8 : 0, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    local.push(h, n, data); central.push(c, n); offset += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  const all = Buffer.concat([...local, dir, end]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length);
}
const isJson = (/** @type {string} */ n) => n.endsWith('.json');

test('ZIP: richtige Datei gepackt und ungepackt, keine passende, beschädigt', async () => {
  const text = 'ä'.repeat(5000);
  for (const packed of [true, false]) {
    const found = await readFromZip(zip([['E/', '', false], ['E/a.txt', 'x', false], ['E/t.json', text, packed]]), isJson);
    assert.equal(new TextDecoder().decode(found ?? undefined), text);
  }
  assert.equal(await readFromZip(zip([['a.txt', 'x', false]]), isJson), null);
  await assert.rejects(readFromZip(new TextEncoder().encode('PK kein zip, nur Text, lang genug').buffer, isJson), /beschädigt/);
  await assert.rejects(readFromZip(new ArrayBuffer(3), isJson), /beschädigt/);
});

test('Ansichten: Namen maskiert, fehlende Werte als „–“, Anleitung ohne Tabelle', () => {
  const [e] = parse([row('1', 'A <b>', 'siliert', { SE: null })]).entries;
  assert.ok(renderEntryList({ found: [e] }).includes('A &lt;b&gt; (siliert)'));
  const html = renderFeedNutrients({ id: 'f', name: '<i>', nutrients: nutrientsFromEntry(e) }, { effective: effectiveNutrients(nutrientsFromEntry(e), []), analyses: [], batches: [] });
  assert.ok(!html.includes('<i>') && html.includes('9,9 MJ'));
  assert.match(html, /Selen<\/td><td class="num">–</);
  const master = { feed: { f: { id: 'f', name: 'Gras' }, g: { id: 'g', name: 'Mais', nutrients: nutrientsFromEntry(e) } } };
  const effectiveOf = (/** @type {string} */ id) => effectiveNutrients(/** @type {any} */ (master.feed)[id]?.nutrients, []);
  const empty = renderNutrients({ table: null, master, usedIds: new Set(['f']), effectiveOf });
  assert.match(empty, /ZIP auswählen/);
  assert.ok(empty.indexOf('In Rationen') < empty.indexOf('Weitere'));
  assert.match(empty, /data-id="@pasture"><span>Weide<br><span class="muted small">noch keine Werte/, 'die Weide steht bei den Futtermitteln');
  assert.match(renderNutrients({ table: { readAt: '2026-12-25T10:00:00Z', entries: [e] }, master, usedIds: new Set(), effectiveOf }), /1 Einträge, eingelesen am 25\.12\.26/);
});
