# OpenMixedRation – Konzept

Stand 28.11.2026. Abgeleitet aus dem Konzeptdokument, das im Austausch mit Christian Osebold entstanden ist.
Bei Änderungen am Konzept wird diese Datei mit angepasst.

## Ziel und Abgrenzung

Die App dokumentiert, was tatsächlich gefüttert wurde: über eine dynamische Ladeliste am Mischwagen, offline auf
dem Smartphone. Sie ist ein offenes Gegenstück zu kommerziellen Lösungen wie Fodjan und wird als
Open-Source-Projekt auf GitHub entwickelt. Gerechnet wird konsequent auf Basis der Trockenmasse.

**Im Fokus der ersten Stufen:**

- Futtergruppen, Rationen mit Gültigkeitszeitraum, Beladereihenfolge mit Soll/Ist
- TS-Messung und TM-Aufnahme
- Lager mit Silos und Chargen, Verbrauch und Reichweite
- Abgleich mehrerer Geräte ohne Server

**Bewusst später:** Nährstoffbewertung, echte Rationsberechnung, Fütterungsberater, Herdenmanagement-Anbindung,
Wetterdaten, Rollen und Rechte, Waagenanbindung.

## Einrichtung eines neuen Betriebs

(Stand 26.12.2026) Die leere App bietet „Betrieb einrichten“ an: Tiere, Technik, Futter, Rationen, Lager. Der Assistent schreibt dieselben
Stammdaten wie die einzelnen Formulare, mit denselben Prüfungen, und speichert jeden Schritt beim „Weiter“. Bis zur ersten Ration zeigt die Startseite, was
noch fehlt; der Stand ergibt sich aus den Daten.
- **Gruppen aus Vorlagen:** Laktierende (laktierend), Trockensteher (eine Ration für die ganze Zeit), Jungvieh, Kälber, eigene.
- **Technik:** Anzeige der Waage (je Gerät), Waagenstufe (Grenzwerte), Restfutter-Zuschlag als Vorgabe für Gruppen ohne bisherige
  Ration, dazu Kraftfutterstation und Weidegang: jeweils ja oder nein, bei ja mit den Gruppen (Einstellung `farmSetup`, wird abgeglichen).
- **Station:** Eine neue Ration ohne Vorlage bekommt für eine angehakte Gruppe gleich eine Zeile „Kraftfutter an der Station“ mit dem Stationsfutter der Einrichtung. Sie
  steht in der Eingabehilfe schon bei den Futtermitteln; bleibt sie leer, fragt die App nach, entfernen geht mit ✕.
- **Weidegang** heißt: Die Gruppe geht in der Weidezeit raus. Eine Weide wird nicht von selbst eingetragen, weil sie im Winter falsch wäre; die Eingabehilfe fragt bei
  angehakten Gruppen, ob sie zurzeit draußen sind.
- Station und Weidegang lassen sich danach im Formular der Gruppe ändern (Stammdaten → Gruppen). Sie gelten für neue Rationen, vorhandene bleiben.
- **Rationen:** Eine reicht, um zum Lager und zur Übersicht weiterzugehen.
- **Lager (überspringbar):** Es zählt, was heute noch da ist, Datum heute. Je Futtermittel eine Zeile mit Ort und Menge in t FM, im Ballenlager Ballen × geschätztes
  Gewicht. Lagerort und Einlagerung entstehen zusammen. Vorgabe: Silagen je ein Fahrsilo, Pressschnitzel Siloschlauch, Heu und Stroh ein gemeinsames Ballenlager, Stationsfutter
  Kraftfuttersilo, alles andere eine gemeinsame Halle; schon angelegte Orte zuerst. Leere Zeilen bleiben ohne Bestand.
  Liegen zwei Futtermittel im selben Silo, fragt die App nach der Entnahme, bei „nacheinander“ auch, was zuerst drankommt. In Halle, Ballenlager und Kraftfuttersilo gilt „einzeln“.
- **Übersicht** mit „Ändern“ je Teil und „Erste Fütterung starten“ (laktierende Gruppe mit Ration zuerst). Ohne Einlagerung erinnert die Startseite an das Lager; der Hinweis lässt sich
  für den ganzen Betrieb ausblenden (`farmSetup.stockLater`).
- **Futter aus Vorlagen** mit TS-Grundwert: Grassilage 35 %, Grünfutter 18 %, Maissilage 30 %, Pressschnitzel 22 %, Heu und Stroh 86 %, Kraftfutter 88 %,
  Mineralfutter 95 %. Ist eine Futterwerttabelle eingelesen, kommt der Vorschlag aus ihrem besten Treffer. Eigenes Futter bekommt keinen Vorschlag.
- **DLG-Tabelle (freiwillig)** lässt sich im Futter-Schritt einlesen; noch nicht geänderte TS-Vorschläge werden dabei aufgefrischt. Danach folgt „Nährstoffe zuordnen“: je Futtermittel
  der beste Treffer, änderbar oder „Ohne Nährstoffe“. Erst „Weiter“ speichert die gezeigten Einträge; schon Zugeordnetes bleibt. Futter ohne Treffer steht oben und hält nicht auf.
  Der TS-Gehalt folgt dem gewählten Eintrag, solange er noch ein Vorschlag ist.
- Ein übernommener Vorschlag wird als Schätzung gespeichert (`dm.measured`, Grund „Grundwert“ oder „DLG-Tabelle“) und gilt als geschätzt, bis gemessen oder der
  Wert von Hand geändert wird.
- Abgewählte, schon gespeicherte Gruppen und Futtermittel werden archiviert, außer sie gehören zu einer Ration.

## Fachliches Modell

Jede Futtergruppe hat zu jedem Zeitpunkt genau eine aktive Ration. Alte Rationen bleiben mit ihrem
Fütterungszeitraum erhalten.

**Futtergruppe:** Name, aktuelle Tierzahl. Später Tierkategorie und Leistungsstufe.

**Ration:** gehört zu einer Gruppe, hat Startdatum (auch in der Zukunft) und Enddatum. Wird eine neue Ration mit
Start angelegt, endet die bisherige automatisch am Vortag.

**Rationsübergang** (Stand 24.12.2026): Eine neue Ration B kann „Übergang über N Tage“ haben (Vorgabe 0 =
sofort). Dann wird die Mischration in den ersten N Tagen ab Start von B anteilig aus der vorherigen Ration A derselben
Gruppe und B gemischt. Ohne vorherige Ration gilt B sofort.
- Anteil B in Stufen je Kalendertag (Europe/Berlin): Tag k von N bekommt k ÷ (N + 1), ab Tag N + 1 voll B. Beispiel
  N = 4: 20 / 40 / 60 / 80 %, dann 100 %. Der Anteil gilt für alle Fütterungen des Tages; maßgeblich ist der Start
  der Beladung.
- Nur geänderte Positionen werden gemischt: Positionen mit gleichem Futtermittel, gleicher Kategorie (gleiche
  aktive Futtermittel, Min/Max) oder gleicher Baustein-Ration und gleicher Menge bleiben wie in B. Bei abweichender
  Menge oder Positionen nur in A oder nur in B gilt Menge = (1 − Anteil) × A + Anteil × B (fehlende Position = 0),
  verglichen in kg TM je Tier und Tag.
- Beladereihenfolge aus B; Futtermittel nur aus A folgen direkt auf ihren Vorgänger aus A, sonst ans Ende.
- Zufütterung (Kraftfutterstation, von Hand), Weide, Restfutter-Zuschlag, Standardabstand und Fütterungszeiten
  gelten sofort aus B.
- Beim Beladen steht z. B. „Übergang Tag 2 von 4: 40 % neue Ration“. Die Fütterung speichert Anteil und beide
  Rationen.
- Soll, Reichweite und Lagerprognose rechnen in den Übergangstagen mit der gemischten Menge.
- Ein laufender Übergang lässt sich abbrechen (sofort voll B) oder in der Tageszahl ändern, als Korrektur der
  Ration B. Schon gespeicherte Fütterungen bleiben unverändert.
- Reichweite: Für Futtermittel, deren Menge sich im laufenden Übergang ändert, zählt nicht der Verbrauch der letzten 7 Tage,
  sondern Tag für Tag die geplante Mischung, danach die neue Ration. Läuft ein Futtermittel aus und reicht der Bestand bis dahin,
  hat es keine Reichweite in Tagen. Ausnahmen mit dem bisherigen Verbrauch: austauschbare Futtermittel („Reichweite zusammen
  mit“), Verbrauch aus Ständen und Futtermittel aus Kategorie-Positionen mit freiem Verhältnis. Eine künftige Ration zählt ab ihrem
  Start mit voller Menge, also vorsichtig.
- Reichweite nach einem Rationswechsel (Stand 29.12.2026, Wunsch des Nutzers): Nach dem Ende eines Übergangs, dem Start einer neuen Ration oder einer
  geänderten Menge rechnet die App 7 Tage lang mit der neuen Ration statt mit dem bisherigen Verbrauch, in dem noch die alte Menge steckt. Das gilt je Gruppe
  und nur für Futtermittel, deren Menge sich um mehr als 2 % geändert hat; die anderen Gruppen zählen weiter mit ihrem Verbrauch. Was nicht mehr in der Ration
  steht und auch sonst nicht gefressen wird, hat keine Reichweite. Ausnahmen wie im Übergang, dazu die erste Ration einer Gruppe und „Ballen frei“.
- Einzelheiten der Umsetzung: Vorherige Ration ist die am Tag vor dem Start gültige der Hauptgruppe; nach „Ballen frei“ gibt es
  keinen Übergang. War die Gruppe dort nur mitgefüttert, zählt ihre eigene Menge je Tier. Beginnt B, während A noch selbst im
  Übergang war, geht es von der Mischung am Tag davor aus. Mengen „je 1000 kg Mischung“ gelten im Übergang als feste Menge.
  Feste Teilmengen und Bereiche einer Position werden mitverkleinert, wenn die Position kleiner ist als in B. Eine
  Kategorie-Position nur in A oder nur in B verkleinert auch ihre Mindest- und Höchstmengen. Mitgefütterte Gruppen bekommen ihre
  Menge aus B. Ausgeschlossene Chargen gelten aus B. Eine Kopie der Ration übernimmt den Übergang nicht. Höchstens 60 Tage.
- Lässt sich A nicht mehr rechnen (z. B. Mischlager leer) oder wird A archiviert, gilt B sofort voll; beim Archivieren weist die App
  darauf hin.

**Mengen in einer neuen Ration** sind „je Tier“ vorbelegt (Stand 26.12.2026): Futtermittel in kg FM, Kategorien in kg TM. Weitere Futtermittel
übernehmen den zuletzt gewählten Bezug.

**Kategorie-Position:** Eine Rationsposition kann statt eines Futtermittels eine Futtermittelkategorie mit
Zielmenge sein, z. B. Grassilage 600 kg TM für die Aufzuchtrinder, mit festgelegten aktiven Futtermitteln
(„Futterreste Milchvieh“, „3. Schnitt“, „5. Schnitt“). Das Mischungsverhältnis ist frei. Je Futtermittel sind
Mindest- und Höchstmengen möglich. Beim Speichern gilt: Summe der Mindestmengen ≤ Ziel ≤ Summe der Höchstmengen.

**Kategorien** (Stand 25.12.2026): Die Hauptkategorien sind fest: Grassilage, Grünfutter · Maissilage, Pressschnitzel · Heu, Stroh ·
Eiweißkraftfutter · Energie- oder Ausgleichskraftfutter · Mineralfutter, Zusatz · Sonstiges (z. B. Lockfutter, Milchaustauscher, Futterreste). Der Betrieb legt darunter eigene Unterkategorien an, auch
mehrstufig. Ein Futtermittel gehört zu einer Haupt- oder Unterkategorie oder zu keiner. Die Hauptkategorie ist zugleich die Futterart für die
Wirkung der Weide, eine eigene Angabe dafür gibt es nicht mehr.
- Ältere Stände: Futtermittel nur mit Futterart gehören direkt zur passenden Hauptkategorie. Eigene Kategorien ohne Hauptkategorie gelten weiter,
  bis sie zugeordnet sind; so lange zählt die bisherige Futterart am Futtermittel.
- Zum Zuordnen macht die App Vorschläge nach der Futterart der Futtermittel, sonst nach dem Namen. Reine Sammelkategorien wie „Grundfutter“
  kommen dabei ins Archiv, außer eine laufende oder künftige Ration nutzt sie. Übernommen wird erst auf Knopfdruck.

**Eingabehilfe** (Stand 22.12.2026): Eine neue Ration wird Schritt für Schritt angelegt (Grundlage, Futtermittel, Beladereihenfolge,
Dauer und Futterreste, Zusätzliches, Prüfen; bei „Ballen frei“ Grundlage, Ballen, Prüfen). Sie füllt denselben Entwurf wie die Maske,
mit denselben Prüfungen. „Alles auf einer Seite“ wechselt in die Maske, das Gerät merkt sich die Wahl (ohne Wahl gilt am PC die Maske); bestehende Rationen öffnen
immer in der Maske. Vorausgewählt ist die gültige Ration der Gruppe als Vorlage, ohne eigene Ration beginnt sie leer. Wird eine Ration
für eine andere Gruppe übernommen, gelten Zufütterung und Weide der bisherigen Hauptgruppe für die neue.
Nach den Futtermitteln (mit Vorlage schon bei der Grundlage) zeigt „Das kommt noch“ die übrigen Schritte und was ohne Eingabe gilt. Antippen öffnet einen Schritt und führt danach
zurück, „Direkt zum Prüfen“ überspringt den Rest.

**Bereiche der Maske am Handy** (Stand 26.12.2026): Futter (Futtermittel, Zufütterung, Weide), Beladen (Reihenfolge, Zielgewichte, Dauer und Futterreste, Chargen ausschließen), Bewertung (Vorschlag, Nährstoffe, Grenzen, Vergleich) und
Angaben (Name, Gruppe, Start, Übergang, mitgefütterte Gruppen, Kopieren, Archivieren). Darüber stehen fest TM je Tier (mit Zufütterung und Weide), geschätzte Milch je gemolkener Kuh, Futterkosten und IOFC je Tier; Kosten und IOFC nur, wenn für jedes Futter ab 1 % der TM
ein Preis da ist. Jede Position, Zufütterung und jeder Beladeschritt ist eine kurze Zeile (mit kg TM je Tier bzw. Zielgewicht samt Zuschlag); Antippen öffnet die Felder, immer nur eine Zeile. Neue und unvollständige Zeilen sind gleich offen. Die offene Zeile nennt auch die kg FM am Tag für die Gruppe, bei Futter im Mischwagen ohne Restfutter-Zuschlag und nur für die Hauptgruppe.
Die Bewertung zeigt je Thema eine Zeile mit dem Ergebnis, Antippen öffnet die Einzelheiten; überschrittene Herstelleranteile stehen immer offen darüber. Spurenelemente sind nur Hinweise und stehen in ihrer Zeile.
„Speichern“ gilt für alle Bereiche und führt bei Fehlern zum ersten betroffenen. „Ballen frei“, volle Weide und die PC-Ansicht haben keine Bereiche.

**Kennzahlen beim Gestalten** (nur am PC, Stand 25.12.2026): Neben der Maske stehen je Tier und Tag kg TM und FM, Anteil an der TM, TS der
Mischung und Futterkosten, Zufütterung der Hauptgruppe getrennt, darunter die Zielgewichte. Sie gelten für die Hauptgruppe, ohne
Restfutter-Zuschlag und mit der Kürzung durch die Weide. Bei der Zufütterung zählt wie im Vergleich die gemessene Menge, solange sie der gültigen Ration entspricht (Stand 26.12.2026). Nach einer Änderung steht der bisherige Wert daneben: bei einer bestehenden
Ration der gespeicherte, bei einer neuen der heute gültigen Ration der Gruppe. Preis: Charge, von der als Nächstes abgebucht wird, sonst
die zuletzt eingelagerte mit Preis; „Entnahme zusammen“ nach TM-Anteilen, freie Kategorie im Mittel ihrer Futtermittel. Fehlt ein Preis,
weist die App darauf hin.

**Neue Ration aus bestehender:** Eine Ration lässt sich samt Beladereihenfolge kopieren. „Futtermittel
austauschen“ ersetzt ein Futtermittel in Ration und Beladereihenfolge auf einmal.

**Bestandteile einer Ration:**

| Bestandteil | Pflicht | Inhalt | Erste Stufe |
| --- | --- | --- | --- |
| Mischration | ja | Futtermittel/Kategorien mit Menge und Beladereihenfolge, auch eine andere Ration als Baustein | voll |
| Kraftfutterstation / Zufütterung | nein | Futtermittel an einer Station oder von Hand | Durchschnitt kg/Tier/Tag, Ist-Verbrauch je Zeitraum |
| Weide | nein | Weidezeit, Aufwuchsqualität in Stufen, geschätzte Aufnahme | einfache Schätzung |

**Zufütterung (Kraftfutterstation, von Hand):** Futter außerhalb des Mischwagens steht in der Ration als
mittlere Menge je Tier und Tag (FM oder TM) für eine Gruppe der Ration, auch für eine mitgefütterte Gruppe. Art
ist „Station“ (mit Stationsname, z. B. „Melkroboter“; mehrere Stationen möglich) oder „von Hand“, z. B. Kraftfutter
für die Kälber. Optional ein Lagerort, aus dem zuerst abgebucht wird, sonst die älteste Charge. Der Verbrauch wird
aus den Stammdaten im Verlauf geschätzt: ab dem Zeitpunkt des Speicherns, mit der jeweils gültigen Ration und
Tierzahl, in Tagesabschnitten bis Mitternacht. Er bucht den Lagerbestand ab und zählt in die Reichweite.
Ein eingetragener **Ist-Verbrauch** (Ereignis `supplement.consumed`: Futtermittel, Zeitraum von–bis als Datum,
kg FM, z. B. aus der Robotersoftware) ersetzt für diesen Zeitraum die Schätzung aller Zufütterungen dieses
Futtermittels und wird gleichmäßig auf die Tage verteilt; auf die Gruppen nach der ersetzten Schätzung.
Zeiträume desselben Futtermittels dürfen sich nicht überschneiden; Storno stellt die Schätzung wieder her.
Statt der Menge lässt sich der **Bestand im Lager** zu einem Zeitpunkt eingeben (Stand 10.12.2026): Tag „Stand am“
(Vorgabe heute); er gilt am Ende des Tages, bei heute jetzt. Zeitraum ist ab dem Tag nach dem letzten Ist-Verbrauch
dieses Futtermittels, ohne einen die 7 Tage bis zum Stand. Verbrauch = Schätzung im Zeitraum + Bestand laut App zu
diesem Zeitpunkt − eingegebener Bestand (alle Lagerorte des Futtermittels; Einlagerung, Mischwagen und Verwurf
stecken im Bestand laut App). Gespeichert wird der so berechnete Verbrauch als Ist-Verbrauch für den Zeitraum, der
eingegebene Bestand steht zusätzlich im Ereignis (`stockFmKg`). Ist das Ergebnis nicht größer als 0, fragt die App
nach einer fehlenden Einlagerung.
Aus der **Roboter-Tabelle** (Stand 21.12.2026, siehe „Milch und IOFC“) kommt der Ist-Verbrauch je Tag als Betriebssumme
(`source: 'robot'`, `columns`): Spalten „Futteraufnahme 1“ bis „5“ (Lely) oder „Kraftfutter“ (Vorlage), ohne diese „Aufnahme gesamt“ (Lely „Herde gesamt“, Summe aller Futter am Roboter). Jede Spalte mit Mengen wird
einem Futtermittel zugeordnet; vorgeschlagen wird die Zuordnung vom letzten Einlesen, sonst das einzige Futtermittel an einer
Station. Tage mit einem Ist-Verbrauch von Hand werden ausgelassen und genannt. Auf Wunsch ersetzen die Roboterwerte sie (Storno, Stand 26.12.2026): nur Einträge, deren Tage alle in der
Tabelle stehen, mit beiden Summen in der Vorschau. Für heute, Tage vor der ersten Fütterung und erneutes
Einlesen gilt dasselbe wie bei der Milch.

**Weide:** je Gruppe der Ration Weidezeit (h/Tag), Aufwuchs in drei Stufen (wenig, mittel, viel) und die
geschätzte Aufnahme in kg TM je Tier und Tag, gültig ab dem Speichern. Ob und wie sie die Mischration ändert, steht unten.
Die Auswertung zeigt Mischration, Zufütterung und Weide je Tier und Tag sowie die Summe.

**Ballen einlagern und Reichweite:** Beim Einlagern hängen Stückzahl, Gewicht je Stück und Gesamtmenge
zusammen: aus den zwei zuletzt eingegebenen ergibt sich der dritte (eine berechnete Stückzahl wird auf ganze
Ballen gerundet). Das Stückgewicht ist als „geschätzt“ oder „gewogen“ markiert. Die Reichweite zeigt auch
Futtermittel ohne Ration, die in den letzten 7 Tagen verfüttert wurden; bei Ballen zusätzlich die übrigen Ballen
und den Verbrauch in Ballen je Tag (über das mittlere Gewicht der übrigen Ballen).

**Weide wirkt auf die Mischration** (Stand 24.12.2026, Belege in `docs/weide.md`): je Ration wählbar. Gerechnet in kg TM je Tier und Tag mit
der geschätzten Aufnahme W.
- **Gar nicht** (auch alle Rationen mit Weide von vor diesem Stand): Mischung bleibt, Weide steht nur in der Auswertung.
- **Gleichmäßig** (Vorgabe bei neuer Weide): Die Mischung wird um perKg × W kleiner (Vorgabe 1), alle Positionen im gleichen Verhältnis.
  Mineralfutter behält seine Menge, wenn es zur Hauptkategorie „Mineralfutter, Zusatz“ gehört.
- **Je Futtermittel:** Jede Position wird um ihren Faktor × W kleiner, mindestens 0; dann entfällt sie samt Ladeschritt. „Empfohlene Werte“:
  Grassilage 0,8 und Eiweißkraftfutter 0,2, sonst 0; mehrere Futtermittel einer Art teilen sich den Wert nach Menge.
- **Zwischen zwei Rationen:** Zur Ration ohne Weide gehört eine zweite bei voller Weide (nur Positionen und Reihenfolge) und die Aufnahme, ab der
  sie gilt. Dazwischen linear: Anteil = W ÷ volle Weide, gemischt wie beim Rationsübergang; darüber gilt die zweite.
- Vorschlag für W: Weidezeit × 0,5 / 1 / 1,5 kg TM je Stunde (wenig, mittel, viel Aufwuchs), höchstens 16 kg; überschreibbar.
- Mitgefütterte Gruppen bekommen dieselbe Zusammensetzung, ihre Menge kürzt nur ihre eigene Weide. Kategorie-Positionen verkleinern auch ihre
  Mindest- und Höchstmengen, Teilmengen und Bereiche der Reihenfolge werden mitverkleinert. Zufütterung ändert sich nicht.
- Beim Rationsübergang wirkt die Weide in beiden Rationen mit ihrer eigenen Angabe, danach wird gemischt.
- Bliebe von der Mischung nichts übrig oder fehlen Angaben, gilt die Ration ohne Kürzung mit Hinweis. Entfällt mehr als die Hälfte, rät die App
  zum langsamen Anweiden.
- Vor dem Beladen lässt sich die Weide der Ration direkt ändern („Weide ändern“: Weidezeit, Aufwuchs, Aufnahme) oder beenden.
- Die Fütterung speichert Art, Aufnahme und die gerechnete Ration. Korrekturen rechnen damit, auch wenn die Weide inzwischen anders ist.

**Bezugsgrößen:** Standard ist kg TM pro Tier und Tag. Eingabe auch in FM, pro Gruppe oder je 1000 kg FM
Mischung. Intern wird pro Tier gespeichert; „pro Gruppe“ wird über die Referenz-Tierzahl umgerechnet, damit
jede Ration mit der aktuellen Tierzahl skaliert. Alle Mengen, auch Mindest- und Höchstmengen, können in FM
eingegeben werden; gerechnet wird intern in TM. Beim Wechsel des Bezugs wird der eingetragene Wert umgerechnet, die Ration bleibt gleich
(auch Mindest- und Höchstmengen). Über den Positionen steht die Tierzahl, auf die sich Mengen „pro Gruppe“ beziehen. Sie dient nur der
Eingabe: Eine Änderung rechnet diese Mengen um, die Menge pro Tier und die Tierzahl der Gruppe bleiben (Stand 22.12.2026).

**Futtermittel:** TS-Gehalt, Kategorie, Lagerführung ja/nein, selbst erzeugt ja/nein, Standardpreis, Nährstoffe. Aus eigener
Anlage, CSV-Import (Mustertabelle) oder später aus einer Community-Datenbank.

