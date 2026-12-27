<?php
// Copyright (C) 2026 Christian Osebold (dersauerlaender), AGPL-3.0-or-later. Quellcode: https://github.com/dersauerlaender/openmixedration
//
// Vermittlungsserver für den Abgleich zwischen Geräten eines Betriebs. Nimmt verschlüsselte Pakete an, nummeriert sie je
// Betrieb fortlaufend und gibt sie weiter. Er kennt weder Betriebscode noch Datenschlüssel und kann nichts lesen.
// Eine Datei, keine Abhängigkeiten; Datenbank MySQL/MariaDB oder SQLite. Einrichten: server/README.md.
//
// Jede Anfrage: POST mit JSON { "action": …, … }. Fehler: { "error": Kennung, "message": Text } mit passendem Status.
// Schlüssel stehen im Inhalt, nie in der Adresse, damit sie nicht in Zugriffsprotokollen landen.

declare(strict_types=1);

const API_VERSION = 3;
const MAX_PACKET_CHARS = 1000000;
const PAGE_CHARS = 1000000;
const PAGE_PACKETS = 200;

/** Fehler, der dem Gerät gemeldet wird */
final class RelayError extends Exception {
  public function __construct(public readonly int $status, public readonly string $kind, string $message) { parent::__construct($message); }
}

/** @return array<string,mixed> */
function loadConfig(): array {
  $file = getenv('OMR_RELAY_CONFIG') ?: __DIR__ . '/config.php';
  $config = is_file($file) ? require $file : null;
  if (!is_array($config) || !isset($config['dsn'], $config['inviteCode'], $config['origins'])) throw new RuntimeException('config.php fehlt oder ist unvollständig');
  if (strlen((string)$config['inviteCode']) < 16) throw new RuntimeException('inviteCode braucht mindestens 16 Zeichen');
  return $config + ['user' => null, 'password' => null, 'generation' => '1', 'maxFarms' => 50, 'maxDevices' => 20, 'maxFarmBytes' => 100000000, 'maxPacketsPerDay' => 5000];
}

/** @param array<string,mixed> $config */
function openDatabase(array $config): PDO {
  $db = new PDO($config['dsn'], $config['user'], $config['password'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES => false]);
  $sqlite = $db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
  if ($sqlite) $db->exec('PRAGMA busy_timeout = 10000');
  try {
    // Zuletzt dazugekommene Tabelle: Fehlt sie, ist die Datenbank neu oder von einer älteren Fassung
    $db->query('SELECT 1 FROM omr_renewed LIMIT 1')->fetchAll();
  } catch (PDOException) {
    if ($sqlite) $db->exec('PRAGMA journal_mode = WAL');
    // Kennungen sind Groß/klein-genau; Textspalten deshalb binär vergleichen
    [$text, $big, $end] = $sqlite ? ['VARCHAR', 'TEXT', ''] : ['VARCHAR', 'MEDIUMTEXT', ' ENGINE=InnoDB DEFAULT CHARACTER SET ascii COLLATE ascii_bin'];
    $db->exec("CREATE TABLE IF NOT EXISTS omr_farms (id {$text}(32) PRIMARY KEY, join_hash {$text}(64) NOT NULL, log_id {$text}(32) NOT NULL, last_seq BIGINT NOT NULL, bytes BIGINT NOT NULL, day {$text}(10) NOT NULL, day_packets BIGINT NOT NULL, created_at {$text}(24) NOT NULL){$end}");
    $db->exec("CREATE TABLE IF NOT EXISTS omr_devices (farm_id {$text}(32) NOT NULL, id {$text}(64) NOT NULL, key_hash {$text}(64) NOT NULL, is_owner SMALLINT NOT NULL, created_at {$text}(24) NOT NULL, PRIMARY KEY (farm_id, id)){$end}");
    $db->exec("CREATE TABLE IF NOT EXISTS omr_packets (farm_id {$text}(32) NOT NULL, seq BIGINT NOT NULL, id {$text}(64) NOT NULL, v INTEGER NOT NULL, size BIGINT NOT NULL, data {$big} NOT NULL, PRIMARY KEY (farm_id, seq), UNIQUE (farm_id, id)){$end}");
    $db->exec("CREATE TABLE IF NOT EXISTS omr_renewed (id {$text}(32) PRIMARY KEY, join_hash {$text}(64) NOT NULL, created_at {$text}(24) NOT NULL){$end}");
  }
  return $db;
}

