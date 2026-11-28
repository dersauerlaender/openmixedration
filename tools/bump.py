#!/usr/bin/env python3
"""Version und Dateiliste aktualisieren: python3 tools/bump.py 0.6.0 [neue/datei.js ...]
Schreibt version.json, src/app/version.js und sw.js passend zueinander (geprüft von tests/release.test.js)."""
import json, re, sys
version, new_files = sys.argv[1], sys.argv[2:]
info = json.load(open('version.json'))
assets = info['assets'] + [f for f in new_files if f not in info['assets']]
json.dump({'version': version, 'assets': assets}, open('version.json', 'w'), ensure_ascii=False, indent=1)
open('src/app/version.js', 'w').write(f"// Version der App. Muss mit version.json und sw.js übereinstimmen (prüft tests/release.test.js).\nexport const APP_VERSION = '{version}';\n")
sw = open('sw.js').read()
sw = re.sub(r"const VERSION = 'omr-shell-[^']+';", f"const VERSION = 'omr-shell-{version}';", sw)
sw = re.sub(r"const SHELL = \[\n.*?\n\];", "const SHELL = [\n" + "\n".join(f"  '{a}'," for a in assets) + "\n];", sw, flags=re.S)
open('sw.js', 'w').write(sw)
print('Version', version, '·', len(assets), 'Dateien')
