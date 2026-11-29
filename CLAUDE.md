# OpenMixedRation – Hinweise für Claude

OpenMixedRation ist eine Open-Source-App zur Dokumentation der tatsächlichen Fütterung auf Milchviehbetrieben:
Rationen, Beladereihenfolge am Mischwagen mit Erfassung je Schaufel, TS-Messung, Lager mit Silos und Chargen.
Sie ist eine installierbare Web-App (PWA), läuft komplett offline auf Smartphones und am Stall-PC und wird über
GitHub Pages ausgeliefert. Geräte gleichen sich zuerst per Sync-Datei ab; Ordner, WebDAV, Hof-Server und eine
EU-Cloud kommen später als gleichwertige Sync-Ziele dazu. Niemand soll an einen Anbieter gebunden werden.

**Fachliche Grundlage ist `docs/konzept.md`.** Bei Widersprüchen gilt das Konzept. Ist etwas dort nicht
geregelt, frag nach, statt fachliche Regeln zu erfinden.

## Projektaufbau

```
index.html, manifest.webmanifest, sw.js   Einstieg der Web-App (PWA)
src/core/         Rechenkern: Fachlogik, keine UI-, Netz- oder Datenbankabhängigkeiten
src/app/          Oberfläche und Speicher (IndexedDB)
  main.js         Einstieg: Startbildschirm, Beladen und Entladen, Verteiler der Aktionen (handle), Zeichnen
  runtime.js      gemeinsamer Zustand, Arbeitsstand (Ration, Futtermittel), update(), Navigation, Ereignisse speichern
  *-actions.js    Aktionen je Bereich (Lager, Stammdaten, Rationen, TS-Messung, Abgleich …); importieren aus runtime.js,
                  nie aus main.js
  *-view.js       reine Darstellung (HTML aus Daten)
tests/            Tests (Node-Testrunner)
tools/            kleine Hilfsskripte, z. B. lokaler Testserver
docs/             Konzept und Entscheidungen
```

- **Keine Abhängigkeiten, kein Build.** Modernes JavaScript als ES-Module, Typen als JSDoc-Kommentare
  (`src/core/types.js`). GitHub Pages liefert die Dateien so aus, wie sie im Repository liegen. Grund: robust,
  nichts veraltet, und die Entwicklungsumgebung muss keine npm-Pakete laden können. Ein Framework oder
  TypeScript-Prüfung kommt nur nach Rückfrage dazu.
- Tests mit dem eingebauten Node-Testrunner (`node:test`, Node ≥ 22).
- `tests/ui.test.js` ist ein Klicktest im echten Browser: eine komplette Fütterung von der Sicherung bis zum
  Verlauf, Chrome wird über das DevTools-Protokoll gesteuert (`tools/cdp.js`, ohne Abhängigkeiten). Ohne Chrome wird
  er übersprungen; `CHROME_PATH` zeigt auf einen anderen Browser. Bei Änderungen an der Oberfläche muss er grün sein.
