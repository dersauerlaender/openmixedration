// Versionshinweise: was sich für die Nutzer geändert hat, neueste zuerst. Bei jeder Version einen Eintrag ergänzen
// (prüft tests/release.test.js). Kurz und in Alltagssprache, aus Sicht des Füttern.

/** @type {{version:string, date:string, items:string[]}[]} */
export const CHANGELOG = [
  { version: '0.203.1', date: '2026-12-30', items: [
    'Ballen: Änderst du beim Vorlegen ein geschätztes Ballengewicht, rechnet der Bestand der Charge jetzt mit. Vorher blieb die eingelagerte Menge beim alten Gewicht stehen und 2 Ballen zu 600 kg konnten als über 2.000 kg im Lager stehen. Beim Einlagern gewogene Ballen und Inventuren bleiben, wie sie sind.',
    'In der Charge steht jetzt „von Hand gesetzt“, wenn du das Ballengewicht selbst eingetragen hast.',
  ] },
  { version: '0.203.0', date: '2026-12-30', items: [
    'Der Server auf dem Windows-PC aktualisiert sich jetzt selbst, einmal am Tag oder über „Jetzt nach Updates suchen“ im Menü des Symbols. Startet eine neue Fassung nicht, kommt die vorige zurück. Abschalten geht im selben Menü.',
    'Einmalig für bestehende Server: neu herunterladen (Einstellungen → Automatischer Abgleich → „Server auf dem Windows-PC aktualisieren“), entpacken und „start-windows.bat“ öffnen. Der neue Server beendet den alten, auch mit schwarzem Fenster, und übernimmt alles. Die Geräte bleiben verbunden, von Hand löschen oder kopieren musst du nichts.',
  ] },
  { version: '0.202.1', date: '2026-12-30', items: [
    'Server auf dem Windows-PC: Fehlt PHP, genügt für die Installation jetzt ein Klick auf „Ja“. Vorher musste man in einem schwarzen Fenster noch eine Zustimmung eintippen.',
  ] },
  { version: '0.202.0', date: '2026-12-30', items: [
    'Server auf dem Windows-PC: Er läuft jetzt als Symbol neben der Uhr, das schwarze Fenster entfällt. Grün heißt läuft, rot heißt läuft nicht. Im Menü: Startseite mit QR-Code, Adresse kopieren, neu starten, mit Windows starten und beenden. Fällt der Server aus, startet er von selbst neu.',
    'Umstieg: das schwarze Fenster schließen, den Server neu herunterladen, die Dateien im alten Ordner überschreiben und „start-windows.bat“ öffnen. Einstellungen, verbundene Geräte und ein eingerichteter Autostart bleiben.',
  ] },
  { version: '0.201.3', date: '2026-12-30', items: [
    'Auswertung: Mischgenauigkeit und Beladestatistik sind jetzt eine Karte. Je Futtermittel siehst du die Abweichung mit Vorzeichen, als Betrag in Farbe und den Anteil bis 3 %, dazu die Beladedauer.',
    'Mit gewählter Gruppe zählen je Futtermittel und bei den Schaufeln jetzt auch Fütterungen, bei denen die Gruppe nur mitgefüttert wurde.',
  ] },
  { version: '0.201.2', date: '2026-12-30', items: [
    'Beladestatistik und Schaufeln stehen jetzt in der Auswertung, am Handy als Zeilen zum Aufklappen. Unter Diagramme sind nur noch die Diagramme.',
  ] },
  { version: '0.201.1', date: '2026-12-30', items: [
    'Übersetzung prüfen: Die unsichersten Begriffe stehen jetzt ganz oben, mit kurzer Erklärung. Du musst nicht alles prüfen, auch ein einzelner verbesserter Begriff lässt sich senden.',
  ] },
  { version: '0.201.0', date: '2026-12-30', items: [
    'Neu: der Mischindex. 100 heißt, das Verhältnis der Futtermittel stimmt genau, auch wenn insgesamt mehr oder weniger geladen wurde. Ist ein Futtermittel 10 % zu knapp, sind es 90, fehlt eines ganz, ist er 0. Er rechnet immer mit den genauen Mengen.',
    'Vor dem Beladen siehst du, welcher Mischindex mit den Stufen deiner Waage höchstens möglich ist. Danach stehen der erreichte Wert sowie das knappste und das reichlichste Futtermittel in der Übersicht und in der gespeicherten Fütterung, auch bei alten Fütterungen.',
    'Auswertung und Diagramme: Mischindex im Mittel und als Verlauf.',
  ] },
  { version: '0.200.1', date: '2026-12-30', items: [
    'Polnisch, Rumänisch und Englisch: Unsichere Fachbegriffe in ganzen Sätzen gegengeprüft und verbessert, zum Beispiel beständige Stärke, Feinwaage, Mischration, Siloschlauch und Höchstpreis frei Hof.',
  ] },
  { version: '0.200.0', date: '2026-12-30', items: [
    'Englisch, Polnisch und Rumänisch: Rationen, Nährstoffe, Mischfutter und Vorschläge sind jetzt übersetzt. Deutsch bleiben die Versionshinweise, das Rationsblatt als PDF und die Namen von Futter und Gruppen.',
  ] },
  { version: '0.199.1', date: '2026-12-30', items: [
    'Beladen: Die Abweichung in Prozent bezieht sich jetzt wie beim Entladen auf das angezeigte, auf die Waage gerundete Ziel, auch je Futtermittel in der Übersicht danach. Die Gesamtsumme, die gespeicherte Fütterung und die Auswertung rechnen weiter genau.',
  ] },
  { version: '0.199.0', date: '2026-12-30', items: [
    'Englisch, Polnisch und Rumänisch: Einstellungen, Abgleich, Stammdaten und Ersteinrichtung sind jetzt übersetzt.',
  ] },
  { version: '0.198.1', date: '2026-12-30', items: [
    'Entladen: Die Abweichung in Prozent bezieht sich jetzt auf das angezeigte, auf die Waage gerundete Ziel. Zeigt die App 70 kg an und du entlädst 70 kg, steht dort keine Abweichung mehr, auch wenn genau 72 kg gerechnet waren.',
    'Entladen: Ziel und Rest werden jetzt auf die eingestellte Stufe der Waage gerundet. Bisher waren es immer 5 kg.',
  ] },
  { version: '0.198.0', date: '2026-12-30', items: [
    'Englisch, Polnisch und Rumänisch: Auswertung, Diagramme, Milch und Wetter sind jetzt übersetzt.',
  ] },
  { version: '0.197.0', date: '2026-12-30', items: [
    'Englisch, Polnisch und Rumänisch: Das Lager ist jetzt übersetzt, mit Chargen, Silos und Restlänge, Reichweite, Vorratszielen, Kalenderterminen und Verbrauch eintragen.',
  ] },
  { version: '0.196.0', date: '2026-12-30', items: [
    'Englisch, Polnisch und Rumänisch: Das Protokoll im Verlauf ist jetzt übersetzt, mit Filtern, Einträgen und Storno.',
  ] },
  { version: '0.195.0', date: '2026-12-30', items: [
    'Englisch, Polnisch und Rumänisch: Jetzt sind auch die Liste der Fütterungen im Verlauf, die Einzelheiten einer Fütterung sowie Korrigieren, Nachtragen und Stornieren übersetzt.',
  ] },
  { version: '0.194.0', date: '2026-12-29', items: [
    'Gesundheitsindex: Unter „So entsteht der Index“ kannst du jetzt nachlesen, wie er gerechnet wird: Schritte, Punkte je Wert, deine Ration nachgerechnet, was Fachstellen belegen, was wir selbst festgelegt haben, Grenzen und Quellen. Zu finden bei der Bewertung der Ration und bei den Nährstoff-Richtwerten.',
  ] },
  { version: '0.193.0', date: '2026-12-29', items: [
    'Reichweite: Nach einem Rationswechsel oder am Ende eines Übergangs sprang die Reichweite, weil im Verbrauch noch die alte Menge steckte. Jetzt rechnet die App 7 Tage lang mit der neuen Ration, aber nur bei Futtermitteln, deren Menge sich geändert hat. Unter „Rechnung“ steht, ab wann wieder der tatsächliche Verbrauch zählt.',
  ] },
  { version: '0.192.6', date: '2026-12-29', items: [
    'Rationsübergang: Beginnt eine neue Ration, während der vorige Übergang noch läuft, erinnert die App jetzt auch an die TS-Messung der Futtermittel, die nur noch aus der ältesten Ration kommen.',
  ] },
  { version: '0.192.5', date: '2026-12-29', items: [
    'Beladen im Querformat: links steht die Zielmenge, rechts das Ziffernfeld. Vorher war die Zielmenge verdeckt.',
    'Große Schrift am Handy: Zielmenge beim Beladen, Reiter, Knöpfe und Tabellen passen jetzt auf den Bildschirm.',
    '＋-Menü im Querformat: zweispaltig, damit alle Einträge erreichbar sind.',
  ] },
  { version: '0.192.4', date: '2026-12-29', items: [
    'Demo: Der Gesundheitsindex zählt Gras jetzt als Grobfutter (vorher 0 %). Eine schon geöffnete Demo dafür in den Einstellungen zurücksetzen.',
  ] },
  { version: '0.192.3', date: '2026-12-29', items: [
    'Sprache: Auch Englisch ist jetzt als ungeprüft gekennzeichnet. Wer die App auf Englisch nutzt, wird auf der Startseite zum Prüfen der Übersetzung eingeladen.',
  ] },
  { version: '0.192.2', date: '2026-12-29', items: [
    'Reichweite: Fressen mehrere Gruppen dasselbe Futter zu verschiedenen Zeiten oder in anderem Takt, war der Verbrauch je Tag zu klein und die Reichweite zu lang. Jetzt rechnet die App jede Gruppe für sich; unter „Rechnung“ siehst du den Verbrauch je Gruppe.',
    'Reichweite: Bei Ballen nach Bedarf, die etwa 5 Tage reichen, war der Verbrauch kurz nach dem Vorlegen zu hoch. Auch das stimmt jetzt.',
    'Silo: Wurde am Tag vor dem Nachfüllen gemessen und ist die alte Charge inzwischen leer, konnte die Lagerdichte viel zu hoch sein. Das ist behoben.',
  ] },
  { version: '0.192.1', date: '2026-12-29', items: [
    'Sprache: Die englischen Texte wurden mit einem zweiten Übersetzungsprogramm gegengeprüft und an 36 Stellen verbessert. Zum Beispiel heißt ein Futtermittel jetzt „feed ingredient“, damit es niemand mit einer Fütterung verwechselt.',
  ] },
  { version: '0.192.0', date: '2026-12-29', items: [
    'Update: Der Schlepper mit den Sprüchen fährt jetzt auch, während ein Update geladen wird. Zu sehen ab dem nächsten Update nach diesem.',
  ] },
  { version: '0.191.4', date: '2026-12-29', items: [
    'Demo: Alle Futtermittel haben jetzt Beispiel-Nährstoffe und Preise. Damit zeigt die Demo auch Milch aus dem Futter, Rationsbewertung und IOFC. Eine schon geöffnete Demo dafür in den Einstellungen zurücksetzen.',
  ] },
  { version: '0.191.3', date: '2026-12-29', items: [
    'Lager: „TS messen“ und die Restlänge des Silos stehen jetzt direkt im ＋-Menü.',
    'Lager, Karte „Silos“: Ein Tipp auf das Silo öffnet „Restlänge messen“.',
  ] },
  { version: '0.191.2', date: '2026-12-29', items: [
    'Diagramme am Handy: Das Diagramm steht jetzt oben, Zeitraum und Werte darunter. Gespeicherte Ansichten bleiben ganz oben.',
  ] },
  { version: '0.191.1', date: '2026-12-29', items: [
    'Vorschläge für Mengen: War in der Ration zu wenig Faser bei wenig Stärke, kam manchmal „findet die App nichts Besseres“, obwohl es eine bessere Mischung gab. Das ist behoben.',
    'Vorschläge für Mengen: Fehlte der Zuckergehalt eines Futters, rechnete die App teils mit zu wenig Faser und verwarf den Vorschlag danach selbst. Auch das ist behoben.',
    'Vorschläge für Mengen: Bei 20 und 50 % Änderung prüft die App jetzt auch kleine Änderungen beim Kraftfutter am Roboter und findet öfter bessere Mischungen.',
  ] },
  { version: '0.191.0', date: '2026-12-29', items: [
    'Start: Die App startet deutlich schneller, weil sie jetzt aus einer großen statt aus rund 190 kleinen Programmdateien besteht. Dafür lädt jedes Update das ganze Programm neu.',
  ] },
  { version: '0.190.1', date: '2026-12-29', items: [
    'Fütterung im Verlauf: Bei freien Kategorien stehen jetzt ihr Name und die geladenen Futtermittel mit Menge, auch bei älteren Fütterungen.',
  ] },
  { version: '0.190.0', date: '2026-12-29', items: [
    'Start: Beim Öffnen fährt jetzt ein Schlepper über den Bildschirm und zeigt, wie weit die App geladen ist. Darunter steht, was gerade wirklich passiert; der Spruch darüber ist nur Spaß.',
    'Start: Chrome und Edge holen die Dateien der App nun direkt aus dem Speicher des Geräts, das spart beim Start im Test rund ein Zehntel der Zeit, nach längerer Pause aber kaum etwas.',
  ] },
  { version: '0.189.6', date: '2026-12-29', items: [
    'Fütterung korrigieren und nachtragen: Bei mitgefütterten Gruppen zeigte die Vorschau eine viel zu hohe Abweichung, zum Beispiel +7,5 statt +0,4 %. Gespeichert wurde richtig.',
  ] },
  { version: '0.189.5', date: '2026-12-29', items: [
    'Fütterung korrigieren: Der Grund steht jetzt oben, und die Seite heißt „Korrigieren“ statt „Nachtragen“.',
    '„Ballen vorgelegt“ erscheint in Grün statt in Warnfarbe, in der Rationsliste steht „Futter“ statt „Fm.“.',
  ] },
  { version: '0.189.4', date: '2026-12-29', items: [
    'Kleine Links wie „Rationen ›“, „Lager ›“ und „Ration ändern ›“ haben jetzt eine größere Tippfläche und lassen sich mit Handschuhen besser treffen.',
  ] },
  { version: '0.189.3', date: '2026-12-29', items: [
    'Startseite: Bei „Futter vorlegen“ steht jetzt „fällig“, wenn das Futter wahrscheinlich aufgebraucht ist, wie beim Mischwagen.',
  ] },
  { version: '0.189.2', date: '2026-12-29', items: [
    'Ration ändern aus „Neue Beladung“: Ein Hinweis erklärt, warum die Mengen dort anders sind (Restfutter-Zuschlag, mitgefütterte Gruppen).',
  ] },
  { version: '0.189.1', date: '2026-12-29', items: [
    'Neue Beladung: Der Startknopf nennt gleich die Gesamtmenge. Die Waagenart steht jetzt unter den Zielgewichten.',
  ] },
  { version: '0.189.0', date: '2026-12-29', items: [
    'Auswertung am Handy viel kürzer: Futterkosten, IOFC, Mischgenauigkeit und die übrigen Karten stehen als Zeile mit ihrem Ergebnis da. Antippen zeigt die Einzelheiten. Am PC bleibt alles offen.',
  ] },
  { version: '0.188.3', date: '2026-12-29', items: [
    'Futterkosten: Fehlt für einen Teil des Futters der Preis, steht jetzt „ab …“ davor, und beim IOFC der Hinweis, dass er zu hoch ist. Die Ration nennt das Futtermittel ohne Preis.',
  ] },
  { version: '0.188.2', date: '2026-12-29', items: [
    'Reichweite: Tage, Leer-Datum, Verbrauch und Bestand stehen jetzt ganz oben, die Entnahmen darunter.',
    'Lager: Halbe Ballen stehen mit Komma statt Punkt.',
  ] },
  { version: '0.188.1', date: '2026-12-29', items: [
    'Fütterung korrigieren: Wurde die Ration seit der Fütterung geändert, rechnete die Korrektur mit der heutigen Ration und zeigte dadurch falsche Abweichungen. Jetzt gilt die Ration, mit der gefüttert wurde.',
  ] },
  { version: '0.188.0', date: '2026-12-29', items: [
    'Sprache: Wer die App auf Polnisch, Rumänisch oder Englisch nutzt, kann die Übersetzung jetzt direkt am Handy prüfen: Text bestätigen oder verbessern und die Vorschläge selbst verschicken. Bei Polnisch und Rumänisch lädt eine Karte auf der Startseite dazu ein, sonst geht es über Einstellungen → App und Anzeige.',
  ] },
  { version: '0.187.0', date: '2026-12-29', items: [
    'Sprache: Die TS-Messung gibt es jetzt auch auf Englisch, Polnisch und Rumänisch, mit Anleitung für jedes Verfahren. Polnisch und Rumänisch sind weiter ungeprüft.',
  ] },
  { version: '0.186.1', date: '2026-12-29', items: [
    'Sprache: Die polnischen und rumänischen Texte wurden mit einem zweiten Übersetzungsprogramm gegengeprüft und an rund 30 Stellen verbessert, zum Beispiel „Entladen bis“. Von einem Menschen gegengelesen sind sie weiterhin nicht.',
  ] },
  { version: '0.186.0', date: '2026-12-29', items: [
    'Sprache: Alles rund um das Füttern gibt es jetzt auch auf Polnisch und Rumänisch. Beide Übersetzungen sind noch ungeprüft und in der Auswahl mit * gekennzeichnet. Wer eine der Sprachen spricht und füttert, kann beim Gegenlesen helfen.',
  ] },
  { version: '0.185.1', date: '2026-12-29', items: [
    'Silo: Wurde zwischen zwei Messungen nachgefüllt oder umgelagert, war die Lagerdichte aus dem Verbrauch falsch, zum Beispiel dreimal so hoch. Jetzt zählen nur Messungen danach, bis dahin gilt deine eingetragene Dichte.',
  ] },
  { version: '0.185.0', date: '2026-12-29', items: [
    'Sprache: „Futter vorlegen“, Verwurf und alle Hinweise auf der Startseite gibt es jetzt auch auf Englisch. Lager, Verlauf, Stammdaten und Einstellungen bleiben vorerst deutsch.',
  ] },
  { version: '0.184.0', date: '2026-12-29', items: [
    'Sprache: Auf Englisch gibt es jetzt den ganzen Weg mit dem Mischwagen: Startseite, „Neue Beladung“, Futterreste, Zuschlag und Rest im Wagen. Auswertung, Lager, Stammdaten und Einstellungen bleiben vorerst deutsch.',
  ] },
  { version: '0.183.0', date: '2026-12-29', items: [
    'Sprache: Beladen und Entladen gibt es jetzt auch auf Englisch, einstellbar je Gerät unter Einstellungen → App und Anzeige. Alles andere ist vorerst weiter deutsch. Weitere Sprachen können folgen.',
  ] },
  { version: '0.182.13', date: '2026-12-29', items: [
    'Silo: Die eingegebene Restlänge zählt jetzt schon für die Lagerdichte, bevor du die Restmenge als Inventur übernimmst. Bestand und Anschnittkante passen danach zusammen.',
  ] },
  { version: '0.182.12', date: '2026-12-29', items: [
    'Silo: Die Lagerdichte aus dem Verbrauch zählt erst, wenn Mindestvorschub und Mindestanteil am Silovolumen beide erreicht sind. Bis dahin gilt deine eingetragene Dichte.',
    'Silo: Die Dichte wird immer von der ersten bis zur letzten Messung gerechnet, damit sich Messfehler herausmitteln. Zwischenmessungen dienen nur der Orientierung.',
  ] },
  { version: '0.182.11', date: '2026-12-29', items: [
    'Silo: Nach „Restmenge als Inventur übernehmen“ sprang die Anschnittkante von der gerade gemessenen Restlänge weg. Jetzt bleibt sie genau dort, wo du gemessen hast. Bereits gespeicherte Messungen stimmen damit auch wieder.',
  ] },
  { version: '0.182.10', date: '2026-12-29', items: [
    'Abgleich und Sicherung: Ein beschädigter Eintrag ohne brauchbare Menge, zum Beispiel eine Inventur, konnte eine volle Charge ohne Hinweis auf 0 setzen. Solche Einträge werden jetzt beim Abgleich übergangen und gemeldet, beim Einlesen einer Sicherung abgelehnt.',
  ] },
  { version: '0.182.9', date: '2026-12-28', items: [
    'Neue Beladung: Mit „Ration ändern“ kommst du direkt zur Ration der Gruppe und nach dem Speichern zurück. Gewählte Stunden, Tierzahl und mitgefütterte Gruppen bleiben erhalten.',
  ] },
  { version: '0.182.8', date: '2026-12-28', items: [
    'Verlauf: „Analyse“ heißt jetzt „Diagramme“, damit es sich klar von „Auswertung“ unterscheidet. Der Inhalt ist gleich geblieben.',
  ] },
  { version: '0.182.7', date: '2026-12-28', items: [
    'Stammdaten: Die Liste ist jetzt gegliedert in „Tiere und Rationen“ und „Futter und Lager“, das Archiv steht darunter.',
  ] },
  { version: '0.182.6', date: '2026-12-28', items: [
    'Startseite: Ein Tipp auf ein Futtermittel unter „Reichweite“ öffnet jetzt gleich seine Rechnung statt nur das Lager.',
  ] },
  { version: '0.182.5', date: '2026-12-28', items: [
    'Abgleich: Ein einzelner beschädigter Eintrag, auch von einem anderen Gerät, legt die App nicht mehr lahm. Er wird übergangen und gemeldet, alle anderen Daten bleiben nutzbar.',
    'Abgleich: Eine stornierte Änderung an den Stammdaten wird nicht mehr als Konflikt gemeldet.',
  ] },
  { version: '0.182.4', date: '2026-12-28', items: [
    'IOFC: Fehlte für einen Teil des Zeitraums der Milchpreis, zählten diese Tage nur mit ihren Futterkosten und der IOFC war viel zu niedrig. Jetzt bleiben sie außen vor, mit Hinweis.',
    'IOFC und Milch: Archivierte laktierende Gruppen und solche ohne Tiere bekamen weiter Milch zugeteilt oder verhinderten den IOFC für alle. Das ist behoben.',
  ] },
  { version: '0.182.3', date: '2026-12-28', items: [
    'Vorschläge für Mengen: Bei Rationen mit sehr schlechten Werten hieß es manchmal „findet die App nichts Besseres“, obwohl es eine bessere Mischung gab. Jetzt findet die App sie.',
    'Gesundheitsindex: Stand der Richtwert für wenig Stärke in den Einstellungen auf 0, war der Index viel zu gut. Das ist behoben.',
  ] },
  { version: '0.182.2', date: '2026-12-28', items: [
    'Behoben: Beim Beladen ragte die Frage zum Ausgleichen bei langen Futternamen oben aus dem grünen Fenster. Das Fenster wird jetzt bei Bedarf größer, die Waage rückt nach oben.',
  ] },
  { version: '0.182.1', date: '2026-12-28', items: [
    'Behoben: Hast du früher gefüttert als vor einer Woche, war der Verbrauch je Tag vorübergehend bis zu einem Siebtel zu hoch und die Reichweite zu kurz. Die App hat dann 8 Fütterungen durch 7 Tage geteilt. Jetzt zählt die ganze Zeit, für die sie reichen.',
  ] },
  { version: '0.182.0', date: '2026-12-28', items: [
    'Neue Schrift in der ganzen App: Atkinson Hyperlegible, entwickelt für gute Lesbarkeit. Ähnliche Zeichen wie 0 und O oder 1, l und I lassen sich leichter unterscheiden. Sie funktioniert auch ohne Netz.',
  ] },
  { version: '0.181.0', date: '2026-12-27', items: [
    'Vorschläge für Mengen und Mischfutter achten jetzt auf den Gesundheitsindex: Er darf höchstens 3 Punkte sinken, unter 70 gar nicht. Nur Vorratsziele gehen vor. Einstellen kannst du das unter Einstellungen → Nährstoff-Richtwerte.',
    '„Gesünder“ und „Günstiger und gesünder“ verbessern jetzt den Gesundheitsindex selbst, auch wenn schon alle Richtwerte eingehalten sind.',
    'Futter ersetzen oder prüfen: Die beste Kombination und die Verteilung des übrigen Futters halten die Grenze ebenfalls ein.',
  ] },
  { version: '0.180.0', date: '2026-12-27', items: [
    'Futter ersetzen oder prüfen achtet jetzt auf die Gesundheit: Bei jedem Futter steht, wie sich der Gesundheitsindex der Ration ändert. Sinkt er um mehr als 3 Punkte, steht das Futter unter „Passt nicht“. Liegt er schon unter 70, darf er gar nicht sinken.',
    'Die Liste lässt sich umschalten: zuerst das beste fürs Geld oder zuerst das gesündeste. Der Höchstpreis rechnet weiter nur mit Milch und Futterkosten.',
    'Wie weit der Index sinken darf, stellst du unter Einstellungen → Nährstoff-Richtwerte ein.',
  ] },
  { version: '0.179.0', date: '2026-12-27', items: [
    'Gesundheitsindex: Liegt ein Bereich neben dem Richtwert, steht jetzt dabei, ob der Wert zu hoch oder zu niedrig ist und was das für die Kuh bedeutet.',
    'Fehlen für Grobfutter Laborwerte, nennt der Index das Futter. Mit einer Untersuchung kann er sich dann deutlich ändern.',
  ] },
  { version: '0.178.0', date: '2026-12-27', items: [
    'Neu für Milchkühe: der Gesundheitsindex der Ration, 0 bis 100 Punkte, unter Ration → Bewertung. Er fasst Pansen und Struktur, Grobfutter, Stickstoff im Pansen, Mengenelemente und Fett zusammen und nennt in jedem Bereich den Wert, der ihn drückt. 70 Punkte heißt: genau am Richtwert.',
    'Der Index steht auch beim Vergleich zweier Rationen, bei allen Vorschlägen neben Milch, Kosten und IOFC und im Rations-PDF. Auf die Vorschläge selbst wirkt er noch nicht.',
    'Behoben: Lag in der Ration ein Mischfutter mit eingetragener Zusammensetzung, konnte die App den Grobfutteranteil oft nicht berechnen und hat ihn deshalb auch nicht geprüft. Jetzt zählt es als Kraftfutter.',
  ] },
  { version: '0.177.0', date: '2026-12-27', items: [
    'Neuer Richtwert für Milchkühe: Mindestens 50 % der Trockenmasse sollen aus Grobfutter kommen. Pressschnitzel und anderes Saftfutter zählen nicht dazu. Die Bewertung der Ration zeigt den Anteil und meldet, wenn er zu niedrig ist.',
    'Alle Vorschläge (Mengen, Mischfutter, Futter ersetzen oder prüfen) halten den Grobfutteranteil ein. Futter, das ihn unter 50 % drückt, steht beim Ersetzen unter „Passt nicht“. Ändern kannst du den Wert unter Einstellungen → Nährstoff-Richtwerte.',
  ] },
  { version: '0.176.0', date: '2026-12-27', items: [
    'Mischfutter empfehlen und Futter ersetzen oder prüfen: Auch hier kannst du jetzt die Futteraufnahme wählen, zum Beispiel die zuletzt gefressene Menge. Rezept, passende Menge und Höchstpreis gelten dann dafür.',
  ] },
  { version: '0.175.0', date: '2026-12-27', items: [
    'Ration → Bewertung: „Wenn die Kühe mehr oder weniger fressen“ zeigt, für wie viel Milch das Futter bei 1 oder 2 kg TM mehr oder weniger je Tier reicht. Das steht auch beim Vorschlag für die Mengen.',
    'Vorschlag für die Mengen: Du kannst jetzt die Futteraufnahme wählen, zum Beispiel die zuletzt gefressene Menge. Die App passt die Mengen am Trog daran an und sucht dafür die beste Mischung.',
  ] },
  { version: '0.174.1', date: '2026-12-27', items: [
    'Ration als PDF teilen: Der Knopf ist jetzt als Teilen-Symbol oben rechts in der Kopfzeile, in jedem Bereich der Ration. Der Knopf „Als PDF teilen“ unter „Angaben“ entfällt.',
  ] },
  { version: '0.174.0', date: '2026-12-27', items: [
    'Kalendertermin zum Nachbestellen: Tippe im Lager bei der Reichweite auf ein Futter, dann auf „Termin erstellen“. Die App speichert eine Kalenderdatei für den Tag, an dem das Futter leer ist, mit Erinnerungen 1 Woche, 4 und 3 Tage vorher. Öffne die Datei, um den Termin zu übernehmen.',
    'Verschiebt sich das Leer-Datum danach deutlich, weist die App auf der Startseite und im Lager darauf hin und bietet den Termin neu an.',
  ] },
  { version: '0.173.0', date: '2026-12-27', items: [
    'Lager: Tippst du bei der Reichweite auf ein Futter, stehen dort jetzt auch die letzten 5 Füllungen mit Datum, Menge und Lagerort. Ein Tipp darauf öffnet die Charge.',
  ] },
  { version: '0.172.3', date: '2026-12-27', items: [
    'Lager: Wurde eine Charge auf einen Tag vor dem Anlegen des Futtermittels eingelagert, hat jede spätere TS-Änderung ihren Bestand in TM mit verändert. Jetzt bleibt er gleich. Der angezeigte Bestand solcher Chargen kann sich dadurch einmalig ändern.',
    'Futteraufnahme und Milchschätzung: Auch bei Futter ohne Lagerbestand zählt der TS-Gehalt vom Tag der Fütterung, nicht der heutige.',
  ] },
  { version: '0.172.2', date: '2026-12-27', items: [
    'Sicherung einlesen: Eine beschädigte Datei wird jetzt vor dem Speichern erkannt. Es wird entweder alles übernommen oder nichts.',
  ] },
  { version: '0.172.1', date: '2026-12-27', items: [
    'Lager: Fehlt zu einer Charge der TS-Gehalt, stimmt ihr Bestand nach dem Füttern, Umlagern und Verwerfen jetzt in kg FM. TM und TS-Gehalt stehen dort als „unbekannt“, und Preise werden nicht mehr falsch umgerechnet.',
  ] },
  { version: '0.172.0', date: '2026-12-27', items: [
    'Vorschläge für Mengen, Mischfutter und Ersatzfutter: Fehlen einem Futtermittel Angaben, um die Höhe der Futteraufnahme einzurechnen, steht das jetzt auch dort, bevor du etwas übernimmst.',
  ] },
  { version: '0.171.2', date: '2026-12-27', items: [
    'Ration mit freier Kategorie (z. B. Grassilage und Heu, Verhältnis frei): Bei den Nährstoffen und im PDF steht jetzt, dass mit gleichen Anteilen an der Trockenmasse gerechnet wird.',
  ] },
  { version: '0.171.1', date: '2026-12-27', items: [
    'PDFs einlesen: Zeichen wie € und Anführungszeichen werden jetzt überall gleich gelesen, unabhängig vom Browser.',
  ] },
  { version: '0.171.0', date: '2026-12-27', items: [
    'Milchschätzung: Kühe mit hoher Futteraufnahme verwerten das Futter schlechter. Fehlen einem Futtermittel die Angaben, um das einzurechnen, steht jetzt ein Hinweis dabei, welches Futter und welche Angaben es sind: in der Ration, im PDF und in der Auswertung. Die Schätzung selbst rechnet wie bisher.',
  ] },
  { version: '0.170.0', date: '2026-12-27', items: [
    'Die App fragt einmal je Gerät nach einer Bestätigung: Sie ist eine Rechenhilfe für Fachkundige, geprüft und entschieden wird von dir. Während einer Beladung erscheint die Frage nicht. Nachlesen kannst du sie unter Einstellungen → Über und Datenschutz.',
  ] },
  { version: '0.169.0', date: '2026-12-27', items: [
    'Vorschläge für Mengen, Mischfutter und Ersatzfutter sowie das Rations-PDF weisen jetzt deutlich darauf hin: Es sind Rechnungen ohne Gewähr. Lass sie vor dem Füttern von einer Fachperson prüfen.',
  ] },
  { version: '0.168.0', date: '2026-12-27', items: [
    'Futter ersetzen oder prüfen: Die Grenze laut Hersteller vom Lieferschein zählt jetzt mit. Passt ein Futter deshalb nicht, steht der Grund dabei.',
  ] },
  { version: '0.167.1', date: '2026-12-27', items: [
    'Behoben: Bei der Suche in den Einstellungen fehlte manchmal die Markierung der gefundenen Stelle.',
  ] },
  { version: '0.167.0', date: '2026-12-27', items: [
    'Lieferschein: Die App liest jetzt auch Höchstmengen wie „max. 5 kg je Tier und Tag“ oder „nicht mehr als 200 g je Kuh und Tag“. Sie stehen bei den eigenen Werten des Futtermittels und lassen sich dort ändern.',
    'Die Ration warnt, wenn die Menge darüber liegt, und die Vorschläge für die Mengen halten sie ein.',
    'Auch „25 % der Trockenmasse der Ration“ wird jetzt als Höchstanteil erkannt.',
  ] },
  { version: '0.166.3', date: '2026-12-27', items: [
    'Behoben: Der Höchstanteil laut Hersteller fiel weg, wenn später ein Laborbericht oder ein Lieferschein ohne diese Angabe dazukam. Er gilt jetzt weiter, bis ein neuerer Eintrag eine andere Grenze nennt.',
  ] },
  { version: '0.166.2', date: '2026-12-27', items: [
    'Wetter: Unter den Werten steht jetzt die Quelle mit Link (Open-Meteo oder Deutscher Wetterdienst). Bei der eigenen Station ändert sich nichts.',
  ] },
  { version: '0.166.1', date: '2026-12-27', items: [
    'Über OpenMixedRation: Urheber, Lizenztext und die Herkunft des QR-Codes stehen jetzt dabei. Der Server zum Herunterladen enthält den Lizenztext.',
  ] },
  { version: '0.166.0', date: '2026-12-27', items: [
    'Spurenelemente (Kupfer, Zink, Mangan, Selen) sind in der Ration nur noch Hinweise, keine Grenzen mehr. Auch die Vorschläge für die Mengen werden davon nicht mehr aufgehalten.',
    'Kommt ein hoher Gehalt aus dem Futter selbst und nicht aus Zusätzen, steht das jetzt dabei, zum Beispiel bei Mangan in Grassilage.',
    'Bei Mineralstoffen empfiehlt die App immer eine Laborprüfung, weil Tabellenwerte nur eine Orientierung sind.',
  ] },
  { version: '0.165.0', date: '2026-12-27', items: [
    'Rations-PDF: Die Inhaltsstoffe der einzelnen Futtermittel sind jetzt dabei, mit Quelle: Laborbericht, Lieferschein oder Futterwerttabelle. Ergänzte und gerechnete Werte sind gekennzeichnet.',
    'Nach „Als PDF teilen“ fragt die App, ob die Kosten mit hineinsollen. Der eigene Knopf „PDF mit Kosten teilen“ entfällt.',
  ] },
  { version: '0.164.0', date: '2026-12-27', items: [
    'Neu: Ration als PDF, zum Beispiel für die Fütterungsberatung. In der Ration unter „Angaben“ auf „Als PDF teilen“ tippen. Darin stehen Mengen je Tier, Nährstoffe mit Richtwerten, geschätzte und gemolkene Milch und die Annahmen dazu.',
    'Kosten, IOFC und Milchpreis stehen nur im PDF, wenn du unter „Weitere Aktionen“ auf „PDF mit Kosten teilen“ tippst.',
  ] },
  { version: '0.163.0', date: '2026-12-27', items: [
    'Einstellungen: Oben gibt es jetzt eine Suche. Sie versteht Alltagswörter wie „Toleranz“, „Biertreber“ oder „dunkel“ und springt direkt zur richtigen Stelle.',
  ] },
  { version: '0.162.0', date: '2026-12-27', items: [
    'Gruppen: Ob eine Gruppe Kraftfutter an der Station bekommt oder Weidegang hat, stellst du jetzt auch nach der Einrichtung in der Gruppe ein (Stammdaten → Gruppen). Beim Anlegen einer neuen Ration hilft die App dann entsprechend.',
  ] },
  { version: '0.161.0', date: '2026-12-27', items: [
    'Einstellungen neu geordnet: Die erste Seite ist jetzt ein Inhaltsverzeichnis mit sechs Bereichen und dem aktuellen Stand. Die Grenzwerte stehen unter „Beladen und Füttern“ und „Betrieb“, je Thema zum Aufklappen.',
  ] },
  { version: '0.160.0', date: '2026-12-27', items: [
    'Neu in den Einstellungen: „Nährstoff-Richtwerte“. Faser, Stärke, Zucker, Fett, Mineralstoffe und die Werte für Trockensteher lassen sich nach Gruppen ändern und auf die Vorgabe zurücksetzen. Bewertung und Vorschläge rechnen dann damit.',
  ] },
  { version: '0.159.0', date: '2026-12-27', items: [
    'Neu in den Einstellungen: „Höchstmengen je Futter“. Dort stehen alle üblichen Höchstmengen für Milchkühe mit Quelle. Du kannst sie ändern und einzeln oder alle auf die Vorgabe zurücksetzen.',
    'Neue Höchstmengen, zum Beispiel für Pressschnitzel, Kartoffeln, Kartoffelpülpe, Rüben, Melasse, Stroh und Sojabohnen. Biertreber ist jetzt auch auf 15 % der TM begrenzt.',
    'Behoben: „Vorschlag für die Mengen“ konnte über die üblichen Höchstmengen hinausgehen. Jetzt hält er sie ein.',
  ] },
  { version: '0.158.1', date: '2026-12-27', items: [
    'Beladen: „Fast am Ziel“ kommt jetzt erst ab 2 % unter Soll statt ab 5 %. Wer die Grenzwerte schon einmal gespeichert hat, behält seinen Wert und ändert ihn unter Einstellungen → Grenzwerte.',
  ] },
  { version: '0.158.0', date: '2026-12-27', items: [
    'Futter ersetzen: Muss zum Beispiel die Grassilage um 10 % weniger werden, zeigt die App unter „Bewertung“ den besten Ersatz, aus deinen Futtermitteln und der DLG-Tabelle, jetzt auch mit Grobfutter. Reicht ein Futter nicht bis zum Vorratsziel, ist die nötige Kürzung schon gewählt.',
    'Futter prüfen: Wähle ein Futter wie Biertreber. Die App sucht die passende Menge, stimmt das übrige Futter darauf ab und nennt den Höchstpreis.',
  ] },
  { version: '0.157.0', date: '2026-12-27', items: [
    'Neue Ration: Nach den Futtermitteln zeigt „Das kommt noch“ die übrigen Schritte und was gilt, wenn du nichts änderst. Antippen öffnet einen Schritt, „Direkt zum Prüfen“ überspringt den Rest.',
  ] },
  { version: '0.156.0', date: '2026-12-26', items: [
    'Neu: Neue Futtermittel vergleichen. In der Ration unter „Bewertung“ zeigt die App, welche Kraft- und Saftfutter aus der DLG-Tabelle zur Ration passen, was sie bei der Milch ändern und was sie höchstens kosten dürfen. Mit einem Tipp setzt du eines davon in die Ration ein.',
  ] },
  { version: '0.155.0', date: '2026-12-26', items: [
    'Beladereihenfolge: Futter lässt sich jetzt am Griff ≡ an die richtige Stelle ziehen, mit dem Finger oder der Maus. Die Pfeile gibt es weiterhin.',
  ] },
  { version: '0.154.1', date: '2026-12-26', items: [
    'Zielgewichte vor der Beladung und in der Ration stehen jetzt in der Beladereihenfolge statt in der Reihenfolge der Eingabe.',
  ] },
  { version: '0.154.0', date: '2026-12-26', items: [
    'Neu: Mischfutter empfehlen. In der Ration unter „Bewertung“ wählst du Futtermittel wie Mais, Gerste und Raps aus der DLG-Tabelle. Die App sucht daraus ein Rezept, das den Rest der Ration ausgleicht, und vergleicht Milch, Kosten und IOFC mit heute.',
    'Das Rezept kannst du als Text teilen, zum Beispiel mit dem Händler, oder als neues Futtermittel in die Ration einsetzen. Preise trägst du selbst ein, die App merkt sie sich.',
  ] },
  { version: '0.153.1', date: '2026-12-26', items: [
    'Behoben: Tippte man genau dann auf einen Knopf, wenn sich die Seite im Hintergrund auffrischte, ging der Tipp verloren. Das betraf auch das Beladen mit laufender Mischzeit.',
  ] },
  { version: '0.153.0', date: '2026-12-26', items: [
    'Einrichtung: Beim Futter kannst du die DLG-Futterwerttabelle einlesen, wenn du willst. Die TS-Gehalte kommen dann daraus, und auf der nächsten Seite schlägt die App zu jedem Futter den passenden Nährstoff-Eintrag vor. Du siehst sie durch, änderst sie bei Bedarf und übernimmst alle auf einmal.',
  ] },
  { version: '0.152.1', date: '2026-12-26', items: [
    'Behoben: Sucht die App im Hintergrund nach Updates, zum Beispiel wenn der Empfang zurückkommt, geht eine gerade getippte Eingabe nicht mehr verloren.',
  ] },
  { version: '0.152.0', date: '2026-12-26', items: [
    'Einrichtung: Nach den Rationen trägst du ein, was heute noch im Lager liegt. Orte wie Fahrsilo, Halle und Ballenlager sind schon vorgeschlagen, du kannst das Lager auch überspringen. Die Übersicht am Ende führt direkt zur ersten Fütterung.',
  ] },
  { version: '0.151.2', date: '2026-12-26', items: [
    'Behoben: Nach einer Eingabe und einem Tipp auf einen Knopf verloren angetippte Felder sofort wieder die Eingabemarke. Auch der Wechsel von Feld zu Feld klappt jetzt mit einem Tipp.',
  ] },
  { version: '0.151.1', date: '2026-12-26', items: [
    'Vorbereitung für die Mischfutter-Empfehlung: Die App kann im Hintergrund schon ein passendes Rezept berechnen. Zu sehen ist davon noch nichts, die Eingabe folgt.',
  ] },
  { version: '0.151.0', date: '2026-12-26', items: [
    'Einrichtung: Kraftfutterstation und Weidegang fragst du jetzt je Gruppe ab: bei „Ja“ hakst du die Gruppen an. Danach legst du die Rationen direkt in der Einrichtung an, das Kraftfutter der Station steht gleich bei den Futtermitteln.',
  ] },
  { version: '0.150.0', date: '2026-12-26', items: [
    'Neu: „Betrieb einrichten“ führt neue Betriebe Schritt für Schritt durch Tiere, Technik und Futter. Gruppen und Futtermittel tippst du nur an, der TS-Gehalt ist vorgeschlagen. Bis zur ersten Ration zeigt die Startseite, was noch fehlt.',
  ] },
  { version: '0.149.10', date: '2026-12-26', items: [
    'Reichweite: Futter, das noch nie eingelagert wurde, steht jetzt mit „kein Bestand eingetragen“ unten in der Liste statt als „leer“ in Warnfarbe. Auf der Startseite erscheint es erst mit Bestand.',
  ] },
  { version: '0.149.9', date: '2026-12-26', items: [
    'Neue Ration: Die Mengen stehen jetzt gleich auf „je Tier“ statt auf „Gruppe“. Umstellen geht wie bisher, bestehende Rationen bleiben unverändert.',
  ] },
  { version: '0.149.8', date: '2026-12-26', items: [
    'Korrigiert: Sind schon Futtermittel angelegt, behauptet die Startseite nicht mehr, es gäbe keine Stammdaten. Sie führt jetzt weiter zur ersten Gruppe.',
  ] },
  { version: '0.149.7', date: '2026-12-26', items: [
    'Korrigiert: Wer genau bis zur angezeigten Zahl lädt oder entlädt, bekommt bei kleinen Mengen keine Warnung „Mehr als 5 % über Soll“ mehr. Bis zur halben Stufe der Waage gilt das Soll als erreicht.',
  ] },
  { version: '0.149.6', date: '2026-12-26', items: [
    'Korrigiert: Die erste Beladung einer neuen Gruppe startet jetzt mit dem Restfutter-Zuschlag und den Stunden aus der Ration, nicht mit 0 %.',
  ] },
  { version: '0.149.5', date: '2026-12-26', items: [
    'Korrigiert: Nach dem Eintippen von Preis, TS-Gehalt oder freien Stunden wirkte der erste Tipp auf „Weiter“ oder „Beladung starten“ nicht. Jetzt reicht ein Tipp.',
  ] },
  { version: '0.149.4', date: '2026-12-26', items: [
    'Korrigiert: Mit Kraftfutter an der Station (z. B. Melkroboter) blieb die App beim ersten Einlagern oder beim Speichern der Ration hängen. Am ersten Tag rechnet die Reichweite dafür jetzt mit der Menge laut Ration.',
  ] },
  { version: '0.149.3', date: '2026-12-26', items: [
    'Ration am Handy: Öffnest du ein Futtermittel, steht darunter jetzt auch die Gesamtmenge am Tag für die Gruppe, wie bei der Kraftfutterstation. Sie rechnet beim Tippen mit.',
  ] },
  { version: '0.149.2', date: '2026-12-26', items: [
    'Ration am PC: Die Kennzahlen rechts rechnen beim Kraftfutter jetzt mit der zuletzt gefressenen Menge, wie der Vergleich darunter. Vorher standen dort zwei verschiedene Kostenänderungen.',
  ] },
  { version: '0.149.1', date: '2026-12-26', items: [
    'Ration am Handy: Nach dem Übernehmen eines Vorschlags siehst du gleich die neuen Mengen im Bereich Futter.',
  ] },
  { version: '0.149.0', date: '2026-12-26', items: [
    'Ration am Handy: Der Bereich Bewertung zeigt je Thema nur das Ergebnis, zum Beispiel „reicht für 31 kg Milch“. Antippen öffnet die Einzelheiten. Auch die mitgefütterten Gruppen sind jetzt eingeklappt.',
  ] },
  { version: '0.148.0', date: '2026-12-26', items: [
    'Ration am Handy: Futter und Beladeschritte stehen jetzt in je einer kurzen Zeile, mit kg TM je Tier und Zielgewicht. Tippe auf den Namen oder den Schritt, um Futter, Einheit oder Reihenfolge zu ändern.',
  ] },
  { version: '0.147.0', date: '2026-12-26', items: [
    'Ration am Handy: Statt einer langen Seite gibt es die vier Bereiche Futter, Beladen, Bewertung und Angaben. TM, Milch, Futterkosten und IOFC bleiben oben stehen und rechnen beim Eintippen mit.',
  ] },
  { version: '0.146.0', date: '2026-12-26', items: [
    'Vorratsziele: Lege fest, bis wann ein Futter reichen soll, zum Beispiel die Grassilage bis zum neuen Schnitt. Das Lager zeigt, ob es reicht oder wie viel fehlt. Die Vorschläge für die Ration sparen dann entsprechend.',
  ] },
  { version: '0.145.0', date: '2026-12-26', items: [
    'Ration vergleichen und Vorschlag: Die App zeigt jetzt auch, wie lange der Bestand mit den alten und den neuen Mengen reicht.',
  ] },
  { version: '0.144.0', date: '2026-12-26', items: [
    'Ration: Die App zeigt, wie viel Milch übrig bleibt, wenn die Silage nasser oder schlechter verdaulich ist als eingetragen. Beim Vorschlag siehst du das für die jetzigen und die neuen Mengen.',
  ] },
  { version: '0.143.0', date: '2026-12-26', items: [
    'Vorschlag für die Ration: Wähle „Günstiger“, „Mehr Milch“, „Gesünder“ oder „Günstiger und gesünder“. Die App ändert die Mengen in kleinen Schritten, hält deine Mindest- und Höchstmengen ein und zeigt vorher, was sich ändert.',
  ] },
  { version: '0.142.0', date: '2026-12-26', items: [
    'Ration vergleichen: Änderst du eine Menge, zeigt die App sofort, was sich bei Milch, Futterkosten, IOFC, Nährstoffen und Richtwerten ändert. Du kannst auch mit einer anderen Ration der Gruppe vergleichen.',
  ] },
  { version: '0.141.1', date: '2026-12-26', items: [
    'Behoben: Beim Hinweis „TS geschätzt“ fehlte der Grund (z. B. Regen), wenn das Formular länger als eine Minute offen war.',
  ] },
  { version: '0.141.0', date: '2026-12-26', items: [
    'Trockensteher haben eigene Richtwerte: Bei der Gruppe „Trockensteher“ auswählen (eine Ration für die ganze Zeit, früh oder Vorbereitung). Die Ration prüft dann Energie, Eiweiß, Faser, Mineralstoffe und DCAB passend dazu.',
  ] },
  { version: '0.140.0', date: '2026-12-26', items: [
    'Ration: eigene Mindest- und Höchstmengen je Futtermittel und Gruppe, in kg FM, kg TM oder % der TM, auch für Kraftfutter am Roboter. Liegt eine Menge außerhalb, steht es in der Ration.',
  ] },
  { version: '0.139.0', date: '2026-12-26', items: [
    'Ration: Richtwerte für Rohfett, Kalzium, Phosphor, Magnesium, Natrium, Kalium, Chlor und Schwefel, passend zur geschätzten Milch. Dazu Empfehlungen für Kupfer, Zink, Mangan und Selen neben den Höchstgrenzen.',
  ] },
  { version: '0.138.0', date: '2026-12-26', items: [
    'Roboter-Tabelle einlesen: Von Hand eingetragenes Kraftfutter lässt sich mit einem Knopf durch die Roboterwerte ersetzen. Vorher siehst du beide Summen.',
  ] },
  { version: '0.137.0', date: '2026-12-26', items: [
    'Ration prüft harte Grenzen: gesetzliche Höchstgehalte für Kupfer, Zink, Mangan und Selen sowie den Höchstanteil, den der Hersteller für sein Mischfutter nennt (z. B. „nur bis 20 % der Ration“). Überschreitungen stehen direkt bei der Milchschätzung.',
    'Lieferschein: Zusätze und Höchstanteil werden aus PDF und Text mit ausgelesen und lassen sich eintragen. Lies schon gespeicherte Lieferscheine dafür einmal neu ein.',
  ] },
  { version: '0.136.1', date: '2026-12-26', items: [
    'Milchschätzung in der Ration: Gibt es Ist-Werte vom Roboter, rechnet sie mit dem wirklich gefressenen Kraftfutter statt mit der Menge aus der Ration. Weichen beide ab, siehst du es und kannst die gemessene Menge mit einem Tipp übernehmen.',
  ] },
  { version: '0.136.0', date: '2026-12-26', items: [
    'Nährstoffe für die Weide: unter Stammdaten → Nährstoffe → Weide einen Eintrag der DLG-Tabelle wählen (z. B. „Weide, Frühjahr, jung“) oder eigene Werte eintragen. Damit gibt es auch in der Weidezeit eine Milchschätzung.',
    'Jeder Eintrag gilt ab seinem Datum. So passt du die Weide im Lauf der Saison an, frühere Tage behalten ihre Werte.',
  ] },
  { version: '0.135.0', date: '2026-12-26', items: [
    'IOFC: umschaltbar zwischen Milch und ECM (energiekorrigierte Milch, 4 % Fett und 3,4 % Eiweiß). So lassen sich Zeiträume und Betriebe besser vergleichen. Die App merkt sich die Wahl.',
    'Freie Analyse: neue Kurven für gemolkene Milch, geschätzte Milch aus dem Futter, ECM sowie Fett und Eiweiß der Milch, gesammelt unter „Milch und Marge“.',
    '„Milch aus dem Futter“ und die Ration zeigen die Milch auch als ECM.',
  ] },
  { version: '0.134.0', date: '2026-12-26', items: [
    'Laborbericht und Lieferschein lassen sich direkt als PDF einlesen: unter Stammdaten → Nährstoffe oder beim Eintragen eigener Werte. Die App füllt die Felder aus, du prüfst und speicherst. Gescannte PDF ohne Text gehen nicht.',
    'Dateien aus dem Teilen-Menü: Die App erkennt jetzt, was es ist (Sicherung, Roboter-Tabelle, Laborbericht, Lieferschein, Futterwerttabelle), und schlägt den nächsten Schritt vor. Erkennt sie es nicht, wählst du selbst.',
    'Auch Text lässt sich teilen, zum Beispiel ein Lieferschein aus Google Lens.',
  ] },
  { version: '0.133.3', date: '2026-12-26', items: [
    'Beim Einlesen einer Roboter-Tabelle steht jetzt ganz oben, was gefunden wurde (Milchmenge, Inhaltsstoffe, Kraftfutter), was neu ist und was in der Datei fehlt.',
  ] },
  { version: '0.133.2', date: '2026-12-25', items: [
    'Korrigiert: Laufen in der Gruppe Tiere ohne Milch mit (z. B. Rinder vor dem Kalben), war die geschätzte Milch zu niedrig. Das Futter wurde durch alle Tiere geteilt, die gemolkene Milch nur durch die gemolkenen Kühe. Jetzt gilt beides je gemolkener Kuh, in der Auswertung und in der Ration.',
  ] },
  { version: '0.133.1', date: '2026-12-25', items: [
    'Lely Horizon: Eine Datei reicht jetzt. Der Bericht „Melken – Herde gesamt“ liefert Milch, separierte Milch, Kuhzahl, Kraftfutter, Fett und Eiweiß auf einmal. „Roboter täglich“ und „Herdenübersicht“ gehen weiterhin.',
  ] },
  { version: '0.133.0', date: '2026-12-25', items: [
    'Unter „Milch eintragen“ gibt es jetzt Felder für Fett und Eiweiß, mit oder ohne Milchmenge. So kannst du die Werte der Molkerei nachtragen.',
    'Fett und Eiweiß kommen auch aus Lely Horizon: Lies die Tabelle „Melken – Herdenübersicht“ genauso ein wie die Roboter-Tabelle. „Kuh täglich“ geht auch. Die Vorlage für andere Hersteller hat dafür zwei neue Spalten.',
    'Die Milchschätzung in Ration und Auswertung rechnet mit diesen Werten. Ohne Einträge gelten weiter die Angaben bei der Gruppe.',
  ] },
  { version: '0.132.1', date: '2026-12-25', items: [
    'IOFC je Tag: Fütterst du auf Vorrat (z. B. für 36 Stunden, am nächsten Tag für 12), verteilen sich Kosten und Futtermenge jetzt richtig auf die Tage. Vorher waren einzelne Tage zu teuer und andere zu billig.',
  ] },
  { version: '0.132.0', date: '2026-12-25', items: [
    'Neu in der Auswertung: „Milch aus dem Futter“. Die App schätzt aus dem, was die Kühe wirklich gefressen haben, für wie viel Milch es reicht, und stellt die gemolkene Milch Tag für Tag daneben. Futterreste sind abgezogen, Zufütterung ist dabei.',
    'Liegt die gemolkene Milch dauerhaft höher als geschätzt, ist das Futter vermutlich besser als eingetragen, oder die Kühe nehmen ab.',
    'In der Ration steht jetzt auch, wie viel Trockenmasse je Tier zuletzt gefressen wurde. So siehst du, ob die Menge der Ration dazu passt.',
  ] },
  { version: '0.131.2', date: '2026-12-25', items: [
    'Korrigiert: „Zuletzt gemolken“ in der Ration zeigte die Ablieferung ohne separierte Milch und war deshalb zu niedrig. Mit der Roboter-Tabelle zählt jetzt alles Gemolkene, geteilt durch die gemolkenen Kühe. Ohne Roboterwerte steht dort „Zuletzt abgeliefert“.',
  ] },
  { version: '0.131.1', date: '2026-12-25', items: [
    'Neue Hauptkategorie „Sonstiges“ für alles, was in keine andere passt, z. B. Lockfutter, Milchaustauscher oder Futterreste.',
  ] },
  { version: '0.131.0', date: '2026-12-25', items: [
    'Futterart und Kategorie sind jetzt eins. Die bisherigen Futterarten sind feste Hauptkategorien, z. B. „Grassilage, Grünfutter“ oder „Eiweißkraftfutter“. Darunter legst du eigene Unterkategorien an.',
    'Beim Futtermittel wählst du nur noch die Kategorie. Daraus weiß die App auch, wie die Weide das Futter in der Ration ersetzt.',
    'Deine bisherigen Kategorien gelten weiter. Unter Stammdaten → Kategorien schlägt die App vor, wohin sie gehören. Mit „Vorschläge übernehmen“ ist es erledigt, oder du ordnest sie einzeln zu.',
    'Protokoll und Konflikte zeigen bei Kategorien jetzt den Namen statt einer Kennung.',
  ] },
  { version: '0.130.0', date: '2026-12-25', items: [
    'Neu in der Ration: „Nährstoffe und Milch“. Die App schätzt, für wie viel Milch Energie und Eiweiß reichen, und zeigt daneben, was zuletzt gemolken wurde. Änderst du eine Menge, rechnet sie sofort mit.',
    'Darunter stehen alle Nährstoffe der Ration: Energie, Eiweiß, Faser, Stärke, Zucker, Fett und Mineralstoffe. Für wichtige Werte gibt es Richtwerte, Abweichungen sind markiert.',
    'Bei der Gruppe kannst du Gewicht je Tier sowie Fett und Eiweiß der Milch eintragen. Ohne Angabe rechnet die App mit Durchschnittswerten und sagt das dazu.',
    'Voraussetzung sind Nährstoffe für die Futtermittel der Ration (Stammdaten → Nährstoffe). Was fehlt, wird genannt.',
  ] },
  { version: '0.129.0', date: '2026-12-25', items: [
    'Nährstoffe für Mischfutter: Trag beim Lieferschein die Zusammensetzung mit ein, dann rechnet die App Energie (ME) und dünndarmverdauliches Protein (sidP), die dort meist fehlen. Dafür muss die Futterwerttabelle eingelesen sein.',
    'Weniger tippen: Den Text vom Lieferschein kannst du einfügen und „Auslesen“ antippen. Die App findet Gehalte, Zusammensetzung und Datum und ordnet bekannte Bestandteile zu. Bitte danach prüfen.',
    'Zur Kontrolle stehen gerechnete Werte und Lieferschein nebeneinander. Weichen sie stark ab, passt meist eine Zuordnung nicht.',
  ] },
  { version: '0.128.0', date: '2026-12-25', items: [
    'Nährstoffe: Du kannst jetzt eigene Werte eintragen, aus dem Laborbericht oder vom Lieferschein. Beim Lieferschein trägst du die Prozentwerte so ein, wie sie dort stehen, die App rechnet auf Trockenmasse um.',
    'Eigene Werte gelten für alle Chargen oder nur für eine. An der Charge im Lager steht jetzt auch eine Zeile „Nährstoffe“.',
    'Eigene Werte gehen vor der Tabelle. Fehlt etwas, nimmt die App den Tabellenwert oder rechnet Energie (ME) und dünndarmverdauliches Protein selbst. Was aus der Tabelle kommt oder berechnet ist, steht dabei.',
    'NEL, nXP und RNB aus dem älteren System werden mit angezeigt, wenn sie im Bericht stehen.',
  ] },
  { version: '0.127.0', date: '2026-12-25', items: [
    'Neu unter Stammdaten → Nährstoffe: Energie, Eiweiß, Faser, Stärke, Zucker und Mineralstoffe je Futtermittel nach GfE 2023. Die Richtwerte kommen aus der kostenlosen Futterwerttabelle der DLG. Du lädst sie einmal selbst bei der DLG und wählst das ZIP in der App aus.',
    'Danach ordnest du jedem Futtermittel den passenden Eintrag zu. Die App schlägt nach Name, Schnitt und TS-Gehalt etwas vor, die Suche kennt auch Namen wie „Grassilage 2. Schnitt“ oder „Rapsschrot“.',
    'Die Tabelle bleibt auf dem Gerät. Zugeordnete Werte gehen mit in Sicherung und Abgleich. In die Ration rechnet die App sie noch nicht ein.',
  ] },
  { version: '0.126.8', date: '2026-12-25', items: [
    'Gerät verloren: Die App weist jetzt darauf hin, dass der neue Betriebscode nur für den Server gilt. Nutzt du auch den Ordnerabgleich, entferne das Gerät dort ebenfalls, zum Beispiel in Syncthing.',
  ] },
  { version: '0.126.7', date: '2026-12-25', items: [
    'Korrigiert: Laufen Ordnerabgleich und Server gleichzeitig, konnte der Ordnerabgleich kurz „Fehler: null“ melden. Daten gingen dabei nicht verloren.',
  ] },
  { version: '0.126.6', date: '2026-12-25', items: [
    'Nutzungsprotokoll genauer: Ein Tipp neben ein Kästchen zählt nur noch einmal, die Zeit im Hintergrund zählt nicht mehr mit, und die App-Version steht dabei. An der Bedienung ändert sich nichts.',
  ] },
  { version: '0.126.5', date: '2026-12-25', items: [
    'Korrigiert: „Eingaben verwerfen?“ kam auch, wenn du nichts geändert hattest, zum Beispiel nach „Abfrage testen“ beim Wetter oder nach „Ändern“ bei Futter vorlegen.',
  ] },
  { version: '0.126.4', date: '2026-12-25', items: [
    '„Sicherung speichern“ steht jetzt auch im ＋ bei Füttern und Lager, nicht mehr nur beim Verlauf.',
  ] },
  { version: '0.126.3', date: '2026-12-25', items: [
    'Startseite, „Futter im Trog“: Oben steht jetzt die Gruppe, deren Trog zuerst leer ist, nicht mehr nach dem Alphabet.',
  ] },
  { version: '0.126.2', date: '2026-12-25', items: [
    'TS nach Regen: Tippst du im Wetterhinweis auf „TS“, steht die Eingabe gleich auf „Schätzung“ mit dem Grund „Regen“ (oder „Sonne“). Du änderst nur noch den Wert und speicherst. Messen kannst du weiterhin wählen.',
  ] },
  { version: '0.126.1', date: '2026-12-25', items: [
    'Futter vorlegen: Der erste Tipp auf „+“ gibt jetzt gleich einen ganzen Ballen. Für einen halben einmal auf „−“ tippen.',
  ] },
  { version: '0.126.0', date: '2026-12-25', items: [
    'Startseite: „Futter vorlegen“ hat jetzt eine Zeile je Gruppe. Gruppen, die zuletzt zusammen Futter bekamen, stehen zusammen in einer Zeile. Ein Tipp öffnet die Eingabe gleich mit den richtigen Gruppen. Oben steht, wo das Futter wahrscheinlich zuerst leer ist.',
    'Auch über ＋ sind die Gruppen vorgewählt, die als Nächste dran sind, nicht mehr die der letzten Vorlage.',
  ] },
  { version: '0.125.1', date: '2026-12-25', items: [
    'Zeitumstellung: Zwei Wochen vorher erinnert ein Hinweis auf der Startseite daran, damit du noch zwischen gleich und sanft wählen kannst. „Verstanden“ blendet ihn bis zur nächsten Umstellung aus.',
  ] },
  { version: '0.125.0', date: '2026-12-25', items: [
    'Zeitumstellung: Die App passt die Stunden bis zur nächsten Fütterung jetzt von selbst an, damit du danach wieder zur gewohnten Uhrzeit fütterst. Im März rechnet sie am Samstag für 23 statt 24 Stunden, im Oktober für 25.',
    'Auf Wunsch geht es sanft: Unter Einstellungen → Zeitumstellung verteilst du die Stunde auf 2 bis 7 Tage, vor oder ab der Umstellung. Eine Vorschau zeigt die Uhrzeiten.',
    'Beim Start der Fütterung steht dabei, wenn etwas angepasst ist. Mit einem Tipp gelten doch die normalen Stunden.',
  ] },
  { version: '0.124.1', date: '2026-12-25', items: [
    'Nur intern aufgeräumt: Beladen und Entladen liegen jetzt in eigenen Dateien. An der Bedienung ändert sich nichts.',
  ] },
  { version: '0.124.0', date: '2026-12-25', items: [
    'Auswertung: Neue Karte „Wetter“ mit Regen, Verdunstung und Temperatur im Zeitraum. Bei Hitze stehen auch die Stunden mit einem Hitzeindex (THI) ab 68 dabei.',
    'Hast du in einem wetteroffenen Silo mindestens zweimal den TS gemessen, zeigt die Karte daneben, wie viel es seit der vorigen Messung geregnet hat und wie viel verdunstet ist.',
    'Analyse: Regen, Verdunstung, Temperatur und Hitzeindex lassen sich jetzt als Werte wählen, zum Beispiel zusammen mit TM je Tier oder Milch je Kuh.',
  ] },
  { version: '0.123.0', date: '2026-12-25', items: [
    'Wetter: Ist es eingeschaltet, speichert die App jetzt das Wetter jedes Tages: Regen, Verdunstung, Temperatur und den Hitzeindex THI. Ältere Tage holt sie nach, soweit der Dienst sie noch hat.',
    'Die Tageswerte kommen in Sicherung und Abgleich, sind also auf allen Geräten da. Standort und Schlüssel bleiben auf dem Gerät.',
  ] },
  { version: '0.122.1', date: '2026-12-25', items: [
    'Auswertung, Futterkosten: Verbrauch, der keiner Gruppe zugeordnet ist, heißt jetzt „ohne Gruppe“ statt „?“.',
  ] },
  { version: '0.122.0', date: '2026-12-25', items: [
    'Neu am PC: Ist das Fenster breit genug, steht links eine Leiste mit allen Bereichen, und die Seiten nutzen die Breite. Die App beginnt dort mit der Auswertung. Am Handy bleibt alles, wie es ist.',
    'Auswertung und Analyse am PC: Diagramme sind größer, Kosten und Futtermittel stehen daneben. In der Analyse bleiben Zeitraum und Werte neben dem Diagramm.',
    'Rationen am PC: Beim Gestalten stehen TM, Anteile, TS der Mischung und Futterkosten je Tier daneben und rechnen beim Tippen mit. Änderst du etwas, siehst du auch den bisherigen Wert.',
    'Lager am PC: Reichweiten links, Lagerorte rechts.',
  ] },
  { version: '0.121.1', date: '2026-12-25', items: [
    'Server auf dem Windows-PC: Er kann jetzt nach jeder Anmeldung von selbst starten. Dafür den Server neu herunterladen und einmal „autostart-windows.bat“ öffnen. Noch einmal öffnen schaltet es wieder aus.',
  ] },
  { version: '0.121.0', date: '2026-12-25', items: [
    'Automatischer Abgleich, Gerät verloren: Unter Einstellungen erzeugst du einen neuen Betriebscode. Das verlorene Gerät sieht neue Einträge dann nicht mehr. Die übrigen Geräte melden das und werden mit dem neuen Code neu verbunden. Dafür bitte den Server neu herunterladen und die Dateien überschreiben, die Daten bleiben.',
    'Automatischer Abgleich: Du kannst die Daten deines Betriebs auf dem Server löschen. Die Daten auf den Geräten bleiben.',
  ] },
  { version: '0.120.0', date: '2026-12-25', items: [
    'Neu bei mehreren Geräten: Haben zwei Geräte innerhalb von 2 Stunden eine Fütterung für dieselbe Gruppe gespeichert, fragt die Startseite nach, ob beide richtig sind. Du kannst eine stornieren oder beide behalten. Die Antwort gilt auf allen Geräten.',
  ] },
  { version: '0.119.2', date: '2026-12-25', items: [
    'Korrigiert: Wird in einem Lager mit Entnahme „nacheinander“ während einer Fütterung eine Charge leer, kommt der Rest jetzt aus der nächsten Charge desselben Futtermittels. Bisher fehlte diese Menge in der Abbuchung, und der Bestand war zu hoch.',
  ] },
  { version: '0.119.1', date: '2026-12-25', items: [
    'Schneller bei vielen Einträgen: Startseite, Auswertung und die Analyse „Bestand“ brauchen nach einem Jahr Daten nur noch einen Bruchteil der Zeit. Die Ergebnisse bleiben gleich.',
  ] },
  { version: '0.119.0', date: '2026-12-24', items: [
    'Automatischer Abgleich mit QR-Code: Der Server-PC öffnet beim Start eine Seite, auf der du ihn mit einem Klick als erstes Gerät einrichtest. Danach zeigt die App dort einen QR-Code, den die Handys unter Einstellungen → Automatischer Abgleich scannen. Dafür bitte den Server neu herunterladen.',
    'Scannen geht in Chrome auf Android. Auf anderen Geräten gibst du Adresse und Betriebscode wie bisher von Hand ein.',
  ] },
  { version: '0.118.0', date: '2026-12-24', items: [
    'Automatischer Abgleich: Hat der PC mit dem Server eine neue Adresse im WLAN bekommen, findet die App ihn von selbst wieder. Unter Einstellungen gibt es dafür auch den Knopf „Server suchen“.',
    'Das Server-Fenster zeigt jetzt auch den Namen des PCs als Adresse. Wer den Server schon heruntergeladen hat, lädt ihn bitte neu und überschreibt die Dateien. Die Daten bleiben.',
  ] },
  { version: '0.117.1', date: '2026-12-24', items: [
    'Automatischer Abgleich: Den Server für den Windows-PC kannst du jetzt direkt in der App herunterladen, mit Anleitung (Einstellungen → Automatischer Abgleich).',
  ] },
  { version: '0.117.0', date: '2026-12-24', items: [
    'Neu, zum Testen: Automatischer Abgleich zwischen mehreren Geräten über einen eigenen kleinen Server, z. B. den PC im WLAN. Einrichten unter Einstellungen → Automatischer Abgleich. Ohne Einrichtung bleibt alles wie bisher.',
    'Die Einträge werden auf dem Gerät verschlüsselt, der Server kann sie nicht lesen. Weitere Geräte verbindest du mit einem Betriebscode. Bitte den Code aufschreiben und nur an eigene Geräte geben.',
  ] },
  { version: '0.116.2', date: '2026-12-24', items: [
    'Vorbereitung für den automatischen Abgleich zwischen mehreren Geräten. In der App ist davon noch nichts zu sehen, und es werden keine Daten übertragen.',
  ] },
  { version: '0.116.1', date: '2026-12-24', items: [
    'Behoben: War ein Formular (z. B. Futtermittel, Gruppe, Ration, Lagerort) offen, während Änderungen von einem anderen Gerät ankamen, konnte das Speichern sie überschreiben. Jetzt wird nur gespeichert, was du im Formular geändert hast.',
    'Behoben: Beim automatischen Ordnerabgleich verschwanden Eingaben in einem offenen Futtermittel oder einer offenen Gruppe.',
  ] },
  { version: '0.116.0', date: '2026-12-24', items: [
    'Wetter-Hinweise mit eigener Ecowitt-Station: Die App berechnet jetzt die Verdunstung aus den Messwerten der Station. Dafür braucht sie den Standort und die Höhe des Windmessers.',
    'Wetter-Hinweise: Verdunstung wird jetzt vom Regen abgezogen (auch bei Open-Meteo). Ein Hinweis auf Regen kommt ab 2 mm Überschuss, ein Hinweis auf Trockenheit ab 3 mm Defizit.',
  ] },
  { version: '0.115.0', date: '2026-12-24', items: [
    'Weide schnell anpassen: Vor dem Beladen steht bei Rationen mit Weide jetzt „Weide ändern“. Dort änderst du Weidezeit und Aufwuchs und siehst gleich, wie viel kleiner die Mischung wird. „Weide beenden“ schaltet zurück auf die volle Mischration.',
  ] },
  { version: '0.114.0', date: '2026-12-24', items: [
    'Neu: Die Weide kann jetzt die Mischration ändern. In der Ration unter „Weide“ wählst du: Mischung gleichmäßig kürzen, je Futtermittel kürzen oder zwischen zwei Rationen (ohne Weide und bei voller Weide) rechnen lassen. Bestehende Rationen mit Weide bleiben, wie sie sind, bis du es umstellst.',
    'Für „je Futtermittel“ gibt es empfohlene Werte, z. B. weniger Grassilage und Eiweißkraftfutter. Dafür wählst du bei den Futtermitteln einmal die neue Futterart (unter „Weitere Angaben“). Mineralfutter behält beim gleichmäßigen Kürzen seine Menge.',
    'Die Aufnahme auf der Weide wird aus Weidezeit und Aufwuchs vorgeschlagen, etwa 1 kg TM je Stunde. Du kannst sie überschreiben.',
  ] },
  { version: '0.113.4', date: '2026-12-24', items: [
    'Wetter-Hinweise mit eigener Ecowitt-Station: Auch wenn die letzte Fütterung lange her ist, zählt der Regen der letzten Stunden jetzt mit. „Neuester Messwert“ zeigt beim Testen die richtige Uhrzeit.',
  ] },
  { version: '0.113.3', date: '2026-12-24', items: [
    'Wetter-Hinweise: Regen und Verdunstung zählen jetzt wirklich seit der letzten Fütterung mit dem Mischwagen. Bisher begann die Zählung auch nach „Futter vorlegen“ neu, der Regen war dann zu niedrig.',
  ] },
  { version: '0.113.2', date: '2026-12-24', items: [
    'Wetter-Hinweise mit eigener Ecowitt-Station: Die Abfrage reicht wieder etwas über die aktuelle Uhrzeit hinaus, damit der Regen der letzten Stunde nicht fehlt.',
  ] },
  { version: '0.113.1', date: '2026-12-24', items: [
    'Wetter-Hinweise mit eigener Ecowitt-Station: Antwortet Ecowitt nicht oder ist ausgelastet, versucht es die App bis zu dreimal. Das kann etwa 20 Sekunden dauern. Die Fehlermeldung sagt jetzt genauer, woran es liegt.',
  ] },
  { version: '0.113.0', date: '2026-12-24', items: [
    'Neu: Eingabehilfe für „Silomaße eintragen“. Sie führt durch Querschnitt, Länge und Höhe, Anschnitt und Dichte und zeigt am Ende das Volumen zur Kontrolle. Bestehende Maße änderst du wie bisher in der Maske.',
  ] },
  { version: '0.112.2', date: '2026-12-24', items: [
    'Wetter-Hinweise mit eigener Ecowitt-Station: „Schlüssel anzeigen“ blendet die beiden Schlüssel ein, damit du sie kopieren und auf einem anderen Gerät eintragen kannst. Sonst bleiben sie verdeckt.',
  ] },
  { version: '0.112.1', date: '2026-12-24', items: [
    'Wetter-Hinweise mit eigener Ecowitt-Station: Der Abruf funktioniert wieder. Die Änderung aus 0.111.2 ist zurückgenommen.',
  ] },
  { version: '0.112.0', date: '2026-12-24', items: [
    'Neu: Eingabehilfe für „Charge einlagern“. Sie führt in vier Schritten durch Futtermittel und Lagerort, Menge, Preis und Prüfen. „Alles auf einer Seite“ wechselt in die bisherige Maske, das Gerät merkt sich die Wahl. Legst du Rationen schon in der Maske an, öffnet auch das Einlagern gleich als Maske.',
  ] },
  { version: '0.111.2', date: '2026-12-24', items: [
    'Wetter-Hinweise mit eigener Ecowitt-Station: Die Abfrage reicht jetzt etwas über die aktuelle Uhrzeit hinaus, damit der Regen der letzten Stunde nicht fehlt.',
  ] },
  { version: '0.111.1', date: '2026-12-24', items: [
    'Reichweite im Rationsübergang: Futtermittel, die gerade mehr oder weniger werden, rechnet die App Tag für Tag mit der geplanten Mischung und danach mit der neuen Ration, nicht mit dem Verbrauch der letzten Tage.',
    'Korrigiert: Futter, das nur in der bisherigen Ration steht, kommt im Übergang an die richtige Stelle der Beladereihenfolge, auch wenn das Futter davor in zwei Teilen geladen wird.',
    'Fütterung korrigieren: Der Knopf heißt jetzt „Speichern“ und wird nicht mehr abgeschnitten.',
  ] },
  { version: '0.111.0', date: '2026-12-24', items: [
    'Neu: Rationsübergang. In einer neuen Ration kannst du „Übergang über … Tage“ eintragen. Die App mischt dann die ersten Tage aus der bisherigen und der neuen Ration, bei 4 Tagen z. B. 20, 40, 60 und 80 % neu, danach gilt die neue voll. Ohne Eingabe wird wie bisher sofort umgestellt.',
    'Vor dem Beladen, in der Übersicht und in der gespeicherten Fütterung steht z. B. „Übergang Tag 2 von 4: 40 % neue Ration“. Vor dem Beladen kannst du den Übergang beenden, in der Ration die Zahl der Tage ändern. Gilt auch beim Nachtragen.',
  ] },
  { version: '0.110.0', date: '2026-12-24', items: [
    'Wetter-Hinweise: Als Quelle lässt sich jetzt die eigene Ecowitt-Station wählen. Der Regen seit der letzten Fütterung kommt dann vom eigenen Regenmesser. Dafür trägst du in den Einstellungen Application Key, API Key und MAC-Adresse ein und tippst auf „Abfrage testen“. Die Schlüssel bleiben auf dem Gerät.',
  ] },
  { version: '0.109.5', date: '2026-12-24', items: [
    'Wetter-Hinweise: In den Einstellungen steht jetzt unter „So genau sind die Werte“, woher die Daten des gewählten Dienstes kommen und wie ungenau sie sein können. Open-Meteo liefert berechnete Werte, Bright Sky Messwerte der nächsten DWD-Station.',
  ] },
  { version: '0.109.4', date: '2026-12-24', items: [
    'Reichweite zusammengefasster Futtermittel (z. B. Ballen 4. und 5. Schnitt): Beim Wechsel von einem Schnitt auf den anderen war der Verbrauch viel zu hoch und die Reichweite zu kurz. Der Verbrauch wird jetzt je Tiergruppe über alle Schnitte gemeinsam gerechnet, ein noch liegender Ballen zählt erst mit der nächsten Vorlage.',
    'Die einzelnen Schnitte zeigen jetzt, wie lange sie allein für alle Gruppen reichen. Schnitte, die gerade nicht verfüttert werden, zählen mit ihrem Bestand mit.',
  ] },
  { version: '0.109.3', date: '2026-12-24', items: [
    'Restlänge messen und TS messen: Der Knopf heißt jetzt „Speichern“ und wird auf schmalen Handys nicht mehr abgeschnitten.',
  ] },
  { version: '0.109.2', date: '2026-12-24', items: [
    'Silo: Das Messen heißt jetzt überall „Restlänge messen“ statt mal „Nachmessen“, mal „Restmenge prüfen“.',
  ] },
  { version: '0.109.1', date: '2026-12-23', items: [
    'Lager: Heu, Einstreu und Lockfutter stehen nur noch in der Karte „Ohne Futteraufnahme“, weiter mit Verbrauch, Bestand und Reichweite. Die Rechnung öffnest du dort über die Zeile und „Reichweite berechnen“.',
    'Die Karte nennt jetzt auch den Verbrauch je Tag, wenn bisher nur Fütterungen und noch keine Stände eingetragen sind.',
  ] },
  { version: '0.109.0', date: '2026-12-23', items: [
    'Startseite: Welche Gruppe die Kurve „Futteraufnahme“ zeigt, lässt sich jetzt fest einstellen, unter „Kacheln anordnen“. Ohne Einstellung bleibt es bei der zuletzt gefütterten Gruppe.',
  ] },
  { version: '0.108.7', date: '2026-12-23', items: [
    'Grenzwerte: Neben „Speichern“ steht jetzt „Abbrechen“. „Vorgaben wiederherstellen“ ist ein eigener Knopf unten und fragt vorher nach.',
  ] },
  { version: '0.108.6', date: '2026-12-23', items: [
    'Beladen mit Bereich (z. B. 500–700 kg): Liegt die Menge darin, steht jetzt „Im Zielbereich“ statt „Fast am Ziel“.',
  ] },
  { version: '0.108.5', date: '2026-12-23', items: [
    'Ein Name für dieselbe Sache: Im ＋-Menü heißt „Ballen verbuchen“ jetzt wie auf der Startseite „Futter vorlegen“. Der Knopf im Formular heißt „Speichern“.',
    'Beladen: Statt des Mülleimers steht oben jetzt ein Knopf „Verwurf“, damit er nicht nach Löschen der Beladung aussieht.',
  ] },
  { version: '0.108.4', date: '2026-12-23', items: [
    'Dunkle Darstellung: Rote Knöpfe wie „Archivieren“ und „Stornieren“ sind jetzt gut lesbar.',
    'Zahl und Einheit bleiben zusammen, z. B. bei Lagermengen, TS und Kosten. Mengen stehen auf der Startseite, im Verlauf und beim Futter im Trog ohne Nachkommastelle.',
    'Kontrollkästchen sind überall gleich groß und besser zu treffen. Einige Felder, z. B. der Monat beim Milchpreis, sehen jetzt aus wie die anderen.',
    'Protokoll: Das eigene Gerät steht nicht mehr in jeder Zeile, nur noch ein anderes.',
    'Fütterung nachtragen: Vor der ersten Eingabe steht keine rote Abweichung mehr da.',
    'Kategorien zählen Futtermittel aus Unterkategorien mit.',
  ] },
  { version: '0.108.3', date: '2026-12-23', items: [
    'Lager, Reichweite: Der Verbrauch je Tag steht jetzt vorn und ganz lesbar, daneben der Bestand. Ballen je Tag und der Zeitraum stehen in der Rechnung.',
    'Startseite: Wann die nächste Fütterung dran ist und ob der Trog wohl leer ist, wird nicht mehr abgeschnitten. Letzte Fütterungen zeigen zuerst die Ration, darunter Zeit und TM-Abweichung.',
    'Knöpfe wie „Bestand übernehmen“ oder „Datum speichern“ waren abgeschnitten und heißen jetzt kurz „Übernehmen“ und „Speichern“.',
  ] },
  { version: '0.108.2', date: '2026-12-23', items: [
    'Charge mit geöffneten Ballen (z. B. Heu): Die Aufstellung geht jetzt auf. Geöffnete Ballen und der Verbrauch ohne Futteraufnahme stehen als eigene Angaben da.',
  ] },
  { version: '0.108.1', date: '2026-12-23', items: [
    'Futterkosten: Hat das Futter einer Gruppe keinen Preis, steht jetzt „–“ und „ohne Preis“ statt 0,00 €. Fehlt der Preis nur für einen Teil, steht die Menge dabei. Auch in der einzelnen Fütterung.',
  ] },
  { version: '0.108.0', date: '2026-12-23', items: [
    'Silo: Kante und Restlänge rechnen jetzt ab deiner letzten Messung weiter (gemessene Länge minus das seitdem entnommene Futter) statt aus dem ganzen Bestand. Nach einer späteren Einlagerung, Umlagerung oder Inventur gilt wieder der Bestand. Bestand und Reichweite in Tagen bleiben gleich.',
  ] },
  { version: '0.107.1', date: '2026-12-23', items: [
    'Fütterungen mit freier Kategorie (z. B. Grassilage frei) werden überall in TM bewertet: Die Abweichung in FM steht noch da, aber ohne Farbe. In der Mischgenauigkeit zählt für diese Fütterungen die TM.',
  ] },
  { version: '0.107.0', date: '2026-12-23', items: [
    'IOFC: Es zählen nur noch vollständige Tage. Der heutige Tag bleibt draußen, ebenso Tage, an denen die Gruppe nicht durchgehend gefüttert war. Bisher sprang die Kurve am letzten Tag nach oben.',
    'IOFC: Futterkosten einer Fütterung für mehr als 24 Stunden verteilen sich jetzt auf die ganze Zeit, z. B. bei 48 h auf zwei Tage. Kommt die nächste Fütterung bis zu 12 Stunden später als geplant, reicht die vorige bis dahin. Die Karte „Futterkosten“ zählt weiter am Tag der Fütterung.',
  ] },
  { version: '0.106.0', date: '2026-12-23', items: [
    'Formulare fragen jetzt nach, bevor Eingaben verloren gehen: Hast du etwas eingetragen und tippst auf „Zurück“ oder „Abbrechen“, kannst du verwerfen oder weiter bearbeiten. Ohne Änderung schließt das Formular wie bisher sofort.',
  ] },
  { version: '0.105.3', date: '2026-12-23', items: [
    'Lager: Wird der TS-Gehalt nach einer Messung von Hand geändert, steht jetzt „geändert“ mit der letzten Messung daneben (z. B. „geändert · gemessen 29 % vor 9 Tagen“). Bisher sah der neue Wert wie gemessen aus.',
  ] },
  { version: '0.105.2', date: '2026-12-23', items: [
    'Beladen, Einfachansicht: Ist bei einer freien Kategorie (z. B. Grassilage) zu viel geladen, steht jetzt „Zu viel“ mit der Menge da statt „erreicht“. Höchst- und Mindestmengen stehen kurz am Knopf des Futtermittels.',
    'Beladen und Entladen, Einfachansicht: „Fehlt“ und „Laden bis“ bleiben auch auf kleineren Handys über dem Ziffernblock sichtbar, ebenso der Knopf „Komplett leer“.',
  ] },
  { version: '0.105.1', date: '2026-12-23', items: [
    'Neue Beladung: Es gilt jetzt immer die zuletzt geänderte Tierzahl. Änderst du sie unter „Gruppen“ oder auf einem anderen Gerät, steht sie auch bei mitgefütterten Gruppen gleich richtig in der Beladung.',
  ] },
  { version: '0.105.0', date: '2026-12-23', items: [
    'Neue Beladung: Wird der Zuschlag nach Resten angepasst, stellst du bei der Hauptgruppe mit − und + jetzt sichtbar das Restfutter-Ziel ein. Der daraus berechnete Zuschlag steht klein daneben.',
    'Zuschlag nach Resten reagiert schneller: Die Reste der letzten Fütterung zählen am meisten, jede ältere Fütterung nur halb so viel wie die danach.',
  ] },
  { version: '0.104.0', date: '2026-12-22', items: [
    'Ration: Wechselst du bei einem Futtermittel zwischen FM und TM, je Tier, Gruppe oder 1000 kg Mischung, rechnet die App den Wert gleich um. Die Ration selbst bleibt gleich.',
    'Ration: Über den Futtermitteln steht jetzt die Tierzahl zum Umrechnen und lässt sich ändern. Mengen für die Gruppe passen sich sofort an, die Menge je Tier bleibt. Die Tierzahl der Gruppe in den Stammdaten ändert sich dadurch nicht.',
  ] },
  { version: '0.103.0', date: '2026-12-22', items: [
    'Neue Ration Schritt für Schritt: „＋ Neue Ration“ führt jetzt durch Grundlage, Futtermittel, Beladereihenfolge, Dauer und Zusätzliches und zeigt am Ende alles zum Prüfen. Bei „Ballen frei“ sind es drei Schritte. Fehler stehen gleich im jeweiligen Schritt.',
    'Eine neue Ration beginnt mit der bisherigen Ration der Gruppe. Wer nur wenig ändert, kommt mit „Direkt zum Prüfen“ schneller ans Ziel. Unter „Beginnen mit“ lässt sich eine andere Ration oder eine leere wählen.',
    '„Alles auf einer Seite“ wechselt in die gewohnte Maske, das Gerät merkt sich die Wahl. Bestehende Rationen öffnen weiter dort.',
  ] },
  { version: '0.102.3', date: '2026-12-22', items: [
    'Vorbereitung für die Eingabehilfe bei Rationen: Die Maske ist intern in Abschnitte aufgeteilt. An Aussehen und Bedienung ändert sich nichts.',
  ] },
  { version: '0.102.2', date: '2026-12-22', items: [
    'Futter vorlegen ist kürzer: Gruppen, Zeitpunkt sowie Ballengewicht und Verwurf stehen als eine Zeile da und lassen sich mit „Ändern“ aufklappen. Reste und Ballenzahl sind dadurch meist ohne langes Scrollen erreichbar. Zum Nachtragen beim Zeitpunkt auf „Ändern“ tippen.',
  ] },
  { version: '0.102.1', date: '2026-12-22', items: [
    'Nutzungsprotokoll: „Lager“ und „Füttern“ tragen nicht mehr zusätzlich den zuletzt gewählten Bereich des Verlaufs im Namen. Das betrifft nur die Auswertung des Protokolls.',
  ] },
  { version: '0.102.0', date: '2026-12-22', items: [
    'Startseite und Lager selbst einrichten: Ganz unten auf der Seite „Kacheln anordnen“ antippen, dann Kacheln verschieben oder ausblenden, im Lager auch jeden Lagerort einzeln. Gilt nur auf diesem Gerät und lässt sich auf den Standard zurücksetzen. Warnungen und Hinweise stehen immer oben, „Füttern“ bleibt immer sichtbar.',
  ] },
  { version: '0.101.0', date: '2026-12-22', items: [
    'Lager: Aufgeklappte Lagerorte bleiben auch nach einem Neustart der App offen, bis du sie wieder zuklappst (je Gerät).',
  ] },
  { version: '0.100.4', date: '2026-12-22', items: [
    'Reichweite, Rechnung: Zufütterung wie Kraftfutter am Roboter steht jetzt je Tag in einer Zeile. Bisher gab es nach jeder Änderung in den Stammdaten eine weitere, oft mit 0 kg. Summe und Reichweite waren richtig und ändern sich nicht.',
  ] },
  { version: '0.100.3', date: '2026-12-22', items: [
    'Abgleich mehrerer Geräte: Kein falscher Konflikt mehr, wenn ein Wert geändert, wieder zurückgestellt und später auf einem anderen Gerät neu geändert wird (z. B. TS 29 → 28 → 29 %, dann 27 %).',
  ] },
  { version: '0.100.2', date: '2026-12-22', items: [
    'Startseite, Lager und Auswertung rechnen deutlich schneller. Das macht sich vor allem bemerkbar, wenn sich über Monate viele Fütterungen ansammeln.',
  ] },
  { version: '0.100.1', date: '2026-12-22', items: [
    'Korrigiert: Wurde eine ältere Fütterung nachgetragen, hielt die App sie für die letzte. Die Frage nach Futterresten und der Zuschlag nach Resten richten sich jetzt nach dem Zeitpunkt der Fütterung, nicht nach dem Eintragen.',
  ] },
  { version: '0.100.0', date: '2026-12-21', items: [
    'IOFC-Karte: neue Zeile „IOFC Zukauf“ – Milcherlös minus nur das zugekaufte Futter. Dafür beim Futtermittel „Selbst erzeugt“ ankreuzen (Stammdaten → Futtermittel); gilt auch für frühere Fütterungen. Ohne Häkchen zählt ein Futtermittel als Zukauf.',
  ] },
  { version: '0.99.0', date: '2026-12-21', items: [
    'Startseite: Hinweis, wenn sich die Zahl der melkenden Kühe laut Roboter-Tabelle ändert, die Tierzahl der laktierenden Gruppe aber noch nicht angepasst ist. Die Tierzahl ändert sich nie von selbst.',
  ] },
  { version: '0.98.0', date: '2026-12-21', items: [
    'Roboter-Tabelle: Auch das Kraftfutter wird eingelesen („Futteraufnahme 1“ bis „5“ aus Lely Horizon oder „Kraftfutter“ aus der Vorlage) und gilt als Ist-Verbrauch der Zufütterung. Das Futtermittel je Spalte wählst du einmal, die App merkt es sich.',
  ] },
  { version: '0.97.0', date: '2026-12-21', items: [
    'Startseite: Hinweis „TS geschätzt“, solange der TS-Gehalt eines Futtermittels aus den aktiven Rationen auf einer Schätzung beruht, mit Knopf zurück auf den Ursprungswert (z. B. nach dem Aufdecken des Silos).',
  ] },
  { version: '0.96.0', date: '2026-12-21', items: [
    'Beladen: Der TS-Gehalt steht als kleiner Knopf in der Kopfzeile, auch in der Einfachansicht. Antippen öffnet ein Menü: TS ändern, bei geschätztem TS (~) zurück auf den Ursprungswert, Charge wechseln.',
  ] },
  { version: '0.95.0', date: '2026-12-21', items: [
    'TS-Gehalt: Beim Laden geänderte Werte werden als Schätzung gespeichert. Die App kennt jetzt den Ursprungswert je Charge (TS bei der Einlagerung oder eine neuere Messung bzw. ein Laborwert). Knopf zum Zurückstellen und Hinweis folgen.',
  ] },
  { version: '0.94.0', date: '2026-12-21', items: [
    'Milch: Roboter-Tabelle einlesen (CSV, z. B. aus Lely Horizon, oder eigene Vorlage). Die App schätzt die Ablieferung je Tag als Gesamtmenge minus separierte Milch und zeigt vorher, was übernommen wird. Milchwagen-Mengen gehen immer vor; die Abweichung dazu steht in der Ansicht „Milch“.',
  ] },
  { version: '0.93.0', date: '2026-12-21', items: [
    'Milch: Vorbereitung für das Einlesen der Roboter-Tabelle (z. B. Lely Horizon). Die Ablieferung je Tag wird aus Gesamtmenge minus separierter Milch geschätzt; Milchwagen-Mengen gehen immer vor. Das Einlesen folgt.',
  ] },
  { version: '0.92.5', date: '2026-12-18', items: [
    'Startseite: „Futter im Trog“ zeigt bei mehr als 5 Gruppen die übrigen jetzt unter „Alle … Gruppen anzeigen“ zum Aufklappen.',
  ] },
  { version: '0.92.4', date: '2026-12-17', items: [
    'IOFC: Gerechnet wird nur noch mit Tagen, für die Milch eingetragen ist. Vorher zählten Tierzahl und Futterkosten auch an Tagen ohne Milch mit (z. B. vor dem ersten Milch-Eintrag), dadurch waren Milch und IOFC je Kuh viel zu niedrig.',
  ] },
  { version: '0.92.3', date: '2026-12-17', items: [
    'IOFC-Karte: Der Verlauf nutzt jetzt den Wertebereich mit Achsenwerten, Schwankungen sind besser zu sehen. „TM Mischration“ lässt sich antippen und zeigt die TM je Futtermittel. Die Tabelle ist schmaler und passt aufs Handy.',
  ] },
  { version: '0.92.2', date: '2026-12-17', items: [
    'IOFC-Karte: oben der Verlauf „€ je Kuh und Tag“ im gewählten Zeitraum, für alle laktierenden oder die gewählte Gruppe. Tage ohne Milch oder Milchpreis bleiben leer, vorläufige Tage sind gestrichelt.',
  ] },
  { version: '0.92.1', date: '2026-12-17', items: [
    'Auswertung: Die IOFC-Karte sieht jetzt aus wie „Marge pro Kuh“: Tabelle je Kuh und Tag, je Tag und je 100 kg Milch mit Milch, TM und Kosten getrennt nach Mischration und Zufütterung. Umschalten zwischen allen laktierenden Gruppen und einer einzelnen; darunter der IOFC der ganzen Herde.',
  ] },
  { version: '0.92.0', date: '2026-12-17', items: [
    'IOFC: Futterkosten und vorgelegte TM werden jetzt getrennt nach Mischration und Zufütterung gerechnet, auch für alle laktierenden Gruppen zusammen – Grundlage für die neue IOFC-Tabelle in der Auswertung (folgt).',
  ] },
  { version: '0.91.1', date: '2026-12-17', items: [
    'Lager, Charge: Eingelagert, Gefüttert, Verwurf und Inventurdifferenz zeigen die TM klein dahinter; beim TS-Gehalt steht der TS bei der Einlagerung, wenn er vom aktuellen abweicht. Der umgerechnete Preis (FM ↔ TM) nutzt diesen TS, passend zu den Futterkosten.',
  ] },
  { version: '0.91.0', date: '2026-12-17', items: [
    'Freie Analyse: neue Kennzahl „Bestand TM je Futtermittel“. Der Verlauf in TM ändert sich nicht mit dem TS-Gehalt; „Bestand FM je Futtermittel“ zeigt den Bestand beim aktuellen TS.',
  ] },
  { version: '0.90.0', date: '2026-12-17', items: [
    'Futterkosten: werden jetzt über die Trockenmasse gerechnet (Preis je t FM geteilt durch den TS bei der Einlagerung). Wasser am nassen Anschnitt kostet damit nichts extra, und eine TS-Änderung verschiebt keine früheren Kosten mehr. Bei Silage mit geänderten TS-Werten können sich die Kosten dadurch leicht ändern.',
  ] },
  { version: '0.89.0', date: '2026-12-17', items: [
    'Silo, Restmenge prüfen: Die Abweichung wird in Trockenmasse verglichen, „Als Inventur übernehmen“ speichert die TM mit. Zwischenstände kann man jederzeit messen; für die Lagerdichte aus dem Verbrauch zählen aber nur Messungen mit mindestens 3 m Vorschub (oder 10 % des Silos) Abstand – vorher gilt die eingetragene Dichte. Eine ungewöhnlich hohe oder niedrige Dichte gilt weiter, ist aber markiert. Die Grenzen stehen in den Einstellungen unter „Lagerdichte aus dem Verbrauch“.',
  ] },
  { version: '0.88.1', date: '2026-12-17', items: [
    'Zeitschritte: Wer vor dem Ziel auf „Fertig“ tippt, wird gefragt („Erst 0:35 von 10:00 min – trotzdem fertig?“) und kann weiter mischen oder trotzdem abschließen.',
  ] },
  { version: '0.88.0', date: '2026-12-17', items: [
    'Zeitschritte wie „Nachmischen“ zählen jetzt groß rückwärts bis zum Ziel, mit Balken. Ist die Zeit um, vibriert das Handy, es piept dreimal, die Karte wird grün und zählt weiter („+0:40“). Der Bildschirm bleibt während der Fütterung an, damit der Alarm sicher kommt.',
  ] },
  { version: '0.87.0', date: '2026-12-17', items: [
    'Reichweite: wird jetzt in Trockenmasse gerechnet (Bestand TM ÷ Verbrauch TM je Tag). Eine TS-Änderung verschiebt die Tage nicht mehr. Der Verbrauch je Tag in FM steht mit dem aktuellen TS-Gehalt; in der Rechnung steht die TM klein darunter.',
  ] },
  { version: '0.86.0', date: '2026-12-17', items: [
    'Lager: Der Bestand wird jetzt in Trockenmasse geführt. Senkt man den TS-Gehalt (z. B. Regen am Anschnitt), wird das Silo dadurch nicht mehr „leichter“; nur die Entnahmen ab dann rechnen mit dem neuen TS. Die FM im Lager zeigt, was beim aktuellen TS drin ist, und kann sich deshalb mit einer TS-Änderung verschieben.',
  ] },
  { version: '0.85.7', date: '2026-12-17', items: [
    'Futterreste: „Trog leer seit“ steht zugeklappt unter „Weitere Angaben“ unter den Resten und erscheint nur, solange keine Reste (oder unter 1 %) eingetragen sind. Ist schon etwas gewählt, bleibt der Bereich offen.',
  ] },
  { version: '0.85.6', date: '2026-12-15', items: [
    'Lager: Die Lagerorte sind zugeklappt und zeigen nur Name, Menge und Füllbalken. Ein Tipp klappt Chargen, TS-Gehalt und Silo-Profil auf. Geöffnete Lagerorte bleiben offen, solange die App läuft.',
  ] },
  { version: '0.85.5', date: '2026-12-15', items: [
    'Reichweite (Lager und Startseite): Unter den Tagen steht, wann das Futtermittel leer ist. „Ohne Futteraufnahme“ ist die zweite Karte im Lager, direkt nach der Reichweite.',
  ] },
  { version: '0.85.4', date: '2026-12-15', items: [
    'Reichweite, Rechnung: „Entnahmen der letzten Tage“ als Liste in fester Zeilenform. Datum und Art stehen links, die Menge rechts, darunter Gruppen und „bis …“. Die Spalte wird nicht mehr zusammengequetscht.',
  ] },
  { version: '0.85.3', date: '2026-12-15', items: [
    'Lager: „Ohne Futteraufnahme“ steht unter den Lagerorten statt ganz oben, die Zeilen sehen aus wie bei der Reichweite. Antippen öffnet „Stand eintragen“. Bei Ballen schaltet man dort oben zwischen „Neu geöffnet“ und „Stand“ um, eine neue Lieferung geht über „Lieferung einlagern“.',
  ] },
  { version: '0.85.2', date: '2026-12-15', items: [
    'Erklärungen: Jede Erklärung hat ihr eigenes „?“ direkt an der Beschriftung oder Überschrift, der Text erscheint gleich darunter. Wo keine Beschriftung passt, steht „? Erklärung“ an der Stelle des Texts.',
  ] },
  { version: '0.85.1', date: '2026-12-15', items: [
    'Demo: Der Beispielbetrieb nutzt jetzt alle Funktionen, u. a. Ballen nach Bedarf für das Jungvieh, Heu mit „neu geöffnet“, Silomaße mit Restlänge, Milch mit Milchpreis (IOFC), TS-Messungen und eine Preisänderung. In den Einstellungen unter „Daten“ mit „Demo-Daten zurücksetzen“ neu laden.',
  ] },
  { version: '0.85.0', date: '2026-12-15', items: [
    'Einstellungen: „Nutzung protokollieren“ (Standard aus). Eingeschaltet merkt sich die App, welche Knöpfe wo getippt werden, wie weit gescrollt wird und wie lange eine Ansicht offen ist – ohne eingegebene Werte und Namen. Bleibt auf diesem Gerät, lässt sich als Datei speichern und löschen.',
  ] },
  { version: '0.84.0', date: '2026-12-15', items: [
    'Erklärungen hinter „?“: Lange Erklärtexte sind im Alltag ausgeblendet. Ein Tipp auf das „?“ oben rechts in der Karte blendet alle Erklärungen der Seite an ihrer Stelle ein (grün hinterlegt), ein zweiter wieder aus. Texte mit aktuellen Werten oder Warnungen bleiben immer sichtbar.',
  ] },
  { version: '0.83.16', date: '2026-12-15', items: [
    'Weitere Formulare mit der Knopfzeile unten: TS messen, Nachtragen, Verbrauch eintragen, Milch, Grenzwerte, Wetter und Rest im Wagen. „Fütterung stornieren“ steht rot unter „Weitere Aktionen“.',
    'Gleichmäßigere Abstände: In Auswertung und Analyse kleben Datum, Gruppe und Schalter nicht mehr aneinander. Aktionen haben Abstand zum Inhalt darüber. Beim Abgleich stehen Senden und Empfangen gleich groß nebeneinander.',
    'Entladen: Die große Zahl passt in die Karte. „Verbrauch eintragen“ hat wieder eine Überschrift.',
  ] },
  { version: '0.83.15', date: '2026-12-15', items: [
    'Keine abgeschnittenen Texte mehr: Lange Auswahlknöpfe (Waage, „Trog leer seit“, Umgang mit Resten) brechen in zwei Zeilen um, Felder passen in ihre Spalte, Platzhalter sind kürzer. Eine sehr große Zahl beim Beladen (z. B. „Zu viel +1.750 kg“) wird kleiner gesetzt und passt in die Karte.',
  ] },
  { version: '0.83.14', date: '2026-12-15', items: [
    '＋-Menü: Das Häufige steht direkt über dem Knopf (Ballen verbuchen, TS messen, Nachtragen), Seltenes wie „Lagerort anlegen“ und „Sicherung einlesen“ oben.',
    'Futter vorlegen: „＋ Ballen-Ration für …“ erscheint nur noch bei angehakten Gruppen, die Liste bleibt kurz.',
  ] },
  { version: '0.83.13', date: '2026-12-15', items: [
    'Einheitlich: „Archivieren“ steht bei Futtermittel, Gruppe, Kategorie und Lagerort wie bei Charge und Ration unter „Weitere Aktionen“, nicht mehr direkt unter „Speichern“. Die Aktionen einer Charge stehen als gleichmäßiges Raster, die Angaben der Charge sind größer geschrieben.',
    'Lagerort: „Reihenfolge der Chargen“ und „Entnahme“ stehen unter „Weitere Angaben“ (öffnet sich, wenn etwas vom Standard abweicht). Das Formular passt so meist auf eine Seite.',
    'Rationen: „＋ Neue Ration“ steht klein neben dem Gruppennamen, die Liste wird kürzer. Bei mitgefütterten Gruppen überlagert „nach Resten anpassen“ nicht mehr das Zuschlagsfeld.',
  ] },
  { version: '0.83.12', date: '2026-12-15', items: [
    'Verlauf und Lager: Fütterungen und Reichweiten in fester Zeilenform. Oben Ration bzw. Futtermittel und Menge bzw. Tage, darunter je eine Zeile. Die Zeile antippen öffnet die Fütterung bzw. die Rechnung. Die Reiter im Verlauf stehen nicht mehr aneinander.',
  ] },
  { version: '0.83.11', date: '2026-12-15', items: [
    'Fütterung: „Beladung starten“, „Keine Reste“ / „Weiter mit Resten“, „Entladen“ und „Fütterung speichern“ stehen immer unten am Bildschirmrand an derselben Stelle, wie die Waage beim Beladen. Kein Scrollen mehr bis zum Knopf.',
    'Alle Formulare: Die Knopfzeile mit „Abbrechen“ und „Speichern“ bleibt beim Scrollen unten sichtbar. Lange Knopftexte brechen nicht mehr um.',
  ] },
  { version: '0.83.10', date: '2026-12-15', items: [
    'Startseite: Bei „Futter im Trog“ war der Gruppenname bei langem Text kaum noch zu sehen. Der Text steht jetzt unter dem Namen.',
  ] },
  { version: '0.83.9', date: '2026-12-15', items: [
    'Futter vorlegen, Reste-Abfrage, Zuschlag und „Ballen gezählt?“: unten „Abbrechen“ links und eine Hauptaktion rechts. Bei den Resten ist „Keine Reste“ jetzt ein normaler Knopf, „Weiter zur Beladung“ die Hauptaktion.',
  ] },
  { version: '0.83.8', date: '2026-12-15', items: [
    'Startseite aufgeräumt: größere Schrift, je Zeile Name und Zahl, darunter höchstens eine Zeile; je Karte höchstens 5 Einträge.',
  ] },
  { version: '0.83.7', date: '2026-12-15', items: [
    'Ration: „＋ Neue Ration“ steht oben, unten „Abbrechen“ neben „Speichern“. „Mitgefütterte Gruppen“ und „Chargen ausschließen“ stehen unter „Weitere Angaben“, „Archivieren“ (rot, mit Rückfrage) unter „Weitere Aktionen“. Ein geöffnetes „Weitere Angaben“ bleibt offen, auch wenn sich das Formular neu zeichnet.',
  ] },
  { version: '0.83.6', date: '2026-12-15', items: [
    'Futtermittel, Gruppen, Kategorien und Lagerorte: „＋ Neu …“ steht oben über der Liste. Gruppe und Kategorie haben „Abbrechen“ neben „Speichern“. „Archivieren“ ist rot und fragt vorher nach.',
  ] },
  { version: '0.83.5', date: '2026-12-15', items: [
    'Lager: Verwurf, Stand, Lagerort, Silomaße und Restmengen-Messung haben unten dieselbe Knopfzeile mit „Abbrechen“ links. „Messung speichern“ ist jetzt die Hauptaktion. Beim Lagerort stehen Kapazität, „wetteroffen“, Kammerbreite und Wandhöhe unter „Weitere Angaben“.',
  ] },
  { version: '0.83.4', date: '2026-12-15', items: [
    'Charge: Oben stehen Verfüttern, Umlagern und Verwurf; Inventur, Preis, Datum, „Als leer melden“ und „Einlagerung stornieren“ stehen unter „Weitere Aktionen“ (die letzten beiden in Rot). Die kleinen Formulare (Inventur, Preis, Datum, Umlagern) haben große Knöpfe mit „Abbrechen“ links.',
  ] },
  { version: '0.83.3', date: '2026-12-15', items: [
    'Charge einlagern: Preis je t FM und je t TM bedingen sich gegenseitig. Was man in einem Feld eingibt, steht im anderen als berechneter Wert (grau). Der TS-Gehalt steht wieder in der Hauptmaske.',
  ] },
  { version: '0.83.2', date: '2026-12-15', items: [
    'Charge einlagern: Oben stehen nur noch Futtermittel, Lagerort, Datum und Menge. TS-Gehalt, Preis und Notiz stehen unter „Weitere Angaben“ (öffnet sich, wenn dort schon etwas steht). Stückzahl und Gewicht je Stück erscheinen oben nur bei Ballenlager oder Ballen-Futtermittel. Neu: „Abbrechen“ neben „Einlagern“.',
  ] },
  { version: '0.83.1', date: '2026-12-15', items: [
    'Futtermittel: Das Formular ist kürzer. „Reichweite zusammen mit“ und „An TS-Messung erinnern“ stehen unter „Weitere Angaben“, die Startschätzung erscheint nur bei „Verbrauch ohne Futteraufnahme“. Neu: „Abbrechen“ neben „Speichern“.',
  ] },
  { version: '0.83.0', date: '2026-12-15', items: [
    'Vorbereitung für einheitliche Knöpfe und kürzere Formulare (noch keine sichtbare Änderung).',
  ] },
  { version: '0.82.2', date: '2026-12-15', items: [
    'Freie Analyse: „Milch je Kuh und Tag“, „IOFC je Kuh und Tag“ und „IOFC Herde“ im Verlauf (je Tag).',
  ] },
  { version: '0.82.1', date: '2026-12-15', items: [
    'IOFC: Fortgeschriebene Milchmenge gilt wie ein fortgeschriebener Milchpreis als vorläufig und ist so markiert.',
  ] },
  { version: '0.82.0', date: '2026-12-15', items: [
    'Auswertung: Karte „IOFC“ (Milcherlös minus Futterkosten) je laktierender Gruppe und für die ganze Herde, mit Hinweisen zu fortgeschriebener Milch und vorläufigen Preisen.',
  ] },
  { version: '0.81.0', date: '2026-12-15', items: [
    'Milchpreis je Monat eintragen (in der Ansicht „Milch“), auch rückwirkend. Fehlt ein Monat, gilt vorläufig der letzte bekannte Preis.',
  ] },
  { version: '0.80.1', date: '2026-12-15', items: [
    'Milch: Trägt man für „alle laktierenden“ eine Gesamtmenge und zusätzlich eine einzelne Gruppe ein, wird die Menge der Gruppe von der Gesamtmenge abgezogen und nur der Rest auf die übrigen Gruppen verteilt.',
  ] },
  { version: '0.80.0', date: '2026-12-15', items: [
    'Milch: Gruppen lassen sich als „laktierend“ markieren. In der Auswertung gibt es „Milch eintragen“ für einen Zeitraum, je Gruppe oder für alle, als Gesamtmenge oder je Kuh und Tag, bevorzugt aus dem Milchwagen.',
  ] },
  { version: '0.79.0', date: '2026-12-15', items: [
    'Chargenpreis wahlweise je Tonne Trockenmasse: Beim Einlagern und bei Preisänderungen reicht ein Feld, das andere rechnet die App mit dem TS-Gehalt.',
  ] },
  { version: '0.78.1', date: '2026-12-15', items: [
    'Futterkosten: Der übrige Verbrauch von Heu, Einstreu und Lockfutter steht als eigene Zeile.',
  ] },
  { version: '0.78.0', date: '2026-12-15', items: [
    'Lager: Für Heu, Einstreu und Lockfutter Stände eintragen: bei Ballen „Neu geöffnet“ und „Stand“ (z. B. halber Ballen), sonst „Leer“ oder eine Menge. Gefütterte Mengen buchen vom offenen Ballen ab, den übrigen Verbrauch und die Reichweite rechnet die App aus den Ständen.',
  ] },
  { version: '0.77.0', date: '2026-12-15', items: [
    'Heu, Einstreu und Lockfutter lassen sich wieder vorlegen und als Zufütterung planen. Fütterungen buchen sie wieder ab.',
  ] },
  { version: '0.76.2', date: '2026-12-12', items: [
    'War der Trog früher leer, rechnen jetzt alle Stellen gleich mit den Stunden, in denen gefressen wurde: Auswertung, Futterkosten je Tier und Tag, freie Analyse und die Fütterung im Verlauf („20 h gefressen (von 24 h)“).',
  ] },
  { version: '0.76.1', date: '2026-12-12', items: [
    'Futterkosten je Gruppe: Eine gemeinsame Futtervorlage wird nach derselben Aufteilung wie das Gefressene auf die Gruppen verteilt, nicht mehr fest nach Tierzahl.',
  ] },
  { version: '0.76.0', date: '2026-12-12', items: [
    'Startseite: neue Karte „Futter im Trog“. Für jede Gruppe steht, wie viel Futter wahrscheinlich noch vorliegt und wann der Trog leer ist, geschätzt aus ihrem Verbrauch der letzten Fütterungen.',
  ] },
  { version: '0.75.0', date: '2026-12-12', items: [
    'Wie lange hält die Vorlage: Die Schätzung rechnet jetzt je Gruppe aus deren eigenem Verbrauch, auch wenn die Gruppen wechselnd zusammen gefüttert werden. Bekommt eine Gruppe früher neu, behalten die anderen ihre Schätzung. Werden die Tröge zu verschiedenen Zeiten leer, steht die Uhrzeit je Trog dabei.',
  ] },
  { version: '0.74.0', date: '2026-12-12', items: [
    'Gemeinsame Futtervorlage für mehrere Gruppen: Sobald alle Gruppen neu bekommen haben, verteilt die App das Gefressene danach, wie viel jede Gruppe sonst frisst und wie lange sie Futter hatte, statt fest nach Tierzahl.',
    '„Trog leer seit“ zählt jetzt: Die Stunden ohne Futter gehen nicht in kg TM je Tier und Tag ein, und der Restfutter-Zuschlag steigt, wenn die Mischration zu früh leer war.',
  ] },
  { version: '0.73.0', date: '2026-12-12', items: [
    'Futter vorlegen für mehrere Gruppen: Die Reste der letzten Vorlage werden jetzt je Gruppe abgefragt, weil jede Gruppe ihren eigenen Trog hat. Mit „Bei allen keine Reste“ geht es in einem Schritt.',
    'Bei „Keine Reste“ lässt sich angeben, seit wann der Trog ungefähr leer war (vor 2–8 Stunden oder Uhrzeit), beim Futter vorlegen und vor der Beladung. Die Angabe wird gespeichert; die Rechnung nutzt sie im nächsten Schritt.',
  ] },
  { version: '0.72.0', date: '2026-12-10', items: [
    'Futtermittel: neue Einstellung „Verbrauch ohne Futteraufnahme“ (Ballen oder Menge, optional mit Startschätzung je Tag) für Heu, Einstreu und Lockfutter. Gewogene Mengen in Rationen zählen weiter zur Futteraufnahme, buchen aber nicht mehr vom Lager ab. Stände eintragen folgt im nächsten Schritt.',
  ] },
  { version: '0.71.0', date: '2026-12-10', items: [
    'Verbrauch eintragen (z. B. Kraftfutter): statt des Verbrauchs lässt sich jetzt auch der Bestand im Lager an einem Tag eingeben (heute = jetzt). Die App rechnet den Verbrauch seit dem letzten Eintrag aus: Schätzung plus Bestand laut App minus eingegebener Bestand. Einlagerungen und Mischwagen-Entnahmen zählen dabei nicht als Verbrauch.',
  ] },
  { version: '0.70.4', date: '2026-12-10', items: [
    'Einfachansicht: statt „Fehlmenge“ steht jetzt kurz „Fehlt:“, die Beschriftungen sind größer und besser lesbar.',
  ] },
  { version: '0.70.3', date: '2026-12-10', items: [
    'Einfachansicht beim Beladen und Entladen: „Laden bis“ (bzw. „Waage bis“/„Entladen bis“) steht jetzt genauso groß wie die Fehlmenge.',
  ] },
  { version: '0.70.2', date: '2026-12-10', items: [
    'Freie Analyse: „Futterkosten“ und „Futterkosten je Tier und Tag“ als Werte, je Fütterung oder je Tag, auch im CSV.',
  ] },
  { version: '0.70.1', date: '2026-12-10', items: [
    'Im Verlauf zeigt jede Fütterung ihre Futterkosten, je Tier und Tag und bei mehreren Gruppen je Gruppe.',
  ] },
  { version: '0.70.0', date: '2026-12-10', items: [
    'Auswertung: neue Karte „Futterkosten“ mit Kosten gesamt, je Gruppe, je Tier und Tag und je Futtermittel, gerechnet aus den Preisen der Chargen. Ändert man einen Preis, rechnen sich die Kosten neu. Futter ohne Preis wird mit Menge angezeigt; Verwurf steht als Verlust in €.',
  ] },
  { version: '0.69.0', date: '2026-12-10', items: [
    'Beladen und Entladen: Zeigt die eingegebene Waage in die falsche Richtung (beim Laden weniger, beim Entladen mehr als vorher), wird sie nicht gleich eingetragen. Die App fragt nach: „Eingabe korrigieren“ oder „Trotzdem eintragen“.',
  ] },
  { version: '0.68.1', date: '2026-12-10', items: [
    'Einfachansicht beim Beladen und Entladen: ganz oben steht jetzt groß die Fehlmenge (oder „Zu viel“), darunter „Laden bis“ und die letzte Schaufel. Der Name des Futtermittels steht nur zu Beginn des Schritts groß und danach klein in der Kopfzeile.',
  ] },
  { version: '0.68.0', date: '2026-12-09', items: [
    'Beladen und Entladen: neue Einfachansicht (Standard) mit großem Namen, großem Ziel und nur der letzten Eingabe. Über „Details“ oben rechts kommen Zeitstrahl, Charge, TS-Gehalt und ältere Eingaben zurück; die Wahl wird auf dem Gerät gemerkt.',
  ] },
  { version: '0.67.1', date: '2026-12-04', items: [
    'In der Charge öffnet „Verfüttern“ jetzt „Futter vorlegen“: mit Datum, Uhrzeit und mehreren Gruppen.',
  ] },
  { version: '0.67.0', date: '2026-12-04', items: [
    'Futter vorlegen (früher „Ballen vorlegen“): Neben Ballen lässt sich auch Futter aus dem Fahrsilo oder einem anderen Lager in kg vorlegen, mit Datum, Uhrzeit und mehreren Gruppen, z. B. wenn die Ballen-Gruppen abends Reste vom Silo bekommen.',
  ] },
  { version: '0.66.3', date: '2026-12-04', items: [
    'Korrigiert: Beim Nachtragen einer Ballen-Vorlage fragt die App nach den Resten der Vorlage davor, nicht nach der neuesten.',
  ] },
  { version: '0.66.2', date: '2026-12-04', items: [
    'Korrigiert: Die Futteraufnahme in der Auswertung zählt Reste einer noch laufenden Ballen-Vorlage nicht mehr vorab mit.',
  ] },
  { version: '0.66.1', date: '2026-12-04', items: [
    'Korrigiert: Wenn Gruppen bei Ballen getrennt vorgelegt werden, zählen die Reste jetzt nur bei den Gruppen, für die sie angegeben wurden.',
  ] },
  { version: '0.66.0', date: '2026-12-03', items: [
    'Reichweite · Simulation „Reichen bis“: zeigt jetzt auch, wie viel bei jetzigem Verbrauch bis zu dem Tag fehlt bzw. übrig bleibt (bei Ballen auch in Ballen).',
  ] },
  { version: '0.65.1', date: '2026-12-02', items: [
    'Korrigiert: Eine geänderte Tierzahl bei der Ballenvorlage wird jetzt wie bei der Mischration für die Gruppe gespeichert und beim nächsten Mal vorgeschlagen.',
  ] },
  { version: '0.65.0', date: '2026-12-02', items: [
    'Zuschlag nach Resten: Wird der Zuschlag von Hand um mehr als den größten Schritt der Regelung geändert (Vorgabe 2 Punkte), kommt ein Hinweis: für einmalig mehr oder weniger lieber die Fütterungszeit anpassen (z. B. 26 h statt 24 h), für dauerhaft die Ration.',
  ] },
  { version: '0.64.1', date: '2026-12-02', items: [
    'Zuschlag nach Resten: Der angepasste Zuschlag wird auf ganze Prozent gerundet. Geladen wird mit genau dem Wert, der angezeigt wird.',
    'Korrigiert: − und + beim Zuschlag sprangen bei Kommawerten auf die nächste ganze Zahl, das Ziel wurde dadurch krumm (z. B. 4,4 %). Jetzt verschiebt jeder Tipp Zuschlag und Ziel um genau einen Punkt.',
  ] },
  { version: '0.64.0', date: '2026-12-02', items: [
    'Neue Seite „Zuschlag“ nach den Futterresten: Sie zeigt den Zuschlag aller Gruppen gesammelt, mit Ziel, den Resten von heute und dem Soll der Fütterung. Dort lässt er sich mit − und + noch ändern, bevor die Beladung startet. Die Seite kommt nur, wenn bei mindestens einer Gruppe „Zuschlag nach Resten anpassen“ eingeschaltet ist.',
    'In der Beladung steht die Zeile mit dem Zuschlag nicht mehr über den Schritten.',
  ] },
  { version: '0.63.1', date: '2026-12-02', items: [
    'Fehlbeladung ausgleichen: Bei zu viel gilt jetzt dasselbe wie bei zu wenig. Beim Überladen fragt „Übernehmen und weiter“ erst, ob die folgenden Futtermittel erhöht werden sollen („Ausgleichen und weiter“, „Ohne Ausgleich weiter“, „Zurück zum Laden“).',
    'Korrigiert: Der Ausgleich wurde schon bei kleinen Abweichungen innerhalb der Ladetoleranz angeboten. Jetzt fragt die App nur außerhalb der Toleranz, getrennt nach unter und über Soll.',
  ] },
  { version: '0.63.0', date: '2026-12-02', items: [
    'Fehlbeladung ausgleichen: Die App fragt nicht mehr bei jeder Zwischenwägung, sondern erst beim Abschließen des Schritts, im Hinweis über dem Ziffernblock („… zu wenig geladen“): „Ausgleichen und weiter“, „Ohne Ausgleich weiter“ oder „Zurück zum Laden“. Ziel und letzte Eingaben bleiben dabei an ihrem Platz.',
    'Der Text nennt jetzt klar, wie viel weniger bzw. mehr insgesamt entsteht (z. B. „mit 1.246,7 kg weniger“).',
    'Ein angenommener Ausgleich steht nur noch in der Übersicht (Σ) und im Ausgleich-Schritt, dort lässt er sich zurücknehmen. Wird der Schritt wieder geöffnet, fragt die App beim Abschließen erneut.',
  ] },
  { version: '0.62.0', date: '2026-12-02', items: [
    'Beim Silo steht jetzt ein Längsschnitt: der Rest gefüllt, der schon entnommene Teil hell, die Anschnittkante laut Bestand gestrichelt („Rest 22 m (berechnet)“) und die zuletzt gemessene Kante als durchgezogene Linie mit Datum. Darunter: Kante bei x m, Restlänge und Vorschub in cm pro Tag. Antippen öffnet „Nachmessen“.',
    'Beim Nachmessen siehst du die Kante laut App und deine Eingabe im Längsschnitt und die Abweichung in Metern, zusätzlich zur Abweichung in kg.',
    'Lager: neue Karte „Silos: Restlänge und Vorschub“ unter der Reichweite.',
    'Wird in ein teilgefülltes Silo mit Maßen eingelagert, fragt die App jetzt in jedem Fall nach, ob die Maße angepasst werden sollen, auch wenn vorher die Entnahme im Lager abgefragt wurde.',
  ] },
  { version: '0.61.0', date: '2026-12-02', items: [
    'Silomaße trägst du jetzt unter Lager beim Silo ein („Silomaße eintragen“), nicht mehr beim Lagerort. Der Querschnitt wird mit kleinen Grafiken gewählt: Kammer, freier Haufen, überfüllte Kammer, Siloschlauch oder Fläche direkt. Eine Skizze zeigt, was wo gemessen wird; die Höhe misst du an der Wand bzw. Schulter, die Wölbung (in cm) kommt obendrauf.',
    'Wird in ein Silo mit Maßen eingelagert, fragt die App direkt danach, ob die Maße angepasst werden sollen (das Silo wird länger oder höher).',
    'Beim Lagerort stehen für Fahrsilos jetzt optional Kammerbreite und Wandhöhe als Vorschlag für die Maße.',
  ] },
  { version: '0.60.1', date: '2026-12-02', items: [
    'Vorbereitung für die Anschnittkante im Silo: Die App kann jetzt aus dem Bestand und der Lagerdichte ausrechnen, wo die Kante im Silo liegt, wie viele Meter noch übrig sind und wie viele Zentimeter am Tag der Vorschub beträgt. Zu sehen ist das erst in einem der nächsten Schritte.',
  ] },
  { version: '0.60.0', date: '2026-12-02', items: [
    'Silomaße gehören jetzt zum Silostock, nicht mehr zum Lagerort: Sie gelten für alles, was gerade im Silo liegt, und laufen aus, wenn das Silo leer ist. Vorhandene Maße gelten weiter für den jetzigen Inhalt.',
    'Neue Lagerarten „Freier Haufen“ und „Siloschlauch“. Die Eingabe der Maße mit Querschnitt (Kammer, Haufen, überfüllte Kammer, Schlauch) folgt im nächsten Schritt.',
    'Die Lagerdichte aus dem Verbrauch rechnet nur noch mit Messungen des jetzigen Silostocks.',
  ] },
  { version: '0.59.0', date: '2026-12-02', items: [
    'Restfutter-Regelung: In der Ration lässt sich „Zuschlag nach Resten anpassen“ einschalten. Der Zuschlag der Ration ist dann das Ziel; beim Start passt die App ihn an die Reste der letzten Fütterungen an (z. B. Ziel 2 %, 4 % Rest → Zuschlag 0 %). Beim Beladen steht „Zuschlag … (Ziel …, angepasst nach Resten)“.',
    'Wer den Zuschlag beim Start von Hand ändert, verschiebt damit das Ziel für diese Fütterung; die Anpassung bleibt an.',
    'Liegt der angepasste Zuschlag mehrere Fütterungen in Folge deutlich neben dem Ziel, schlägt der Startbildschirm vor, die Ration anzupassen.',
    'Mitgefütterte Gruppen haben in der Ration einen eigenen Restfutter-Zuschlag und können ihn ebenfalls nach Resten anpassen. Ohne Anpassung steht beim nächsten Start wieder der zuletzt gefütterte Zuschlag.',
    '„Keine Reste“ wird jetzt mit der Fütterung gespeichert.',
    'Einstellungen → Grenzwerte: neuer Abschnitt Restfutter-Regelung (Fütterungen für das Mittel, größte Änderung je Fütterung, wann eine Rationsanpassung vorgeschlagen wird).',
  ] },
  { version: '0.58.1', date: '2026-12-01', items: [
    'Eine Beladung oder Entladung, die seit über 30 Minuten ohne Eingabe offen ist, zeigt oben „Fütterung von … Uhr noch nicht gespeichert“.',
  ] },
  { version: '0.58.0', date: '2026-12-01', items: [
    'Die Uhrzeit einer Fütterung ist jetzt das Ende des Beladens, nicht mehr der Moment, in dem auf „Speichern“ gedrückt wird. Wer erst später speichert, muss die Uhrzeit nicht mehr korrigieren.',
  ] },
  { version: '0.57.1', date: '2026-12-01', items: [
    'Entladen: Wer nach dem Start des Entladens zurückgeht und die Reihenfolge ändert, entlädt jetzt auch in der neuen Reihenfolge. Bisher blieb die alte.',
    'Ballen vorlegen: Die Schätzung im Formular rechnet die angegebenen Reste nur der Vorlage zu, nach der gefragt wurde. Das betraf nur Vorlagen mit wechselnden Gruppen.',
  ] },
  { version: '0.57.0', date: '2026-12-01', items: [
    'Entladen: Bekommt eine Gruppe mehr oder weniger als ihr Soll, passt sich das Soll aller folgenden Gruppen anteilig an. Bisher musste die letzte Gruppe den Unterschied allein tragen. Bei der Gruppe steht dann „Soll angepasst (Plan …)“.',
    'Vor dem Entladen („Jetzt entladen?“) steht die Entladereihenfolge und lässt sich mit den Pfeilen ändern. Sie gilt wie auf dem Startbildschirm als Standard für die Hauptgruppe.',
  ] },
  { version: '0.56.0', date: '2026-12-01', items: [
    'Ballen vorlegen: Schon beim Eintippen der Ballen steht unter „Vorgelegt“, wie lange die Vorlage wahrscheinlich reicht und wann wieder gefüttert werden muss. Sobald die Reste der letzten Vorlage angegeben sind, zählt auch diese letzte Vorlage mit.',
    'Die Schätzung nimmt jetzt das Mittel der letzten bis zu 3 abgeschlossenen Vorlagen derselben Gruppen statt nur der letzten.',
    'Startseite: Bei „Ballen vorlegen“ steht neben „seit x h“ auch, wann die laufende Vorlage wahrscheinlich leer ist.',
  ] },
  { version: '0.55.0', date: '2026-12-01', items: [
    'Ballen vorlegen: Ab der zweiten Vorlage derselben Gruppen zeigt die laufende Vorlage in der Fütterung „Wahrscheinlich leer in x Stunden um y Uhr (Datum)“. Grundlage ist, wie viel die Tiere bei der letzten Vorlage tatsächlich gefressen haben (TM je Tier und Stunde, Reste im Trog eingerechnet).',
  ] },
  { version: '0.54.0', date: '2026-11-30', items: [
    'TS der Mischung: Jede Fütterung zeigt den berechneten TS-Gehalt der Mischung, in der Fütterung und im Verlauf.',
    'Eine Probe der Mischung lässt sich messen (TS-Messung → Mischung oder direkt an der Fütterung) und wird mit dem berechneten Wert verglichen. Weicht sie stark ab, erinnert die App, die Silagen und anderen feuchten Futtermittel dieser Fütterung zu messen. Schwelle und TS-Grenze unter Einstellungen → Grenzwerte.',
  ] },
  { version: '0.53.0', date: '2026-11-30', items: [
    'Freie Analyse: Schaufelwerte je Futtermittel als Kurve: volle Schaufel, schwerste Schaufel, Zeit je Schaufel und Anzahl, je Fütterung oder je Tag.',
  ] },
  { version: '0.52.0', date: '2026-11-30', items: [
    'Analyse: neue Auswertung „Schaufeln“ je Futtermittel mit Anzahl, Gewicht (volle Schaufel, Mittel, höchstes), Zeit je Schaufel und kg je Minute.',
  ] },
  { version: '0.51.0', date: '2026-11-30', items: [
    'Reichweitensimulation im Lager unter „Rechnung · Simulation ›“: Verbrauch in % und/oder kg je Tag ändern und sehen, wie lange es reicht, oder ein Datum wählen und sehen, wie viel je Tag dafür höchstens verbraucht werden darf.',
  ] },
  { version: '0.50.1', date: '2026-11-30', items: [
    'Reichweite bei Ballen nach Bedarf: Eine Vorlage reicht bis zur nächsten derselben Gruppen. Der gerade vorgelegte Ballen zählt erst mit, wenn der nächste kommt, statt den Verbrauch kurz nach dem Vorlegen hochzutreiben.',
  ] },
  { version: '0.50.0', date: '2026-11-30', items: [
    'Inventur bei Ballen in Stück: Die gezählte Anzahl ersetzt die berechnete, der Bestand in kg ergibt sich über das Ballengewicht.',
  ] },
  { version: '0.49.0', date: '2026-11-30', items: [
    'Reichweite zusammenfassen: Futtermittel, die sich ersetzen (z. B. Ballen 4. und 5. Schnitt), bekommen im Futtermittel unter „Reichweite zusammen mit“ denselben Namen. Lager und Startseite zeigen sie dann als eine Reichweite, die einzelnen bleiben aufklappbar.',
  ] },
  { version: '0.48.0', date: '2026-11-30', items: [
    'Lager: Tagesverbräuche der Zufütterung werden anteilig über den Tag gebucht. Eine Einlagerung oder Inventur mitten am Tag passt damit zum Verbrauch.',
    'Verbrauch vor der ersten Charge eines Futtermittels zählt als Altbestand: für Verbrauch je Tag und Reichweite, ohne Abzug von einer Charge und ohne Warnung.',
    'Das Einlagerungsdatum einer Charge lässt sich jetzt mit Uhrzeit ändern.',
  ] },
  { version: '0.47.0', date: '2026-11-30', items: [
    'Einstellungen → Grenzwerte: Toleranzen beim Beladen und Entladen getrennt unter und über Soll, Bewertung der Abweichung, Waagenschritt und Feinwaage, mit Schiebern. Gilt für alle Geräte.',
  ] },
  { version: '0.46.2', date: '2026-11-30', items: [
    'Reichweite: Der Verbrauch je Tag rechnet jetzt damit, dass eine Fütterung für ihre Stunden reicht. Vorher zählte die Fütterung von heute früh schon als verbraucht, der Verbrauch war bis doppelt so hoch.',
    'Zufütterung zählt für ihren ganzen Tag, nicht als angebrochener weiterer Tag.',
    'Neu im Lager: „Rechnung ›“ je Futtermittel mit allen Entnahmen, Zeitraum, Verbrauch je Tag und Reichweite.',
  ] },
  { version: '0.46.1', date: '2026-11-30', items: [
    'Reste-Schnellwahl auch in % des Gefütterten (1, 2, 3, 5 %) mit den kg dazu.',
    'Reste unter 1 % des Gefütterten zählen als keine Reste (Steine, Erde).',
  ] },
  { version: '0.46.0', date: '2026-11-30', items: [
    'Futterreste werden beim Beladestart für jede Gruppe abgefragt, auch für mitgefütterte; jede Gruppe hat ihren eigenen Trog.',
    'Im Trog gelassene Reste einer mitgefütterten Gruppe kürzen deren Anteil, die Auswertung zeigt „gefressen“ auch für sie.',
  ] },
  { version: '0.45.0', date: '2026-11-30', items: [
    'Ballen vorlegen fragt nach Resten der letzten Vorlage: liegen lassen, verwerfen oder an eine andere Gruppe verfüttern.',
    'Futterreste lassen sich an eine andere Gruppe verfüttern (z. B. Reste der Laktierenden an den Bullen); zählt dort als gefressen. Die letzte Wahl wird vorgeschlagen.',
    'Ballen vorlegen zeigt nur Gruppen mit Ballen-Ration; die übrigen eingeklappt, mit „Ballen-Ration anlegen“.',
  ] },
  { version: '0.44.2', date: '2026-11-29', items: [
    'Die Zurück-Geste in Lager, Verlauf oder Stammdaten führt zur Startseite, statt die App neu zu laden.',
  ] },
  { version: '0.44.1', date: '2026-11-29', items: [
    'Startseite: Alle Kacheln führen weiter: „Rationen ›“, „Verlauf ›“, Reichweiten antippen öffnet das Lager.',
    'Die Kurve der Futteraufnahme öffnet die Analyse mit vorgelegt und gefressen für die Gruppe.',
  ] },
  { version: '0.44.0', date: '2026-11-29', items: [
    'Versionshinweise als Kachel auf der Startseite, alle Hinweise unter Einstellungen.',
  ] },
  { version: '0.43.0', date: '2026-11-29', items: [
    'Updates laden nur noch geänderte Dateien und gehen dadurch viel schneller.',
  ] },
  { version: '0.42.0', date: '2026-11-29', items: [
    'Ballen als Rationsart: Eine Ration ist Mischration oder „Ballen frei“ mit erlaubten Futtermitteln oder Kategorien.',
    'Chargen lassen sich je Ration ausschließen; beim Vorlegen steht an der Charge, für welche Gruppe sie nicht gedacht ist.',
    'Neue Symbole für Mischwagen und Ballen auf der Startseite.',
  ] },
  { version: '0.41.0', date: '2026-11-29', items: [
    'Analyse: zwei Achsen in einem Diagramm (Schalter) und gespeicherte Ansichten auf allen Geräten.',
  ] },
  { version: '0.40.0', date: '2026-11-29', items: [
    'Freie Analyse im Verlauf: bis zu drei Werte je Tag oder Fütterung, Linie oder Balken, CSV-Export.',
    'Beladestatistik je Futtermittel: Abweichung, Genauigkeit, Anteil bis 3 %, Beladedauer.',
  ] },
  { version: '0.39.0', date: '2026-11-29', items: [
    'Silo: Restlängen mit Datum speichern; die Lagerdichte ergibt sich aus dem Verbrauch zwischen zwei Messungen.',
  ] },
  { version: '0.38.0', date: '2026-11-29', items: [
    'Neue Startseite: Schnellzugriff je Gruppe mit „fällig“, letzte Fütterungen, Futteraufnahme und knappe Reichweiten.',
  ] },
  { version: '0.37.0', date: '2026-11-29', items: [
    'Wetter-Hinweise für wetteroffene Silos (Open-Meteo oder DWD), mit Testknopf in den Einstellungen.',
  ] },
  { version: '0.36.0', date: '2026-11-29', items: [
    'Silomaße: Restmenge aus der gemessenen Restlänge prüfen und als Inventur übernehmen.',
  ] },
  { version: '0.35.0', date: '2026-11-29', items: [
    'Futterreste im Trog bei Beladestart erfassen: im Trog lassen, verwerfen oder ins Zwischenlager.',
  ] },
  { version: '0.34.0', date: '2026-11-28', items: [
    'TS im Lager direkt sehen und schätzen, mit Grund (Regen, Sonne, anderer).',
  ] },
];