**Nährstoffe je Futtermittel** (Stand 25.12.2026): Richtwerte je kg TM nach GfE 2023 aus den DLG-Futterwerttabellen Wiederkäuer. Die App liefert die
Tabelle nicht mit; der Betrieb lädt das ZIP „Downloadbare Dateien für Programmierer“ selbst bei der DLG und liest es unter Stammdaten → Nährstoffe ein.
Die Tabelle bleibt auf dem Gerät (nicht in Sicherung und Abgleich). Dem Futtermittel wird von Hand ein Eintrag zugeordnet, die App schlägt nur vor; die
Werte des Eintrags stehen dann als Stammdatum am Futtermittel und gelten auf allen Geräten. Der TS-Gehalt des Futtermittels bleibt unverändert. Fehlende Werte sind
unbekannt, nie 0. In der Ausgabe 07/2025 sind Natrium und Magnesium vertauscht; die App erkennt das an der mitgelieferten DCAB und stellt es richtig.

**Eigene Werte** (Ereignis `feed.analysed`, Stand 25.12.2026) kommen aus dem Laborbericht (je kg TS) oder vom Lieferschein bzw. Sackanhänger (in % und je kg
Futter, mit dem TS-Gehalt auf TM umgerechnet). Sie gelten für das Futtermittel allgemein oder für eine Charge; umgelagerte Chargen übernehmen sie. Es gilt der
neueste Eintrag der Charge, sonst der neueste allgemeine. Eigene Werte gehen vor, Lücken füllt der Tabelleneintrag. Fehlen ME, sidP oder RMD, rechnet die App sie nach
GfE 2023 aus den eigenen Nährstoffen, soweit die Angaben reichen; Abbauwerte und Verdaulichkeit des UDP kommen dann aus der Tabelle. An jedem Wert steht, ob er aus der
Tabelle kommt oder berechnet ist. NEL, nXP und RNB (GfE 2001) werden nur gezeigt, wenn sie im Bericht stehen. Spurenelemente vom Lieferschein werden nicht erfasst, weil dort
nur die Zusätze stehen. Ändern legt einen neuen Eintrag an und storniert den alten.

**Mischfutter aus der Zusammensetzung** (Stand 25.12.2026): Lieferscheine nennen meist nur Rohnährstoffe und NEL. Wird die Zusammensetzung in % mit erfasst und jedem
Bestandteil ein Tabelleneintrag zugeordnet, mittelt die App die Werte nach Trockenmasse; Verdaulichkeiten zählen nach ihrer Bezugsmenge (organische Masse, Faser, Rohprotein,
UDP). Futterkalk, Viehsalz, Magnesiumoxid und Natriumbicarbonat rechnet sie nach der chemischen Formel. Gerechnet wird ab 90 % bekannten Anteilen, der Rest zählt wie das Mittel
der übrigen. Angaben vom Lieferschein gehen vor; ME, sidP und RMD werden mit ihnen neu gerechnet. Der Eintrag speichert die Werte der Bestandteile mit und gilt so auch auf
Geräten ohne Tabelle. Text vom Lieferschein lässt sich einfügen und auslesen (Gehalte, Zusammensetzung, Datum); der Text selbst wird nicht gespeichert.

**Nährstoffe der Ration und Milchschätzung** (Stand 25.12.2026) stehen im Rationsformular und in der Eingabehilfe, je kg TM für die Hauptgruppe mit Zufütterung, ohne
Restfutter-Zuschlag. Gerechnet wird nach GfE 2023 beim Futteraufnahmeniveau der Ration (FAN = kg TM ÷ (0,05 × Gewicht^0,75), mindestens 1):

- Verdaulichkeit: OMD − (1,5 + 0,05 × (OMD − 65)) × (FAN − 1). Methan in MJ je kg OM: (0,7 + 0,014 × OMD + 0,9 × (FAN − 1)) ÷ FAN, mit der OMD bei FAN 1 (Merkblatt 503).
  Bekannte ME (Labor, Tabelle) bleibt der Ausgangspunkt, gerechnet wird nur die Änderung durch die Futteraufnahme.
- Mikrobielles Protein: 150 g je kg verdauliche OM, über FAN 3,4: −11 + 47,1 × FAN, höchstens 180 g. Abbau im Pansen je Futter und Mischfutter-Bestandteil mit der Passagerate
  beim FAN (Grobfutter 1,7286 + 0,8857 × FAN, Saftfutter 1,9607 + 0,9643 × FAN, Kraftfutter 2,2357 + 1,2429 × FAN in %/h, Merkblatt 504).
- Bedarf: Erhaltung 0,64 MJ ME je kg^0,75; Milchenergie aus Fett, Eiweiß und 4,8 % Laktose ÷ 0,66; sidP nach Merkblatt 504. Milch = kleinerer Wert aus Energie und Eiweiß.
  Ohne Trächtigkeit, Wachstum und Gewichtsänderung; das steht dabei.
- Gewicht je Tier, Fett und Eiweiß stehen an der Gruppe. Eingetragene Milchinhaltsstoffe (`milk.analysed`, siehe „Milch und IOFC“) gehen vor: in der Ration das Mittel der letzten bis zu
  7 Tage mit Eintrag, höchstens 30 Tage alt; in der Auswertung je Tag der Eintrag des Tags, sonst der letzte davor, sonst der nächste danach, höchstens 30 Tage entfernt. Ohne Angabe: 700 kg, 4,0 % Fett, 3,4 % Eiweiß, als Annahme gekennzeichnet.
- Futter ohne ME oder sidP wird genannt. Bis 5 % der TM zählt es wie das Mittel der übrigen, darüber gibt es keine Schätzung. Kategorien zählen als Mittel ihrer Futtermittel mit gleichen TM-Anteilen, das steht dabei. Lager als
  Mischung nach ihren Anteilen. Je Futtermittel gelten die Werte der Charge, die als Nächstes gefüttert wird. Bei der Weide gelten die Nährstoffe von heute (unten).
- **Futteraufnahme nicht eingerechnet** (Stand 27.12.2026): Fehlen Angaben für die Umrechnung aufs FAN, bleibt der bekannte Wert stehen und die Schätzung auch. Ration, PDF und Auswertung nennen dann
  das Futter, die betroffenen Werte (ME, sidP, RMD) und die fehlenden Angaben, über 5 % der TM als Warnung. ME braucht OMD, Rohasche und GE (oder die Rohnährstoffe dafür), RMD OMD, Rohasche,
  Rohprotein und Abbauwerte, sidP dazu die Verdaulichkeit des UDP. Ein fertiger EDG-Wert allein gilt als nicht umgerechnet.
  Vorschläge (Mengen, Mischfutter, Ersatz, Prüfen) nennen dasselbe für die neue Ration; in der Liste der Ersatzfutter steht es beim einzelnen Futter.
- **Zufütterung mit Ist-Werten** (Stand 26.12.2026): Der Roboter teilt nach Milch zu, die Menge in der Ration bleibt stehen. Gibt es Ist-Verbrauch, rechnet die Ration mit dem Mittel der letzten bis zu
  7 Tage (höchstens 14 Tage alt, je Tier der Gruppe) statt mit der geplanten Menge und nennt beide. Es zählen nur Tage nach der letzten Änderung dieser Menge; ändert man sie im Formular, gilt die Eingabe.
  „Übernehmen“ setzt die gemessene Menge in die Ration. Die Auswertung rechnet je Tag ohnehin mit dem Ist-Verbrauch.
- Zum Vergleich steht die gemolkene Milch je Kuh dabei (Mittel der letzten bis zu 7 Tage mit Eintrag, höchstens 14 Tage alt): aus der Roboter-Tabelle alles Gemolkene samt separierter
  Milch, geteilt durch die gemolkenen Kühe. Ohne Roboterwerte oder bei mehreren laktierenden Gruppen steht dort die Ablieferung, so benannt.
- **Grobfutteranteil** (Stand 27.12.2026): mindestens 50 % der TM mit Zufütterung und Weide (Vorgabe des Nutzers; DLG-Information 1/2025, Kap. 8.1: 55 bis 65 %, mindestens 50 % bei sehr hoher Leistung und viel faserreichen Co-Produkten).
  Grobfutter ist Futter mit einer Passagerate unter 2,75, auch Weide. Saftfutter (Pressschnitzel, Biertreber) zählt nicht. Mischfutter aus der Zusammensetzung zählt als Kraftfutter. Fehlt die Passagerate sonst bei mehr als 5 % der TM, bleibt der Anteil offen. Gilt für Bewertung, Vergleich, PDF und alle Vorschläge.
- Richtwerte (DLG-Information 1/2025): Faser aus Grob- und Saftfutter ab 280 g bei höchstens 250 g im Pansen abbaubarer Stärke und Zucker, bei höchstens 210 g reichen 200 g;
  Zucker bis 75 g, Rohfett bis 45 g ohne geschütztes Fett (Gruber Tabelle 2026). RMD ab −10 % des mikrobiellen Proteins (Merkblatt 504) bis +2 g N (Gruber Tabelle 2026, Altmelker).

**Ration als PDF** (Stand 27.12.2026), z. B. für die Fütterungsberatung, aus der geöffneten Ration über das Teilen-Symbol oben rechts (nicht bei „Ballen frei“). Entsteht auf dem Gerät und geht ans Teilen-Menü, am PC als Download:

- Inhalt: Gruppe, Tierzahl, „Gültig ab“, Mengen je Tier und Tag in FM und TM ohne Restfutter-Zuschlag, Zufütterung, Weide, Nährstoffe mit Richtwerten, Spurenelemente, geschätzte und zuletzt gemolkene
  Milch, Annahmen. Dieselben Zahlen wie in der Bewertung, also auch mit den Ist-Werten der Zufütterung.
- Inhaltsstoffe je Futtermittel (auch Bestandteile von Kategorien und Mischlagern) auf eigenen Seiten, je kg TM, mit Quelle: Laborbericht oder Lieferschein mit Datum, Eintrag der Futterwerttabelle,
  Zusammensetzung. Werte, die nicht direkt aus der Quelle stammen, sind gekennzeichnet (aus der Tabelle ergänzt, aus der Zusammensetzung oder nach GfE 2023 gerechnet).
- Futterkosten, IOFC und Milchpreis nur auf ausdrücklichen Wunsch: Die App fragt vor jedem PDF, hervorgehoben ist „Ohne Kosten“. Ohne einen einzigen Preis entfällt die Frage.
- Nicht gespeicherte Änderungen und Demo-Daten sind im PDF gekennzeichnet.

**Spurenelemente und Höchstanteile der Ration** (Stand 27.12.2026), im Rationsformular und in der Eingabehilfe bei den Nährstoffen, für jede Gruppe:

- Spurenelemente sind nur Hinweise, keine Grenzen: Tabellenwerte sind ungenau, und auch Laborwerte schwanken innerhalb eines Silos. Der Rationsplaner rechnet nicht mit ihnen.
- Bei Mineralstoffen (Mengen- und Spurenelemente) empfiehlt die App immer eine Laborprüfung, in der Bewertung und im PDF.
- Gesetzliche Höchstgehalte gelten für die ganze Tagesration, nicht für ein einzelnes Kraftfutter; in mg je kg Futter mit 88 % TS, Gehalt des Futters und Zusätze zusammen, für wiederkäuende Rinder: Kupfer 30 (VO (EU) 2018/1039), Zink 120 (2016/1095), Mangan 150
  (2017/1490), Selen 0,5 (2019/49). Jod und Kobalt nicht: Die Futterwerttabelle nennt dafür keine Gehalte.
- Der Lieferschein nennt nur Zusätze. Sie stehen am Eintrag (`additives`, gespeichert je kg TM) und kommen zum Gehalt aus Zusammensetzung oder Tabelle dazu. Laborwerte gelten als ganzer Gehalt.
- Der Höchstgehalt hängt an der Zulassung der Zusätze. Liegt der Gehalt darüber, heißt es „eher hoch“, wenn das Element zugesetzt ist, sonst „von Natur aus hoch“ mit dem Hinweis, dass kein weiterer Zusatz nötig ist.
  Tabellenwerte schwanken stark, bei Selen in Raps liegen Quellen um etwa das Fünffache auseinander.
- Fehlen Angaben, ist der Wert eine Untergrenze („ab“), und das Futtermittel wird genannt.
- Höchstmenge laut Hersteller (`maxFmKg` am Eintrag, kg FM je Tier und Tag, umgerechnet mit dem TS-Gehalt des Eintrags): gilt wie der Höchstanteil. Gelesen wird sie nur mit einem Wort für die Obergrenze („max. 5 kg je Tier und Tag“);
  bloße Mengenempfehlungen und mehrere verschiedene Angaben, etwa für Kühe und Jungvieh, bleiben offen.
- Höchstanteil laut Hersteller (`maxPercent` am Eintrag, Anteil an der TM der Ration mit Zufütterung und Weide). Er bleibt eine Grenze, auch im Rationsplaner.
  Es gilt der neueste passende Eintrag, der eine Grenze nennt (Einträge der Charge vor allgemeinen). Ein neuerer Eintrag ohne Grenze hebt sie nicht auf; die App nennt dann das Datum des Eintrags, aus dem sie stammt.
- Die App warnt nur, sie sperrt nichts. Empfohlene Mengen und Erfahrungswerte je Futtermittel sind keine harten Grenzen und fehlen noch.

**Mineralstoffe, Richtwerte für laktierende Kühe** (Stand 26.12.2026):

- Mengenelemente in g je kg TM-Aufnahme plus g je kg Milch (GfE 2023, Gruber Tabelle 2026, Tab. 17): Ca 2,0 + 2,5; P 1,25 + 1,24; Mg 1,0 + 0,55; Na 1,1 + 0,4; K 10,5 + 1,7; Cl 2,1 + 1,4; S 1,5 + 0,5.
  Milch ist die geschätzte der Ration, je Tier der Gruppe. „Zu niedrig“ ab 2 % darunter. Kalium zu Natrium steht zur Einordnung dabei (günstig etwa 12 : 1), ohne Warnung.
- Spurenelemente, empfohlen in mg je kg TM (Tab. 21): Cu 10, Zn 50, Mn 50, Se 0,2; angezeigt je kg Futter mit 88 % TS neben dem Höchstgehalt.
- Hat ein Futter keinen Wert, wird es genannt und nichts als zu niedrig gemeldet: Schon wenig Mineralfutter ändert viel.

**Vergleich zweier Rationen** (Stand 26.12.2026), im Rationsformular und in der Eingabehilfe für die Hauptgruppe:

- Verglichen wird der Entwurf mit dem gespeicherten Stand, bei einer neuen Ration mit der gültigen, oder mit einer gewählten Ration derselben Gruppe. Ohne geänderte Menge steht dort nur die Auswahl.
- Unterschied je Tier und Tag bei Milch, Futterkosten, IOFC und Futter, dazu Mengen und Nährstoffe vorher und jetzt. IOFC = geschätzte Milch × Milchpreis (Monat, sonst letzter bekannter) − Futterkosten. Milch je
  gemolkener Kuh, Kosten und IOFC je Tier der Gruppe. Futter ohne Preis zählt nicht mit und wird genannt; ändert sich seine Menge, gibt es keinen Kostenvergleich.
- Beide Seiten rechnen mit den Nährstoffen, Preisen und Milchinhaltsstoffen von heute und mit gemessener Zufütterung, wo deren Menge der gültigen Ration entspricht.
- **Reichweite** (auch beim Vorschlag): „reicht bis“ mit beiden Rationen für jedes Futtermittel mit Lagerführung, dessen Verbrauch sich um mehr als 0,5 % unterscheidet, als würden die Mengen ab sofort gelten. Ausgangspunkt ist der
  Verbrauch der Reichweitenübersicht. Geändert wird nur der Teil der Gruppen dieser Ration: Weicht der ganze Verbrauch höchstens 20 % vom Plan ab, anteilig, sonst höchstens die geplante Menge. Austauschbare Futtermittel zählen zusammen,
  im Rationsübergang gilt die Menge danach. Sind Mengen unvollständig, steht keine Reichweite dabei.
- Neben dem Gesundheitsindex (unten) wird genannt, welche Richtwerte neu verletzt und welche jetzt eingehalten sind, nur bei Werten, die auf beiden Seiten bekannt sind.

**Gesundheitsindex** (Stand 27.12.2026, `src/core/healthindex.js`, Wunsch des Nutzers), nur für laktierende Hauptgruppen, in Bewertung, Vergleich, bei allen Vorschlägen und im PDF. Er begrenzt alle Vorschläge:

- 0 bis 100 Punkte. Je Wert 70 Punkte genau am Richtwert, 100 mit Abstand, 0 deutlich daneben, dazwischen geradlinig. Es gelten die Richtwerte aus den Einstellungen.
- Pansen und Struktur (Gewicht 40 %): Strukturindex der LfL (100 / 70 / 0 Punkte bei 65 / 50 / 35), Faser mit abbaubarer Stärke und Zucker (beide Fälle, der bessere zählt), Zucker. Grobfutter (15 %): 10 Prozentpunkte über, am, 20 unter dem
  Richtwert. Stickstoff (20 %): RMD von der halben Untergrenze bis 0 / an den Grenzen / 1,4-mal so viel über der Obergrenze oder 2,2-fache Untergrenze. Mengenelemente (15 %) und Rohfett (10 %). Faser, Stärke, Zucker, Fett, Mengenelemente: 10 % besser / am Richtwert / 20 % daneben.
- Strukturindex = Faser ÷ (Faser + umgeformte Kohlenhydrate) × 100, Faser = aNDFom nur aus Grobfutter, umgeformt = (abbaubare Stärke und Zucker − 2,8) ÷ 0,36, mindestens 0, alles in kg je Tier und Tag. Unter 50 wird ein Pansen-pH unter 6,15 erwartet
  (LfL, Gruber Tabelle). Er ist ein Risikohinweis, keine Vorhersage.
- Im Bereich zählt der schlechteste Wert. Index = ½ schlechtester Bereich + ½ gewichtetes Mittel; Mengenelemente zählen nur im Mittel, Spurenelemente gar nicht.
- Was fehlt, zählt nicht mit, und der Index heißt „unvollständig“. Ohne Pansen und Struktur gibt es keinen. Verglichen wird nur, wenn auf beiden Seiten dasselbe bewertet ist. Ein Richtwert von 0 schaltet den Grobfutter-Bereich bzw. das Mengenelement aus.
- Neben dem Richtwert steht „zu hoch“ oder „zu niedrig“ und, wo eine Fachquelle es hergibt, die Folge für die Kuh (LfL, DLR Rheinland-Pfalz, LGL Bayern). Grobfutter ab 5 % der TM ohne Laborbericht wird genannt; am Ergebnis ändert das nichts.
- **Grenze für Vorschläge:** Mengen, Mischfutter, Ersetzen und Prüfen dürfen ihn höchstens 3 Punkte senken (Einstellungen → Nährstoff-Richtwerte, 100 = aus), unter 70 Punkten gar nicht; Unterschiede bis 0,5 Punkte zählen nicht. Vorratsziele und nicht erfüllbare
  Richtwerte gehen vor, dann bleibt er so hoch, wie es dabei geht. Der Optimierer rechnet mit Geraden (`healthLines`), prüft jedes Ergebnis mit dem echten Index und rechnet bei Abweichung strenger nach.
  Hat heute ein Bereich 0 Punkte, zählen dabei nur die übrigen: Eine Verbesserung unter 0 darf keinen echten Verlust aufwiegen (Stand 28.12.2026).
  Ist die Faserregel heute verletzt, dürfen Richtwert und Index an verschiedenen Fällen der Regel gemessen werden, sonst gälte schon die heutige Ration als unzulässig. Ohne Wert für Stärke und Zucker gilt immer die höhere Faser (Stand 29.12.2026).
- Gewichte und Abstände sind Annahmen der App. Der Index beschreibt die gerechnete Ration, nicht die Kühe; das steht immer dabei.
- **Erklärung in der App** (Stand 29.12.2026, Wunsch des Nutzers, `health-info.js`): „So entsteht der Index“, zugeklappt unter dem Index und bei den Nährstoff-Richtwerten. Schritte, Stufen mit den geltenden Richtwerten,
  die offene Ration nachgerechnet, was belegt und was selbst festgelegt ist, Grenzen, Quellen. Ändert sich eine Regel, gehört die Erklärung dazu.
- **Abgleich mit den Quellen** (29.12.2026): Alle Richtwerte bestätigt (DLG-Information 1/2025, Gruber Tabelle 2026), keiner geändert. Abweichungen, die bleiben: Rohfett DLG 40 g, LfL 40 bis 45 g (Richtwert 45, volle Punkte ab 40,5); RMD bei hoher
  Leistung −2 bis 0 (LfL), bei Altmelkern 0 bis 2, hier ein Bereich für alle Laktierenden mit vollen Punkten bis 0. Gewichte ohne Quelle; gleiche Gewichte ändern den Index an 5.000 erfundenen Rationen im Mittel um 3 Punkte.

**Hinweis zur Prüfung** (Stand 27.12.2026, `disclaimer.js`): Mengenvorschlag, Mischfutter-Rezept, „Futter ersetzen oder prüfen“, geteiltes Rezept und Rations-PDF nennen sich rechnerische Empfehlung
bzw. Auswertung ohne Gewähr und raten zur Prüfung durch eine Fachperson. Er steht immer sichtbar über dem Knopf zum Übernehmen, im PDF oben auf der ersten Seite. Neue Empfehlungen bekommen ihn auch.

**Nutzungshinweis** (Stand 27.12.2026, `use-notice.js`): Einmal je Gerät, auch bei bestehenden Nutzern und in der Demo, bestätigt der Nutzer: Fachkenntnis oder Anleitung durch eine Fachperson, Ergebnisse werden vor dem
Füttern geprüft. Vorher lässt sich die App nicht bedienen; während einer laufenden Beladung erscheint er nicht, sondern danach. Gespeichert wird Fassung und Zeitpunkt nur auf dem Gerät. Nachlesen: Einstellungen → Über.

**Vorschläge für die Mengen** (Stand 26.12.2026), für laktierende Hauptgruppen aus dem Rationsformular:

- Vier Ziele: „Günstiger“ = höchster IOFC (mehr Milch bei etwas höheren Futterkosten zählt also als günstiger), „Mehr Milch“ ohne Rücksicht auf Kosten, „Gesünder“ = höchster Gesundheitsindex bei
  höchstens 1 % weniger Milch, „Günstiger und gesünder“ = halber Weg zum höchsten Index ohne sinkenden IOFC, dann der beste IOFC. Nichts zu tun gibt es für „Gesünder“ erst ab 99,5 Punkten. Lässt sich der Index nicht rechnen, zählt wie früher der Abstand zu den verletzten Richtwerten.
- Geändert werden nur Mengen vorhandener Futtermittel, je Futtermittel höchstens um die gewählte Schrittweite (5, 10, 20 oder 50 %, Vorgabe 10 %). Fest bleiben Kategorien, „je 1000 kg Mischung“, Weide und Futter unter 1 % der TM.
- Übliche Höchstmengen je Futter (Einstellungen) gelten; was heute schon darüber liegt, wird nicht mehr.
- Eigene Mindest- und Höchstmengen und die Grenzen des Herstellers gelten; liegt eine Menge schon außerhalb, geht sie so weit zurück, wie die Schrittweite erlaubt. Eingehaltene Richtwerte bleiben eingehalten, verletzte werden nicht schlechter.
- **Futteraufnahme wählbar** (Stand 27.12.2026): wie in der Ration (Vorgabe), bis 2 kg TM je Tier mehr oder weniger, oder zuletzt gefressen. Zuerst wird die jetzige Mischung am Trog darauf umgerechnet, auch Kategorien und Kleinmengen;
  Zufütterung und Weide bleiben. Schrittweite, Grenzen und der Vergleich „bisher“ beziehen sich auf diese umgerechnete Mischung, damit mehr Futter nicht als besserer Vorschlag erscheint. Was allein durch die andere Aufnahme aus den
  Richtwerten fällt, wird genannt. Gibt es keine bessere Mischung, lässt sich die jetzige an die Aufnahme angepasst übernehmen.
  Dieselbe Auswahl gibt es bei der Mischfutter-Empfehlung und bei „Futter ersetzen oder prüfen“, dort gilt sie auch für die Menge des Mischfutters, die Höchstpreise und die Vorratsziele. Übernehmen trägt alle umgerechneten Trogmengen ein.
