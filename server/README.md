# Vermittlungsserver

Gibt verschlüsselte Pakete zwischen den Geräten eines Betriebs weiter. Er kann die Inhalte nicht lesen. Sichtbar sind für den Betreiber
Betriebs- und Gerätekennungen, Zeitpunkte und Paketgrößen, für den Webhoster auch IP-Adressen. Regeln: `docs/konzept.md`.

**Braucht:** PHP ab 8.1 mit PDO und MySQL/MariaDB oder SQLite.

## Testserver auf dem Windows-PC

1. Am PC in der App unter Einstellungen → Automatischer Abgleich „Server herunterladen“ und die ZIP-Datei entpacken.
2. `start-windows.bat` doppelklicken. Der Server installiert sich in `%LOCALAPPDATA%\OpenMixedRation Server`, der entpackte Ordner kann danach weg. Fehlt PHP, bietet der Server die Installation an. Danach läuft er als Symbol neben der Uhr, eventuell hinter dem
   Pfeil ^: grün = läuft, grau = startet, rot = läuft nicht.
3. Im Browser öffnet sich `http://localhost:8787/start`: „Diesen PC einrichten“ oder den QR-Code mit dem ersten Handy scannen. Die Seite ist
   nur an diesem PC sichtbar. Im WLAN antwortet der Server mit `openmixedration-relay`.

Ändert sich die IP-Adresse des PCs, sucht die App ihn im selben Adressbereich. Am zuverlässigsten bleibt eine feste IP-Adresse im Router.

Ein Klick auf das Symbol öffnet das Menü: Startseite, Adresse kopieren, neu starten, Updates, beenden. „Mit Windows starten“ legt eine Verknüpfung in den
Autostart-Ordner dieses Benutzers, der Server startet nach dessen Anmeldung. Von Hand startet er über „OpenMixedRation Server“ im Startmenü. Fällt der
Server aus, startet ihn das Symbol neu.

**Updates:** Der Server sucht täglich auf der Webseite der App nach einer neuen Fassung und installiert sie von selbst, im Menü abschaltbar. Startet sie nicht,
kommt die vorige zurück (`setup.ps1`). Wer eine Fassung ohne Updates hat (vor 0.203.0, auch mit schwarzem Fenster), lädt einmal neu herunter, entpackt und öffnet
`start-windows.bat`: Der alte Server wird beendet, Zugang, Daten und Autostart ziehen um.

**Entfernen:** Server beenden, den Ordner `%LOCALAPPDATA%\OpenMixedRation Server` und die Verknüpfungen in Startmenü und Autostart löschen.

Läuft nur, solange der PC wach ist, und nur im eigenen WLAN. Keine Portfreigabe im Router einrichten: Die Verbindung
ist hier nicht per https gesichert. Zugang (`config.php`) und Daten (`data/`) liegen im Installationsordner.

Linux oder Raspberry Pi: `php setup-local.php`, dann `php -S 0.0.0.0:8787 relay.php`. Für den QR-Code gehört `src/core/qr.js` neben `relay.php`
(im Download schon dabei).

## Webhosting

1. MySQL-Datenbank anlegen, `config.example.php` als `config.php` kopieren und ausfüllen.
2. `relay.php`, `config.php` und `.htaccess` in einen Ordner hochladen, der nur per **https** erreichbar ist. Tabellen entstehen von selbst.
3. Prüfen: Die Adresse von `relay.php` antwortet mit `openmixedration-relay`, `config.php` ist gesperrt.

**Nach dem Wiederherstellen einer Datenbank-Sicherung** in `config.php` die `generation` um 1 erhöhen. Dann schicken die Geräte alles, was fehlt.

## Schnittstelle

`POST` mit JSON, Antwort JSON mit `serverTime`. Fehler: `{ error, message }` mit passendem Status.

| action | Felder | Antwort |
| --- | --- | --- |
| `create` | `invite`, `farmId`, `joinKey`, `deviceId`, `deviceKey` | `logId` |
| `join` | `farmId`, `joinKey`, `deviceId`, `deviceKey` | `logId` |
| `fetch` | Zugang, `after` | `logId`, `lastSeq`, `packets`, `more` |
| `send` | Zugang, `packet` (`id`, `v`, `data`) | `logId`, `seq` |
| `hello` | `farmId`, `deviceId`, `nonce` | `proof` (HMAC, weist den Server gegenüber dem Gerät aus) |
| `leave` | Zugang | `ok` |
| `delete` | Zugang, `joinKey` | `ok` |
| `renew` | Zugang, `joinKey`, `after` (letzte geholte Nummer), `next` (`farmId`, `joinKey`, `deviceKey`) | `logId` des neuen Bestands; der alte ist weg |

Zugang = `farmId`, `deviceId`, `deviceKey`. Den Geräteschlüssel (32 Bytes, hex) erzeugt das Gerät selbst; gespeichert wird nur sein Hash.
Tests: `tests/relay-server.test.js` (mit SQLite; andere Datenbank über `OMR_TEST_DSN`).

## Lizenz

Copyright (C) 2026 Christian Osebold (dersauerlaender). GNU Affero General Public License v3.0 oder später, Text in `LICENSE`. Quellcode:
https://github.com/dersauerlaender/openmixedration. Der QR-Code (`qr.js`) beruht in Teilen auf dem QR Code generator von Project Nayuki (MIT-Lizenz).