function nowIso(): string { return (new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d\TH:i:s.v\Z'); }

/** @param array<string,mixed> $in */
function field(array $in, string $name, string $pattern): string {
  $value = $in[$name] ?? null;
  if (!is_string($value) || preg_match($pattern, $value) !== 1) throw new RelayError(400, 'badRequest', "Ungültige Anfrage ($name).");
  return $value;
}

const HEX32 = '/\A[0-9a-f]{32}\z/';
const HEX64 = '/\A[0-9a-f]{64}\z/';
const ID = '/\A[A-Za-z0-9_-]{1,64}\z/';

/** @param array<int,mixed> $args @return array<string,mixed>|null */
function row(PDO $db, string $sql, array $args): ?array {
  $q = $db->prepare($sql);
  $q->execute($args);
  $found = $q->fetch();
  $q->closeCursor();
  return $found === false ? null : $found;
}

/** @param array<int,mixed> $args */
function run(PDO $db, string $sql, array $args): int {
  $q = $db->prepare($sql);
  $q->execute($args);
  return $q->rowCount();
}

/** Alles oder nichts @template T @param callable():T $work @return T */
function transaction(PDO $db, callable $work): mixed {
  $db->beginTransaction();
  try {
    $result = $work();
    $db->commit();
    return $result;
  } catch (Throwable $e) {
    if ($db->inTransaction()) $db->rollBack();
    throw $e;
  }
}

/** Neue Kennung in config.php (generation) nach dem Wiederherstellen einer Sicherung: Geräte schicken dann alles Fehlende */
function publicLogId(array $farm, array $config): string { return $farm['log_id'] . '-' . $config['generation']; }

/** @return array<string,mixed> Betrieb, wenn das Gerät angemeldet ist */
function authorize(PDO $db, array $in): array {
  $farmId = field($in, 'farmId', HEX32);
  $deviceId = field($in, 'deviceId', ID);
  $key = field($in, 'deviceKey', HEX64);
  $device = row($db, 'SELECT key_hash FROM omr_devices WHERE farm_id = ? AND id = ?', [$farmId, $deviceId]);
  if ($device === null || !hash_equals($device['key_hash'], hash('sha256', $key))) throw new RelayError(403, 'notConnected', 'Dieses Gerät ist hier nicht verbunden.');
  return row($db, 'SELECT * FROM omr_farms WHERE id = ?', [$farmId]) ?? throw new RelayError(403, 'notConnected', 'Dieses Gerät ist hier nicht verbunden.');
}

/** @return array<string,mixed> Betrieb, wenn der Beitrittsschlüssel stimmt. Unbekannt und falsch sehen von außen gleich aus */
function authorizeJoin(PDO $db, array $in): array {
  $farm = row($db, 'SELECT * FROM omr_farms WHERE id = ?', [field($in, 'farmId', HEX32)]);
  $key = field($in, 'joinKey', HEX64);
  if ($farm === null) {
    $old = row($db, 'SELECT join_hash FROM omr_renewed WHERE id = ?', [$in['farmId']]);
    if ($old !== null && hash_equals($old['join_hash'], hash('sha256', $key))) throw new RelayError(410, 'farmRenewed', 'Dieser Betriebscode gilt nicht mehr.');
  }
  if ($farm === null || !hash_equals($farm['join_hash'], hash('sha256', $key))) throw new RelayError(404, 'unknownFarm', 'Zu diesem Betriebscode gibt es hier keinen Betrieb.');
  return $farm;
}

/** Gerät eintragen; erneut mit derselben ID ersetzt seinen Zugang (z. B. nach verlorener Antwort) */
function addDevice(PDO $db, array $in, array $config, bool $owner): void {
  [$farmId, $id, $hash] = [$in['farmId'], field($in, 'deviceId', ID), hash('sha256', field($in, 'deviceKey', HEX64))];
  // Betrieb sperren, damit gleichzeitige Anmeldungen die Obergrenze nicht überschreiten
  run($db, 'UPDATE omr_farms SET bytes = bytes WHERE id = ?', [$farmId]);
  if (row($db, 'SELECT id FROM omr_devices WHERE farm_id = ? AND id = ?', [$farmId, $id]) !== null) {
    run($db, 'UPDATE omr_devices SET key_hash = ? WHERE farm_id = ? AND id = ?', [$hash, $farmId, $id]);
    return;
  }
  $count = (int)row($db, 'SELECT COUNT(*) AS n FROM omr_devices WHERE farm_id = ?', [$farmId])['n'];
  if ($count >= $config['maxDevices']) throw new RelayError(409, 'tooManyDevices', 'Mehr Geräte sind für diesen Betrieb nicht möglich.');
  run($db, 'INSERT INTO omr_devices (farm_id, id, key_hash, is_owner, created_at) VALUES (?, ?, ?, ?, ?)', [$farmId, $id, $hash, $owner ? 1 : 0, nowIso()]);
}

/** Betrieb anlegen (nur mit Einladungscode); das anlegende Gerät ist das Besitzergerät */
function createFarm(PDO $db, array $in, array $config): array {
  if (!is_string($in['invite'] ?? null) || !hash_equals((string)$config['inviteCode'], $in['invite'])) throw new RelayError(403, 'badInvite', 'Der Einladungscode stimmt nicht.');
  $farmId = field($in, 'farmId', HEX32);
  $joinHash = hash('sha256', field($in, 'joinKey', HEX64));
  field($in, 'deviceId', ID);
  field($in, 'deviceKey', HEX64);
  // Vorhanden: nur verbinden. Durch einen neuen Betriebscode abgelöst: joinFarm meldet das
  if (row($db, 'SELECT id FROM omr_farms WHERE id = ?', [$farmId]) !== null || row($db, 'SELECT id FROM omr_renewed WHERE id = ?', [$farmId]) !== null) return joinFarm($db, $in, $config);
  if ((int)row($db, 'SELECT COUNT(*) AS n FROM omr_farms', [])['n'] >= $config['maxFarms']) throw new RelayError(409, 'full', 'Dieser Server nimmt keine weiteren Betriebe auf.');
  $logId = transaction($db, fn () => insertFarm($db, $in, $config, $joinHash));
  return ['logId' => publicLogId(['log_id' => $logId], $config)];
}

/** Leeren Betrieb mit seinem Besitzergerät eintragen @param array<string,mixed> $in farmId, deviceId, deviceKey @return string Kennung des Bestands */
function insertFarm(PDO $db, array $in, array $config, string $joinHash): string {
  $logId = bin2hex(random_bytes(16));
  run($db, 'INSERT INTO omr_farms (id, join_hash, log_id, last_seq, bytes, day, day_packets, created_at) VALUES (?, ?, ?, 0, 0, ?, 0, ?)', [$in['farmId'], $joinHash, $logId, '', nowIso()]);
  addDevice($db, $in, $config, true);
  return $logId;
}

/**
 * Gerät verloren: Der Betrieb bekommt neue Schlüssel, das anfragende Gerät ist schon verbunden. Alle anderen Zugänge und die alten Pakete
 * sind weg; die Geräte schicken ihren Bestand mit dem neuen Schlüssel neu. Nur, wenn das Gerät alles geholt hat (after), sonst ginge etwas verloren.
 */
function renewFarm(PDO $db, array $in, array $config): array {
  $farm = authorize($db, $in);
  authorizeJoin($db, $in);
  $next = is_array($in['next'] ?? null) ? $in['next'] : [];
  $new = ['farmId' => field($next, 'farmId', HEX32), 'deviceId' => $in['deviceId'], 'deviceKey' => field($next, 'deviceKey', HEX64)];
  $joinHash = hash('sha256', field($next, 'joinKey', HEX64));
  $after = $in['after'] ?? null;
  if (!is_int($after)) throw new RelayError(400, 'badRequest', 'Ungültige Anfrage (after).');
  $logId = transaction($db, function () use ($db, $config, $farm, $new, $joinHash, $after) {
    // Schreibt zuerst und sperrt damit den Betrieb: Bis zum Ende kommt kein Paket mehr dazu
    run($db, 'UPDATE omr_farms SET day_packets = day_packets + 1 WHERE id = ?', [$farm['id']]);
    $now = row($db, 'SELECT last_seq, join_hash FROM omr_farms WHERE id = ?', [$farm['id']]) ?? throw new RelayError(403, 'notConnected', 'Dieses Gerät ist hier nicht verbunden.');
    if ((int)$now['last_seq'] !== $after) throw new RelayError(409, 'notCurrent', 'Dieses Gerät hat noch nicht alles geholt.');
    if (row($db, 'SELECT id FROM omr_farms WHERE id = ?', [$new['farmId']]) !== null) throw new RelayError(409, 'badRequest', 'Den neuen Betrieb gibt es schon.');
    foreach (['omr_packets' => 'farm_id', 'omr_devices' => 'farm_id', 'omr_farms' => 'id'] as $table => $column) run($db, "DELETE FROM $table WHERE $column = ?", [$farm['id']]);
    run($db, 'INSERT INTO omr_renewed (id, join_hash, created_at) VALUES (?, ?, ?)', [$farm['id'], $now['join_hash'], nowIso()]);
    return insertFarm($db, $new, $config, $joinHash);
  });
  return ['logId' => publicLogId(['log_id' => $logId], $config)];
}

function joinFarm(PDO $db, array $in, array $config): array {
  $farm = authorizeJoin($db, $in);
  transaction($db, fn () => addDevice($db, $in, $config, false));
  return ['logId' => publicLogId($farm, $config)];
}

function fetchPackets(PDO $db, array $in, array $config): array {
  $farm = authorize($db, $in);
  $after = $in['after'] ?? null;
  if (!is_int($after) || $after < 0) throw new RelayError(400, 'badRequest', 'Ungültige Anfrage (after).');
  // Erst nur die Größen lesen, damit eine Antwort klein bleibt
  $q = $db->prepare('SELECT seq, size FROM omr_packets WHERE farm_id = ? AND seq > ? ORDER BY seq LIMIT ' . (PAGE_PACKETS + 1));
  $q->execute([$farm['id'], $after]);
  $sizes = $q->fetchAll();
  $until = $after;
  $chars = 0;
  $count = 0;
  foreach ($sizes as $s) {
    if ($count === PAGE_PACKETS || ($count > 0 && $chars + (int)$s['size'] > PAGE_CHARS)) break;
    $until = (int)$s['seq'];
    $chars += (int)$s['size'];
    $count++;
  }
  $packets = [];
  if ($count > 0) {
    $q = $db->prepare('SELECT seq, id, v, data FROM omr_packets WHERE farm_id = ? AND seq > ? AND seq <= ? ORDER BY seq');
    $q->execute([$farm['id'], $after, $until]);
    foreach ($q->fetchAll() as $p) $packets[] = ['seq' => (int)$p['seq'], 'id' => $p['id'], 'v' => (int)$p['v'], 'data' => $p['data']];
  }
  return ['logId' => publicLogId($farm, $config), 'lastSeq' => max((int)$farm['last_seq'], $count > 0 ? $until : 0), 'packets' => $packets, 'more' => count($sizes) > $count] + localHints();
}

/** Paket annehmen. Dieselbe Paket-ID noch einmal ändert nichts und liefert die alte Nummer */
function acceptPacket(PDO $db, array $in, array $config): array {
  $farm = authorize($db, $in);
  $p = is_array($in['packet'] ?? null) ? $in['packet'] : [];
  $id = field($p, 'id', ID);
  $v = $p['v'] ?? null;
  if (!is_int($v) || $v < 1 || $v > 1000) throw new RelayError(400, 'badRequest', 'Ungültige Anfrage (v).');
  $data = $p['data'] ?? null;
  if (!is_string($data) || $data === '' || strspn($data, 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=') !== strlen($data)) throw new RelayError(400, 'badRequest', 'Ungültige Anfrage (data).');
  $size = strlen($data);
  if ($size > MAX_PACKET_CHARS) throw new RelayError(413, 'tooLarge', 'Das Paket ist zu groß.');
  $seq = transaction($db, function () use ($db, $config, $farm, $id, $v, $data, $size) {
    // Schreibt zuerst und sperrt damit den Betrieb: Nummern sind lückenlos und erscheinen in ihrer Reihenfolge
    $locked = run($db, 'UPDATE omr_farms SET last_seq = last_seq + 1 WHERE id = ?', [$farm['id']]);
    if ($locked !== 1) throw new RelayError(403, 'notConnected', 'Dieses Gerät ist hier nicht verbunden.');
    $now = row($db, 'SELECT last_seq, bytes, day, day_packets FROM omr_farms WHERE id = ?', [$farm['id']]);
    $have = row($db, 'SELECT seq FROM omr_packets WHERE farm_id = ? AND id = ?', [$farm['id'], $id]);
    if ($have !== null) {
      run($db, 'UPDATE omr_farms SET last_seq = last_seq - 1 WHERE id = ?', [$farm['id']]);
      return (int)$have['seq'];
    }
    $today = substr(nowIso(), 0, 10);
    $packets = $now['day'] === $today ? (int)$now['day_packets'] : 0;
    if ($packets >= $config['maxPacketsPerDay']) throw new RelayError(429, 'tooMany', 'Heute sind keine weiteren Einträge möglich.');
    if ((int)$now['bytes'] + $size > $config['maxFarmBytes']) throw new RelayError(507, 'farmFull', 'Der Speicherplatz für diesen Betrieb ist voll.');
    run($db, 'INSERT INTO omr_packets (farm_id, seq, id, v, size, data) VALUES (?, ?, ?, ?, ?, ?)', [$farm['id'], (int)$now['last_seq'], $id, $v, $size, $data]);
    run($db, 'UPDATE omr_farms SET bytes = bytes + ?, day = ?, day_packets = ? WHERE id = ?', [$size, $today, $packets + 1, $farm['id']]);
    return (int)$now['last_seq'];
  });
  return ['logId' => publicLogId($farm, $config), 'seq' => $seq];
}

/**
 * Server nach einem Adresswechsel wiedererkennen: Er beweist, dass er den Zugang des Geräts kennt, bevor es ihn schickt.
 * Der Beweis gilt nur für die Zufallszahl dieser Anfrage.
 */
function proveIdentity(PDO $db, array $in): array {
  $farmId = field($in, 'farmId', HEX32);
  $deviceId = field($in, 'deviceId', ID);
  $nonce = field($in, 'nonce', HEX64);
  $device = row($db, 'SELECT key_hash FROM omr_devices WHERE farm_id = ? AND id = ?', [$farmId, $deviceId]) ?? throw new RelayError(403, 'notConnected', 'Dieses Gerät ist hier nicht verbunden.');
  return ['proof' => hash_hmac('sha256', "omr-hello|$farmId|$deviceId|$nonce", $device['key_hash'])];
}

/** Name und Adressen dieses Rechners im eigenen Netz, damit Geräte ihn nach einem Adresswechsel finden. Nicht beim Webhoster */
function localHints(): array {
  if (PHP_SAPI !== 'cli-server') return [];
  $name = (string)gethostname();
  $ips = array_values(array_filter(@gethostbynamel($name) ?: [], fn ($ip) => preg_match('/\A(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./', $ip) === 1));
  // Mehrere Netzwerkkarten: die mit Internetzugang zuerst (ermittelt start-windows.bat)
  $main = getenv('OMR_RELAY_LAN_IP') ?: '';
  if (in_array($main, $ips, true) || ($ips === [] && filter_var($main, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4))) $ips = array_values(array_unique([$main, ...$ips]));
  return ['hints' => ['name' => $name, 'ips' => array_slice($ips, 0, 4)]];
}

function leaveFarm(PDO $db, array $in): array {
  $farm = authorize($db, $in);
  run($db, 'DELETE FROM omr_devices WHERE farm_id = ? AND id = ?', [$farm['id'], $in['deviceId']]);
  return ['ok' => true];
}

/** Alles zu diesem Betrieb löschen; braucht ein verbundenes Gerät und den Betriebscode */
function deleteFarm(PDO $db, array $in): array {
  $farm = authorize($db, $in);
  authorizeJoin($db, $in);
  transaction($db, function () use ($db, $farm) {
    run($db, 'DELETE FROM omr_farms WHERE id = ?', [$farm['id']]);
    run($db, 'DELETE FROM omr_devices WHERE farm_id = ?', [$farm['id']]);
    run($db, 'DELETE FROM omr_packets WHERE farm_id = ?', [$farm['id']]);
  });
  return ['ok' => true];
}

/** @param array<string,mixed> $body */
function respond(int $status, array $body): void {
  http_response_code($status);
  header('Content-Type: application/json; charset=utf-8');
  echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
}

function main(): void {
  ini_set('display_errors', '0');
  header('Cache-Control: no-store');
  header('X-Content-Type-Options: nosniff');
  try {
    $config = loadConfig();
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    header('Vary: Origin');
    if (in_array($origin, $config['origins'], true)) {
      header("Access-Control-Allow-Origin: $origin");
      header('Access-Control-Allow-Headers: Content-Type');
      header('Access-Control-Allow-Methods: POST');
      header('Access-Control-Max-Age: 86400');
    }
    $method = $_SERVER['REQUEST_METHOD'] ?? '';
    // Startseite mit Einladungscode: nur beim eigenen Rechner als Server und nur auf diesem Rechner selbst
    if ($method === 'GET' && PHP_SAPI === 'cli-server' && parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH) === '/start') {
      require __DIR__ . '/start-page.php';
      showStartPage($config, openDatabase($config), localHints()['hints']);
      return;
    }
    if ($method === 'OPTIONS') { http_response_code(204); return; }
    // Im Browser geöffnet: zeigt nur, dass der Server läuft
    if ($method === 'GET') { respond(200, ['service' => 'openmixedration-relay', 'api' => API_VERSION]); return; }
    if ($method !== 'POST') throw new RelayError(405, 'badRequest', 'Nur POST.');
    $raw = (string)file_get_contents('php://input', false, null, 0, MAX_PACKET_CHARS + 10001);
    if (strlen($raw) > MAX_PACKET_CHARS + 10000) throw new RelayError(413, 'tooLarge', 'Das Paket ist zu groß.');
    $in = json_decode($raw, true, 8);
    if (!is_array($in)) throw new RelayError(400, 'badRequest', 'Ungültige Anfrage.');
    $db = openDatabase($config);
    $result = match ($in['action'] ?? null) {
      'create' => createFarm($db, $in, $config),
      'join' => joinFarm($db, $in, $config),
      'fetch' => fetchPackets($db, $in, $config),
      'send' => acceptPacket($db, $in, $config),
      'hello' => proveIdentity($db, $in),
      'leave' => leaveFarm($db, $in),
      'delete' => deleteFarm($db, $in),
      'renew' => renewFarm($db, $in, $config),
      default => throw new RelayError(400, 'badRequest', 'Unbekannte Aktion.'),
    };
    respond(200, $result + ['serverTime' => nowIso()]);
  } catch (RelayError $e) {
    respond($e->status, ['error' => $e->kind, 'message' => $e->getMessage()]);
  } catch (Throwable $e) {
    // Ursache nur ins Serverprotokoll, ohne Inhalte der Anfrage
    error_log('omr-relay: ' . get_class($e) . ': ' . $e->getMessage());
    respond(500, ['error' => 'server', 'message' => 'Der Server hat gerade ein Problem.']);
  }
}

main();
