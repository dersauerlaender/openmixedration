<?php
// Startseite des Servers auf dem eigenen Rechner: diesen PC einrichten oder ein Handy per QR-Code. Sie zeigt den Einladungscode
// und ist deshalb nur auf dem Rechner selbst zu sehen, nicht im WLAN. Aufgerufen von relay.php, beim Webhoster nicht nötig.

declare(strict_types=1);

/** @param array<string,mixed> $config @param array{name:string, ips:string[]} $hints */
function showStartPage(array $config, PDO $db, array $hints): void {
  $port = (int)($_SERVER['SERVER_PORT'] ?? 0);
  // Der Rechnername in der Anfrage muss stimmen, sonst könnte eine fremde Webseite die Seite über einen eigenen Namen auslesen
  $isHere = in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true) && in_array($_SERVER['HTTP_HOST'] ?? '', ["localhost:$port", "127.0.0.1:$port"], true);
  header_remove('Access-Control-Allow-Origin');
  if (!$isHere) throw new RelayError(404, 'badRequest', 'Diese Seite gibt es nur auf dem Server-PC selbst.');
  $nonce = bin2hex(random_bytes(12));
  header('Content-Type: text/html; charset=utf-8');
  header("Content-Security-Policy: default-src 'none'; style-src 'nonce-$nonce'; script-src 'nonce-$nonce'; frame-ancestors 'none'; base-uri 'none'");
  header('Referrer-Policy: no-referrer');

  $appUrl = $config['appUrl'] ?? 'https://dersauerlaender.github.io/openmixedration/';
  $host = $hints['ips'][0] ?? null;
  $address = $host === null ? null : "http://$host:$port/";
  $link = $address === null ? null : $appUrl . '#relay=setup&url=' . rawurlencode($address) . '&invite=' . rawurlencode((string)$config['inviteCode']);
  $farms = (int)row($db, 'SELECT COUNT(*) AS n FROM omr_farms', [])['n'];
  $devices = (int)row($db, 'SELECT COUNT(*) AS n FROM omr_devices', [])['n'];
  $e = fn (string $s): string => htmlspecialchars($s, ENT_QUOTES);
  // Dieselbe Datei wie in der App; im heruntergeladenen Server liegt sie daneben
  $qr = @file_get_contents(__DIR__ . '/qr.js') ?: (string)@file_get_contents(__DIR__ . '/../src/core/qr.js');
  $script = $link === null ? '' : str_replace(['export const', 'export function'], ['const', 'function'], $qr) . "\n" . 'document.getElementById("qr").innerHTML = qrSvg(' . json_encode($link, JSON_HEX_TAG | JSON_HEX_AMP | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR) . ');';
  ?><!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>OpenMixedRation Server</title>
<style nonce="<?= $nonce ?>">
  body { margin: 0; padding: 32px 16px; background: #f5f1e8; color: #1d2b22; font: 18px/1.5 system-ui, sans-serif; }
  main { max-width: 640px; margin: auto; } section { background: #fff; border: 1px solid #d9d3c2; border-radius: 14px; padding: 20px 24px; margin: 16px 0; }
  h1 { font-size: 26px; } h2 { font-size: 20px; margin-top: 0; } .muted { color: #5d6b62; font-size: 16px; }
  a.button { display: block; background: #2d5f3a; color: #fff; text-align: center; padding: 16px; border-radius: 10px; font-weight: 600; text-decoration: none; }
  .qr { display: block; width: 280px; max-width: 100%; margin: 8px auto; } code { font-size: 17px; overflow-wrap: anywhere; } summary { cursor: pointer; font-weight: 600; }
</style></head><body><main>
<h1>Der Server läuft</h1>
<?php if ($link === null) { ?>
<section><p>Dieser PC ist gerade in keinem Netzwerk. Bitte mit dem WLAN oder Netzwerkkabel verbinden und die Seite neu laden.</p></section>
<?php } else {
  if ($farms > 0) { ?>
<section><h2>Eingerichtet</h2>
  <p><?= $devices ?> <?= $devices === 1 ? 'Gerät ist' : 'Geräte sind' ?> verbunden.</p>
  <p>Weiteres Gerät: auf einem verbundenen Gerät in der App Einstellungen → Automatischer Abgleich → Betriebscode → „QR-Code zeigen“, am neuen Gerät „QR-Code scannen“.</p></section>
<details><summary>Einen weiteren Betrieb anlegen</summary>
<?php } ?>
<section><h2>Diesen PC einrichten</h2>
  <p>Öffnet OpenMixedRation hier im Browser. Die Angaben sind schon eingetragen, du bestätigst nur noch.</p>
  <a class="button" href="<?= $e($link) ?>" target="_blank" rel="noopener noreferrer">Diesen PC einrichten</a>
  <p class="muted">Danach zeigt die App hier einen QR-Code, mit dem du die Handys verbindest.</p></section>
<section><h2>Oder zuerst ein Handy</h2>
  <div id="qr"></div>
  <p class="muted">Mit der App (Einstellungen → Automatischer Abgleich → „QR-Code scannen“) oder der Kamera scannen. Nur für das erste Gerät.</p>
  <p class="muted">Von Hand: Adresse <code><?= $e((string)$address) ?></code>, Einladungscode <code><?= $e((string)$config['inviteCode']) ?></code></p></section>
<?php if ($farms > 0) { ?></details><?php } } ?>
<p class="muted">Diese Seite ist nur an diesem PC sichtbar. Unter Windows zeigt ein Symbol neben der Uhr, ob der Server läuft, eventuell hinter dem Pfeil. Dort lässt er sich auch beenden.</p>
</main><script type="module" nonce="<?= $nonce ?>"><?= $script ?></script></body></html>
<?php
}