- Sonst bleibt die Futteraufnahme gleich, außer bei der Zufütterung: 1 kg TM mehr erhöht sie um 0,5 kg TM und verdrängt 0,5 kg TM am Trog (Größenordnung nach Gruber Tabelle 2026).
- Der gerundete Vorschlag wird mit derselben Rechnung wie die Ration geprüft und nur gezeigt, wenn er dem Ziel wirklich nützt. Genannt wird, welche Grenze einen besseren aufhält.
- **Schlechtere Silage:** Vorschlag und Ration zeigen, für wie viel Milch das Futter reicht, wenn alle Futtermittel unter 60 % TS bei gleicher Menge FM 2 Prozentpunkte weniger TS haben, 3 Prozentpunkte schlechter
  verdaulich sind oder beides, und welche Richtwerte dann verletzt sind. Energie und Eiweiß folgen der Verdaulichkeit nach den Formeln der GfE 2023. Die Abweichungen sind Annahmen der App. Der Vorschlag selbst rechnet mit den eingetragenen Werten.
- **Mehr oder weniger Futteraufnahme** (Stand 27.12.2026, `src/core/intakerisk.js`): Vorschlag und Ration zeigen, für wie viel Milch das Futter reicht, wenn je Tier 1 oder 2 kg TM mehr oder weniger von derselben Mischung gefressen werden, und
  welche Richtwerte dann zusätzlich verletzt sind. Zufütterung und Weide bleiben gleich, das FAN ändert sich mit. Die Stufen sind Annahmen der App.
- **Vorratsziele** gehen dem gewählten Ziel vor: Der Vorschlag nimmt höchstens so viel von dem Futter, dass der Bestand reicht. Geht das mit Schrittweite, eigenen Grenzen und Richtwerten nicht auf, spart er so viel wie möglich
  und nennt die Menge, die noch fehlt. „Höchstens 1 % weniger Milch“ und „ohne sinkenden IOFC“ gelten dann gegenüber dem Besten, was beim Sparen möglich ist. Ein Vorschlag, der spart, wird auch gezeigt, wenn er Milch oder Geld kostet, mit Hinweis.
- Übernehmen ändert nur das offene Formular; gespeichert wird erst mit „Speichern“. Fehlen Nährstoffe, Preise oder der Milchpreis, nennt die App sie, statt zu schätzen.

**Mischfutter-Empfehlung** (Stand 26.12.2026, `src/core/mixplan.js`, im Rationsformular unter Bewertung), für laktierende Hauptgruppen:

- Gesucht wird ein Rezept aus Futtermitteln, die der Nutzer erlaubt; verwendet werden alle oder ein Teil. Es ersetzt Futter am Trog bei gleicher Menge TM. Eine andere Menge ginge anteilig vom übrigen Trogfutter ab (nur im Rechenkern).
- Ziele und Richtwerte wie bei den Vorschlägen für die Mengen, immer für die ganze Ration. Die Schrittweite gilt nicht, die übrige Ration bleibt gleich.
- Anteile in % der FM des Mischfutters, je Bestandteil mit Höchst- und Mindestanteil. Eigene Höchstmengen der Gruppe zählen dasselbe Futter in der übrigen Ration mit.
- Unter 3 % fällt ein Bestandteil weg und es wird neu gerechnet; geht es ohne ihn nicht auf, kommt er mit 3 % hinein. Mineralisches (ab 800 g Rohasche je kg TM) darf kleiner sein.
- Gerundet wird auf 1 %, Mineralisches aufwärts auf 0,1 %; der Rest auf 100 % geht an den größten Bestandteil mit Platz bis zu seiner Grenze. Reißt erst das Runden einen Richtwert, gelten 0,1 % für alle.
- Geht es mit der Auswahl nicht auf, kommt das Rezept, das den Richtwerten am nächsten liegt, mit Angabe, was neu verletzt ist oder schlechter wird.
- Mineralisches ist kein Füllstoff: höchstens so viel, wie der Bedarf (bei 10 % mehr Milch) über das übrige Futter hinaus verlangt, außer der Nutzer gibt einen Mindestanteil vor.
- Vorgegebene Höchstanteile und übliche Tagesmengen: siehe „Höchstmengen je Futter“ bei den Einstellungen; in der Empfehlung abschaltbar.
- Geschütztes Eiweiß: Abbau im Pansen und Verdauung im Dünndarm werden je Bestandteil gerechnet. „Geschützt“ vom Lieferschein entspricht dem mittleren Tabelleneintrag. Bei „sehr stabil“ weist die App auf den nötigen Nachweis hin.
- Übernehmen legt ein Futtermittel an, mit der Zusammensetzung als eigene Werte (`feed.analysed`) und dem gerechneten Preis (`planPricePerTDm`, gilt bis zur ersten Charge mit Preis), und setzt es im Entwurf an die Stelle des alten.
- Auswahl und Preise bleiben auf dem Gerät. Preise über 4 Wochen werden gekennzeichnet.
- Preise je dt FM vom Nutzer, Mineralisches zählt ohne Preis mit 0; dazu ein Aufschlag für Mahlen, Mischen und Fracht. Die App gibt keine Preise vor. Ohne Preise nur „Mehr Milch“ und „Gesünder“.
- Mehrere Mischungen teilen sich die Menge; jeder Bestandteil gehört zu einer davon.
- Spurenelemente und Vitamine werden nicht geplant.

**Futter ersetzen oder prüfen** (Stand 27.12.2026, `src/core/newfeeds.js`), für laktierende Hauptgruppen, im Rationsformular unter Bewertung:

- In Frage kommen alle eigenen Futtermittel mit Energie und Eiweiß (außer Mineralfutter) und die Futterwerttabelle: Kraft- und Saftfutter sowie siliertes und trockenes Grobfutter. Nicht dabei: Frischfutter, Harnstoff, reine Fette, Glycerin, Spielarten nach Pansenstabilität. Eigene Futtermittel zählen mit ihren eigenen Werten.
- **Ersetzen:** Der Nutzer wählt ein Futter am Trog, das weniger wird, und die Menge in kg TM oder in %. Reicht ein Futter nicht bis zum Vorratsziel, ist es mit der nötigen Kürzung vorgewählt. Verschoben wird nur zwischen dem Futter und seinem Ersatz.
- Höchstpreis frei Hof je dt FM = Preis des ersetzten Futters plus Wert der Milchänderung, umgelegt auf die neue Menge. Bei diesem Preis bleibt der IOFC gleich. Hat das ersetzte Futter keinen Preis (oft Silage), zählt der Vergleich mit dem besten passenden Ersatz, der einen hat.
- Zuerst stehen Futtermittel, die keinen Richtwert neu verletzen oder verschlechtern und die Höchstmengen einhalten (übliche, eigene der Gruppe und laut Hersteller); die übrigen stehen mit Grund darunter.
- **Gesundheit** ist eine Grenze und wird nicht in Euro umgerechnet; der Höchstpreis bleibt rein wirtschaftlich. Der Gesundheitsindex darf höchstens 3 Punkte sinken (Einstellungen → Nährstoff-Richtwerte, 100 = aus), unter 70 Punkten gar nicht; Unterschiede bis 0,5 Punkte
  zählen nicht. Verglichen werden nur Bereiche, die auf beiden Seiten gleich bewertbar sind; geht das nicht, fehlt die Angabe und die Grenze greift nicht. Die Liste zeigt zuerst das beste fürs Geld oder zuerst das gesündeste.
- Beste Kombination: aus Futter mit Preis, höchster IOFC innerhalb aller Richtwerte, keine Bestandteile unter 0,2 kg TM. Angezeigt nur, wenn sie besser ist als das beste einzelne Futter.
- **Prüfen:** Für ein gewähltes Futter steigt die Menge in Schritten von 0,25 oder 0,5 kg TM. Das übrige Trogfutter verteilt der Optimierer jedes Mal neu, je Futter höchstens um 10, 20 oder 50 %; für das Vorratsziel zu knappes Futter wird nicht mehr. Futter ohne Preis bleibt gleich, solange anderes einen hat. Schluss ist bei der ersten Menge, die einen Richtwert oder eine Tagesmenge verletzt.
- Der Höchstpreis beim Prüfen vergleicht mit der besten Ration ohne das Futter bei gleichem Spielraum. Passende Menge: mit Preis die mit dem höchsten IOFC, ohne Preis die größte, deren Höchstpreis noch mindestens 95 % des besten erreicht (eigene Festlegung), ohne Milchpreis die mit der meisten Milch.
- Übernehmen legt neue Futtermittel mit Tabellenwerten und Preis an, trägt die Mengen in den Entwurf ein und ergänzt Ladeschritte. Was schon am Trog ist, wird größer statt doppelt.

**Richtwerte für Trockensteher** (Stand 26.12.2026): Die Gruppe trägt `dryPhase` (eine Ration für die ganze Zeit, früh, Vorbereitung ab 3 Wochen vor der Kalbung), nicht zusammen mit „Laktierend“.
Werte je kg TM aus DLG-Information 1/2025, Tab. 13, in der Reihenfolge früh / Vorbereitung / eine Ration:

- ME 9,0–9,8 / 9,7–10,4 / 9,2–10,2 MJ; sidP ab 89 / 95 / 92 g; Rohprotein ab 120 / 130 / 130 g; aNDFom ab 400 / 360 / 380 g, aus Grob- und Saftfutter ab 320 / 270 / 290 g.
- Abbaubare Stärke und Zucker ab 120 g, in Vorbereitung und einer Ration bis 220 g; Zucker bis 75 g; Rohfett bis 40 g; RMD bis 1 g N, nach unten wie bei Laktierenden.
- Ca ab 3,6 / 3,8 / 3,7 g; P bis 4 g; Na ab 1,2 g; Mg ab 2 g (Hinweis: zur Milchfieber-Vorbeuge 3 bis 4,5 g); K bis 15 g (Hinweis: möglichst unter 12 g).
- Ca-Obergrenze nur in Vorbereitung und einer Ration, nach der DCAB: über 150 meq 6 g (Gruber Tabelle 2026; die DLG nennt ab 200 meq unter 4 g), bis 150 7 g, bis 50 9 g, unter 0 12 g, unter −100 14 g. DCAB bis 200 meq (Gruber).
- Futteraufnahme ab 1,8 % des Gewichts (DLG 1/2025, Kap. 9.1). Trächtigkeit und Bedarf je Tag sind nicht eingerechnet, die Gehalte der Tabelle berücksichtigen sie.

**Mindest- und Höchstmengen je Futtermittel** (Stand 26.12.2026):

- Je Gruppe und Futtermittel frei wählbar (`feedLimits` an der Gruppe), je Tier und Tag in kg FM, kg TM oder % der TM, auch für Zufütterung wie Kraftfutter am Roboter (dort zählt der Ist-Wert, siehe oben).
- Geprüft wird im Rationsformular und in der Eingabehilfe, Kategorien und Mischlager aufgeteilt auf ihre Futtermittel. Die Mindestmenge gilt nur, wenn das Futter in der Ration steht. Die App warnt, sie sperrt nichts.
- Einheit wechseln rechnet die Grenze über die Menge in der Ration um; ist das Futter nicht darin, bleibt das Feld leer.
- Daneben steht für Milchkühe die übliche Höchstmenge aus den Einstellungen und die Grenze laut Hersteller. Beides wird nicht in die eigenen Grenzen übernommen.

**Berichte und geteilte Dateien** (Stand 26.12.2026):

- Laborbericht und Lieferschein als PDF: Die App liest den Text auf dem Gerät aus (`src/app/pdf.js`), nichts wird gesendet. Im Laborbericht zählt die Spalte je kg TS, der TS-Gehalt kommt aus der
  Originalsubstanz, Datum ist die Probennahme (sonst Eingang, sonst Bericht). ME nur mit Hinweis auf GfE 2023; steht dort nur die ältere, sagt die App das. Alles landet im Formular
  „Eigene Werte“, gespeichert wird erst nach Prüfung. Gescannte und geschützte PDF gehen nicht.
- Teilen-Menü: Die Art wird am Inhalt erkannt (Sicherung, Roboter-Tabelle, Laborbericht, Lieferschein, Futterwerttabelle) und eine Aktion vorgeschlagen, auch bei Sicherungen erst nach
  Antippen. Unbekanntes: Auswahl. Geteilter Text gilt wie eine Textdatei. Während einer Fütterung wartet die Datei.

**Milch aus dem gefressenen Futter** (Auswertung, Karte „Milch aus dem Futter“, Stand 25.12.2026), je laktierender Gruppe und Tag, berechnet und nie gespeichert:

- Gefressen = tatsächlich geladene Mengen je Charge (dieselben Buchungen wie beim IOFC) nach Anteil der Gruppe, minus erfasste Futterreste (anteilig auf alle Futtermittel der
  Fütterung), plus Zufütterung (gemessen, sonst nach der Ration), geteilt durch die Tierzahl. Weide zählt mit ihrer geschätzten Aufnahme und den Nährstoffen, die an dem Tag gelten (unten). Es gelten die Nährstoffe der gefütterten Charge.
- Verteilung auf Tage nach Fresszeit, beim IOFC genauso (`eatenPeriods`): Kommt neues Futter, bevor das alte aufgebraucht ist (36 h auf Vorrat), wird zuerst das alte gefressen. Kommt es vor der Hälfte der Zeit, liegt
  es zusätzlich vor. Sind bei der nächsten Fütterung Reste angegeben, ist das alte bis dahin gefressen.
- Es zählen vergangene, durchgehend gefütterte Tage, nach denen die Gruppe wieder gefüttert wurde, weil erst dann die Reste feststehen. Schätzung und gemolkene Milch werden über dieselben
  Tage gemittelt; ohne Milch steht die Schätzung allein. Das Mittel rechnet mit der mittleren Ration dieser Tage.
- **Gleiche Bezugsgröße:** In der Gruppe laufen auch Tiere ohne Milch mit. Energie und Eiweiß werden für alle Tiere der Gruppe gerechnet, einschließlich ihrer Erhaltung; die daraus mögliche
  Milch wird auf die gemolkenen Kühe laut Roboter-Tabelle verteilt (Schätzung × Tiere der Gruppe ÷ gemolkene Kühe, Mittel derselben Tage). In der Ration genauso mit dem Verhältnis der
  letzten bis zu 7 Tage. Gefressene TM bleibt je Tier der Gruppe. Ohne Kuhzahl gelten alle Tiere als gemolken.
- Die Karte erscheint nur, wenn für gefressenes Futter Nährstoffe hinterlegt sind. In der Ration steht dazu die zuletzt gefressene TM je Tier (Mittel der letzten bis zu 7 vollständigen Tage).

**Nährstoffe der Weide** (Stand 26.12.2026): wie bei Futtermitteln aus der Futterwerttabelle oder eigene Laborwerte, aber datiert, weil sich der Aufwuchs in der Saison ändert (Ereignis
`feed.analysed` mit Kennung `@pasture`, für Tabelleneinträge `source: 'table'`). Es gilt der letzte Eintrag bis zu dem Tag, vor dem ersten der erste. Lücken in Laborwerten füllt der
Tabelleneintrag, der an dem Tag gilt. Ohne Eintrag zählt die Weide als Futter ohne Werte.

Noch offen: Mengen vorschlagen.

## Fütterungsablauf

Aus Ration, Tierzahl, Restfutter-Zuschlag und den Stunden bis zur nächsten Fütterung entsteht das Soll in kg FM.

**Fütterung für x Stunden:** Die Ration gilt pro Tier und Tag. Gefragt wird „Fütterung für wie viele Stunden?“
mit Schnellauswahl 24, 36 und 48 Stunden und freier Eingabe; die App zeigt den Zeitpunkt der nächsten Fütterung.
Die Menge wird linear zu 24 Stunden angepasst. So lässt sich z. B. am Samstag für 25 und am Sonntag für 23 Stunden
füttern, oder die Fütterung von morgens auf abends verlegen. In der Ration werden der Standardabstand und die
üblichen Fütterungszeiten hinterlegt.

**Zeitumstellung** (Stand 25.12.2026): Die App passt die Stunden bis zur nächsten Fütterung an, damit danach wieder zur gewohnten Uhrzeit
gefüttert wird. Einstellung für alle Geräte (Stammdaten `setting`/`clockChange`):
- **Gleich** (Vorgabe): Die Fütterung über die Umstellung hinweg gilt für eine Stunde weniger (März) oder mehr (Oktober).
- **Sanft:** Die Stunde wird gleichmäßig auf 2 bis 7 Tage verteilt, in ganzen Minuten. „Tage davor“ ist am Tag vor der Umstellung fertig, „Ab der
  Umstellung“ beginnt an diesem Tag. Beispiel März, sonst 7:00 Uhr, 6 Tage davor: Montag 6:50 bis Samstag 6:00, ab Sonntag wieder 7:00.
- Es zählt nur das Datum dieser und der nächsten Fütterung, eine verspätete Fütterung ändert die Anpassung nicht. Bei mehreren Fütterungen am Tag oder
  Fütterungen über mehrere Tage zählt die Umstellung ebenfalls genau einmal.
- Die Startseite der Fütterung zeigt die Anpassung mit „Doch 24 h“. Frei eingegebene Stunden gelten genau so. Gespeichert werden die gerechneten
  Stunden. „Futter vorlegen“ hat keine Stunden, beim Nachtragen gibt man sie selbst ein.
- **Erinnerung** auf der Startseite ab 14 Tagen vor der Umstellung bis zum Vortag (die längste sanfte beginnt 7 Tage vorher), sobald mit dem Mischwagen
  gefüttert wurde. „Verstanden“ oder das Speichern der Einstellung in dieser Zeit blendet sie auf diesem Gerät bis zur nächsten Umstellung aus.

**Startseite** (Stand 29.11.2026): Hinweise (Sicherung, TS, Wetter, Rest im Wagen), darunter „Füttern“ mit einer
Zeile je Gruppe mit Mischwagen (Ration, letzte Fütterung, nächster Termin aus deren Dauer, „fällig“) und „Futter
vorlegen“ mit einer Zeile je Gruppen-Kombination. Die Einstellungen der Beladung liegen eine Seite weiter („Neue Beladung“). Der Startknopf nennt die Gesamtmenge in FM. Dort öffnet „Ration ändern“ die gültige Ration; nach dem Speichern geht es zurück, gewählte Stunden, Tierzahl und Gruppen bleiben (Stand 28.12.2026). Danach kompakt: die letzten
drei Fütterungen, eine Kurve TM je Tier und Tag (vorgelegt) der letzten 14 Tage für eine Gruppe und die
knappsten Reichweiten aus dem Lager; ein Tipp darauf öffnet die Rechnung des Futtermittels (Stand 28.12.2026). Die Kurve zeigt die zuletzt gefütterte Gruppe oder die, die man unter „Kacheln
anordnen“ je Gerät fest einstellt (Stand 23.12.2026).

**Kacheln anordnen** (Stand 22.12.2026): Auf der Startseite und im Lager legt jeder Nutzer Reihenfolge und Sichtbarkeit der
Kacheln selbst fest, im Lager auch je Lagerort. Das gilt je Gerät und gehört nicht zu Sicherung oder Abgleich. Warnungen und Hinweise
stehen immer oben und lassen sich nicht ausblenden, ebenso „Füttern“ (sonst ließe sich keine Beladung mehr starten). Der Knopf am
Seitenende nennt die Zahl der ausgeblendeten Kacheln. Ausblenden ändert keine Rechnung. Ein neuer Lagerort steht hinter seinem
Vorgänger aus der Standard-Reihenfolge.

1. Gruppe wählen. Restfutter-%, Waagenmodus und die mitgefütterten Gruppen werden aus der letzten
   Fütterung vorgeschlagen. Festgelegt: Werte, die man auf dem Startbildschirm ändert, bleiben je Gruppe gespeichert,
   auch ohne Fütterung; ohne gespeicherte Werte gelten die der letzten Fütterung, sonst Gruppe und Ration. Die
   Stunden kommen immer aus dem Standardabstand der Ration (sonst 24 h), auch nach einer Fütterung mit anderer
   Dauer (Stand 29.11.2026). Klein daneben stehen die
   Werte der letzten Fütterung, auch je Futtermittel in der Ladetabelle. Die Ladetabelle zeigt FM zum Laden und
   TM je Tier und Tag.
2. Optional weitere Gruppen hinzufügen, die mitgefüttert werden (gleiche Ration oder Ration als Baustein).
3. Beladereihenfolge Schritt für Schritt abarbeiten; nach jeder Schaufel wird der Waagenstand eingetippt.
4. Frei vor- und zurückblättern, eingegebene Werte bleiben stehen.
5. Zusammenfassung mit Soll/Ist je Futtermittel und gesamt, in FM und TM, von dort zurück zur Korrektur.
6. Abschließen oder Abbrechen. Erst dann endet die Fütterung; der Zustand übersteht App-Wechsel und Neustart.

**Waagenmodi:**

- **Einfache Waage** (`cumulative`): Eingabe = Anzeige der Waage, Ziel = „Laden bis“. Die Waage zeigt immer das
  Gewicht im Wagen; nach einer Teilentladung die Restmenge. Ist der Wagen vor dem Laden nicht leer, startet
  „Laden bis“ bei der aktuellen Anzeige.
- **Additionswaage, programmierbar** (`perStep`): Die Waage startet je Futtermittel bei 0; Eingabe = Menge des
  Futtermittels.

**Rundung und Kleinstmengen:** Zielgewichte werden auf den Anzeigeschritt der Waage gerundet (Standard 5 kg).
Intern bleibt das genaue Soll. Mengen unter 10 kg (Feinwaage-Grenze, einstellbar) werden genau angegeben und als Feinwaage-Position markiert,
z. B. Frischhaltekonzentrat mit 1 kg je 1000 kg FM Mischung.

**Tierzahl beim Start:** Eine beim Start geänderte Tierzahl wird auch in die Stammdaten der Gruppe übernommen
(Stammdaten-Änderung als Ereignis), für die Hauptgruppe und jede mitgefütterte Gruppe. Vorgeschlagen wird immer die
zuletzt geänderte Tierzahl, egal ob sie in der Gruppe, auf dem Startbildschirm oder auf einem anderen Gerät geändert
wurde (Stand 23.12.2026).

**Mitfüttern:** Eine Ration hat eine Hauptgruppe und kann mitgefütterte Gruppen haben. Für jede mitgefütterte
Gruppe gibt man in der Ration die Menge der Mischung in kg FM je Tag für die Gruppe und die Tierzahl dazu ein
(z. B. Kälber 120 kg für 11 Tiere, Rinder jung 200 kg für 9 Tiere). Gespeichert wird kg TM je Tier
(`coGroups[].dmKgPerAnimal`); ändert sich der TS-Gehalt der Mischung, bleibt die TM je Tier gleich und die FM-Menge
passt sich an. Ändert sich die Tierzahl beim Start, ändert sich das Soll anteilig. Je Gruppe ist festgelegt, ob sie
auch allein gefüttert werden kann; Gruppen, die nur mitgefüttert werden, erscheinen nicht in der Gruppenauswahl auf
dem Startbildschirm. Beim Start werden die mitgefütterten Gruppen ein- oder ausgeschaltet, jede mit eigener Tierzahl
und eigenem Restfutter-Zuschlag (Standard 0 %, weil die Menge schon die vorgelegte Menge ist). Geladen wird die
Summe aller Gruppen. TM je Tier auf dem Startbildschirm und in der Übersicht gilt für die Hauptgruppe. Rationen aus
0.18.0 (nur `groupIds`) gelten weiter: gleiche Menge je Tier wie die Hauptgruppe, allein fütterbar.

**Entladereihenfolge:** Standard je Hauptgruppe (`unloadOrder`, Stammdaten), einstellbar auf dem Startbildschirm
unter „Entladen: …“, sobald Gruppen mitgefüttert werden. Neue Gruppen kommen ans Ende. Vor dem Entladen („Jetzt entladen?“) steht sie noch einmal
und lässt sich dort mit denselben Pfeilen ändern (gilt ebenfalls als Standard der Hauptgruppe).

**Nach der Beladung:** Ist der letzte Schritt abgeschlossen, fragt die App zuerst „Jetzt entladen?“. Ja → Entladen,
danach eine gemeinsame Übersicht von Beladen und Entladen mit „Fütterung speichern“. Nein → Übersicht der Beladung
wie bisher, mit „Fütterung speichern“ und „Doch entladen“.

