# OpenMixedRation

Offene Fütterungsdokumentation für Milchviehbetriebe. Die App führt Schaufel für Schaufel durch die
Beladereihenfolge am Mischwagen, dokumentiert, was tatsächlich gefüttert wurde, und rechnet konsequent in
Trockenmasse. Dazu kommen TS-Messung und ein Lager mit Silos und Chargen.

**Stand:** frühe Entwicklung. Der Rechenkern für die Soll-Berechnung steht und ist getestet, die Oberfläche
folgt.

- Läuft als installierbare Web-App komplett offline auf Smartphone und PC.
- Alle Daten bleiben auf dem Gerät. Abgleich und Sicherung über Dateien und frei wählbare Sync-Ziele;
  niemand wird an einen Anbieter gebunden.
- Open Source unter der AGPL-3.0.

## Entwicklung

Voraussetzung: Node.js 22 oder neuer. Es gibt keine Abhängigkeiten und keinen Build-Schritt.

```
npm test        # alle Tests
npm run dev     # lokaler Testserver auf http://localhost:8080
```

Das fachliche Konzept steht in [`docs/konzept.md`](docs/konzept.md), die Arbeitsregeln in
[`CLAUDE.md`](CLAUDE.md).

## Lizenz

GNU Affero General Public License v3.0 oder später.
