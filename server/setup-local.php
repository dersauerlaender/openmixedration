<?php
// Einmal auf dem eigenen Rechner: legt config.php (SQLite, zufälliger Einladungscode) und den Datenordner an.
// Vorhandenes bleibt unverändert. Nur in der Kommandozeile, nicht über das Web.

declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }

$file = __DIR__ . '/config.php';
if (!is_file($file)) {
  if (!is_dir(__DIR__ . '/data')) mkdir(__DIR__ . '/data', 0700);
  $invite = implode('-', str_split(bin2hex(random_bytes(10)), 5));
  file_put_contents($file, <<<PHP
    <?php
    // Vom eigenen Rechner angelegt (setup-local.php). Erklärung der Felder: config.example.php
    return [
      'dsn' => 'sqlite:' . __DIR__ . '/data/relay.sqlite',
      'inviteCode' => '$invite',
      'origins' => ['https://dersauerlaender.github.io'],
      'generation' => '1',
    ];

    PHP);
  chmod($file, 0600);
}
echo 'Einladungscode: ' . (require $file)['inviteCode'] . PHP_EOL;