**Entladen:** Nach der Beladung folgt das Entladen, aufgebaut wie das Laden: Chips je Gruppe in der
Entladereihenfolge und Σ, „Gruppe 1/3 · Danach: …“, „Entladen bis“, Zeitstrahl, letzte Eingabe groß, Ziffernblock,
Vorschlag als Überlagerung (fast am Ziel, erreicht, mehr als 5 % drüber) und „Gruppe abschließen“; danach kommt die
nächste offene Gruppe. Jede Gruppe kann man antippen und wieder öffnen. Einfache Waage: entladen = vorheriger Stand
− neuer Stand (Start ist der Stand nach dem Laden); Additionswaage: Anzeige seit dem Nullstellen je Gruppe. Das Soll
je Gruppe ist ihr Anteil am Plan, umgerechnet auf die tatsächlich geladene Menge. Nach jeder abgeschlossenen Gruppe
(in der Reihenfolge des Abschließens) wird das, was im Wagen bleibt (ohne Reserve), neu auf die noch offenen Gruppen
verteilt, im Verhältnis ihres Plans (Stand 01.12.2026): Bekam eine Gruppe mehr oder weniger als ihr Soll, tragen alle
folgenden das anteilig mit, nicht nur die letzte. Eine abgeschlossene Gruppe behält das Soll, das bei ihrem Abschluss galt,
eine begonnene, noch nicht abgeschlossene ändert nichts; Wiederöffnen stellt das Soll zurück. Ist das Soll angepasst, steht
bei der Gruppe „Soll angepasst (Plan …)“. Gespeichert werden weiter nur die Eingaben. Ohne mitgefütterte Gruppen ist
Entladen freiwillig. Was nicht entladen wird, bleibt virtuell im Wagen und wird mit der Fütterung gespeichert.
Auswertungen verteilen eine Fütterung auf die Gruppen nach den entladenen Mengen, ohne erfasstes Entladen nach dem
Soll der Gruppen. Eine Korrektur behält Gruppen und Entladungen; der Rest im Wagen folgt aus der korrigierten Menge.

**Zeitstrahl:** Wie unter einem Video: links der Rest (antippen wechselt zu Ist und zurück, gemerkt), in der Mitte
der Balken, rechts das Soll. Über dem Soll steht links „Über Soll +x kg“, ab mehr als 5 % als Warnung.

**Rest im Wagen:** Was nach dem Entladen im Wagen bleibt, wird aus den Fütterungen und den späteren Aktionen
berechnet, nie als Zahl gespeichert. Der Rest ist bei seiner Fütterung schon vom Lager abgebucht und hat deren
Zusammensetzung (Anteile in FM, TS-Gehalte). Die Startseite zeigt ihn mit „Bei Gruppe entladen“ (Ereignis
`wagon.unloaded`, beliebige Gruppe) und „Verwerfen“ (`wagon.discarded`, zählt als Verlust). Beim Ende der Beladung
mit der letzten Gruppe gibt es „Komplett leer“. Startet eine neue Beladung mit Rest im Wagen, fragt die App:
in die neue Mischung übernehmen, erst entladen oder verwerfen. Übernommen steht der Rest in der neuen Fütterung
(`carriedOver`), zählt mit seiner Zusammensetzung zu ihr und wird bei der vorigen Fütterung abgezogen; bei der
einfachen Waage beginnt die Beladung bei seinem Gewicht; die Ladeziele bleiben gleich. Später entladene Reste zählen
in der Auswertung für die Gruppe, die sie bekommen hat.

**Restbeladung und Zwischenlager:** Ein Rest kann aus dem Wagen ins Zwischenlager (Lager der Art „Zwischenlager“,
Ereignis `wagon.stored`); dort bleibt er ein eigener Posten mit Herkunft, Datum, Menge und Zusammensetzung und kann
bei einer Gruppe gefüttert oder verworfen werden. In Rationen steht ein Rest als Futtermittel „Rest <Gruppe>“
(`@rest:<groupId>`, je Herkunftsgruppe) mit Menge in kg FM oder TM, z. B. Trockensteher = 200 kg Rest Laktierende +
40 kg Stroh. TS-Gehalt und Zusammensetzung kommen vom ältesten verfügbaren Rest (Wagen vor Zwischenlager), sonst
von der letzten Fütterung der Herkunftsgruppe. Beim Laden wird zuerst der Rest im Wagen genommen, dann der älteste
im Zwischenlager; die Herkunft ist im Ladeschritt wählbar. Steht beim Start ein passender Rest im Wagen, bietet die
Frage „Als Restbeladung verwenden“: der Rest wird im Schritt als schon geladen eingetragen. Restbeladung wird nicht
vom Lager abgebucht und zählt nicht in die Reichweite (der Rest ist bei seiner Fütterung abgebucht); in der
Auswertung zählt sie mit ihrer Zusammensetzung für die Gruppe, die sie bekommt, und nicht mehr bei der
Herkunftsfütterung. Inventur für Zwischenlager-Posten folgt bei Bedarf.

**Rest mitladen (Reserve):** Enthält die heute gültige Ration einer anderen Gruppe die Restbeladung dieser Mischung
(z. B. Trockensteher mit „Rest Laktierende“), steht diese Gruppe auf dem Startbildschirm unter „Rest mitladen für“
mit der geplanten Menge (aus ihrer Ration und Tierzahl, in TM festgehalten). Eingeschaltet erhöht sie das Ladesoll,
wird beim Entladen nicht entladen („Bis auf die Reserve leer“) und bleibt als Rest im Wagen; ohne Entladen bleibt
sie anteilig zur geladenen Menge im Wagen. Sie zählt nicht als Anteil einer Gruppe.

**Ballen frei als Ration** (Stand 29.11.2026): Ob eine Gruppe Mischration oder Ballen bekommt, legt ihre Ration fest,
nicht die Gruppe. Eine Ration ist entweder eine Mischration oder „Ballen frei“ (`mode: 'bales'`) mit Name, Gruppe,
„Gültig ab“ und den erlaubten Ballen: einzelne Futtermittel oder ganze Kategorien (mit Unterkategorien); ohne Angabe
alle Ballen. Je Gruppe gilt an einem Tag genau eine Ration, ein Wechsel geht wie jeder Rationswechsel über
„Gültig ab“. Beim Vorlegen werden die Ballen angeboten, die die Ballen-Ration mindestens einer gewählten Gruppe
zulässt; „weitere Ballen zeigen“ öffnet die übrigen. Lässt die Ration einer gewählten Gruppe eine Charge nicht zu
(nicht erlaubt oder ausgeschlossen), steht an der Charge „Nicht in der Ration von: …“. Gruppen mit dem älteren Stand „Ballen nach Bedarf“
(`feedingMode`) bekommen eine abgeleitete Ballen-Ration ab dem früheren von Umstellung und erster Vorlage, mit den
bisher vorgelegten Futtermitteln; mit dem ersten Speichern wird daraus eine eigene Ration.
**Chargen ausschließen** (je Ration, Mischration und Ballen frei): ausgeschlossene Chargen werden bei dieser Ration
nicht angeboten (Charge beim Beladen, Ballen beim Vorlegen) und nicht nach FIFO abgebucht; die Fütterung speichert
die ausgeschlossenen Chargen (`excludedBatchIds`), damit spätere Änderungen der Ration die Lagerrechnung nicht ändern.

**Ballen nach Bedarf:** Gruppen mit einer Ballen-Ration haben keine Beladung (z. B. Bulle, Trockensteher, tragende
Rinder, Rinder alt). Die Startseite zeigt sie mit einer Zeile je Gruppen-Kombination (Stand 25.12.2026, `onDemandClusters`):
Gruppen, die zuletzt zusammen Futter bekamen, stehen zusammen, dazu „seit … h“ und die Haltedauer. Zuerst steht, was
wahrscheinlich zuerst leer ist (ohne Schätzung: was am längsten her ist). Ist das Futter laut Schätzung aufgebraucht, steht „fällig“ daran
(Stand 29.12.2026). Ein Tipp öffnet „Futter vorlegen“ mit diesen Gruppen;
über ＋ oder eine Charge sind die Gruppen der ersten Zeile vorgewählt, ändern geht immer. Eine Vorlage hat Zeitpunkt,
eine oder mehrere Gruppen (nach Tierzahl aufgeteilt, Tierzahl je Gruppe anpassbar), je Charge Ballen in halben
Schritten (der erste Tipp auf „+“ gibt einen ganzen, „−“ geht auf einen halben, Stand 25.12.2026), ein Ballengewicht (gilt für die Charge, `batch.baleWeightSet`) und einen Verwurf in kg je Charge (als
Verwurf gebucht, von der verfütterten Menge abgezogen). Stunden werden nicht eingegeben: Die Dauer einer Vorlage ist
die Zeit bis zur nächsten Fütterung derselben Gruppe. Solange keine nächste da ist, ist die Vorlage offen; sie zählt
in der Menge, aber nicht in kg TM je Tier und Tag. Ballengewicht je Charge: gewogen (aus gezählten Beladungen) vor
von Hand gesetzt vor eingelagert ÷ Stückzahl; der TS-Gehalt kommt von der Charge bzw. dem Futtermittel.

**Weiteres Futter beim Vorlegen** (Stand 04.12.2026): Das Formular heißt „Futter vorlegen“. Neben Ballen lässt sich
Futter in geschätzten kg FM vorlegen (z. B. Reste vom Fahrsilo für die Nacht): jede offene Charge ohne Stückzahl aus
beliebigem Lager, ein Mischlager (Entnahme „zusammen“) als Ganzes, bei „nacheinander“ nur die vorderste Charge. Die
Vorlage ist wie bei Ballen nach Bedarf (ohne Stunden, reicht bis zur nächsten Fütterung derselben Gruppen) und zählt in
Lager und Reichweite des Futtermittels. Verwurf wird bei diesen Positionen weiter über die Charge erfasst.
Gruppen, Zeitpunkt sowie Gewicht und Verwurf je Charge sind vorbelegt und stehen als eine Zeile mit „Ändern“ (Stand 22.12.2026).

**Haltedauer von Ballen-Vorlagen** (Stand 01.12.2026): Die Schätzung zeigt, wann Ballen wahrscheinlich leer sind,
an drei Stellen: in der Fütterung einer offenen Vorlage („Wahrscheinlich leer in x Stunden um y Uhr (Datum)“, nach Ablauf
„seit y Uhr leer“, `baleHoldEstimate`), auf der Startseite bei „Futter vorlegen“ neben „seit x h“ und live im Formular
„Futter vorlegen“ unter „Vorgelegt“ („Reicht wahrscheinlich x Stunden, bis y Uhr“, `baleHoldPlan`). Grundlage ist der Verbrauch
der letzten bis zu 3 abgeschlossenen Vorlagen genau derselben Gruppen (`ESTIMATE_BASIS_COUNT`): aufgenommene TM (vorgelegt
plus im Trog gelassene Reste minus später gefundene Reste, wie bei der TM-Aufnahme), gemittelt über Tier-Stunden (Summe TM ÷
Summe Tier × Stunden). Die zu schätzende Vorlage (vorgelegte TM plus Reste, die im Trog bleiben) wird mit dieser Rate und ihrer
Tierzahl hochgerechnet; Ballen verschiedener TS-Gehalte gehen so über die TM. Vorlagen unter 1 Stunde Dauer sind keine Grundlage.
Im Formular zählt zusätzlich die zuletzt noch offene Vorlage mit, als wäre sie zum geplanten Zeitpunkt abgeschlossen, mit den
dort angegebenen Resten; solange die Reste nicht angegeben sind, zählt sie nicht (Hinweis im Formular). Ohne frühere
abgeschlossene Vorlage derselben Gruppen gibt es keine Schätzung. Es wird nichts gespeichert.
**Haltedauer je Gruppe** (Stand 12.12.2026): Jede Gruppe hat ihren eigenen Trog, geschätzt wird je Gruppe. Grundlage ist
der Verbrauch der Gruppe in ihren letzten bis zu 3 abgeschlossenen Vorlagen nach Bedarf, egal mit welchen anderen Gruppen
(ihr Anteil, über Fressstunden). Ihr Anteil an der laufenden Vorlage wird damit hochgerechnet (beim Planen nach Tierzahl
verteilt, Reste und „leer seit“ je Gruppe). Geschätzt werden die Gruppen, für die die Vorlage noch läuft, auch wenn andere
Gruppen der Vorlage schon neu haben; Gruppen ohne Grundlage fehlen. Angezeigt wird der Zeitpunkt des zuerst leeren Trogs,
bei mehr als 1 Stunde Unterschied zusätzlich je Trog; auf der Startseite für die Gruppen mit derselben letzten Vorlage.
**Virtueller Trog** (Stand 12.12.2026): Die Startseite zeigt in „Futter im Trog“ je aktiver Gruppe mit einer Fütterung,
wie viel Futter wahrscheinlich noch vorliegt (Mischration und Futter vorlegen gleich, `troughLevels`): Anteil der Gruppe
an ihrer letzten Fütterung plus im Trog gelassene und bekommene Reste, minus Rate × Tiere × Stunden seit der Fütterung,
nicht unter 0; Rate aus den letzten bis zu 3 früheren Fütterungen der Gruppe (gefressen je Tier und Fressstunde). Angezeigt
„ca. X kg FM · leer ca. …“ (FM über den TS der Fütterung) bzw. „seit ca. … leer“; ohne frühere Fütterung „Verbrauch noch
unbekannt“. Oben steht der Trog, der zuerst leer ist, ohne Schätzung am Ende (Stand 25.12.2026). Wird nicht gespeichert.

**Ballen:** Gezählt wird je Charge in Lagern der Art „Ballenlager“, wenn die Charge eine Stückzahl hat.
- Direkt verbuchen (ohne gewogene Mischration, z. B. Jungvieh mit Ballen vor dem Gitter): Gruppen, Tierzahl,
  Datum und Uhrzeit (keine Stunden, nach Bedarf; ältere Einträge mit Stunden gelten weiter), je Charge verfütterte und verworfene Ballen. Gespeichert als normale Fütterung ohne Soll
  (`baleFeeding`, Menge = Anzahl × Ballengewicht, von der Charge abgebucht), Verwurf mit Anzahl.
- Nach einer gewogenen Beladung mit Ballen fragt die App je Charge, wie viele ganze Ballen verfüttert und verworfen
  wurden, mit Hinweis auf Verwurf aus dieser Fütterung (`bales.counted` mit der gewogenen Menge).
- Ballengewicht je Charge: aus gezählten gewogenen Beladungen, sonst eingelagerte Menge / Anzahl. Übrige Ballen =
  eingelagert − verfüttert − verworfen; nicht gezählte Beladungen zeigt die Charge zusätzlich als Schätzung nach
  Bestand.
- **Geschätztes Gewicht nachträglich gesetzt** (Stand 30.12.2026): War das Gewicht beim Einlagern nicht gewogen, gilt ein
  später gesetztes Ballengewicht rückwirkend für die eingelagerte Menge. Schon vorgelegte Ballen behalten ihr gebuchtes
  Gewicht, alle übrigen zählen mit dem neuen. Gewogene Einlagerungen und Inventuren bleiben unverändert.
- Futtermittel mit „Verbrauch ohne Futteraufnahme“ werden nach einer Beladung nicht gezählt.

**Verbrauch ohne Futteraufnahme** (Stand 10.12.2026): für Heu, Einstreustroh, Lockfutter, die ad libitum oder von
Hand ergänzt werden. Zur Futteraufnahme zählt nur, was gewogen bzw. genau bekannt ist.
- Einstellung am Futtermittel (nur mit Lagerführung): Eingabe als **Ballen** (neu geöffnet, Stand) oder **Menge**
  (Stand in kg, leer), dazu optional eine Startschätzung in kg FM je Tag.
- Der Lagerbestand folgt den eingegebenen Ständen. **Fütterungen buchen solche Futtermittel weiter ab** (Korrektur
  15.12.2026), aber vom offenen Ballen bzw. vom Stand, nicht zusätzlich vom Hauptlager; vor dem ersten Stand gilt das
  normale Abbuchen (FIFO bzw. gewählte Charge). Gewogene Mengen zählen zur Futteraufnahme und zu den Kosten der
  Gruppe; den übrigen Verbrauch rechnet die App aus den Ständen.
- Freie Fütterung („Futter vorlegen“, kg und ganze Ballen) und Zufütterung bleiben möglich. Ganze Ballen nach Anzahl
  buchen wie bisher geschlossene Ballen vom Hauptlager. Nach einer gewogenen Beladung keine Ballenzahl-Frage.
- **Stand** (Ereignis `feed.levelRecorded`, Stand 15.12.2026): bekannter Bestand zu einem Zeitpunkt, mit Datum und Uhrzeit.
  Bei **Menge** der Bestand in kg („Leer“ = 0; „Befüllt“ ist die normale Einlagerung). Bei **Ballen** „Neu geöffnet“
  (der vorige offene Ballen gilt als leer, der neue als voll, Charge und Ballengewicht werden gewählt) und „Stand“
  ¾ / ½ / ¼ / leer als Anteil des offenen Ballens. Stand in kg = geschlossene Ballen × Ballengewicht + Anteil × Gewicht
  des offenen. Geschlossene Ballen = eingelagert − geöffnet − ganz vorgelegt − verworfen (je Charge). Eine Inventur
  eines solchen Futtermittels zählt nach dem ersten Stand ebenfalls als Stand (ohne Inventurdifferenz-Hinweis).
- **Abschnitt** zwischen zwei Ständen: Gesamtverbrauch = Stand vorher + Zugänge − ganz vorgelegte Ballen − Verwurf − Stand
  nachher. Davon der **Fütterungsanteil** (Mischwagen, Futter vorlegen in kg, Zufütterung; gebucht zum Zeitpunkt der
  Fütterung, mit Gruppe) und der **Rest ohne Futteraufnahme**, gleichmäßig über den Abschnitt verteilt und keiner Gruppe
  zugeordnet. Ist der Rest negativ („Stand höher als erwartet“), gilt Rest 0 und am Stand der Stand als Bestand.
- Vor dem ersten Stand gilt das normale Abbuchen. Ab dem ersten Stand buchen kg-Fütterungen vom offenen Ballen (sonst
  FIFO). Nach dem letzten Stand wird der **Rest je Tag** weitergebucht, höchstens bis der Bestand leer ist: Rest der
  abgeschlossenen Abschnitte der letzten 14 Tage (mindestens der letzte) ÷ deren Tage, ohne Abschnitt die Startschätzung,
  sonst keiner. Bei Ballen ist der erste Abschnitt fertig, sobald ein zweiter Ballen geöffnet oder ein Stand eingetragen wird.
- **Reichweite** = Bestand jetzt ÷ (Rest je Tag + Fütterungen je Tag derselben Tage). Die Karte „Ohne Futteraufnahme“ im
  Lager zeigt Bestand (bei Ballen „x Ballen + offener ½“), Verbrauch je Tag („aus Ständen 01.12.–09.12.“ bzw. „geschätzt“)
  und Reichweite. Diese Futtermittel stehen im Lager nur dort und nicht noch einmal unter „Reichweite je Futtermittel“
  (Stand 23.12.2026); die Rechnung öffnet „Reichweite berechnen“ im Formular des Standes. Ist die Karte ausgeblendet, stehen
  sie wieder bei den Reichweiten. Lockfutter zeigt beim nächsten „Leer“ „Zuletzt tatsächlich x kg/Tag“ mit „Als Startschätzung übernehmen“.

**Futterreste** (Stand 29.11.2026): Beim Start einer Beladung fragt die App nach den Resten seit der letzten
Mischfütterung dieser Gruppe: „Keine Reste“ oder Menge in kg FM (Schnellwahl 50–300 kg), geschätzt oder gewogen,
und was damit passiert. Schnellwahl auch in % der zuletzt gefütterten FM dieser Gruppe (1, 2, 3, 5 %, mit kg);
unter 1 % zählen Reste als keine Reste, weil nur noch Steine und Erde übrig sind (Stand 30.11.2026):
- **Im Trog lassen:** Das Soll der Hauptgruppe wird um die TM der Reste gekürzt, alle Futtermittel anteilig.
  Zweimal hintereinander im Trog gelassen gibt bei der Abfrage eine Warnung (Futterhygiene).
- **Entnehmen, verwerfen:** zählt als Verlust („Futterreste verworfen“).
- **Entnehmen ins Zwischenlager:** Posten „Futterreste <Gruppe>“, wie ein Rest aus dem Wagen: in einer Ration als
  Position einsetzen, bei einer Gruppe füttern oder später verwerfen. Ein Rest aus dem Wagen (Teilmischung) trägt
  dagegen den Namen seiner Ration.
- **An andere Gruppe verfüttern** (Stand 30.11.2026, z. B. Reste der Laktierenden und Kälber an den Bullen, Reste
  der Rinder jung an die Rinder alt): zählt bei der Herkunftsgruppe als nicht gefressen und bei der Ziel-Gruppe als
  gefressen, zugerechnet ihrer zu dem Zeitpunkt laufenden Fütterung; kein Verlust und keine Lagerbuchung.
**Leer seit** (Stand 12.12.2026): Bei „Keine Reste“ lässt sich optional angeben, seit wann der Trog ungefähr leer war
(Schnellwahl 2, 4, 6, 8 h vor der Fütterung oder Uhrzeit, `emptyAt`), vor der Beladung und beim Futter vorlegen. Liegt
zwischen der vorigen und der neuen Fütterung. Stunden ohne Futter zählen nicht als Fresszeit (`eatingHours`): kg TM je Tier
und Tag in der Auswertung rechnet mit den Fressstunden; in der Restfutter-Regelung wird der Anteil gefressen auf die
geplanten Stunden hochgerechnet (gefressen ÷ Basis-Soll × geplante Stunden ÷ Fressstunden, z. B. 24 h-Ration nach
20 h leer → 1,2; die Zuschlag-Änderung bleibt auf den Schritt begrenzt). **Gemeinsame Grundlage** (Stand 12.12.2026): Auswertung,
Futterkosten, freie Analyse und Verlauf rechnen mit derselben Sicht auf eine Fütterung (`withEffectiveGroups`): Stunden je
Gruppe = Fressstunden (geplante Dauer bleibt als `plannedHours`), Anteile je Gruppe = Entladen bzw. aufgeteiltes Gefressenes
gemeinsamer Vorlagen. Je Tier und Tag (Menge und Kosten) bezieht sich überall auf die Fressstunden; der Verlauf zeigt
„20 h gefressen (von 24 h)“. Die Restfutter-Regelung nutzt die geplanten Stunden.
Vorgeschlagen werden Entscheidung und Ziel-Gruppe vom letzten Mal (aus den Fütterungen der Gruppe, nichts extra
gespeichert).

**Restfutter-Regelung** (Stand 02.12.2026): Der Restfutter-Zuschlag der Ration ist das Ziel (z. B. 2 %).
Ist in der Ration „Zuschlag nach Resten anpassen“ eingeschaltet (Vorgabe aus), passt die App den Zuschlag beim
Start einer Beladung an die tatsächlichen Reste an; die Ration selbst ändert sich nicht.
- Grundlage sind die letzten N Mischfütterungen der Gruppe mit erfasster Reste-Angabe (geschätzt oder gewogen,
  „Keine Reste“ zählt als 0). Je Fütterung: Anteil gefressen = gefressen (wie in der Auswertung) ÷ Basis-Soll
  (Soll ohne Zuschlag). Die Anteile werden gewichtet gemittelt (Stand 23.12.2026): Die letzte Fütterung zählt am
  meisten, jede ältere halb so viel wie die danach (bei 3 Fütterungen 4 : 2 : 1).
- Neuer Zuschlag = Mittel × (1 + Ziel) − 1, höchstens um den eingestellten Schritt anders als der Zuschlag der
  letzten Fütterung, auf ganze Prozentpunkte gerundet (Stand 02.12.2026; geladen und angezeigt wird derselbe Wert). Beispiel: Ziel 2 %, tatsächlich 4 % Rest → Zuschlag 0 %. Bei Rest 0 steigt er dadurch
  automatisch, höchstens um den Schritt.
- Ohne Fütterung mit Reste-Angabe gilt das Ziel. Mitgefütterte Gruppen rechnen je eigenem Trog.
- Mitgefütterte Gruppen haben in der Ration ein eigenes Ziel (Vorgabe 0 %) und je Gruppe „nach Resten anpassen“
  (Vorgabe aus). Ohne Anpassung wird ihr Zuschlag mitgeschleift: Beim Start steht der zuletzt gefütterte (heute um
  5 % erhöht → nächstes Mal wieder so), ohne vorige Fütterung das Ziel.
- „Keine Reste“ wird mit der neuen Fütterung gespeichert, damit es als Angabe zählt; ältere Fütterungen ohne diese
  Angabe zählen nicht. Die beim Start gerade erfassten Reste zählen schon mit. Basis-Soll: Soll ohne Zuschlag, ohne
  Kürzung durch im Trog gelassene Reste und ohne Ausgleich einer Fehlbeladung.