- Befehle: `npm test` (alle Tests), `npm run dev` (lokaler Testserver auf http://localhost:8080).
- Auslieferung: Eine GitHub Action führt bei jedem Push auf `main` die Tests aus und veröffentlicht nur bei
  grünen Tests auf GitHub Pages.
- Neue Version: Eintrag in `src/app/changelog.js` (Versionshinweise, Alltagssprache), dann
  `python3 tools/bump.py X.Y.Z [neue Dateien]`; setzt Version und Prüfwerte je Datei (`tests/release.test.js` prüft beides).

## Feste Regeln

1. **Alle Fachlogik gehört in `src/core`.** Die Oberfläche ruft nur Funktionen des Kerns auf und rechnet
   nichts selbst. Kernfunktionen sind rein: gleiche Eingabe, gleiche Ausgabe, keine versteckte Zeit oder Zufall
   (Zeit und IDs werden übergeben).
2. **Tests zuerst bei Fachlogik.** Jede Kernfunktion hat Tests. Bei einem Fehler zuerst einen Test schreiben,
   der ihn zeigt, dann beheben. Vor jedem Commit muss `npm test` grün sein. Tests nie abschwächen, nur damit sie
   bestehen.
3. **Ereignismodell.** Bewegungsdaten sind unveränderliche Ereignisse (Fütterung abgeschlossen, Charge
   eingelagert, Verwurf, TS-Messung, Inventur, Preisänderung, Storno, Korrektur, Stammdaten-Änderung).
   Lagerbestände, Verbräuche und Statistiken werden **immer aus Ereignissen berechnet und nie als Zahl
   gespeichert**. Löschen heißt Storno-Ereignis, Ändern heißt Korrektur-Ereignis.
4. **Ereignis-Grundform:** `{ id, type, schemaVersion, deviceId, occurredAt, recordedAt, payload }`.
   IDs sind UUIDv7. Zeitpunkte als ISO-8601-Strings in UTC; Anzeige in Europe/Berlin.
5. **Einheiten.** Mengen in kg. Intern wird mit Trockenmasse (TM) gerechnet; Frischmasse (FM) ist nur Ein- und
   Ausgabe. Der TS-Gehalt wird intern als Anteil 0–1 geführt, in der Oberfläche in Prozent. Umrechnungen
   FM ↔ TM nur über die zentralen Funktionen im Kern. Gerundet wird nur bei der Anzeige.
6. **Rationen** werden intern pro Tier gespeichert. Eingaben „pro Gruppe“ werden über die Referenz-Tierzahl
   umgerechnet, Eingaben „je 1000 kg FM Mischung“ über die Mischungsmenge.
7. **Kleine Schritte.** Eine Aufgabe, ein überschaubarer Commit. Keine größeren Umbauten und keine neuen
   Abhängigkeiten ohne kurze Begründung und Rückfrage.
8. **Web-App und Daten.**
   - Alle Daten liegen im Browserspeicher (IndexedDB). Datenbank- und Schlüsselnamen beginnen mit `omr-`, weil
     sich alle Apps unter derselben github.io-Adresse den Speicher teilen (z. B. mit der Mulchkarten-App).
   - Beim Start dauerhaften Speicher anfordern (`navigator.storage.persist()`).
   - Die vollständige Sicherung als Datei ist von Anfang an Pflicht. Die App zeigt das Alter der letzten
     Sicherung und erinnert daran. Import führt Ereignisse zusammen und überschreibt nichts.
   - Das Sync- und Sicherungsformat trägt eine Formatversion. Eine ältere App lehnt neuere Dateien mit klarer
     Meldung ab, statt sie falsch zu lesen.
   - Änderungen am gespeicherten Format nur über getestete Migrationen.
   - Ein App-Update wird erst aktiv, wenn keine Fütterung läuft. Eine laufende Fütterung übersteht Neuladen,
     App-Wechsel und Neustart. Weil IndexedDB asynchron schreibt, wird die laufende Beladung zusätzlich nach
     jeder Eingabe synchron in `localStorage` gesichert; beim Start gilt der Stand mit der höheren Revision.
   - Während einer Fütterung bleibt der Bildschirm an (Wake Lock), wo der Browser es kann.
   - Keine externen Dienste, kein Tracking, keine Daten an Dritte. Betriebsdaten kommen nie ins Repository.
     Einzige Ausnahme: Wetter-Hinweise rufen, wenn der Nutzer sie einschaltet, offene Wetterdienste ohne Schlüssel ab
     (Open-Meteo, Bright Sky/DWD). Übertragen werden nur Koordinaten und Zeitraum, nie Betriebsdaten.
9. **Sprache.** Oberfläche und Dokumentation auf Deutsch. Code, Bezeichner und Commit-Nachrichten auf Englisch,
   nach dem Glossar unten.
10. **Lizenz** AGPL-3.0. Keine Daten aus geschützten Futterwerttabellen (z. B. DLG) übernehmen.

## Glossar

| Deutsch | Code |
| --- | --- |
| Futtergruppe | `FeedGroup` |
| Futtermittel | `Feed` |
| Futtermittelkategorie | `FeedCategory` |
| Ration | `Ration` |
| Rationsposition | `RationItem` |
| Kategorie-Position | `CategoryRationItem` |
| Beladereihenfolge | `LoadingSequence` |
| Beladeschritt (Laden, Anweisung, Zeit) | `LoadStep` (`load`, `instruction`, `timer`) |
| Waagenstand je Schaufel | `ScaleReading` |
| Fütterung | `Feeding` |
| Restfutter-Zuschlag | `refusalAllowance` |
| Trockenmasse (TM) | `dryMatter` / `dmKg` |
| Frischmasse (FM) | `freshMatter` / `fmKg` |
| TS-Gehalt | `dmFraction` |
| Silo / Lagerort | `Storage` |
| Charge | `Batch` |
| Verwurf | `Discard` |
| Waagenmodus einfache Waage / Additionswaage | `scaleMode`: `cumulative` / `perStep` |

## Referenz-Testfall (Laktierende, Fütterung 09.10.26)

60 Tiere, 6 % Restfutter-Zuschlag, Fütterung für 24 Stunden. Ration in kg FM für die Gruppe:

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
