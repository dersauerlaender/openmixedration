<?php
// Als config.php kopieren und anpassen. config.php gehört nicht ins Repository.
return [
  // MySQL/MariaDB beim Webhoster:
  'dsn' => 'mysql:host=localhost;dbname=DATENBANK;charset=ascii',
  'user' => 'BENUTZER',
  'password' => 'KENNWORT',
  // Oder SQLite (eigener Rechner). Die Datei darf nicht über das Web abrufbar sein:
  // 'dsn' => 'sqlite:' . __DIR__ . '/data/relay.sqlite',

  // Nur wer ihn kennt, kann einen neuen Betrieb anlegen. Mindestens 16 zufällige Zeichen.
  'inviteCode' => '',
  // Adressen, unter denen die App läuft (ohne Schrägstrich am Ende)
  'origins' => ['https://dersauerlaender.github.io'],
  // Adresse der App für den Link auf der Startseite (nur eigener Rechner)
  // 'appUrl' => 'https://dersauerlaender.github.io/openmixedration/',
  // Nach dem Wiederherstellen einer Datenbank-Sicherung um 1 erhöhen, sonst können Einträge fehlen
  'generation' => '1',
];
