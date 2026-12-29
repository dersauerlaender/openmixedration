# OpenMixedRation

Offene Fütterungsdokumentation für Milchviehbetriebe. Die App führt Schaufel für Schaufel durch die
Beladereihenfolge am Mischwagen, dokumentiert, was tatsächlich gefüttert wurde, und rechnet konsequent in
Trockenmasse. Dazu kommen TS-Messung und ein Lager mit Silos und Chargen.

**Stand:** im ersten Praxiseinsatz auf einem Betrieb. Die App ist unter
<https://dersauerlaender.github.io/openmixedration/> erreichbar und lässt sich dort als Web-App installieren.
Zum Ausprobieren gibt es in den Einstellungen einen Demo-Modus mit Beispieldaten.

- Läuft als installierbare Web-App komplett offline auf Smartphone und PC.
- Alle Daten bleiben auf dem Gerät. Abgleich und Sicherung über Dateien und frei wählbare Sync-Ziele;
  niemand wird an einen Anbieter gebunden.
- Open Source unter der AGPL-3.0.

## Was die App kann

- Futtergruppen, Futtermittel mit Kategorien, Rationen mit Gültigkeitszeitraum, Ration kopieren
- Beladereihenfolge mit Lade-, Anweisungs- und Zeitschritten; Erfassung je Schaufel für einfache Waage und
  Additionswaage, Vorschläge nach jeder Eingabe, Fehlbeladung ausgleichen
- Mitfüttern weiterer Gruppen, Entladen je Gruppe, Rest im Wagen, Restbeladung und Zwischenlager
- Ballen nach Bedarf und Ballenzählung je Charge
- Zufütterung (Kraftfutterstation, von Hand) und Weide in der Ration
- Nachtragen und Korrigieren von Fütterungen, Storno, Protokoll aller Einträge
- Lager mit Silos und Chargen, FIFO/LIFO, Mischlager, Verwurf, Inventur, Preise, Reichweite
- TS-Messung (Mikrowelle, Heißluftfritteuse, Trockenschrank, Labor) mit Erinnerung
- Auswertungen in FM und TM: TM je Tier und Tag, Mischgenauigkeit, Verluste
- Restfutter-Regelung, Rationsübergang über mehrere Tage, Weide wirkt auf die Mischration
- Futterkosten, Milch und IOFC (Milcherlös minus Futterkosten)
- Nährstoffe je Futtermittel und Charge (GfE 2023) aus Laborbericht, Lieferschein oder der selbst eingelesenen Futterwerttabelle der DLG
- Nährstoffe der Ration nach GfE 2023 und Schätzung, für wie viel Milch das Futter reicht
- Ration als PDF für die Fütterungsberatung, Kosten nur auf Wunsch
- Sicherung als Datei, Abgleich per Sync-Datei, über einen gemeinsamen Ordner oder verschlüsselt über einen eigenen kleinen Server

Noch offen sind unter anderem WebDAV-Abgleich und Nährstoffe der Weide. Die Ausbaustufen stehen im
[Konzept](docs/konzept.md#ausbaustufen).

## Entwicklung

Voraussetzung: Node.js 22 oder neuer. Es gibt keine Abhängigkeiten und keinen Build-Schritt.

```
npm test        # alle Tests, mit Klicktest im Browser, wenn Chrome da ist
npm run dev     # lokaler Testserver auf http://localhost:8080
```

Das fachliche Konzept steht in [`docs/konzept.md`](docs/konzept.md), die technischen Regeln in
[`CLAUDE.md`](CLAUDE.md), Glossar, Testdaten und Release-Schritte in
[`docs/agent-referenz.md`](docs/agent-referenz.md).

## Mitmachen

Übersetzungen und andere Beiträge sind willkommen, siehe [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Lizenz

Copyright (C) 2026 Christian Osebold (dersauerlaender)

GNU Affero General Public License v3.0 oder später, siehe [`LICENSE`](LICENSE). Ohne Gewähr.

`src/core/qr.js` beruht in Teilen auf dem [QR Code generator](https://www.nayuki.io/page/qr-code-generator-library) von Project Nayuki
(MIT-Lizenz, Text in der Datei).

Die Schrift Atkinson Hyperlegible Next (`src/app/fonts/`) steht unter der SIL Open Font License 1.1, siehe
[`OFL.txt`](src/app/fonts/OFL.txt).