- Den Zuschlag beim Start von Hand ändern verschiebt das Ziel für diese Fütterung um den Wert; die Anpassung bleibt
  an und kommt dazu (z. B. angepasst 0 %, von Hand +5 → 5 %, Ziel 7 %). Jedes − oder + verschiebt um genau einen
  Punkt. Untergrenze wie bei der Eingabe −50 %. Auf dem Startbildschirm steht bei der Hauptgruppe mit Anpassung das
  Ziel zwischen − und + („Restfutter-Ziel“), der angepasste Zuschlag klein darunter (Stand 23.12.2026).
- Verschiebt die Änderung von Hand das Ziel um mehr als den größten Schritt, weist die App (Startbildschirm und
  Zuschlag-Seite) darauf hin: für einmalig mehr oder weniger lieber die Fütterungszeit anpassen (z. B. 26 h statt
  24 h), für dauerhaft die Ration.
- Nach den Futterresten zeigt die App die Zuschläge aller Gruppen gesammelt; dort lassen sie sich noch ändern. Der
  verwendete Zuschlag wird mit der Fütterung gespeichert.
- Weicht der angepasste Zuschlag bei M Fütterungen in Folge um mehr als X Prozentpunkte vom Ziel ab, schlägt die
  App vor, die Ration um diesen Wert anzupassen (alle in dieselbe Richtung; vorgeschlagen wird der zuletzt
  verwendete Zuschlag, auf dem Startbildschirm mit „Ration anpassen“).

**Reste beim Ballenvorlegen** (Stand 30.11.2026): Gab es für eine der gewählten Gruppen schon eine Vorlage, fragt
das Formular nach Resten am Futterplatz: „Keine Reste“ oder Menge mit „Am Futterplatz lassen“, „Entnehmen,
verwerfen“ oder „An andere Gruppe verfüttern“; ohne Angabe lässt es sich nicht speichern. Die Reste gelten für die
Gruppen, die sowohl in der vorigen als auch in der neuen Vorlage sind, aufgeteilt nach ihrem Anteil an der vorigen
(Stand 04.12.2026); zweimal liegen gelassen gibt keine Warnung, das ist bei
Ballen üblich. **Trog je Gruppe** (Stand 12.12.2026): Jede Gruppe hat ihren eigenen Trog, auch bei
gemeinsamer Vorlage; wie ein Ballen verteilt wurde, ist nur ungefähr bekannt und wird nicht eingegeben. Die Reste werden
deshalb je Gruppe abgefragt (die Gruppen der vorigen Vorlage, die auch in der neuen sind; „Bei allen keine Reste“ als
Schnellwahl) und gelten nur für diese Gruppe (`troughs` mit `groupId`). Ältere Vorlagen mit einer Angabe für alle
rechnen wie oben. Sobald alle Gruppen einer gemeinsamen Vorlage abgeschlossen sind und je Gruppe Reste angegeben
haben, wird das Gefressene der Vorlage (vorgelegt + gelassen + bekommen − Reste aller Gruppen) aufgeteilt nach Rate
der Gruppe × Tierzahl × Fressstunden; Rate = gefressene TM je Tier und Stunde aus den letzten bis zu 3 abgeschlossenen
Fütterungen dieser Gruppe (mindestens 1 Stunde), fehlt sie bei einer Gruppe, gilt Tierzahl × Fressstunden für alle.
Vorgelegt je Gruppe = ihr Gefressenes + ihre Reste; Auswertung und Aufnahme nutzen diesen Anteil. Bis dahin vorläufig
nach Tierzahl. Das Formular zeigt nur Gruppen mit gültiger Ballen-Ration, die übrigen eingeklappt mit „Ballen-Ration
anlegen“.

Die Angabe gehört zur neuen Fütterung (`trough`) und wird erst mit ihr gespeichert; wird die Beladung abgebrochen,
fragt die App beim nächsten Start erneut. TS-Gehalt und Zusammensetzung der Reste sind die der letzten Mischung.
Die Auswertung zeigt neben „vorgelegt“ auch „gefressen“: Reste werden von der vorigen Fütterung abgezogen, im Trog
gelassene der nächsten zugerechnet. Mitgefütterte Gruppen (Stand 30.11.2026) haben einen eigenen Trog: Nach der
Hauptgruppe fragt die App jede mitgefütterte Gruppe ab, deren letzte Mischfütterung bekannt ist (als Haupt- oder
mitgefütterte Gruppe), gespeichert unter `coTroughs` mit Gruppe. Im Trog gelassene Reste kürzen das Soll dieser
Gruppe; Aufnahme, Verlust und Weitergabe rechnen je Gruppe.
**Geplant – Alter der Tiere:** Gruppen mit unterschiedlich alten Tieren (z. B. Jungrinder) haben je Tier einen
anderen Bedarf; später ein Modell für den Bedarf je Einzeltier statt gleicher Verteilung nach Tierzahl.
Später: Austauschfaktor gegen ein Ausweichfuttermittel.

**Freie Beladung:** ergibt sich aus einer Kategorie-Position mit der Reihenfolge „frei“, z. B. Rinder:
Grassilage ca. 1000 kg FM aus Hauptsilo und Ballensilage im Wechsel, danach fest 25 kg Stroh.

**Verwurf während der Fütterung:** jederzeit buchbar mit Charge, geschätzter Menge in kg (Schnellwahl 10, 25,
50, 100 kg) und Grund. Die Fütterung bleibt offen. Verwurf mindert das Lager, zählt aber nicht als gefüttert.

**Nachträglich buchen:** Fütterungen für vergangene Tage nachtragen; abgeschlossene Fütterungen über
Korrektur-Ereignisse ändern, das Original bleibt sichtbar. Fütterungen in der Zukunft sind nicht möglich.
Festgelegt (Stand 28.11.2026): Nachtragen und Korrigieren erfassen die Ist-Menge je Ladeschritt (wie die
Additionswaage); die Fütterung ist als „nachgetragen“ markiert. Beim Nachtragen gilt die Ration, die an diesem Tag
für die Gruppe gültig war. Eine Korrektur braucht einen Grund, rechnet mit dem TS-Gehalt und der Ration der ursprünglichen
Fütterung (auch wenn die Ration seitdem geändert wurde, Stand 29.12.2026) und kann Datum, Uhrzeit, Tierzahl, Restfutter, Stunden und Mengen ändern. Es gilt die zuletzt erfasste
Korrektur; Lager und Auswertungen rechnen mit ihr, das Original lässt sich in der Fütterung anzeigen.

## Beladereihenfolge und Erfassung je Schaufel

Jede Ration hat eine feste Beladereihenfolge. „Frei“ muss ausdrücklich eingestellt werden und gilt nur innerhalb
einer Kategorie-Position. Zielgewichte vor der Beladung und in der Ration stehen in dieser Reihenfolge.
Umsortiert wird durch Ziehen am Griff oder mit den Pfeilen.

| Schritt | Inhalt | Beispiel |
| --- | --- | --- |
| Ladeschritt | Futtermittel oder Kategorie; Menge fest, als Bereich oder als Rest bis zum Gesamtziel | Grassilage 500–700 kg FM |
| Anweisung | Text, muss vor dem Weiterladen bestätigt werden | Mischschnecke an, Zapfwelle 520 U/min |
| Zeitschritt | Dauer mit Timer (Countdown bis zum Ziel, dann Alarm mit Vibration und Ton, zählt danach weiter), optional Mindest- und Höchstzeit | Nachmischen 10 min |

Ein Futtermittel kann auf mehrere Ladeschritte verteilt werden; der letzte Teil rechnet mit dem Ist der
vorherigen. Die Zeitmessung lässt sich je Beladereihenfolge einschalten.

Beispielablauf Laktierende: Grassilage 500–700 kg (geladen 640 kg), Frischhaltekonzentrat, Grassilage Rest
(2499,5 − 640 = 1859,5 kg), Pressschnitzel, Ausgleichsfutter, Anweisung Mischschnecke, Nachmischen 10 min.

**Erfassung je Schaufel:** Nach jeder Schaufel wird der aktuelle Waagenstand eingetippt. Das aktuelle
Futtermittel ist in einer Leiste vorausgewählt. Die Differenz zur letzten Eingabe gehört zu diesem
Futtermittel. Jede Eingabe hat einen Zeitstempel und lässt sich korrigieren oder rückgängig machen.

**Vorschläge nach jeder Eingabe** (Toleranz 2 % unter und 5 % über Soll, getrennt einstellbar; bei einem Bereich gilt der Bereich als Soll):

| Stand des Schritts | Vorschlag |
| --- | --- |
| mehr als 2 % unter Soll | weiterladen |
| bis 2 % unter Soll | Schritt abschließen oder nachladen |
| bis 5 % über Soll | sofort weiter zum nächsten Schritt oder Eingabe korrigieren |
| mehr als 5 % über Soll | Schaufel dem nächsten Schritt zuordnen, Eingabe korrigieren oder Überladung übernehmen |

Bei Kategorie-Positionen meldet die App zusätzlich erreichte Höchst- oder fehlende Mindestmengen.
In der Einfachansicht steht das kurz am Auswahlknopf des Futtermittels; über dem Soll zeigt die große Zeile „Zu viel“ in
kg FM des gewählten Futtermittels (Stand 23.12.2026).

**Festgelegte Details der Erfassung** (Stand 28.11.2026):

- Innerhalb eines Bereichs (z. B. 500–700 kg) lautet der Vorschlag „abschließen oder nachladen“ mit der
  Überschrift „Im Zielbereich“ (Stand 23.12.2026), ab der Obergrenze „weiter“.
- „Schaufel dem nächsten Schritt zuordnen“ wird nur angeboten, wenn der Schritt vor der letzten Schaufel schon im
  Zielbereich war. Ist eine einzelne Schaufel zu groß, bleiben Korrigieren oder Übernehmen.
- Kategorie-Positionen werden in TM bewertet, feste Futtermittel in FM. Das gilt auch für die Abweichung je
  Position in Zusammenfassung, Historie und Nachtragen; das FM-Ziel einer Kategorie beruht nur auf dem mittleren
  TS-Gehalt der aktiven Futtermittel und ist deshalb nur ein Richtwert.
- Unterkategorien (z. B. Grassilage, Grünfutter › Ballensilage) dürfen keine Schleife bilden. Wählt man in der
  Ration eine Kategorie, werden ihre Futtermittel samt Unterkategorien als aktiv vorgeschlagen. Mindest- und
  Höchstmengen haben denselben Bezug wie das Ziel.
- Ein Rest-Schritt rechnet mit dem Ist der vorherigen Schritte; ist dort noch nichts geladen, mit deren Plan
  (feste Menge oder Mitte des Bereichs).
- Feinwaage-Mengen (unter der Feinwaage-Grenze, Vorgabe 10 kg) werden direkt eingegeben. Die Mischwagenwaage wiegt sie mit, zeigt sie aber nur
  in ihren Schritten an (z. B. 5 kg). Bei der einfachen Waage wird der nächste Waagenstand deshalb um die genau
  eingegebene Menge bereinigt; die Rundung der Waage (bei 5-kg-Schritten höchstens ±2,5 kg) steckt ohnehin in
  jeder Schaufel.
- Ein sinkender Waagenstand bei der einfachen Waage (beim Entladen: ein steigender) wird vor dem Eintragen
  abgefangen: Rückfrage „Eingabe korrigieren“ oder „Trotzdem eintragen“; nur bewusst eingetragene Werte bleiben als
  Warnung stehen (Stand 10.12.2026).
- Eine Abweichung bis zum halben Anzeigeschritt der Waage (bei 5-kg-Schritten 2,5 kg) gilt als erreicht, unter wie über
  Soll (darüber seit 26.12.2026), beim Laden wie beim Entladen; die Waage kann sie nicht anzeigen. Dann auch kein Ausgleich. Ausgenommen sind Feinwaage-Mengen und
  Kategorie-Positionen in TM (Stand 29.11.2026).
- Beim Laden und Entladen beziehen sich Abweichung und Vorschlag auf das angezeigte, auf den Waagenschritt gerundete Ziel: Werden bei
  einem Soll von 72 kg 70 kg angezeigt und 70 kg geladen bzw. entladen, ist die Abweichung 0 %, bei 75 kg +7,1 %. Bis zum halben
  Waagenschritt daneben ist sie 0 %. Intern bleibt das genaue Soll. Feinwaage-Mengen,
  Bereiche und Kategorie-Positionen in TM werden genau bewertet. Die Übersicht nach dem Laden zeigt die Prozente je Futtermittel ebenso,
  die Gesamtsumme genau. Gespeicherte Fütterung und Auswertungen rechnen immer genau, damit sich tägliches Runden in
  dieselbe Richtung dort zeigt (Stand 30.12.2026).

## TS-Messung, Lager und Auswertungen

Lagerbestände werden nie gespeichert, sondern aus Einlagerungen, Fütterungen, Verwurf und Inventur berechnet.

**Bestand in TM** (Stand 17.12.2026): Führend ist die TM je Charge. Jede Bewegung wird mit dem TS-Gehalt umgerechnet,
der zu ihrem Zeitpunkt galt: Einlagerung mit dem TS der Charge, sonst des Futtermittels zum Einlagerungszeitpunkt
(Bezugs-TS der Charge; liegt sie vor dem Anlegen des Futtermittels, gilt dessen erster TS-Gehalt, Stand 27.12.2026); Fütterung mit ihrem gespeicherten TS (rückwirkende Messung wie in den Auswertungen); Verwurf,
Umlagerung und Inventur mit dem TS zu ihrem Zeitpunkt (Inventur und Umlagerung auch direkt in TM, Ballen-Inventur mit
dem Bezugs-TS). Eine TS-Messung oder -Schätzung ändert nie die TM im Bestand, sie gilt nur für Entnahmen ab ihrem
„gültig ab“; den Bestand korrigieren Inventur bzw. Silomessung. FM des Bestands ist Anzeige: TM ÷ aktueller TS.
Ist kein TS-Gehalt bekannt (z. B. fehlen die Stammdaten auf dem Gerät), zählt für die Charge nur die FM; TM und TS sind unbekannt, die Reichweite rechnet in FM. Die TM der Fütterung bleibt erhalten (Stand 27.12.2026).

**TS-Messung:** per Heißluftfritteuse oder Mikrowelle aus Nass- und Trockengewicht, mit Erinnerung je Futtermittel.
Jede Fütterung speichert den damals gültigen TS-Wert; eine neue Messung kann nachvollziehbar rückwirkend gelten.
Festgelegt (Stand 28.11.2026): Verfahren Mikrowelle, Heißluftfritteuse (ca. 100 °C, 20–30 Minuten, ggf.
10 Minuten nachtrocknen), Trockenschrank (TS = (trocken − Schale) ÷
(nass − Schale)) oder Laborwert. Jede Messung hat „gilt ab“; die neueste wird zum TS-Gehalt des Futtermittels
(Stammdaten-Änderung). „Rückwirkend“ heißt: Auswertungen rechnen die TM von Fütterungen ab diesem Zeitpunkt mit
der Messung, die Fütterungen selbst bleiben unverändert. Erinnerung je Futtermittel mit eigenem Abstand in Tagen,
nur für Futtermittel aus aktiven Rationen; ohne eingestellten Abstand keine Erinnerung.

**TS der Mischung** (Stand 30.11.2026): Jede Fütterung mit Mischwagen zeigt den berechneten TS-Gehalt der Mischung
(TM ÷ FM der geladenen Mengen, mit Rest aus dem Wagen), in der Fütterung und im Verlauf. Eine Probe vom Futtertisch
lässt sich messen, in der TS-Messung unter „Mischung“ (Auswahl der Fütterungen der letzten 7 Tage) oder direkt an der
Fütterung (Ereignis `mix.dmMeasured` mit `feedingId`, Verfahren wie bei Futtermitteln ohne Schätzung). Die Messung
dient nur dem Vergleich: Die Fütterung bleibt mit den TS-Gehalten der Futtermittel gerechnet. Weicht sie um mehr als
die eingestellte Schwelle ab (Vorgabe 2 Prozentpunkte), erinnert die App, die Futtermittel dieser Fütterung mit einem
TS-Gehalt unter der eingestellten Grenze (Vorgabe 60 %; Kraftfutter, Heu, Stroh ändern sich kaum) zu messen. Je
Futtermittel zählt die neueste Mischungsmessung einer Fütterung mit ihm; die Erinnerung endet mit einer Messung des
Futtermittels (keine Schätzung) oder einer späteren Mischungsmessung im Rahmen. Schwelle und Grenze stehen unter
Einstellungen → Betrieb.

**TS schätzen und im Lager anzeigen** (Stand 29.11.2026): Ohne Messung lässt sich der TS-Gehalt schätzen
(Verfahren „Schätzung“): neuer Wert direkt in Prozent, Schnellknöpfe ±1 und ±2 Prozentpunkte, Grund ist Pflicht
(Regen, Sonne oder ein anderer Grund mit Text). Eine Schätzung wirkt wie eine Messung: Sie wird zum TS-Gehalt des
Futtermittels und kann rückwirkend gelten. Die Lagerübersicht zeigt je Lager und Futtermittel den TS-Gehalt mit
Herkunft und Alter („gemessen vor 3 Tagen“, „geschätzt (Regen) heute“); Antippen öffnet Messen oder Schätzen mit
diesem Lager. Das Formular nennt die wetteroffenen Lager, in denen das Futtermittel liegt.

**Ursprungswert und geschätzter TS** (Stand 21.12.2026): Ursprungswert ist der letzte TS-Gehalt, der keine Schätzung ist, und
zwar je Charge: der TS bei der Einlagerung (eigener Wert der Charge, sonst der des Futtermittels; war dieser gerade geschätzt, der
letzte nicht geschätzte davor), ersetzt durch die neueste Messung oder den neuesten Laborwert danach. Eine Messung mit Lager
gilt dafür nur für Chargen in diesem Lager; umgelagerte Chargen behalten ihren Ursprungswert. Ein TS gilt als geschätzt, solange
er nach einer Änderung vom Ursprungswert abweicht. Ein beim Laden geänderter TS gilt bis zur nächsten Änderung und wird als
Schätzung gespeichert (`source: 'loading'`, Grund der laufenden Schätzung, sonst „beim Laden geändert“); er ersetzt keine fällige
Messung. Zurück auf den Ursprungswert ist keine Schätzung.
Beim Laden steht der TS als kleiner Knopf in der Kopfzeile (Einfach- und Detailansicht), geschätzt mit „~“ und Warnfarbe.
Er öffnet ein Menü mit TS (±1 oder freie Eingabe), „Zurück auf …“ bei geschätztem TS und der Charge.
Die Startseite zeigt „TS geschätzt“ für Futtermittel der aktiven Rationen, bezogen auf die Charge, von der als Nächstes geladen
wird: Wert, seit wann, Grund und „Zurück auf …“; Antippen des Futtermittels öffnet Messen oder Schätzen.

**Vorbereitet: Wetterdaten für wetteroffene Silos.** Eine Messung oder Schätzung speichert optional das Lager
(`storageId`); eine Schätzung zusätzlich ihre Quelle (`source`: `manual` von Hand, später `weather`). Geplant ist,
aus lokalen Wetterdaten (eigene Wetterstation) für Futtermittel in wetteroffenen Lagern eine Schätzung
vorzuschlagen, die man bestätigt oder ändert; gespeichert wird sie wie eine Schätzung mit `source: 'weather'`.
Wie Regen und Sonne den TS-Gehalt verändern, ist noch festzulegen.

**Silos und Chargen:** Silo mit Name, Art, optional Kapazität, wetteroffen ja/nein. Charge mit Futtermittel,
Silo, Menge, Stückzahl bei Ballen, TS-Gehalt, Preis (€/t FM oder €/t TM) und Datum. Entnahme nach FIFO, manuelle Wahl möglich.

**Eingabehilfe beim Einlagern** (Stand 24.12.2026): Was und wohin, Menge, Preis und Notiz, Prüfen. Gleicher Entwurf und gleiche
Prüfungen wie in der Maske, „Weiter“ prüft nur den gezeigten Schritt. „Alles auf einer Seite“ wechselt in die Maske, das Gerät merkt
sich die Wahl; ohne eigene Wahl gilt die bei Rationen. Genauso die ersten Silomaße eines Silostocks: Querschnitt, Länge und Höhe,
Anschnitt und Dichte, Prüfen mit dem Volumen. Bestehende Maße öffnen immer in der Maske.

**Entnahme je Lager** (Stand 28.11.2026): Kommt beim Einlagern ein Futtermittel in ein Lager, in dem schon ein
anderes Futtermittel Bestand hat, fragt die App, wie entnommen wird (später unter Lagerorte änderbar):
- **Zusammen** (Mischlager): Futtermittel liegen übereinander und werden gemeinsam angeschnitten. Das Lager steht
  in Rationen als eigene Position zur Wahl; einzeln füttern geht weiterhin.
- **Nacheinander** (FIFO für das Lager): Entnehmbar ist nur die älteste Charge mit Bestand im Lager. Neuere
  Futtermittel werden erst gebucht, wenn das Ältere aufgebraucht ist (bis dahin aus anderen Lagern oder „ohne
  Charge“).
- **Einzeln** (Standard): Futtermittel werden unabhängig entnommen, jedes nach eigener FIFO-Reihenfolge.

**Reihenfolge der Chargen je Lager:** älteste zuerst (FIFO, Standard) oder neueste zuerst (LIFO), z. B. wenn frisch
auf einen Rest vom Vorjahr siliert wurde und der Rest liegen bleibt. „Nacheinander“ folgt dieser Reihenfolge. Über
mehrere Lager hinweg wird zuerst aus dem Lager gebucht, dessen nächste Charge am ältesten ist.

**Wetter-Hinweise** (Stand 29.11.2026): Abschaltbar, standardmäßig aus. Mit Standort (Breite/Länge, auch vom Gerät)
holt die App beim Startbildschirm höchstens stündlich Stundenwerte von Open-Meteo (Niederschlag, Verdunstung ET0,
Sonnenscheindauer) oder Bright Sky (DWD, ohne Verdunstung). Zeitraum: seit der letzten Fütterung mit dem
Mischwagen („Futter vorlegen“ zählt nicht), höchstens 14 Tage.
Für jedes Futtermittel in einem wetteroffenen Lager ohne TS-Angabe seit der letzten Fütterung erscheint ein
Hinweis (mit ET0 zählt seit 24.12.2026 der Saldo Regen − ET0): ab 2 mm Niederschlag „x mm Niederschlag seit der letzten Fütterung“, sonst ab 3 mm ET0 (ersatzweise
6 h Sonne) „Hohe Verdunstung“, jeweils mit Sprung zur TS-Messung/Schätzung. Die Maske
ist dabei auf „Schätzung“ mit Grund „Regen“ bzw. „Sonne“ und den bisherigen Wert vorbelegt, Messen bleibt wählbar (Stand
25.12.2026). Keine automatische Änderung des TS-Gehalts. Die Einstellungsseite erklärt je Dienst Herkunft und Genauigkeit: Open-Meteo rechnet mit Modellen,
Bright Sky nutzt die nächste DWD-Station, die neueste Stunde oft als Vorhersage. Unter angezeigten Wetterwerten (Hinweis, Einstellungen, Auswertung, Analyse) steht
die Quelle mit Link und Lizenz (CC BY 4.0), bei der eigenen Station nicht (Stand 27.12.2026).
Dritte Quelle (Stand 24.12.2026): eigene Ecowitt-Station über die Ecowitt-Cloud, Abruf höchstens alle
15 Minuten. Gerechnet wird mit dem Zuwachs des Jahreszählers; der klassische Regenmesser geht vor, zählt er nichts, gilt
der Piezo-Sensor. Schlüssel und MAC-Adresse bleiben auf dem Gerät. ET0 berechnet die App nach
FAO-56 (Penman-Monteith, stündlich) aus Temperatur, Feuchte, Strahlung, Wind (Höhe einstellbar, Vorgabe 2,5 m) und
Luftdruck; dafür ist der Standort nötig, er bleibt auf dem Gerät. Später: aus TS-Messungen lernen, einstellbare Schwellen, Vorschläge.

**Wetter-Tageswerte** (Stand 25.12.2026, `weather.dayRecorded`): Ist das Wetter eingeschaltet, speichert die App jeden abgeschlossenen Tag (Europe/Berlin)
als Ereignis: Regen, ET0, Sonnenstunden, Temperatur (Tiefst-, Mittel-, Höchstwert), mittlere Luftfeuchte und THI (Mittel, Höchstwert, Stunden ab 68), dazu
die Art der Quelle. Standort, Schlüssel und Stationskennung stehen nicht darin. Die Tageswerte gehören zu Sicherung und Abgleich, aber nicht ins Protokoll.
- **Nachholen:** ab der ersten Fütterung, TS-Messung oder Milchmenge, neueste zuerst; Open-Meteo bis 89 Tage, Bright Sky und eigene Station bis 365 Tage zurück.
  Höchstens stündlich, nicht während einer Fütterung.
