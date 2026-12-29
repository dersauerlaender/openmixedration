# OpenMixedRation übersetzen

**Mit dem Einreichen einer Übersetzung stimmst du der [Beitragsvereinbarung](../CONTRIBUTING.md#beitragsvereinbarung) zu.**

Je Sprache gibt es eine Datei in `src/app/lang/`, zum Beispiel `en.json` für Englisch. Links steht der deutsche Text, rechts die Übersetzung:

```json
"Schritt abschließen": "Complete step",
"Danach: {name}": "Next: {name}",
"Komplett leer": ""
```

Am einfachsten geht es in der App: Sprache wählen, dann Einstellungen → App und Anzeige → „Übersetzung prüfen“ (in der gewählten Sprache). Dort Texte
bestätigen oder verbessern und das Ergebnis verschicken. Wer mehr übersetzen will, arbeitet direkt in der Datei.

Programmieren muss man dafür nicht können. Es genügt, die rechte Seite auszufüllen.

- **Links nichts ändern.** Daran erkennt die App den Text.
- **Platzhalter in geschweiften Klammern stehen lassen**, etwa `{name}` oder `{kg}`. Dort setzt die App Namen und Mengen ein. Sie dürfen im Satz an
  einer anderen Stelle stehen.
- **Unbekanntes leer lassen.** Die App zeigt dann den deutschen Text. Das ist besser als geraten: Ein falsches Wort kann zu einer Fehlbeladung führen.
- **Kurz bleiben.** Vieles steht auf Knöpfen am Handy.
- Die Zeichen `<`, `>`, `&` und `"` nicht verwenden.

## Begriffe

| Deutsch | Bedeutung | Englisch | Polnisch | Rumänisch |
| --- | --- | --- | --- | --- |
| Soll / Ist | geplante / tatsächlich geladene Menge | target / actual | cel / jest | țintă / realizat |
| FM | Frischmasse, Gewicht wie gewogen | FM | ŚM | MP |
| TM, TS | Trockenmasse, Trockensubstanz | DM | SM | SU |
| Laden bis | Waagenstand, bis zu dem geladen wird, nicht die Menge | Load to | Ładuj do | Până la |
| Fehlt | Menge, die noch geladen werden muss | Missing | Brakuje | Lipsește |
| Rest im Wagen | übrige Mischung im Futtermischwagen | leftover mix | reszta w wozie | rest în remorcă |
| Futterreste | was die Tiere im Trog übrig gelassen haben | feed refusals | niedojady | resturi de furaj |
| Verwurf | verdorbenes oder weggeworfenes Futter; nicht „Verwerfen“ einer Eingabe | waste | odpad | pierderi |
| Charge | eingelagerte Partie eines Futtermittels | batch | partia | lot |

## Neue Sprache

1. `node tools/lang.js pl` legt `src/app/lang/pl.json` mit allen Texten an (Kürzel nach ISO 639-1).
2. Die Sprache in `LANGUAGES` in `src/app/i18n.js` eintragen, in ihrer eigenen Sprache benannt.
3. Übersetzen und von jemandem gegenlesen lassen, der die Sprache spricht und füttert. Bis dahin steht die Sprache in `UNCHECKED` in
   `src/app/i18n.js`, dann kennzeichnet die App sie als ungeprüft.

Englisch (`en.json`), Polnisch (`pl.json`) und Rumänisch (`ro.json`) sind noch ungeprüft (nur per Rückübersetzung mit DeepL verglichen). Hilfe beim Gegenlesen ist willkommen, zuerst bei den Texten zum Beladen.

`node tools/lang.js` gleicht alle Sprachdateien mit dem Code ab und zeigt, wie viel übersetzt ist. `npm test` meldet fehlerhafte Platzhalter.
