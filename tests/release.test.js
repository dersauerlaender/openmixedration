// Prüft, dass Version und Dateiliste von App, Service Worker und version.json zusammenpassen.
// Sonst lädt die Updatesuche eine falsche Version oder der Offline-Cache ist unvollständig.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';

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