- **Vollständig:** Ein Tag zählt nur, wenn mindestens 90 % seiner Zeit mit Werten belegt sind; das gilt für jede Größe einzeln. Was fehlt, bleibt leer.
- **Mehrere Quellen für einen Tag:** Die eigene Station geht vor, sonst gilt der zuletzt erfasste Wert.
- **Auswertung:** Karte „Wetter“ mit Summe von Regen und ET0, Temperatur und Stunden mit THI ab 68. Darunter jede TS-Messung in einem wetteroffenen Lager mit der
  Änderung zur vorigen Messung (gleiches Futter, gleiches Lager) und Regen und ET0 dazwischen, gezählt vom Tag der vorigen Messung bis zum Tag vor dieser.
  Schätzungen zählen nicht, sie würden die eigene Annahme zurückspielen. Fehlt ein Tag, bleiben die Summen leer. Nur Anzeige, kein Vorschlag.
- **Freie Analyse:** Regen, ET0, Saldo, Temperatur (Mittel, Tiefst-, Höchstwert), THI-Mittel und Stunden mit THI ab 68, nur je Tag und unabhängig von der Gruppe.
- **THI** nach NRC 1971: 1,8 T + 32 − (0,55 − 0,0055 RF) × (1,8 T − 26). Es zählt das Wetter draußen, nicht das Stallklima.

**Silomaße und Restmenge** (Stand 02.12.2026, ersetzt den Stand vom 29.11.2026)

*Silostock statt Maße am Lagerort.* Fest ist bei einer Kammer nur die Breite, bei freien Haufen nicht einmal die.
Die Maße gehören deshalb nicht in die Stammdaten, sondern zum **Silostock**: allem, was ab dem ersten Einlagern in
den leeren Lagerort darin liegt, bis er wieder leer ist. Jede Kammer gibt es nur einmal; ein Rest und neue Silage
darauf oder davor sind ein Haufen. Die Maße gelten für alle Chargen mit Bestand im Lagerort zusammen (auch bei
mehreren Futtermitteln). Ein eigenes Stock-Objekt gibt es nicht.
- Stammdaten des Lagerorts: optional Kammerbreite und Wandhöhe (Vorschläge für die Maße). Maße möglich bei Fahrsilo,
  freiem Haufen und Siloschlauch (Arten des Lagerorts).
- Maße sind ein Ereignis `silo.dimensioned` (Lagerort, „gilt ab“, Querschnitt, Länge, Höhenprofil, Anschnittseite,
  optional Lagerdichte), stornierbar; das neueste gilt. Ist der Lagerort leer, laufen die Maße aus. Der Silostock
  beginnt mit der Einlagerung der ältesten Charge mit Bestand; Maße und Messungen zählen ab einem Tag davor.
- Beim Einlagern in einen Lagerort mit gültigen Maßen fragt die App „Maße anpassen?“ (Stock wird länger oder höher).
  Eingabe unter Lager beim Silo („Silomaße eintragen/ändern“); Beim Anlegen eines Lagerorts gibt es nur Kammerbreite und
  Wandhöhe. Querschnitte je Lagerart: Fahrsilo Kammer, überfüllt, Haufen, Fläche; Haufen Haufen, Fläche; Schlauch Schlauch,
  Fläche. Wölbung wird in cm eingegeben, alle anderen Maße in m.
- Umstellung: Maße am Lagerort werden zu `silo.dimensioned`, gültig ab der ältesten Charge mit Bestand; gespeicherte
  Messungen bleiben am Lagerort.

*Länge und Höhenprofil* wie bisher: Abschnitte (von–bis ab Siloanfang, die Höhe gilt im Abschnitt als Mittelwert;
lückenlos von 0 bis zur Länge) oder Messpunkte (bei x m; dazwischen linear, vor dem ersten und nach dem letzten Punkt
gleichbleibend). Gemessen wird die Höhe an der Wand bzw. der Schulter; die Wölbung kommt als ein Wert für den ganzen
Stock obendrauf.

*Querschnitte* (Auswahl über kleine 2D-Grafiken; im Formular eine Bemaßungsskizze mit den Feldern). Fläche je Stelle
aus Rechteck bzw. Trapez plus Wölbung als Parabelsegment (⅔ × Breite oben × Wölbung):
1. **Kammer** (Standard): Breite (Vorschlag Kammerbreite), Wölbung in cm.
2. **Freier Haufen**: Breite unten, Breite oben (an der Schulter), Wölbung; abgerundete Seiten über schmale Breite oben
   und große Wölbung. Wie gut sich die Maße am Haufen nehmen lassen, ist noch zu prüfen.
3. **Kammer überfüllt**: bis zur Wandhöhe wie Kammer, darüber wie freier Haufen (Breite oben, Wölbung).
4. **Siloschlauch**: Nenndurchmesser und gemessene Höhe des liegenden Schlauchs; Querschnitt als Ellipse mit dem
   Umfang des Schlauchs, ohne Höhe als Kreis. Schnellwahl der Durchmesser später.
5. **Fläche direkt** in m² für alles andere.

*Restlänge messen und Dichte* wie bisher: Restlänge vom Anschnitt bis zum Siloende messen → Restvolumen × Dichte =
Rest-TM, über den TS-Gehalt des Bestands in FM, mit Abweichung zum Bestand der App. Bei einer Charge im Silo lässt
sich das Ergebnis als Inventur übernehmen; die eingegebene Restlänge zählt dabei schon für die Dichte aus dem Verbrauch, damit
Bestand und Kante zusammenpassen (Stand 29.12.2026). Messungen mit Datum speichern (Ereignis `silo.measured`, stornierbar).
Zwischen zwei Messungen ergibt die entnommene TM (Fütterungen mit ihrem TS-Gehalt und Verwurf, aus der
Lagerrechnung; Inventuren zählen nicht) geteilt durch das entnommene Volumen die tatsächliche Dichte, je Abschnitt
und gesamt; es zählen nur Messungen des aktuellen Silostocks. Nach Nachfüllen oder Umlagern (hinein oder hinaus) beginnt
die Dichte neu, es zählen nur Messungen danach, auch wenn die ältere Charge inzwischen leer ist (Stand 29.12.2026). Stand 17.12.2026: Verglichen wird in TM (Abweichung in
TM und %, FM von Maß und Bestand mit dem aktuellen TS); „als Inventur übernehmen“ speichert die TM mit. Messungen
(auch Zwischenstände) sind jederzeit möglich. Für die Dichte zählt immer der größte Abstand, von der ersten bis zur
letzten Messung, damit sich Messfehler herausmitteln; Abschnitte dazwischen dienen nur der Orientierung. Sie gilt erst,
wenn zwischen erster und letzter Messung der Mindestabstand liegt (Einstellungen, Vorgabe 3 m Vorschub **und** 10 % des
Silovolumens, Stand 29.12.2026). Bis dahin gilt die eingetragene Dichte, mit Hinweis
auf den bisherigen Vorschub. Eine Dichte außerhalb des üblichen Bereichs (Vorgabe 120–320 kg TM/m³) gilt trotzdem,
wird aber als ungewöhnlich markiert (nicht jedes Silo und jede Lagerform ist bekannt). Als Anfang dient z. B. die ganze Silolänge am Tag des
Anschnitts. Reihenfolge der Dichte: aus dem Verbrauch (gesamt), sonst eingetragen, sonst eingelagerte TM ÷ Volumen
des ganzen Stocks (nur richtig, wenn voll eingelagert).

*Virtuelle Anschnittkante:* Aus dem Bestand an TM des Silostocks und der Dichte ergibt sich das Restvolumen, daraus
rückwärts über das Höhenprofil die Restlänge. Angezeigt: Kante bei x m ab Siloanfang, Restlänge in m, Restvolumen und
Vorschub in cm/Tag (Entnahmen der letzten 7 Tage wie bei der Reichweite, umgerechnet über das Profil an der Kante).
Ohne Messung im aktuellen Stock ist die Kante als „geschätzt“ markiert, mit Herkunft der Dichte.
**Von der letzten Messung aus** (Stand 23.12.2026): Gibt es eine Messung im aktuellen Stock, zählt deren Restvolumen minus die seitdem
entnommene TM ÷ Dichte, nicht der Bestand. So bleibt die Kante nah an der Wirklichkeit, und die Dichte nähert sich mit jeder weiteren
Messung an. Wurde nach der Messung eingelagert, umgelagert oder eine Inventur gemacht, gilt wieder der Bestand; die aus der Messung selbst
übernommene Inventur zählt dabei nicht, die gemessene Kante bleibt (Stand 29.12.2026). Bestand und Reichweite in
Tagen ändern sich dadurch nicht. Gerechnete Längen stehen auf 10 cm genau da. Die
**Reichweitenübersicht** zeigt je Lagerort mit Maßen Restlänge und Vorschub.

*Darstellung:* Längsschnitt (SVG) mit Höhenprofil, Rest gefüllt, entnommener Teil hell, virtuelle Kante gestrichelt
mit Restlänge, zuletzt gemessene Kante durchgezogen mit Datum, Anschnittseite markiert; daneben der Querschnitt als
kleine Grafik. Antippen öffnet „Restlänge messen“ (Restlänge eingeben, Abweichung in m und t, Messung speichern).
Später: Darstellung auf einem Luftbild.

**Mischlager:** Ein Lager mit Entnahme „zusammen“ steht in Rationen als eigene Position
(„Fahrsilo 3 (Gras 1. Schnitt + Maissilage)“). Anteile = Verhältnis
der eingelagerten Mengen der Chargen mit Bestand; TS-Gehalt = Mittel der TS-Gehalte nach Anteil. Anteile und
TS-Gehalte werden mit jeder Fütterung gespeichert; Lager (zuerst aus diesem Lagerort), Auswertungen und
Reichweite teilen danach auf die einzelnen Futtermittel auf.

**Preise:** Beim Anlegen wird der Preis der Vorgängercharge vorgeschlagen (mit seinem Bezug FM oder TM) und als vorläufig
markiert; er lässt sich später ändern, die Kosten rechnen sich dann neu. **Preis je t TM** (Stand 15.12.2026): An der
Charge ist eines von €/t FM und €/t TM auszufüllen, das andere zeigt die App berechnet. Gespeichert wird, was
eingegeben wurde, mit Bezug; gerechnet wird intern mit €/t FM = €/t TM × **aktueller** TS-Gehalt der Charge (sonst des
Futtermittels). Eine spätere TS-Messung ändert den eingegebenen TM-Preis nicht, wohl aber den daraus gerechneten FM-Preis.
Hinweis in der Oberfläche: eigene Futtermittel Vollkosten, Zukauf Kaufpreis.

**Festgelegte Details des Lagers** (Stand 28.11.2026):

- Die ID einer Charge ist die ID ihres Ereignisses „Charge eingelagert“. Das Datum der Einlagerung bestimmt die
  FIFO-Reihenfolge, auch wenn die Charge später erfasst wird.
- Fütterungen buchen je Futtermittel von der ältesten Charge mit Bestand ab, über alle Lagerorte. Futtermittel
  ohne Lagerführung werden nicht gebucht.
- Ist kein Bestand da, wird der Verbrauch als „ohne Charge“ geführt statt als negativer Bestand. Die App weist
  auf solche Mengen der letzten 7 Tage hin.
- Verbrauch vor der ersten Charge eines Futtermittels ist **Altbestand** (Futter, das schon vor Beginn der
  Lagerführung da war): Er zählt für den Verbrauch je Tag und die Reichweite, wird aber von keiner Charge abgezogen
  und erzeugt keine Warnung. Die App weist 7 Tage lang darauf hin und bietet an, den Altbestand als Charge mit
  früherem Datum einzutragen. Gab es schon eine Charge und ist das Lager in der App leer, bleibt es „ohne Charge“.
- **Reichweitensimulation** (in „Rechnung · Simulation ›“, je Futtermittel und je zusammengefasster Reichweite), nur
  zur Planung, ohne etwas zu speichern:
  - „Verbrauch ±“: Verbrauch je Tag um −50 bis +50 % und/oder um kg je Tag ändern → neue Reichweite und Leer-Datum.
  - „Reichen bis“: Datum, an dem es leer sein darf → höchster Verbrauch je Tag und nötige Anpassung in kg und %.
    Liegt das Datum später als die jetzige Reichweite, ist die Anpassung negativ (sparen), sonst darf mehr verbraucht werden.
    Dazu steht, wie viel bei jetzigem Verbrauch bis zu dem Tag fehlt bzw. an dem Tag übrig ist (bei Ballen auch in Ballen).
  Grundlage ist der Verbrauch je Tag der Reichweite (tatsächlich oder Plan; bei künftigen Rationen ab deren Start).
  Bei Ballen steht der Verbrauch zusätzlich in Ballen.
- **Vorratsziele** (Stand 26.12.2026): je Futtermittel ein Datum, bis zu dessen Beginn der Bestand reichen soll (`lastUntil` am Futtermittel, bei austauschbaren an jedem; es gilt das späteste). Eintragen im Lager unter
  „Reichweite je Futtermittel“ oder beim Vorschlag. Das Lager zeigt „reicht“ oder die Menge, die beim jetzigen Verbrauch fehlt (ab 0,5 % des Bestands). Vergangene Ziele zählen nicht.
- **Reichweite zusammenfassen:** Futtermittel, die sich gegenseitig ersetzen (z. B. Ballen 4. und 5. Schnitt), tragen im
  Futtermittel denselben Namen unter „Reichweite zusammen mit“ (`rangeGroup`). Das Lager zeigt sie als eine Reichweite:
  Bestand und Ballenzahl werden addiert, auch von Futtermitteln, die gerade nicht verfüttert werden. Der tatsächliche
  Verbrauch wird je Tiergruppe über alle diese Futtermittel gemeinsam gerechnet und dann addiert (Stand 24.12.2026): Ein
  Ballen, der noch liegt, zählt erst mit der nächsten Vorlage der Gruppe; gibt es für eine Gruppe nur eine
  laufende, zählt die letzte abgeschlossene davor, sofern sie in die 7 Tage hineinreicht, sonst reicht die laufende bis jetzt. Gemeinsame Vorlagen teilen sich nach den Anteilen der Gruppen. Gibt es nur einen Plan aus Rationen, zählt der
  größte (nicht die Summe), weil sich die Futtermittel ersetzen. Die einzelnen Futtermittel bleiben aufklappbar und zeigen,
  wie lange sie allein für alle Gruppen reichen; zusammen ergibt das die gemeinsame Reichweite.
- Tagesverbräuche der Zufütterung (geschätzt oder Ist-Wert, z. B. aus der Roboter-Software) werden anteilig über
  ihren Zeitraum gebucht: Einlagerung, Umlagerung, Verwurf und Inventur desselben Futtermittels teilen den Abschnitt,
  jeder Teil geht vom Bestand seines Zeitpunkts ab. So passt eine Inventur mitten am Tag.
  Die Liste der Entnahmen in der Rechnung zur Reichweite zeigt Zufütterung je Tag als eine Zeile (Stand 22.12.2026).
- **Kalendertermin „Futter leer“** (Stand 27.12.2026): Die Rechnung zur Reichweite speichert auf Wunsch eine Kalenderdatei (`.ics`) mit einem ganztägigen
  Termin am Leer-Datum und Erinnerungen 1 Woche vorher um 12 Uhr sowie 4 und 3 Tage vorher um 6 Uhr. Die App liest und ändert den Kalender nicht. Sie merkt sich den Termin
  am Futtermittel (`emptyAppointment`), bei austauschbaren an jedem davon. Weicht das Leer-Datum um mindestens 2 Tage und mindestens 10 % der Restzeit (bis zum früheren
  der beiden Tage) ab, früher oder später, steht das auf der Startseite und im Lager. Verschieben behält die Kennung des Termins, damit der Kalender ihn wiedererkennen kann. Vergangene Termine zählen nicht.
- **Letzte Füllungen** (Stand 27.12.2026): Die Rechnung zur Reichweite zeigt die letzten 5 eingelagerten Chargen des Futtermittels mit
  Datum, Menge, Ballenzahl und Lagerort, neueste zuerst, auch leere. Umlagern zählt nicht als Füllung.
- Verwurf wird auf eine Charge gebucht und darf nicht größer als ihr Bestand sein.
- Inventur gilt je Charge: Der gezählte Bestand ersetzt den berechneten, die Differenz wird als
  Inventurdifferenz geführt. „Als leer melden“ ist eine Inventur mit 0.
- Ballen-Chargen werden in Stück gezählt (`inventory.counted` mit `count`): Die gezählte Anzahl ersetzt die
  berechnete zu diesem Zeitpunkt, spätere Fütterungen und Verwürfe zählen davon weiter. Der Bestand in kg ist
  Anzahl × Ballengewicht zum Zeitpunkt der Inventur.
- Reichweite je Futtermittel (nicht je Silo, weil ein Silo mehrere Futtermittel enthalten kann): für alle
  Futtermittel aus aktiven und künftigen Rationen, über alle Lagerorte. Verbrauch = Entnahmen der letzten 7 Tage,
  geteilt durch die Zeit, für die sie reichen (Stand 30.11.2026): von der ersten Entnahme bis zum Ende der letzten.
  Eine Fütterung reicht für ihre Stunden, Zufütterung bis zum Ende ihres Tagesabschnitts, Ballen nach Bedarf bis
  zur nächsten Vorlage derselben Gruppen (bei mehreren Gruppen bis die letzte wieder etwas bekommt). Eine noch
  laufende Vorlage nach Bedarf zählt nicht mit, der Zeitraum endet dann an ihrem Beginn; gibt es nur laufende, reichen
  sie bis jetzt. Sonst mindestens bis jetzt. Der Zeitraum darf länger als 7 Tage sein (Stand 28.12.2026): Wird heute früher
  gefüttert als vor einer Woche, liegen 8 Fütterungen in den letzten 7 Tagen, und sie reichen auch rund 8 Tage.
  Jede Gruppe hat ihren eigenen Zeitraum, der Verbrauch je Tag ist die Summe der Gruppen (Stand 29.12.2026): Ein gemeinsamer wird zu lang, sobald
  Gruppen zu verschiedenen Zeiten oder verschieden oft gefüttert werden. Zufütterung zählt je Gruppe für sich. Liegt für eine Gruppe nur eine laufende Vorlage im Zeitraum, zählt die letzte abgeschlossene davor mit, wenn sie bis in den Zeitraum gereicht hat. Verwurf und Inventurdifferenzen zählen nicht als
  Verbrauch. Gab es bisher nur Zufütterung und noch keinen vollen Tag lang, gilt der Plan (Stand 26.12.2026). Ein Futtermittel, das nie eingelagert wurde und keinen Stand hat, gilt nicht als leer:
  Es steht ohne Tage und ohne Warnfarbe unten mit „kein Bestand eingetragen“ und fehlt auf der Startseite (Stand 26.12.2026). „Rechnung ›“ zeigt Entnahmen, Zeitraum und Rechenweg. Ohne Verbrauch gilt der Plan
  aus der Ration (Tierzahl × Menge × Restfutter-Zuschlag für 24 Stunden), bei künftigen Rationen ab deren Start.
  Daraus „reicht ca. x Tage“ und „leer am“. Gerechnet wird in TM (Stand 17.12.2026): Bestand TM ÷ Verbrauch TM je Tag
  (Fütterungen mit ihrem gespeicherten TS, der Plan mit dem aktuellen TS); FM je Tag steht mit dem aktuellen TS-Gehalt,
  passend zur FM des Bestands. Eine TS-Änderung verschiebt so nicht die Reichweite in Tagen. Verbrauch aus Ständen
  (Heu, Einstreu) bleibt in FM.
- Stornierte Einlagerungen, Fütterungen und Einträge zählen nicht. Ein Lagerort mit Bestand lässt sich nicht
  archivieren.
- Am Ladeschritt lässt sich die Charge wählen, wenn ein Futtermittel mehrere Chargen mit Bestand hat. Standard ist
  „automatisch“ (FIFO). Die gewählte Charge wird zuerst abgebucht, ein Rest nach FIFO; die Wahl wird mit der
  Fütterung gespeichert.
- Verwurf ist während der Beladung über 🗑 in der Kopfleiste buchbar, mit der Charge des aktuellen Schritts als
  Vorschlag. Er wird sofort gebucht und mit der laufenden Fütterung verknüpft; die Beladung bleibt offen.
- **Futterkosten** (Stand 10.12.2026): vorgelegte Menge je Charge (wie das Lager abbucht) × **aktueller** Preis der
  Charge; ändert man einen Preis, rechnen sich auch frühere Kosten neu. Seit 17.12.2026 in TM: abgebuchte TM × € je t TM
  (eingegebener TM-Preis, sonst FM-Preis ÷ TS der Charge bei der Einlagerung). Ein nasserer Anschnitt verteuert das
  Futter so nicht, und eine TS-Änderung verschiebt keine früheren Kosten. Menge ohne Charge mit dem Preis je t FM. Vorläufige Preise zählen mit und
  werden gekennzeichnet. Menge ohne Charge (Altbestand, „ohne Charge“) oder Charge ohne Preis: geschätzt mit dem
  Preis der zuletzt eingelagerten Charge desselben Futtermittels mit Preis, sonst „ohne Preis“ (mit kg ausgewiesen;
  ebenso Futtermittel ohne Lagerführung). Kosten einer Fütterung nach den Gruppenanteilen (Entladen; gemeinsame Vorlagen nach der Aufteilung
  des Gefressenen, sobald sie aufgeteilt sind, Stand 12.12.2026), Zufütterung
  bei ihrer Gruppe; je Tier und Tag über die Tiertage wie die TM, offene Vorlagen nach Bedarf noch nicht. Eine
  Restbeladung bleibt bei der Fütterung, bei der sie abgebucht wurde. Verwurf über Chargen zählt als Verlust in €,
  nicht als Futterkosten. **Ohne Futteraufnahme** (Stand 15.12.2026, Regel 9 oben): der Rest von Heu, Einstreu und Lockfutter
  zwischen zwei Ständen ist eine eigene Zeile „Ohne Futteraufnahme (keiner Gruppe zugeordnet)“ in der Auswertung, nicht in
  den Gruppenkosten, nicht in Gesamt und je Tier und Tag, mit Gruppenfilter nicht enthalten; der Fütterungsanteil bleibt
  bei der Gruppe. Weide ohne Kosten. Angezeigt in der Auswertung, je Fütterung im Verlauf und in der freien Analyse (gesamt und je Tier und Tag der Hauptgruppe; ohne jeden Preis kein Wert).

**Protokoll** im Verlauf: alle Einträge (Fütterungen, Lager, TS-Messungen, Stammdaten-Änderungen mit altem und
neuem Wert, Stornos), filterbar nach Art, Zeitraum, Gerät und Suchtext.

**Auswertungen:** verfütterte Mengen in FM und TM je Futtermittel, Gruppe und Zeitraum; TM-Aufnahme je Tier;
Mischgenauigkeit in FM und TM; Reichweite je Silo mit Verbrauch pro Tag und Datum „leer am“; Verluste;
Beladestatistik (Schaufeln, Schaufelgrößen, Zeiten).

**Freie Analyse** (Stand 29.11.2026, Verlauf → Diagramme; der Reiter hieß bis 28.12.2026 „Analyse“): bis zu drei Werte, je Tag oder je Fütterung, für einen
Zeitraum und eine Hauptgruppe (Fütterungen mit Mischwagen; Ballen nach Bedarf zählen nicht). Werte: TM je Tier und
Tag vorgelegt bzw. gefressen (nach Futterresten, erst bekannt nach der nächsten Fütterung der Gruppe), FM und TM
gesamt, Abweichung FM/TM, Beladegenauigkeit (mittlerer Betrag der Abweichung je Futtermittel), Mischindex, Beladedauer (Start
bis letzte Schaufel), Dauer bis zum Speichern, Tierzahl, Futterreste, je Futtermittel FM, Abweichung, TS-Gehalt,
Bestand am Tagesende bzw. nach der Fütterung (in TM sowie in FM beim aktuellen TS) und Schaufelwerte (volle Schaufel Ø, schwerste Schaufel, Zeit je Schaufel Ø,
Anzahl; je Tag: volle Schaufel und Zeit über alle Schaufeln des Tages gewichtet, schwerste als Höchstwert, Anzahl als
Summe). Je Tag: Mengen als Summe, Abweichungen gewichtet (Σ Ist ÷ Σ Soll − 1),
TM je Tier über die Tiertage, sonst Mittelwert. Höchstens zwei Einheiten; je Einheit ein eigenes Feld mit
gemeinsamer Zeitachse statt zweier y-Achsen in einem Feld. Linie oder Balken, Tippen zeigt die Werte eines
Zeitpunkts, Tabelle und CSV (Semikolon, Dezimalkomma, Anteile in %).
**Milchwerte** (Stand 26.12.2026, nur je Tag): abgelieferte Milch je Tier der Gruppe, gemolkene Milch je gemolkener Kuh (nur mit Roboter-Tabelle), Milch aus dem gefressenen Futter (geschätzt,
nur mit Nährstoffen), alle drei auch als ECM; dazu Fett und Eiweiß an Tagen mit Eintrag. Mehrere Gruppen: Mittel nach gemolkenen Kühen; fehlt einer der Wert, bleibt der Tag leer.
**ECM** = Milch × (38,5 × Fett % + 24,2 × Eiweiß % + 16,5 × 4,8) ÷ 100 ÷ 3,15 (DLG-Information 1/2025, Laktose fest 4,8 %). Fett und Eiweiß wie bei „Milch aus dem gefressenen Futter“,
aber ohne Annahme: Fehlen sie, gibt es keine ECM. Der IOFC lässt sich zwischen Milch und ECM umschalten (je Gerät gemerkt): Menge und Bezug je 100 kg ändern sich, Erlös, Kosten und IOFC je
Kuh nicht.

