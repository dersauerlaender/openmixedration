# OpenMixedRation – Hinweise für Claude

Offline-PWA zur Fütterungsdokumentation auf Milchviehbetrieben (GitHub Pages). Fachliche Grundlage ist
`docs/konzept.md`; bei Widersprüchen gilt das Konzept. Ist etwas dort nicht geregelt: nachfragen, nicht erfinden.
Nur bei Bedarf lesen: `docs/agent-referenz.md` (Glossar Deutsch → Code, Referenz-Testfall 09.10.26, Klicktest,
Release mit `changelog.js`/`tools/bump.py`).

## Arbeitsmodus

Der Nutzer arbeitet per Vibe Coding über die App und bearbeitet keinen Code selbst.
- Änderungen auf das Nötigste begrenzen, ein Ziel pro Schritt und Commit, keine unbeteiligten Dateien anfassen,
  keine größeren Umbauten ohne Rückfrage.
- Bei Mehrdeutigkeit kurz nachfragen.
- Direkt auf `main` committen und pushen, keine Branches oder PRs, außer auf ausdrücklichen Wunsch. Vor dem Push
  die neuen Commits von `main` holen und `npm test` grün.
- Antworten extrem knapp: geänderte Dateien, Kernentscheidung, Teststatus. Keine langen Erklärungen.

## Aufbau

```
src/core/      Rechenkern: Fachlogik, keine UI-, Netz- oder Datenbankabhängigkeiten; Typen in types.js (JSDoc)
src/app/       Oberfläche und Speicher (IndexedDB)
  main.js      Einstieg, Aktionsverteiler (handle), Ansichten, Zeichnen
  feeding-start.js, loading-screen.js, loading-actions.js  vor der Beladung; Beladen/Entladen: Anzeige, Aktionen
  runtime.js   gemeinsamer Zustand, update(), Navigation, Ereignisse speichern
  *-actions.js Aktionen je Bereich; importieren aus runtime.js, nie aus main.js
  *-view.js    reine Darstellung (HTML aus Daten)
server/        Vermittlungsserver für den Abgleich: eine PHP-Datei ohne Abhängigkeiten, nicht Teil der App
tests/ tools/ docs/
```

## Feste Regeln

1. **Keine Abhängigkeiten, kein Build beim Entwickeln.** ES-Module; das Repo läuft ohne Installation. Einzige Ausnahme
   (Nutzer, 29.12.2026): Die GitHub Action bündelt beim Veröffentlichen alle Skripte mit esbuild zu einer Datei
   (`tools/build.js`). Framework, TypeScript oder weitere Abhängigkeit nur nach Rückfrage.
2. **Fachlogik nur in `src/core`.** Die Oberfläche rechnet nichts selbst. Kernfunktionen sind rein (Zeit und IDs
   werden übergeben).
3. **Tests.** Jede Kernfunktion hat Tests. Bei Fehlern zuerst ein reproduzierender Test. `npm test` vor jedem
   Commit grün. Tests nie abschwächen.
4. **Event-Sourcing.** Bewegungs- und Stammdaten-Änderungen sind unveränderliche Ereignisse
   `{ id, type, schemaVersion, deviceId, occurredAt, recordedAt, payload }`; IDs UUIDv7, Zeit ISO-8601 in UTC,
   Anzeige Europe/Berlin. Bestände, Verbräuche, Statistiken immer aus Ereignissen berechnen, nie als Zahl
   speichern. Löschen = Storno-, Ändern = Korrektur-Ereignis.
5. **Einheiten.** Mengen in kg. Intern TM, FM nur Ein-/Ausgabe. TS-Gehalt intern 0–1, in der Oberfläche %.
   FM ↔ TM nur über die zentralen Kernfunktionen. Runden nur bei der Anzeige.
6. **Daten und Offline.**
   - IndexedDB; alle Datenbank- und Schlüsselnamen mit Präfix `omr-` (github.io-Speicher wird mit anderen Apps
     geteilt).
   - Import führt Ereignisse zusammen, überschreibt nichts. Sync-/Sicherungsformat trägt eine Formatversion; ältere
     App lehnt neuere Dateien mit Meldung ab. Formatänderungen nur über getestete Migrationen.
   - App-Update erst ohne laufende Fütterung. Laufende Beladung übersteht Neuladen und Neustart: nach jeder Eingabe
     zusätzlich synchron in `localStorage`; beim Start gilt die höhere Revision.
7. **Datenschutz.** Keine externen Dienste, kein Tracking, keine Daten an Dritte, keine Betriebsdaten im Repo.
   Zwei Ausnahmen, beide ab Werk aus. Erstens rufen Wetter-Hinweise, nur wenn eingeschaltet, offene Dienste ohne Schlüssel ab (Open-Meteo,
   Bright Sky/DWD); übertragen werden nur Koordinaten und Zeitraum. Auf Wunsch stattdessen die eigene Station über die
   Ecowitt-Cloud: Schlüssel und MAC-Adresse trägt der Nutzer ein, sie liegen nur in `localStorage` dieses Geräts und
   gehen nur an Ecowitt, nie in Sicherung, Abgleich, Protokoll oder Fehlermeldungen. Wetter-Tageswerte werden Ereignisse, ohne Standort,
   Schlüssel und Stationskennung.
   Zweitens der automatische Abgleich (`relay-*.js`): Ereignisse gehen nur Ende-zu-Ende-verschlüsselt und nur an den Server,
   den der Nutzer einträgt; außerhalb des eigenen Netzes nur mit https. Betriebscode und Zugang liegen nur in der Datenbank
   des Geräts, nie in Ereignissen, Sicherung, Protokoll oder Fehlermeldungen; der Server erhält den Betriebscode nie.
   Nutzungsprotokoll (`usage-log.js`): nur nach Einschalten in den Einstellungen, nur lokal (eigene IndexedDB
   `omr-…-usage`), nie gesendet, nicht Teil der Sicherung; keine eingegebenen Werte, IDs oder Namen. Export nur durch
   den Nutzer.
8. **Sprache.** Oberfläche und Doku Deutsch; Code, Bezeichner, Commits Englisch (Begriffe laut Glossar).
9. **Lizenz** AGPL-3.0. Keine Daten aus geschützten Futterwerttabellen (z. B. DLG), auch nicht in Tests: Der Nutzer liest die Datei selbst
   ein (`feedtable.js`).
