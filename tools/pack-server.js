// Server zum Herunterladen zusammenstellen, mit version.json für die automatischen Updates (server/tray.ps1):
//   node tools/pack-server.js pack <Zielordner>            legt <Zielordner>/openmixedration-server an
//   node tools/pack-server.js info <Zielordner> <ZIP> <Ausgabe>  schreibt version.json für die Webseite, mit Prüfsumme der ZIP-Datei
// `id` ändert sich nur mit dem Inhalt, damit nicht jede App-Version ein Server-Update auslöst. `build` (Zeit des Commits) legt fest, was neuer ist.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const NAME = 'openmixedration-server';
const sha = (/** @type {Buffer|string} */ data) => createHash('sha256').update(data).digest('hex');

/** @param {string} target @param {{build?:number}} [o] */
export function packServer(target, o = {}) {
  const out = join(target, NAME);
  mkdirSync(out, { recursive: true });
  // Nur Dateien aus dem Repository: config.php und data/ eines Testservers gehören nie hinein
  const own = readdirSync(join(root, 'server'), { withFileTypes: true }).filter((f) => f.isFile() && f.name !== 'config.php').map((f) => f.name);
  const sources = Object.fromEntries([...own.map((f) => [f, join(root, 'server', f)]), ['qr.js', join(root, 'src/core/qr.js')], ['LICENSE', join(root, 'LICENSE')]]);
  const files = Object.keys(sources).sort();
  let digest = '';
  for (const f of files) {
    const data = readFileSync(sources[f]);
    digest += `${f}:${sha(data)}\n`;
    writeFileSync(join(out, f), data);
  }
  const version = /APP_VERSION = '([^']+)'/.exec(readFileSync(join(root, 'src/app/version.js'), 'utf8'))?.[1];
  const build = o.build ?? Number(execFileSync('git', ['log', '-1', '--format=%ct'], { cwd: root, encoding: 'utf8' }));
  const info = { version, id: sha(digest).slice(0, 32), build, files };
  writeFileSync(join(out, 'version.json'), JSON.stringify(info, null, 1));
  return info;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [mode, target, zip, output] = process.argv.slice(2);
  if (mode === 'pack') console.log(packServer(target, process.env.OMR_BUILD ? { build: Number(process.env.OMR_BUILD) } : {}));
  else if (mode === 'info') {
    const { version, id, build } = JSON.parse(readFileSync(join(target, NAME, 'version.json'), 'utf8'));
    writeFileSync(output, JSON.stringify({ version, id, build, file: `${NAME}.zip`, sha256: sha(readFileSync(zip)) }));
  } else throw new Error('pack oder info');
}