**Milch und IOFC** (Stand 15.12.2026, nur je Tag): „Milch je Kuh und Tag“, „IOFC je Kuh und Tag“ (mit Hauptgruppe nur diese,
sonst alle laktierenden Gruppen zusammen; Jungvieh ohne Wert) und „IOFC Herde“ (ganze Herde, ohne Gruppenfilter; Futterkosten
einschließlich Verbrauch ohne Futteraufnahme und Verwurf an dem Tag). Fortgeschriebene Milch zählt mit. Ohne Milch oder
Milchpreis kein Wert, beim IOFC auch an unvollständigen Tagen (siehe „Milch und IOFC“).
Auf Wunsch (Schalter) stehen zwei Einheiten in einem Feld mit Achse links und rechts; die Werte der rechten Achse
sind gestrichelt. **Ansichten:** Einstellungen lassen sich unter einem Namen speichern (Stammdaten `analysisView`,
kommen per Abgleich auf alle Geräte); eine Schnellwahl wie „30 Tage“ bleibt relativ zum Tag des Öffnens.
**Beladestatistik** (Verlauf → Auswertung, seit 30.12.2026 Teil der Karte „Mischgenauigkeit“; mit Gruppe zählen auch Fütterungen, bei denen sie mitgefüttert wurde, ebenso bei den Schaufeln): je Futtermittel Anzahl, mittlere Abweichung mit Vorzeichen und als Betrag, Anteil der
Beladungen höchstens 3 % daneben; mittlere Beladedauer.
**Schaufeln** (Verlauf → Auswertung, unter der Mischgenauigkeit): je Futtermittel Anzahl der Schaufeln und je Beladung,
mittleres Gewicht als volle Schaufel und über alle, höchstes Gewicht, Zeit je Schaufel und kg je Minute. Eine Schaufel
ist eine Waagen-Eingabe mit Zunahme (Feinwaage zählt nicht). Die letzte Schaufel eines Schritts unter der Hälfte der
größten gilt als Nachlegen. Die Zeit läuft ab der vorigen Eingabe, dem Start oder der Bestätigung eines Anweisungs- oder
Zeitschritts; Abstände über 20 Minuten sind Pause und zählen nicht.

**Festgelegte Details der Auswertung** (Stand 28.11.2026):

- Hauptwert ist die TM je Tier und Tag (vorgelegt) je Gruppe; sie steht oben, im Tagesdiagramm (wenn eine Gruppe
  ausgewertet wird), je Futtermittel, in der Historie, im Fütterungsdetail und in der Zusammenfassung.
- Zeitraum nach Kalendertagen in Europe/Berlin, Schnellwahl 7 Tage, 30 Tage, Monat, Vormonat, Jahr, oder frei;
  optional eine Gruppe. Stornierte Fütterungen zählen nicht.
- Mengen in FM aus den Waageneingaben, TM mit dem TS-Gehalt, der in der Fütterung gespeichert ist.
- „Vorgelegt je Tier und Tag“ = Menge ÷ Tiertage (Tierzahl × Stunden ÷ 24), inklusive Restfutter-Zuschlag.
  Die echte TM-Aufnahme folgt, wenn Futterreste zurückgewogen werden.
- Mischgenauigkeit: Mittel der Beträge der Abweichungen je Fütterung (gesamt FM und TM) und je Futtermittel. Fütterungen mit freier
  Kategorie werden in TM bewertet (Stand 23.12.2026): Ihre FM-Abweichung steht ohne Farbe da und zählt nicht in Mittel und Höchstwert
  FM; in der Verteilung nach Farbstufen zählt ihre TM-Abweichung.
- **Mischindex** (Stand 30.12.2026, vom Nutzer festgelegt, `core/mixindex.js`): 100 × kleinstes (Ist ÷ Plan) ÷ größtes (Ist ÷ Plan) über alle
  Positionen. 100 heißt genau im geplanten Verhältnis geladen; die Gesamtmenge zählt nicht (alles 1 % zu viel = 100). Ein Futtermittel 10 %
  zu wenig ergibt 90, ein fehlendes 0, ein doppeltes 50. Zu viel zählt so streng wie zu wenig, kleine Mengen wie große. Feste Futtermittel in FM, eine freie
  Kategorie als ein Futtermittel in TM. Immer mit den genauen Mengen, nie mit dem gerundeten Ziel. Nach einem angenommenen Ausgleich gilt der
  Plan davor. Mit weniger als zwei Positionen gibt es keinen Index, auch nicht für Ballen nach Bedarf.
  **Höchstens möglich:** derselbe Index, wenn jedes Futtermittel genau bis zum angezeigten, auf die Stufe der Waage gerundeten Stand geladen wird;
  Feinwaage-Mengen gelten als genau. Wurde zufällig genauer getroffen, gilt der erreichte Wert.
  Angezeigt vor dem Laden (nur der mögliche), in der Übersicht nach dem Laden und in der gespeicherten Fütterung mit dem knappsten und reichlichsten
  Futtermittel, als Mittel in der Auswertung und als Wert in den Diagrammen. Gespeichert werden nur Waagenstufe und Feinwaage-Grenze, nicht der
  Index; Fütterungen vor 0.201.0 und nachgetragene haben keinen möglichen Index. Eine Nachkommastelle, abgerundet.
- Farbstufen der Abweichung, immer zusammen mit dem Prozentwert: unter 1 % dunkelgrün, bis 3 % hellgrün,
  bis 5 % gelb, bis 7 % orange, darüber rot. Sie gelten auch in Historie, Detail und Zusammenfassung.
- Verluste: Verwurf nach Grund und Futtermittel, Inventurdifferenzen (gezählt minus berechnet) im Zeitraum.

**Ordnerabgleich (automatisch):** In Chrome und Edge am PC (File System Access API) wählt man einen gemeinsamen
Ordner: Netzlaufwerk, USB-Stick oder einen Ordner, den Nextcloud, Syncthing oder OneDrive abgleicht. Jedes Gerät
schreibt nur seine eigene Datei `openmixedration-sync-<deviceId>.omr.json` mit dem vollständigen Stand (gleiches
Format wie die Sicherung, mit Formatversion) und liest die Dateien der anderen. Zusammengeführt wird wie beim
Empfangen: nichts überschrieben, nichts doppelt; neuere Formatversionen und beschädigte Dateien werden mit Meldung
übersprungen; abweichende Einträge mit gleicher ID nicht übernommen; Stammdaten-Konflikte wie gehabt zum Prüfen.
Die eigene Datei wird erst geschrieben, wenn neue Einträge sicher gespeichert sind. Abgleich beim Start, kurz nach
jeder Änderung, alle zwei Minuten und beim Zurückkehren in die App. Der Ordner-Zugriff wird gemerkt; nach einem
Neustart fragt der Browser je nach Einstellung einmal nach („Zugriff erlauben“). Die Datei im Ordner zählt als
Sicherung. Im Demo-Modus aus. Handys ohne Ordnerzugriff gleichen weiter per Datei ab. Chrome am Android-Handy
kann Ordner öffnen (z. B. einen Syncthing- oder FolderSync-Ordner), merkt sich die Erlaubnis aber nicht über ein
Neuladen hinaus; die App fragt deshalb beim ersten Tipp nach (Chrome zeigt dann „Dateien bearbeiten?“). Für Handys
ist langfristig ein eigener Sync-Server vorgesehen (Hof-Server oder EU-Cloud, mit https), als weiteres
gleichwertiges Ziel neben dem Ordner.

**Fehlbeladung ausgleichen:** In der Beladereihenfolge lässt sich für einen Ladeschritt „Fehlbeladung
ausgleichen“ einschalten (nur Futtermittel-Position mit fester Menge, nicht der letzte Ladeschritt). Liegt der
Schritt beim Abschließen außerhalb der Toleranz, fragt die App im Hinweis über dem Ziffernblock, ob die
Futtermittel ab diesem Schritt im gleichen Verhältnis angepasst werden sollen (Faktor = Ist ÷ Soll des Schritts,
mehr oder weniger), solange danach noch nichts geladen ist: „Ausgleichen und weiter“, „Ohne Ausgleich weiter“ oder
„Zurück zum Laden“. Während des Ladens (Zwischenwägungen) fragt sie nicht. Für zu viel gilt dasselbe wie für zu
wenig: Beim Überladen fragt „Übernehmen und weiter“ im Hinweis „Mehr als … über Soll“ ebenso nach. Maßgeblich ist
die Ladetoleranz getrennt nach unter und über Soll. Wird der
Schritt wieder geöffnet, fragt die App beim erneuten Abschließen wieder. Schon vorher fertig geladene Positionen
bleiben unverändert. Der Ausgleich steht in der Übersicht (Σ) und im Ausgleich-Schritt und lässt sich dort
zurücknehmen. Vor dem Entladen fragt die App bei einem Mehr, ob es an die Hauptgruppe geht
oder als Rest im Wagen bleibt (dann als Reserve, wie beim Rest im Wagen); ein Weniger geht zu Lasten der
Hauptgruppe. Die Fütterung speichert das angepasste Soll und den Ausgleich (`adjustment`: Schritt, Faktor,
Mehrmenge, Ziel des Mehrs); die Abweichungen beziehen sich auf das angepasste Soll.

**Einlagerung zurückdatieren:** In der Charge lässt sich das Einlagerungsdatum ändern (`batch.corrected`, mit Datum und
Uhrzeit; die zuletzt erfasste, nicht stornierte Korrektur zählt). Bestände und Abbuchungen werden damit neu
berechnet, auch für vorher nachgetragene Fütterungen.

**Bestand vor dem Archivieren:** Ein Futtermittel oder ein Lagerort mit Bestand lässt sich nicht archivieren. Die
App zeigt dann die Chargen mit Menge; in der Charge gibt es Verfüttern (öffnet „Futter vorlegen“ mit der Charge), Umlagern (`batch.moved`: die Menge wird im anderen Lager eine eigene Charge mit gleichem Alter, Preis
und TS-Gehalt), Verwurf und Inventur. Die früheren „Beispieldaten“ für echte Daten gibt es nicht mehr; zum
Ausprobieren dient der Demo-Modus.

**Archiv und Storno von Stammdaten:** Unter Stammdaten → Archiv steht alles Archivierte mit „Wiederherstellen“,
dazu Rationen, deren Gruppen alle archiviert sind (zum Archivieren). Ein Futtermittel lässt sich archivieren, sobald
es nur noch in archivierten Rationen oder in Rationen archivierter Gruppen steht. Im Protokoll öffnet jeder
Eintrag außer Fütterungen eine Eintragsansicht; Stammdaten-Änderungen (außer Gerätename), Aktionen am Rest im Wagen,
Ballenzählung, TS-Messung, Verwurf, Inventur und Preisänderung lassen sich dort stornieren (`entry.voided`). Eine
stornierte Stammdaten-Änderung zählt nicht mehr, es gilt wieder der Stand davor.

**Milch und IOFC** (Stand 15.12.2026):
- **Laktierende Gruppen:** Eigenschaft der Gruppe „Laktierend (Milch, IOFC)“ (Standard aus). Nur diese Gruppen haben Milch.
- **Milchmenge** (`milk.recorded`, stornierbar): Zeitraum von–bis (einschließlich), Bezug „alle laktierenden“ (Standard)
  oder eine laktierende Gruppe, Menge gesamt (kg) oder je Kuh und Tag (kg), Quelle Milchwagen (Standard, bevorzugt, bezahlte
  Milch) oder andere. Mehrtägige Gesamtmengen verteilen sich gleichmäßig auf die Tage; „je Kuh“ × Tierzahl der Gruppe am
  Tag; „alle laktierenden“ nach Tierzahl auf die Gruppen. Die Gesamtmenge „alle laktierenden“ enthält die Einzelgruppen-Einträge
  desselben Tags: deren Mengen werden abgezogen (Stand 15.12.2026), der Rest (nie unter 0) verteilt sich nach Tierzahl auf die
  übrigen Gruppen. Je Kuh und Tag gilt für jede Gruppe ohne eigenen Eintrag.
- **Überschneidung** je Tag und Gruppe: Gruppen-Eintrag vor „alle“, bei gleichem Bezug Milchwagen vor Roboter vor anderer
  Quelle, sonst der zuletzt erfasste.
- **Roboter-Tabelle** (Stand 25.12.2026, z. B. Lely Horizon „Melken – Herde gesamt“, „Roboter täglich“ oder eigene Vorlage; aus der „Herdenübersicht“ je Gruppe keine Milchmenge, dort fehlen Kühe): je Tag ein Eintrag für alle
  laktierenden mit Quelle `robot`; Menge = Milch gesamt − separierte Milch als Schätzung der Ablieferung, die Rohwerte und die
  Zahl der gemolkenen Kühe stehen dabei (`robot`). Milchwagen-Mengen gehen immer vor, auch später eingetragene. Solche Tage gelten nicht als
  fortgeschrieben, die Auswertung nennt sie „geschätzt (Roboter)“. Mehrere Roboter werden je Tag addiert, die Kühe nicht.
  Nicht übernommen werden der laufende Tag und Tage vor der ersten Fütterung in der App (Milch ohne Futterkosten).
  Erneutes Einlesen: gleiche Werte bleiben, geänderte ersetzen den alten Robotereintrag (Storno); Einträge von Hand bleiben.
  Die Kuhzahl ändert nie die Tierzahl der Gruppe, weil dort auch Tiere ohne Milch mitlaufen können. Hat sie sich geändert, seit
  die Tierzahl der laktierenden Gruppen zuletzt angepasst wurde (der Folgetag zählt noch dazu, weil der Roboter oft erst dann
  nachzieht), fragt die Startseite nach: „Tierzahl ändern“ oder „Passt so“ (gilt je Gerät bis zur nächsten Änderung). Verglichen
  wird nur die Änderung, nicht der Unterschied zur Gruppe. Mit mehreren Robotern gibt es keine Kuhzahl und keinen Hinweis.
- **Fett und Eiweiß** (`milk.analysed`, stornierbar, Stand 25.12.2026): Zeitraum, Bezug und Quelle wie bei der Milchmenge, immer beide Werte in %. Getrennt von der Menge, weil die Molkereiwerte
  oft später kommen; ein Formular, Menge oder Inhaltsstoffe dürfen fehlen. Vorrang je Tag: Eintrag der Gruppe vor „alle“, dann von Hand (Molkerei, dann andere) vor Roboter, dann zuletzt
  erfasst. Aus der Robotersoftware: Tabelle mit Datum, Fett und Eiweiß je Tag, Gruppe oder Kuh, nach Milchmenge gemittelt (Lely „Melken – Herde gesamt“, „Herdenübersicht“, „Kuh täglich“ oder
  die eigene Vorlage). Erneutes Einlesen: bis 0,03 Prozentpunkte Unterschied gilt als gleich. „Kuh täglich“ führt nur heute vorhandene Kühe und füllt deshalb nur fehlende Tage.
- **Fortgeschrieben:** Tage nach dem letzten Tag mit Eintrag einer Gruppe bekommen bis heute die Menge des letzten Tags,
  markiert als „vorläufig“ (wie beim Milchpreis). Lücken vor dem letzten Eintrag bleiben leer.
- **Tierzahl am Tag:** aus den Stammdaten-Änderungen der Gruppe, die letzte Änderung bis einschließlich dieses Tags
  (Europe/Berlin) zählt; keine gespeicherte Zahl. Archivierte Gruppen haben ab dem Tag des Archivierens 0 Tiere. Gruppen ohne Tiere
  bekommen keine Milch, auch keine fortgeschriebene, und zählen beim IOFC nicht mit (Stand 28.12.2026).
- **Milchpreis** (`milk.priceSet`, stornierbar): je Monat in ct/kg (Gesamtpreis mit allen Zuschlägen), rückwirkend eingebbar;
  Standardmonat ist der Vormonat. Ein späterer Eintrag für denselben Monat ersetzt den früheren. Monat ohne Preis: Preis des
  letzten früheren Monats, markiert „vorläufig“; ohne jeden früheren Preis kein Erlös. Haben andere Tage im Zeitraum einen Preis, zählen
  die Tage ohne Preis beim IOFC nicht mit, sonst stünden dort nur Kosten (Stand 28.12.2026).
- **IOFC** (Income over Feed Cost, Auswertung, Karte „IOFC“): je laktierender Gruppe Milcherlös − Futterkosten der Gruppe
  (Fütterungen und Zufütterung, inkl. Aufteilung gemeinsamer Vorlagen), je Kuh und Tag über die Tiertage bis heute. Der Milcherlös
  ist die Milchmenge je Tag × Milchpreis des Monats. **IOFC Herde** = Milcherlös aller Gruppen − Futterkosten der ganzen Herde
  (alle Gruppen einschließlich Jungvieh und Trockensteher, Verbrauch ohne Futteraufnahme und Verwurf); Jungvieh und Trockensteher
  haben nur Futterkosten, Weide ohne Preis. Ohne Milch oder ohne Milchpreis kein IOFC (Hinweis mit Knopf). Hinweise: Milchmenge
  fortgeschrieben (vorläufig), Milchpreis vorläufig, geschätzte Futterpreise, Milch nur für einen Teil der Tage. Mit Gruppenfilter nur diese
  Gruppe, kein IOFC der Herde.
- **IOFC-Tabelle** (Stand 17.12.2026, Vorbild Lely „Marge pro Kuh“): für „alle laktierenden“ (Summe der laktierenden Gruppen)
  oder eine laktierende Gruppe. Futter getrennt nach **Mischration** (Fütterungen aus dem Mischwagen, inkl. Anteil gemeinsamer
  Vorlagen) und **Zufütterung** (Station, Roboter, von Hand), je mit vorgelegter TM und Kosten; Weide ohne Preis und nicht in der
  TM. Spalten: **je Kuh und Tag** (÷ Tiertage), **je Tag** (÷ Tage im Zeitraum bis heute), **je 100 kg Milch** (÷ Milch × 100,
  ohne Milch kein Wert). Zeilen: laktierende Kühe (je Kuh 1, je Tag Ø Tierzahl), Milch, TM Mischration, TM Zufütterung,
  Milcherlös, Kosten Mischration, Kosten Zufütterung, IOFC. **Es zählen nur Tage mit Milch** (Stand 17.12.2026): je Gruppe ihre Tage mit Milch, für
  „alle laktierenden“ und IOFC Herde die Tage, an denen eine laktierende Gruppe Milch hat. Futterkosten, TM und Tiertage an
  Tagen ohne Milch (z. B. vor dem ersten Milch-Eintrag) bleiben außen vor; Hinweis „Milch nur für x von y Tagen“. Bei „alle laktierenden“ zusätzlich **IOFC Herde** über Tiertage,
  Tage und Milch der laktierenden Gruppen. „TM Mischration“ lässt sich je Futtermittel aufklappen. Verlauf: IOFC je Kuh und Tag
  je Tag im gewählten Zeitraum, y-Achse auf den Wertebereich, ohne Milch oder Preis eine Lücke, vorläufige Tage markiert.
- **Nur vollständige Tage** (Stand 23.12.2026): Für den IOFC zählt ein Tag nur, wenn er vorbei ist und die Gruppe von 0 bis 24 Uhr
  mit Futter abgedeckt war; der laufende Tag zählt nie. Für „alle laktierenden“ und die Herde müssen alle laktierenden Gruppen mit
  Milch an dem Tag vollständig sein. Kosten und TM einer Fütterung verteilen sich für den IOFC **nach Stunden auf die Zeit, für die sie
  reicht**: die gespeicherte Dauer (z. B. 48 h), bis zu 12 h länger, wenn die nächste Fütterung der Gruppe später kommt. Vorlagen nach
  Bedarf reichen bis zur nächsten Fütterung der Gruppe; die laufende verteilt sich bis jetzt, zählt aber nicht als vollständig. Überschneiden sich Fütterungen, wird nacheinander
  gefressen (Stand 25.12.2026, Regeln bei „Milch aus dem gefressenen Futter“). Das gilt für alle
  Gruppen, auch Jungvieh in der Herde. Die Karte „Futterkosten“ zählt weiter ganz am Tag der Fütterung.
- **IOFC Zukauf** (Stand 21.12.2026, Zeile unter dem IOFC, je laktierender Gruppe und für alle laktierenden): Milcherlös − Kosten nur
  der zugekauften Futtermittel (Mischration und Zufütterung). Eigenes Futter verursacht andere Kosten und zählt hier nicht. Welche
  Futtermittel eigene sind, steht am Futtermittel („Selbst erzeugt“, `homeGrown`, Standard aus = Zukauf); es gilt der aktuelle Stand,
  auch für frühere Fütterungen. Ist keines markiert, weist die Karte darauf hin.
- Eingabe in der Ansicht „Milch“ (Knopf „Milch eintragen“ in der Auswertung); Standardzeitraum ist gestern. Dort auch die
  Roboter-Tabelle: Datei wählen, Vorschau mit neuen, geänderten und ausgelassenen Tagen, dann „Einlesen“. Die Abweichung der Schätzung zum
  Milchwagen steht dabei, gerechnet nur über Abholungen, deren Tage alle einen Roboterwert haben.


## Technische Architektur

Die App ist eine installierbare Web-App (PWA), die komplett offline läuft und über GitHub Pages ausgeliefert
wird, später unter eigener Domain.

- **Darstellung am PC** (Stand 25.12.2026): Ab 1100 px Fensterbreite steht statt der Leiste unten eine Seitenleiste: Auswerten (Auswertung,
  Diagramme), Planen (Rationen, Lager und Reichweite), Stall (Füttern, Fütterungen, Protokoll), Betrieb (Stammdaten). Inhalte stehen in zwei
  festen Spalten. Gibt es Fütterungen, beginnt die App dort mit der Auswertung; Hinweise der Startseite zeigt ein Punkt bei „Füttern“. Beim
  Beladen und darunter gilt die Anordnung fürs Handy.
- **Rechenkern, Speicher, Ereignisform, Einheiten:** technische Regeln stehen in `CLAUDE.md`.
- **Daten:** Beim Start fordert die App dauerhaften Speicher an (`navigator.storage.persist()`). Während einer
  Fütterung bleibt der Bildschirm an (Wake Lock), wo der Browser es kann.
- **Updates** (Stand 29.11.2026): `version.json` und `sw.js` tragen je Datei einen Prüfwert (SHA-256, erzeugt von
  `tools/bump.py`, geprüft von `tests/release.test.js`). Der Service Worker übernimmt beim Installieren einer neuen
  Version unveränderte Dateien aus dem bisherigen Cache und lädt nur geänderte, mehrere gleichzeitig, und prüft sie
  nach. Liefert der Server noch alte Fassungen, schlägt die Installation fehl und die bisherige Version bleibt.
  „Aktualisieren“ wechselt danach sofort (nur ohne laufende Fütterung), sonst beim nächsten Öffnen der App.
- **Start:** Bis zum ersten Zeichnen zeigt `index.html` eine Startanzeige: was gerade passiert (App laden, dann
  Daten), eine Bewegung nach der Dauer des letzten Starts und wechselnde Sprüche (nur Deutsch, sonst neutraler Text). Sie wartet nie künstlich ab. Dieselbe Anzeige
  läuft beim Update, dort auf Wunsch des Nutzers mindestens 3 Sekunden, weil die neue Version oft schon im Hintergrund geladen ist. Die Dateien unter `src/` holt
  der Browser, wo er es kann, über eine feste Route direkt aus dem Cache der Version, ohne den Service Worker zu fragen. Ausgeliefert werden
  alle Skripte als eine Datei (`tools/build.js`, nur beim Veröffentlichen); ein Update lädt sie deshalb immer ganz.
