#!/usr/bin/env python3
"""Version und Dateiliste aktualisieren: python3 tools/bump.py 0.6.0 [neue/datei.js ...]
Schreibt version.json, src/app/version.js und sw.js passend zueinander (geprüft von tests/release.test.js),
mit einem Prüfwert je Datei (SHA-256, die ersten 16 Zeichen). Damit lädt ein Update nur geänderte Dateien.
Nach jeder Änderung an einer Datei der App erneut ausführen (gleiche Version genügt, wenn noch nicht veröffentlicht)."""
import hashlib, json, re, sys
version, new_files = sys.argv[1], sys.argv[2:]
info = json.load(open('version.json'))
assets = info['assets'] + [f for f in new_files if f not in info['assets']]
open('src/app/version.js', 'w').write(f"// Version der App. Muss mit version.json und sw.js übereinstimmen (prüft tests/release.test.js).\nexport const APP_VERSION = '{version}';\n")
def digest(f):
    return hashlib.sha256(open('index.html' if f == './' else f, 'rb').read()).hexdigest()[:16]
hashes = {a: digest(a) for a in assets}
json.dump({'version': version, 'assets': assets, 'hashes': hashes}, open('version.json', 'w'), ensure_ascii=False, indent=1)
sw = open('sw.js').read()
sw = re.sub(r"const VERSION = 'omr-shell-[^']+';", f"const VERSION = 'omr-shell-{version}';", sw)
sw = re.sub(r"const SHELL = \[\n.*?\n\];", "const SHELL = [\n" + "\n".join(f"  '{a}'," for a in assets) + "\n];", sw, flags=re.S)
sw = re.sub(r"const HASHES = \{.*?\n\};", "const HASHES = {\n" + "\n".join(f"  '{a}': '{h}'" + "," for a, h in hashes.items()) + "\n};", sw, flags=re.S)
open('sw.js', 'w').write(sw)
print('Version', version, '·', len(assets), 'Dateien')
