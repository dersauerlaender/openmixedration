// Ausgelieferte Fassung herstellen: alle Skripte der App zu einer Datei bündeln, damit sie schneller startet.
// Aufruf: node tools/build.js _site   (Kopie der Seite, wird an Ort und Stelle umgebaut; siehe .github/workflows/pages.yml)
// Das Repository selbst läuft ohne diesen Schritt. Die Namen im Code bleiben lesbar, damit Fehlermeldungen es auch sind.

import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const site = resolve(process.argv[2] ?? '');
if (!process.argv[2] || existsSync(join(site, '.git'))) throw new Error('Bitte den Ordner mit der Kopie der Seite angeben, nicht das Repository');
const ENTRY = 'src/app/main.js';
const read = (/** @type {string} */ f) => readFileSync(join(site, f), 'utf8');

// Der Lizenzhinweis für fremden Code (QR-Code) muss in jeder Kopie stehen; beim Verkleinern fielen Kommentare weg
const notice = read('src/core/qr.js').split('\n').filter((l, i, all) => all.slice(0, i + 1).every((x) => x.startsWith('//'))).join('\n');
if (!/Copyright \(c\) Project Nayuki[\s\S]*Permission is hereby granted/.test(notice)) throw new Error('Lizenzhinweis in src/core/qr.js nicht gefunden');

const { outputFiles, metafile } = await build({
  entryPoints: [join(site, ENTRY)], bundle: true, format: 'esm', target: 'esnext', charset: 'utf8', write: false, metafile: true, logLevel: 'warning',
  minifyWhitespace: true, minifySyntax: true, absWorkingDir: site, legalComments: 'inline',
  banner: { js: `// OpenMixedRation, AGPL-3.0-or-later. Quellcode: https://github.com/dersauerlaender/openmixedration\n// Enthält src/core/qr.js:\n${notice}` },
});

// Einzelne Skripte entfernen; jedes muss im Bündel stecken, sonst fehlte es in der App
const bundled = new Set(Object.keys(metafile.inputs));
for (const dir of ['src/app', 'src/core']) {
  for (const name of readdirSync(join(site, dir))) {
    const f = `${dir}/${name}`;
    if (!f.endsWith('.js')) continue;
    if (!bundled.has(f) && f !== 'src/core/types.js') throw new Error(`nicht im Bündel: ${f}`);
    rmSync(join(site, f));
  }
}
writeFileSync(join(site, ENTRY), outputFiles[0].contents);

// Dateiliste und Prüfwerte der Auslieferung (im Repository macht das tools/bump.py)
const info = JSON.parse(read('version.json'));
const assets = info.assets.filter((/** @type {string} */ f) => f === ENTRY || !bundled.has(f));
const digest = (/** @type {string} */ f) => createHash('sha256').update(readFileSync(join(site, f === './' ? 'index.html' : f))).digest('hex').slice(0, 16);
const hashes = Object.fromEntries(assets.map((/** @type {string} */ f) => [f, digest(f)]));
writeFileSync(join(site, 'version.json'), JSON.stringify({ version: info.version, assets, hashes }, null, 1));
let sw = read('sw.js');
const swap = (/** @type {RegExp} */ pattern, /** @type {string} */ text) => {
  if (!pattern.test(sw)) throw new Error(`sw.js: ${pattern} nicht gefunden`);
  sw = sw.replace(pattern, () => text);
};
swap(/const SHELL = \[\n[\s\S]*?\n\];/, `const SHELL = [\n${assets.map((/** @type {string} */ a) => `  '${a}',`).join('\n')}\n];`);
swap(/const HASHES = \{\n[\s\S]*?\n\};/, `const HASHES = {\n${assets.map((/** @type {string} */ a) => `  '${a}': '${hashes[a]}',`).join('\n')}\n};`);
writeFileSync(join(site, 'sw.js'), sw);
console.log(`${relative(process.cwd(), site)}: ${bundled.size} Skripte gebündelt (${Math.round(outputFiles[0].contents.length / 1024)} kB), ${assets.length} Dateien`);
