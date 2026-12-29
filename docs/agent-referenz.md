# Agent-Referenz

Nachschlagewerk zu `CLAUDE.md`. Nur bei Bedarf lesen: Benennung im Code, Referenzdaten für Tests, Klicktest,
Releases.

## Glossar (Deutsch → Code)

| Deutsch | Code |
| --- | --- |
| Futtergruppe | `FeedGroup` |
| Futtermittel | `Feed` |
| Futtermittelkategorie | `FeedCategory` |
| Ration | `Ration` |
| Rationsposition | `RationItem` |
| Kategorie-Position | `CategoryRationItem` |
| Beladereihenfolge | `LoadingSequence` |
| Betriebscode | `farmCode` |
| Vermittlungsserver | `relay` |
| Wirkung der Weide | `PastureEffect` (`off`, `even`, `feeds`, `between`) |
| Hauptkategorie (= Futterart) | `MAIN_CATEGORIES`, `feedType` (`feedcategories.js`) |
| Beladeschritt (Laden, Anweisung, Zeit) | `LoadStep` (`load`, `instruction`, `timer`) |
| Waagenstand je Schaufel | `ScaleReading` |
| Fütterung | `Feeding` |
| Restfutter-Zuschlag | `refusalAllowance` |
| Zuschlag nach Resten anpassen (Restfutter-Regelung) | `adjustAllowance`, Grenzwerte `refusalControl` |
| Nährstoffe / Futterwerte | `nutrients` / `FeedValues` |
| Eigene Werte (Labor, Lieferschein) | `FeedAnalysis`, Ereignis `feed.analysed` |
| Bestandteil eines Mischfutters | `FeedComponent` (`feedmix.js`) |
| Futteraufnahmeniveau (FAN) | `intakeLevel`, `fan` |
| Nährstoffe der Ration, geschätzte Milch | `rationNutrition` |
| Futterwerttabelle | `feedTable`, Eintrag `FeedTableEntry` |
| Trockenmasse (TM) | `dryMatter` / `dmKg` |
| Frischmasse (FM) | `freshMatter` / `fmKg` |
| TS-Gehalt | `dmFraction` |
| Silo / Lagerort | `Storage` |
| Charge | `Batch` |
| Verwurf | `Discard` |
| Waagenmodus einfache Waage / Additionswaage | `scaleMode`: `cumulative` / `perStep` |

## Referenz-Testfall (Laktierende, Fütterung 09.10.26)

Testdaten dazu in `tests/fixtures.js`. 60 Tiere, 6 % Restfutter-Zuschlag, Fütterung für 24 Stunden. Ration in
kg FM für die Gruppe:

| Futtermittel | kg FM Gruppe | Soll (× 1,06) | Ist 09.10.26 |
| --- | --- | --- | --- |
| Frischhaltekonzentrat | 3,3 | 3,5 | 3,55 |
| Gras 2. Schnitt (TS 28,5 %) | 2358 | 2499,5 | 2511 |
| Pressschnitzel | 840 | 890,4 | 885 |
| Ausgleichsfutter | 218 | 231,1 | 235 |
| **Gesamt** | **3419,3** | **3624,5** | **3634,55** |

Die Werte stammen aus der bisher genutzten App und sind dort gerundet angezeigt (z. B. 232 statt 231,1 kg; die
alte App zeigte als Gesamtmenge 3420 bzw. 3625 kg, die Summe der Einzelwerte ist 3419,3 kg).
Tests prüfen unsere eigene Rechnung, nicht diese gerundeten Anzeigen. Fehlende TS-Gehalte dürfen in Tests
angenommen werden; das FM-Ergebnis muss unabhängig davon stimmen.

## Tests im Detail

- Node-Testrunner (`node:test`, Node ≥ 22); `npm test` führt alle Tests aus.
- `tests/ui.test.js` ist ein Klicktest im echten Browser: eine komplette Fütterung von der Sicherung bis zum
  Verlauf. Chrome wird über das DevTools-Protokoll gesteuert (`tools/cdp.js`, ohne Abhängigkeiten). Ohne Chrome
  wird er übersprungen; `CHROME_PATH` zeigt auf einen anderen Browser. Bei Änderungen an der Oberfläche muss er
  grün sein.

## Texte und Übersetzung

- Übersetzbare Texte in der Oberfläche als `tr('Deutscher Text')` aus `i18n.js`, mit Werten `tr('Danach: {name}', { name })`; ganze Sätze statt
  Bausteine, kein HTML im Text. Danach `node tools/lang.js` und die neuen Texte in `lang/en.json` ergänzen (`tests/i18n.test.js` prüft beides).
- Der Rechenkern bleibt deutsch; seine Meldungen übersetzt die Anzeige mit `trMessage` (Dateien dafür: `MESSAGE_FILES` in `tools/lang.js`).
- Wochentage und Daten mit `dateLocale()` statt fest `de-DE`; Zahlen bleiben `de-DE`.

## Auslieferung und Release

- Eine GitHub Action (`.github/workflows/pages.yml`) führt bei jedem Push auf `main` die Tests aus und
  veröffentlicht nur bei grünen Tests auf GitHub Pages. Davor bündelt `tools/build.js` die Skripte in `_site` und schreibt
  dort Dateiliste und Prüfwerte neu; der Klicktest läuft danach noch einmal mit dieser Fassung (`SERVE_ROOT`).
- Neue Version: Eintrag in `src/app/changelog.js` (Versionshinweise, Alltagssprache), dann
  `python3 tools/bump.py X.Y.Z [neue Dateien]`; setzt Version und Prüfwerte je Datei (`tests/release.test.js`
  prüft beides).
