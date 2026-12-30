// Prüft, dass Version und Dateiliste von App, Service Worker und version.json zusammenpassen.
// Sonst lädt die Updatesuche eine falsche Version oder der Offline-Cache ist unvollständig.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { packServer } from '../tools/pack-server.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const info = JSON.parse(read('version.json'));
const sw = read('sw.js');
const shell = [...sw.matchAll(/^ {2}'([^']+)',$/gm)].map((m) => m[1]);

test('Version in version.json, src/app/version.js und sw.js stimmt überein', () => {
  assert.match(info.version, /^\d+\.\d+\.\d+$/);
  assert.match(read('src/app/version.js'), new RegExp(`APP_VERSION = '${info.version.replace(/\./g, '\\.')}'`));
  assert.match(sw, new RegExp(`const VERSION = 'omr-shell-${info.version.replace(/\./g, '\\.')}'`));
});

test('Service Worker und version.json nennen dieselben Dateien, und alle gibt es', () => {
  assert.deepEqual([...shell].sort(), [...info.assets].sort());
  for (const f of shell) if (f !== './') assert.ok(existsSync(new URL(`../${f}`, import.meta.url)), `fehlt: ${f}`);
});

test('Alle Dateien der App sind im Offline-Cache', () => {
  for (const dir of ['src/app', 'src/core']) {
    for (const f of readdirSync(new URL(`../${dir}`, import.meta.url))) {
      if (f === 'types.js') continue; // nur JSDoc-Typen, wird nie geladen
      if (f.endsWith('.js') || f.endsWith('.css')) assert.ok(shell.includes(`${dir}/${f}`), `nicht im Service Worker: ${dir}/${f}`);
    }
  }
});

test('Die Auslieferung kopiert alle Dateien des Offline-Caches', () => {
  const workflow = read('.github/workflows/pages.yml');
  const copied = workflow.match(/cp -r ([^\n]+) _site\//)?.[1].split(/\s+/) ?? [];
  for (const f of [...shell.filter((x) => x !== './'), 'version.json']) {
    const top = f.split('/')[0];
    assert.ok(copied.includes(top), `wird nicht ausgeliefert: ${f}`);
  }
});

test('Prüfwerte je Datei passen zum Inhalt (sonst lädt ein Update eine Datei nicht neu): tools/bump.py ausführen', () => {
  const hashesInSw = Object.fromEntries([...sw.matchAll(/^ {2}'([^']+)': '([0-9a-f]{16})',$/gm)].map((m) => [m[1], m[2]]));
  assert.deepEqual(Object.keys(info.hashes ?? {}).sort(), [...info.assets].sort());
  assert.deepEqual(hashesInSw, info.hashes);
  for (const f of info.assets) {
    const bytes = readFileSync(new URL(`../${f === './' ? 'index.html' : f}`, import.meta.url));
    assert.equal(info.hashes[f], createHash('sha256').update(bytes).digest('hex').slice(0, 16), `Prüfwert veraltet: ${f}`);
  }
});

test('Versionshinweise: Eintrag für die aktuelle Version, neueste zuerst', async () => {
  const { CHANGELOG } = await import('../src/app/changelog.js');
  assert.equal(CHANGELOG[0].version, info.version, 'bitte in src/app/changelog.js einen Eintrag für diese Version ergänzen');
  assert.ok(CHANGELOG.every((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.date) && e.items.length));
  const num = (v) => v.split('.').map(Number).reduce((s, x) => s * 1000 + x, 0);
  for (let i = 1; i < CHANGELOG.length; i++) assert.ok(num(CHANGELOG[i - 1].version) > num(CHANGELOG[i].version), 'Reihenfolge');
});

test('Server zum Herunterladen: wird bei der Auslieferung gepackt, in der App verlinkt und nicht zwischengespeichert', async () => {
  const zip = 'server/openmixedration-server.zip';
  assert.ok(read('.github/workflows/pages.yml').includes(`../_site/${zip}`));
  assert.ok(read('src/app/relay-view.js').includes(`SERVER_ZIP = '${zip}'`));
  assert.ok(!shell.includes(zip));
  assert.match(sw, /startsWith\(`\$\{scope\}server\/`\)\) return;/);
  for (const f of ['relay.php', 'setup-local.php', 'start-windows.bat', 'tray.ps1', 'setup.ps1', 'README.md']) assert.ok(existsSync(new URL(`../server/${f}`, import.meta.url)), f);
  for (const f of ['start-windows.bat', 'tray.ps1', 'setup.ps1']) assert.ok(!/[^\r]\n/.test(read(`server/${f}`)), `${f} braucht Windows-Zeilenenden`);
  for (const f of ['tray.ps1', 'setup.ps1']) {
    assert.deepEqual([...readFileSync(new URL(`../server/${f}`, import.meta.url)).subarray(0, 3)], [0xef, 0xbb, 0xbf], `${f} braucht UTF-8 mit BOM`);
    // PowerShell beendet Texte auch an typografischen Anführungszeichen
    assert.ok(!read(`server/${f}`).split('\n').some((l) => !l.trim().startsWith('#') && /[„“”]/.test(l)), `${f}: nur gerade Anführungszeichen`);
  }
});

test('Server-Paket: vollständig, ohne Zugangsdaten, Kennung hängt nur vom Inhalt ab', () => {
  const dir = mkdtempSync(join(tmpdir(), 'omr-pack-'));
  try {
    const a = packServer(join(dir, 'a'), { build: 1 });
    const b = packServer(join(dir, 'b'), { build: 2 });
    assert.equal(a.id, b.id);
    assert.equal(a.version, info.version);
    for (const f of ['relay.php', 'setup.ps1', 'tray.ps1', 'start-windows.bat', 'qr.js', 'LICENSE']) assert.ok(a.files.includes(f), f);
    assert.ok(!a.files.some((f) => f === 'config.php' || f === 'version.json'));
    assert.deepEqual(readdirSync(join(dir, 'a/openmixedration-server')).sort(), [...a.files, 'version.json'].sort());
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('Lizenz: Text liegt der Seite und dem Server bei, fremder Code behält seinen Hinweis', () => {
  const pages = read('.github/workflows/pages.yml');
  assert.match(pages, /cp LICENSE _site\/LICENSE\.txt/);
  assert.match(pages, /node tools\/pack-server\.js pack pack/);
  assert.match(read('src/core/qr.js'), /Copyright \(c\) Project Nayuki\. \(MIT License\)[\s\S]*Permission is hereby granted/);
  assert.match(read('src/app/fonts/OFL.txt'), /SIL OPEN FONT LICENSE Version 1\.1/);
});

test('Schriften: jede eingebundene Datei liegt bei und ist im Offline-Cache', () => {
  const fonts = [...read('src/app/style.css').matchAll(/url\((fonts\/[^)]+)\)/g)].map((m) => `src/app/${m[1]}`);
  assert.ok(fonts.length > 0);
  for (const f of fonts) assert.ok(shell.includes(f), `nicht im Service Worker: ${f}`);
});