- **Ereignismodell:** Bewegungsdaten sind unveränderliche Ereignisse; Zusammenführen heißt, fehlende Ereignisse
  übernehmen. Stammdaten-Änderungen werden ebenfalls als Ereignisse geführt und beim Abgleich bestätigt.
  Der aktuelle Stand der Stammdaten wird daraus je Feld berechnet: Es gilt die zuletzt erfasste Änderung, so dass
  Änderungen verschiedener Felder auf zwei Geräten beide erhalten bleiben. Stammdaten werden archiviert statt
  gelöscht; ein Futtermittel, das in einer aktiven Ration steckt, lässt sich nicht archivieren. Eine laufende
  Beladung arbeitet mit dem Stand von Ration und Futtermitteln beim Start. Ausnahme TS-Gehalt: Er lässt sich am
  Ladeschritt ändern, solange das Futtermittel noch einen offenen Schritt hat. Der neue Wert gilt dann für die
  ganze Fütterung dieses Futtermittels (offene Ziele werden neu gerechnet, geladenes FM mit dem neuen Wert in TM
  umgerechnet), wird mit altem und neuem Wert in der Fütterung festgehalten und gilt auch für künftige Fütterungen.
  Bei einer FM-Vorgabe ändert sich das FM-Ziel dadurch nicht, nur die TM.
- **Demo-Modus:** eigene Datenbank `omr-demo` und eigene localStorage-Schlüssel (`omr-demo-…`), umschaltbar in den
  Einstellungen. Beispieldaten mit Datum relativ zu heute (21 Tage Fütterungen bis gestern, Lager, Verwurf,
  Inventur), zurücksetzbar. Die echten Daten werden dabei nie berührt; die Kopfleiste ist im Demo-Modus braun
  und zeigt „DEMO“.
- **Darstellung:** hell, dunkel oder wie das System, je Gerät. Die App ist nicht zoombar (Bedienung mit
  Handschuhen und groben Fingern im Stall); Eingabefelder haben mindestens 16 px, damit iOS nicht hineinzoomt.
- **Datensicherung:** vollständige Sicherung als Datei ist Pflicht; die App zeigt das Alter der letzten Sicherung
  und erinnert daran. Einlesen geht ganz oder gar nicht: Lassen sich Stammdaten oder Lager mit den neuen Einträgen nicht
  berechnen, wird nichts übernommen (Stand 27.12.2026). Die Sicherung ist auch der Weg für den Umzug auf
  eine neue Adresse, weil die Daten an der Adresse der App hängen.

**Abgleich per Datei** (Stand 28.11.2026): Die Sync-Datei ist die vollständige Sicherung (alle Ereignisse,
versioniert). „Stand senden“ teilt sie, z. B. per WhatsApp; „Stand empfangen“ führt sie zusammen. Auf Android
kann die installierte App die Datei direkt aus dem Teilen-Menü empfangen (Web Share Target, Posteingang
`omr-share-inbox`). Jedes Gerät hat einen Namen (Stammdaten `device`, wird mit abgeglichen); die Meldung nach dem
Empfangen nennt, was von welchem Gerät neu ist.

**Konflikte bei Stammdaten:** Ändern zwei Geräte dasselbe Feld vom selben Ausgangswert aus auf verschiedene Werte,
ist das ein Konflikt. Es gilt die zuletzt erfasste Änderung; die App meldet den Konflikt, bis jemand ihn bestätigt
oder den anderen Wert wählt (Ereignis `masterdata.conflictResolved`, wird mit abgeglichen). Nacheinander
gemachte Änderungen und Änderungen verschiedener Felder sind kein Konflikt. Als nacheinander gilt eine Änderung, deren
Ausgangswert der zuletzt erfasste Wert ist, auch wenn das Feld diesen Wert früher schon einmal hatte (Stand 22.12.2026).
Ein offenes Formular speichert nur die Felder, die sich gegenüber dem Stand beim Öffnen geändert haben. Was der Abgleich
inzwischen gebracht hat, bleibt erhalten; dasselbe Feld wird als Konflikt gemeldet (Stand 24.12.2026).
Stornierte Änderungen zählen nicht als Konflikt (Stand 28.12.2026).

**Beschädigte Einträge** (Stand 28.12.2026): Scheitert die Berechnung von Stammdaten, Konflikten oder Lager an einzelnen gespeicherten Einträgen, übergeht die App diese und sagt, wie viele es sind.
Dasselbe gilt für Einlagerung, Umlagerung, Verwurf und Inventur ohne brauchbare Menge (fehlt, keine Zahl oder negativ) und für Fütterungen mit einer Menge, die keine Zahl ist (Stand 29.12.2026).
Sie bleiben gespeichert und im Abgleich, fehlen aber in der Sicherungsdatei, damit die sich wieder einlesen lässt.

**Doppelt erfasste Fütterung** (Stand 25.12.2026): Haben zwei Geräte innerhalb von 2 Stunden je eine Fütterung derselben Hauptgruppe
gespeichert (beide mit dem Mischwagen oder beide „Futter vorlegen“), fragt die Startseite nach, ob beide richtig sind. Eine stornieren oder „Beide
behalten“ (Ereignis `duplicate.confirmed`, gilt für alle Geräte). Von selbst ändert sich nichts. Gefragt wird nur nach Fütterungen der letzten 14 Tage.

**Automatischer Abgleich über einen Vermittlungsserver** (Stand 24.12.2026, Einstellungen →
Automatischer Abgleich; `src/core/relay.js`, `src/core/relaycode.js`, `src/app/relay-*.js`, `server/`):
- Der Server gibt verschlüsselte Pakete weiter, nummeriert sie fortlaufend und kann nichts lesen. Ab Werk aus.
- Jedes Gerät meldet sich mit eigenem Zugang an, das erste gilt als Besitzergerät. Neue Betriebe nur mit Einladungscode.
- **Betriebscode:** 28 Zeichen in Vierergruppen (128 Bit Zufall, zwei Prüfzeichen). Alle Schlüssel werden daraus abgeleitet. Ohne Code und
  ohne verbundenes Gerät sind die Daten auf dem Server nicht mehr lesbar; die Sicherung als Datei bleibt Pflicht.
- **Einrichten:** erstes Gerät mit Serveradresse und Einladungscode, danach zeigt es den Betriebscode. Weitere Geräte mit Adresse und
  Betriebscode; hat ein Gerät schon Einträge, fragt die App vor dem Zusammenführen nach. Im Demo-Modus aus.
- **QR-Codes:** Der Server zeigt auf einer Startseite, die nur am PC selbst zu sehen ist, Adresse und Einladungscode als Knopf „Diesen PC
  einrichten“ und als QR-Code für das erste Gerät. Den QR-Code zum Verbinden weiterer Geräte (Adresse und Betriebscode) zeigt nur die App, auf
  Tippen und eine Minute lang; er ist kein Link, damit der Betriebscode nicht in den Browserverlauf gerät. Gescannte Angaben bestätigt der Nutzer.
  Das Kamerabild bleibt auf dem Gerät.
- **Gerät verloren** (Stand 25.12.2026): „Neuer Betriebscode“ holt zuerst alles vom Server und ersetzt dann dort den Betrieb. Alle anderen Zugänge und die
  alten Pakete sind weg, das Gerät schickt seinen Bestand mit dem neuen Schlüssel neu. Die übrigen Geräte melden „neuer Betriebscode“ und werden damit
  neu verbunden; ihre offenen Einträge gehen dann mit. Der alte Code legt auch keinen neuen Betrieb mehr an. Was auf dem verlorenen Gerät gespeichert
  ist, bleibt dort lesbar. Für den Ordnerabgleich gilt der neue Code nicht: Dort muss der Nutzer das Gerät selbst entfernen (z. B. in Syncthing), sonst
  bekommt es weiter alle Einträge. Die App weist darauf hin.
- **Daten auf dem Server löschen:** eigener Knopf mit Rückfrage, beendet den Abgleich auf allen Geräten. Die Daten auf den Geräten bleiben.
- Den Server für einen Windows-PC lädt man in der App herunter (ZIP, bei jeder Veröffentlichung aus `server/` gepackt).
  Er läuft dort als Symbol neben der Uhr ohne offenes Fenster (`tray.ps1`, Windows-Bordmittel, Stand 30.12.2026): grün = läuft, grau = startet, rot = läuft nicht.
  Menü: Startseite, Adresse kopieren, neu starten, mit Windows starten, Updates, beenden. Fällt der Server aus, startet ihn das Symbol neu.
- **Server aktualisieren** (Vorgabe des Nutzers, 30.12.2026: niemand soll von Hand löschen oder kopieren): Der heruntergeladene Server installiert sich in einen
  festen Ordner (`%LOCALAPPDATA%\OpenMixedRation Server`). Einen älteren Server beendet er und übernimmt Zugang, Daten und Autostart. Danach fragt er kurz nach
  dem Start und täglich bei der Adresse, von der auch die App kommt, nach einer neuen Fassung und installiert sie von selbst; im Menü abschaltbar. Übertragen
  werden dabei keine Betriebsdaten. Vorher werden Prüfsumme und Dateien geprüft. Antwortet der Server danach nicht, kommt die vorige Fassung zurück und
  die fehlerhafte wird nicht noch einmal versucht.
- **Wann:** beim Start, beim Zurückkehren, 3 Sekunden nach jeder Änderung, sonst jede Minute, solange die App sichtbar ist. Steht der Cursor
  in einem Feld, wird erst danach neu gezeichnet. Eine laufende Beladung rechnet mit ihrem Stand vom Start weiter.
- **Hinweise auf der Startseite** nur bei fehlender Erlaubnis für das lokale Netz, neuem Betriebscode, unbekanntem Betrieb, neuerem Format, Uhr ab 2 Minuten falsch
  oder über 24 Stunden ohne Abgleich mit offenen Einträgen. Beim Beladen keiner.
- **Server suchen:** Antwortet ein Server im eigenen Netz zweimal nicht, sucht die App ihn, höchstens einmal pro Stunde, nicht beim Beladen und
  nicht über Mobilfunk, sonst per Knopf: zuerst über den Namen des PCs und seine letzten Adressen, dann im selben Adressbereich (/24). Er muss
  beweisen, dass er dieses Gerät kennt, bevor es seinen Zugang schickt. Bei https mit Domain entfällt die Suche.
- Ohne https nur im eigenen Netz (private Adressen, `.local`); das geht in Chrome und Edge nach einmaliger Erlaubnis.
- **Ablauf:** erst holen und speichern, dann merken, dann eigene neue Einträge senden. Nach einem Abbruch fehlt nichts und nichts ist doppelt.
- Neueres Paketformat: Das Gerät hält davor an, bis die App aktualisiert ist, und sendet Eigenes weiter. Unlesbare Pakete werden übergangen
  und gemeldet.
- Ist der Bestand auf dem Server neu oder zurückgesetzt, schicken die Geräte alles, was dort fehlt. Nach dem Wiederherstellen aus einer
  Sicherung braucht der Server eine neue Bestandskennung.

**Sync-Ziele** (alle mit demselben versionierten, optional verschlüsselten Format; niemand wird gebunden):

| Sync-Ziel | Für wen | Stufe |
| --- | --- | --- |
| Sync-Datei teilen (WhatsApp, Mail) | alle | 2 |
| Ordner auf dem PC, automatisch (Desktop-Chrome) | Stall-PC | 2 |
| eigene Cloud per WebDAV (Nextcloud, NAS) | Selbstverwalter | 2 |
| Vermittlungsserver, automatisch, Ende-zu-Ende-verschlüsselt (Beta: Webhosting in Deutschland) | Handys und PC | Beta |
| Hof-Server im eigenen Netz, liefert die App selbst aus | Bastler | 4 |
| EU-Cloud als bezahlter Dienst, Ende-zu-Ende-verschlüsselt | normale Nutzer | später |

**Technische Risiken:** Gelöschte Browserdaten (Gegenmittel: dauerhafter Speicher, Sicherungserinnerung). Eine
https-Seite erreicht einen http-Server im Hofnetz nur in Chrome und Edge und nur mit Erlaubnis des Nutzers; andere
Browser brauchen dort HTTPS. FTP ist aus dem Browser nicht möglich; WebDAV nur mit CORS-Freigabe.

### Mehrsprachigkeit (Stand 29.12.2026)

- Nicht jeder, der auf dem Betrieb füttert, spricht Deutsch. Die Sprache gilt deshalb je Gerät (Einstellungen → App und Anzeige), nicht für den
  Betrieb. Sie wird nicht abgeglichen.
- Deutsch ist die Ausgangssprache. Fehlt eine Übersetzung, erscheint der deutsche Text.
- Reihenfolge: zuerst alles, was man beim Füttern braucht (Startseite, Beladen, Entladen), danach Lager, Rationen, Auswertungen und Einstellungen.
  Bisher auf Englisch: alles rund um das Füttern, also Startseite mit ihren Hinweisen, Mischwagen von „Neue Beladung“ bis zum Speichern,
  „Futter vorlegen“, Verwurf und TS-Messung, dazu die Liste der Fütterungen, ihre Einzelheiten, Korrigieren, Nachtragen und Stornieren sowie das Protokoll,
  dazu das Lager mit Chargen, Silos, Reichweite, Vorratszielen und Verbrauch eintragen, die Auswertungen mit
  Diagrammen, Milch und Wetter, die Einstellungen mit Abgleich und Suche, die Stammdaten und die Ersteinrichtung.
  Seit 0.200.0 auch Rationen, Nährstoffe, Mischfutter und Vorschläge. Deutsch bleiben Versionshinweise, die festen Hauptkategorien, die Namen
  aus den Vorlagen und das Rationsblatt als PDF: Es ist für Beratung und Unterlagen, und seine Schrift kennt nur westeuropäische Zeichen.
- Polnisch und Rumänisch haben denselben Umfang. Alle drei Sprachen hat noch niemand gegengelesen, der sie spricht und füttert. Die App kennzeichnet
  sie bei der Auswahl als ungeprüft.
- Zahlen stehen in jeder Sprache mit Komma und Tausenderpunkt, passend zum Ziffernblock. „2.500“ darf nie als 2,5 gelesen werden.
- Namen und Anweisungen, die der Betrieb selbst eingibt, übersetzt die App nicht.
- Übersetzt wird in einer Datei je Sprache, siehe `docs/uebersetzen.md`.
- Wer die App in einer anderen Sprache nutzt, kann die Texte am Gerät prüfen: „Passt“ oder „Verbessern“. Zuerst kommen die Begriffe, bei denen
  die Übersetzung am unsichersten ist (Futterreste, Ration, FM, TM, Mischration, Mischfutter), mit kurzer Erklärung, danach die wichtigsten Texte beim
  Füttern, alle übrigen über die Suche. Niemand muss alles prüfen: Auch ein einzelner Begriff lässt sich verbessern und senden, der Rest bleibt unberührt. Bei ungeprüften Sprachen lädt eine Karte auf der Startseite dazu ein. Vorschläge bleiben auf dem Gerät und gelten dort
  nicht sofort, damit ein Irrtum nicht zu einer Fehlbeladung führt. Verschickt wird nur, was der Nutzer selbst teilt: Texte der App, Sprache und
  Version, keine Betriebsdaten.

## Datenmodell

| Objekt | Art | Wichtige Felder |
| --- | --- | --- |
| Betrieb | Stammdaten | Betriebs-ID, Name, Geräte, Waagenmodus, Waagenschritt |
| Futtergruppe | Stammdaten | Name, Tierzahl |
| Futtermittel | Stammdaten | Name, Kategorie, TS-Gehalt, Lagerführung, Standardpreis |
| Futtermittelkategorie | Stammdaten | Name, übergeordnete Kategorie; Hauptkategorien fest |
| Ration | Stammdaten | Gruppe, Start, Ende, Restfutter-Zuschlag, Standardabstand in Stunden, übliche Fütterungszeiten, Positionen, Beladereihenfolge, Übergang in Tagen |
| Rationsposition | Stammdaten | Futtermittel, Kategorie mit aktiven Futtermitteln und Min/Max, oder Ration als Baustein; Menge mit Bezug |
| Beladeschritt | Stammdaten | Position, Art (Laden, Anweisung, Zeit), Menge (fest, Bereich, Rest), Text, Zeitziele |
| Silo | Stammdaten | Name, Art, Kapazität, wetteroffen, optional Maße (Länge, Breite, Höhen, Anschnitt, Dichte) |
| Charge eingelagert | Ereignis | Futtermittel, Silo, Menge FM, Stückzahl, TS-Gehalt, Preis €/t, Datum |
| Fütterung abgeschlossen | Ereignis | Gruppen, Tierzahl, Zuschlag, Schritte mit Soll/Ist/TS, Waagenstände mit Zeitstempel, Chargen |
| Rückwiegung | Ereignis | Gruppe, Datum, Restmenge |
| TS-Messung | Ereignis | Futtermittel, optional Lager, Nass- und Trockengewicht oder Wert (Labor, Schätzung mit Grund), gültig ab |
| Inventur | Ereignis | Silo oder Charge, gezählte Menge |
| Verwurf | Ereignis | Charge oder Silo, geschätzte Menge, Grund, optional laufende Fütterung |
| Preisänderung | Ereignis | Charge, neuer Preis, vorläufig/endgültig |
| Storno, Korrektur | Ereignis | Verweis auf das Ereignis, Grund |
| Stammdaten-Änderung | Ereignis | Objekt, Feld, alter und neuer Wert, Gerät |

## Ausbaustufen

1. **Grundgerüst:** Repository, Rechenkern mit Tests, lauffähige Web-App auf GitHub Pages.
2. **Stufe 1 – Fütterung und Lager:** Gruppen, Futtermittel, Rationen mit allen Bezügen, Kategorie-Positionen,
   Beladereihenfolge, Erfassung je Schaufel in beiden Waagenmodi, Ration kopieren, Historie mit Storno, freie
   Fütterung, Nachbuchung, Silos, Chargen mit Preis, FIFO, Verwurf, Auswertungen in FM und TM, Reichweite,
   Sicherung als Datei mit Erinnerung.
3. **Stufe 2 – Mehrere Geräte und TS:** Abgleich per Sync-Datei, Ordner, WebDAV; TS-Messung mit Erinnerung.
   Stand 01.12.2026: erledigt bis auf WebDAV.
4. **Stufe 3 – Erweiterte Fütterung:** kombinierte Fütterung, Ration als Baustein, Futterreste mit Austausch,
   Beladestatistik mit Zeiten, Rückwiegen, Kraftfutterstation, Weide, Rationsübergang, Silomaße.
   Stand 01.12.2026: erledigt sind kombinierte Fütterung, Ration als Baustein (über Reste von Mischrationen),
   Futterreste (höchstens Details offen), Beladestatistik (erste Version), Kraftfutterstation, einfache Weide und
   Silomaße, Rückwiegen (Reste als „gewogen“), Rationsübergang (24.12.2026). Weide wirkt auf die
   Ration (24.12.2026). Offen: Austauschfaktor, Bedarf nach Alter der Tiere.
5. **Stufe 4 – Hof-Server** für Windows, Linux und Raspberry Pi mit Dashboard; CSV-Import für Futtermittel (nachrangig).
6. **Später:** Nährstoffbewertung, Rationsberechnung, Berater, Herdenmanagement, Wetter, Rollen und Rechte,
   Community-Datenbank, Rationskosten, eigene Domain, EU-Cloud, Waagenanbindung.

## Open Source

Lizenz und Datenquellen: siehe `CLAUDE.md`. Für Beiträge anderer gilt die Beitragsvereinbarung in `CONTRIBUTING.md`
(Zustimmung durch Einreichen, dazu ein Häkchen im Pull Request), damit zusätzliche Lizenzmodelle möglich bleiben.

## Aufbau der Einstellungen

Die erste Seite ist das Inhaltsverzeichnis: sechs Bereiche mit ihrem aktuellen Stand in einer Zeile, orange, wenn dort etwas zu tun ist (Konflikte, Sicherung fällig, neue Version).
Beladen und Füttern, Betrieb, Abgleich und Sicherung, Wetter, App und Anzeige, Über und Datenschutz. „Alle Daten löschen“ steht ganz unten im letzten Bereich.
Die Suche oben findet einzelne Einstellungen auch über Alltagswörter (feste Liste, `settings-search.js`) und springt zur Stelle. Jeder neue Schieber braucht dort einen Eintrag.
Eigenschaften einer Tiergruppe gehören nicht hierher, sondern zur Gruppe in den Stammdaten.

## Höchstmengen je Futter (Einstellungen)

Stand 27.12.2026, `src/core/mixrules.js`, gespeichert als Stammdaten `setting`/`foodLimits` (gilt für alle Geräte):

- Je Futter bis zu drei Grenzen für Milchkühe: kg FM je Kuh und Tag, % der TM der ganzen Ration, % im Mischfutter. Sie gelten beim Vorschlag für die Mengen, bei der Mischfutter-Empfehlung und beim Ersetzen oder Prüfen von Futter.
- Vorgaben nur mit Quelle (LfL Bayern, Gruber Tabelle 2026, LKV Sachsen, DLG, UFOP). Nennt die Quelle Empfehlung und erprobte Höchstmenge, gilt die erprobte; bei Biertreber und Kartoffeln (nass, ohne Struktur) die obere
  Empfehlung. Futter ohne Quelle steht ohne Zahl in der Liste und kann einen eigenen Wert bekommen.
- Die Höchstanteile der Gruber Tabelle für Kraftfutter gelten für Kälber und werden nicht verwendet.
- Gespeichert werden nur Abweichungen von der Vorgabe, eine gelöschte Grenze als `null`. Zurücksetzen geht je Futter oder für alle.
- Alles Futter zählt zusammen; Mischfutter mit bekannter Zusammensetzung zählt mit seinen Bestandteilen. Zugeordnet wird nach dem Tabelleneintrag, sonst nach dem Namen.
- Liegt die Ration schon über einer Grenze, bleibt sie, wie sie ist, bekommt aber nichts davon dazu. Eigene Grenzen je Gruppe gelten zusätzlich.

## Nährstoff-Richtwerte (Einstellungen)

Stand 27.12.2026, `src/core/nutrientguide.js`, gespeichert als Stammdaten `setting`/`nutrientGuide` (gilt für alle Geräte):

- Laktierende in vier Gruppen: Struktur, Stärke und Zucker; Eiweiß im Pansen und Fett; Mengenelemente (Grundwert je kg TM und Wert je kg Milch); Spurenelemente (Empfehlung). Trockensteher: alle Phasen, frühe Zeit, Vorbereitung, eine Ration.
- Vorgaben sind die oben genannten Richtwerte mit ihren Quellen. Gespeichert werden nur Abweichungen; Zurücksetzen geht je Gruppe oder für alle.
- Sie gelten für die Bewertung, den Vergleich, die Silage-Prüfung und alle Vorschläge. Die Milchschätzung und die Milch aus der gemessenen Futteraufnahme hängen nicht daran.
- Jedes Feld braucht einen Wert. Ein Mineralstoff mit zweimal 0 wird nicht geprüft.
- Nicht änderbar: gesetzliche Höchstgehalte an Spurenelementen und die Kalzium-Obergrenze für Trockensteher nach der DCAB.

## Grenzwerte (Einstellungen)

Unter Einstellungen → Beladen und Füttern (Toleranzen, Waage, Restfutter-Regelung, Bewertung) und → Betrieb (TS der Mischung, Lagerdichte), als Stammdaten `setting`/`thresholds` (gilt für alle Geräte):

- Toleranz beim Beladen und beim Entladen, je getrennt unter und über Soll (Vorgabe je 5 %, beim Beladen unter Soll 2 %; 0–30 %).
- Bewertung der Abweichung: Grenzen für sehr gut / gut / mittel / schlecht (Vorgabe 1 / 3 / 5 / 7 %), aufsteigend.
- Waagenschritt (Vorgabe 5 kg) und Feinwaage-Grenze (Vorgabe 10 kg, 0 = nie).
- Restfutter-Regelung: Anzahl Fütterungen für das Mittel N (Vorgabe 3), größte Änderung des Zuschlags je
  Fütterung (Vorgabe 2 Prozentpunkte), Vorschlag zur Rationsanpassung ab X Prozentpunkten Abweichung vom Ziel
  (Vorgabe 5) bei M Fütterungen in Folge (Vorgabe 3).

Eine laufende Beladung behält die Werte von ihrem Start. Ältere Fütterungen werden mit den aktuellen
Bewertungsgrenzen eingefärbt; die gespeicherten Ist- und Sollwerte ändern sich dadurch nicht.
