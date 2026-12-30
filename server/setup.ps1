# Installiert oder aktualisiert den Server im festen Ordner $InstallDir (tray.ps1) und startet ihn dort. Geöffnet von start-windows.bat aus
# dem entpackten Download und von tray.ps1 nach dem Herunterladen eines Updates (-Update).
# Ein Server aus einem anderen Ordner wird mit Zugang und Daten übernommen, danach sind seine Dateien dort weg.
# Läuft nach einem Update kein Server, kommt die vorige Fassung zurück.
# Datei als UTF-8 mit BOM speichern, in Texten nur gerade Anführungszeichen (siehe tray.ps1).
param([switch]$Auto, [switch]$Update)

$quiet = [bool]$Auto
$isSelfUpdate = [bool]$Update
. (Join-Path $PSScriptRoot 'tray.ps1') -Load
$Previous = Join-Path $InstallDir 'previous'

function Test-Healthy {
  $client = New-Object Net.WebClient -Property @{ Proxy = $null }
  try { $client.DownloadString("http://127.0.0.1:$Port/").Contains('openmixedration-relay') } catch { $false } finally { $client.Dispose() }
}

function Wait-Healthy([int]$seconds) {
  $until = [DateTime]::Now.AddSeconds($seconds)
  while ([DateTime]::Now -lt $until) { if (Test-Healthy) { return $true }; Start-Sleep 1 }
  $false
}

# Laufende Server mit ihrem Ordner: neue Fassung (voller Pfad bei PHP) und schwarzes Fenster (Pfad nur beim Elternprozess)
function Get-RunningServer {
  $all = @(Get-CimInstance Win32_Process)
  foreach ($php in $all | Where-Object { $_.Name -eq 'php.exe' -and $_.CommandLine -match 'relay\.php' -and $_.CommandLine -match ":$Port\b" }) {
    $parent = $all | Where-Object { $_.ProcessId -eq $php.ParentProcessId -and $_.Name -in 'cmd.exe', 'powershell.exe' } | Select-Object -First 1
    $folder = ''
    foreach ($m in [regex]::Match($php.CommandLine, '"([^"]+)\\relay\.php"'), [regex]::Match([string]$parent.CommandLine, '"([^"]+)\\start-windows\.bat"')) {
      if (-not $folder -and $m.Success) { $folder = $m.Groups[1].Value }
    }
    [pscustomobject]@{ Folder = $folder; Ids = @($parent.ProcessId, $php.ProcessId | Where-Object { $_ }) }
  }
}

function Get-TrayProcess([string]$folder) {
  Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains((Join-Path $folder 'tray.ps1')) }
}

function Stop-ServerIn([string]$folder) {
  # Erst Symbol bzw. Fenster, sonst startet das Symbol den Server gleich wieder
  Get-TrayProcess $folder | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Get-RunningServer | Where-Object { $_.Folder -eq $folder } | ForEach-Object { $_.Ids | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue } }
  for ($i = 0; $i -lt 50 -and (Test-PortUsed); $i++) { Start-Sleep -Milliseconds 100 }
}

# Bisheriger Server außerhalb von $InstallDir: zuerst der laufende, dann der aus dem Autostart, dann der eigene Ordner (dort überschrieben)
function Find-OldServer($running) {
  $folders = @($running | ForEach-Object { $_.Folder })
  if (Test-Path -LiteralPath $LinkFile) { $folders += Split-Path (New-Object -ComObject WScript.Shell).CreateShortcut($LinkFile).TargetPath }
  $folders += $Dir
  $folders | Where-Object { $_ -and $_ -ne $InstallDir -and (Test-Path -LiteralPath (Join-Path $_ 'config.php')) } | Select-Object -First 1
}

function Copy-Checked([string]$from, [string]$to) {
  New-Item -ItemType Directory -Force (Split-Path $to) | Out-Null
  Copy-Item -LiteralPath $from -Destination $to -Force
  if ((Get-Sha256 ([IO.File]::ReadAllBytes($from))) -ne (Get-Sha256 ([IO.File]::ReadAllBytes($to)))) { throw "Die Datei $(Split-Path $from -Leaf) ließ sich nicht richtig kopieren." }
}

# Übernimmt Daten und zuletzt den Zugang; erst mit config.php gilt der Umzug als erledigt. Gibt die übernommenen Dateien zurück.
function Copy-OldServer([string]$old) {
  $data = Join-Path $old 'data'
  $files = @(Get-ChildItem -LiteralPath $data -File -ErrorAction SilentlyContinue)
  foreach ($f in $files) { Copy-Checked $f.FullName (Join-Path $InstallDir "data\$($f.Name)") }
  # Von Hand eingerichtetes PHP mitnehmen
  if ((Test-Path -LiteralPath (Join-Path $old 'php\php.exe')) -and -not (Test-Path -LiteralPath (Join-Path $InstallDir 'php'))) { Copy-Item -LiteralPath (Join-Path $old 'php') -Destination $InstallDir -Recurse }
  $config = Join-Path $old 'config.php'
  Copy-Checked $config (Join-Path $InstallDir 'config.php')
  @($files | ForEach-Object { $_.FullName }) + $config
}

# Damit niemand versehentlich den alten Stand weiterlaufen lässt. Fremde Dateien bleiben, ein Ordner nur, wenn er nicht leer ist.
function Remove-OldServer([string]$old, [string[]]$moved, [string[]]$programFiles) {
  if (Test-Path -LiteralPath (Join-Path (Split-Path $old) '.git')) { return }
  foreach ($f in $moved) { Remove-Item -LiteralPath $f -Force -ErrorAction SilentlyContinue }
  foreach ($f in $programFiles + 'autostart-windows.bat', 'version.json') { Remove-Item -LiteralPath (Join-Path $old $f) -Force -ErrorAction SilentlyContinue }
  foreach ($d in (Join-Path $old 'data'), $old) {
    if ((Test-Path -LiteralPath $d) -and -not (Get-ChildItem -LiteralPath $d -Force)) { Remove-Item -LiteralPath $d -Force -ErrorAction SilentlyContinue }
  }
}

function Copy-Program([string]$from, [string]$to, [string[]]$files) {
  New-Item -ItemType Directory -Force $to | Out-Null
  foreach ($f in $files + 'version.json') { Copy-Item -LiteralPath (Join-Path $from $f) -Destination (Join-Path $to $f) -Force }
}

function Remove-Files([string]$folder, [string[]]$files) {
  foreach ($f in $files) { Remove-Item -LiteralPath (Join-Path $folder $f) -Force -ErrorAction SilentlyContinue }
}

function Start-Tray([bool]$silent) {
  $arguments = "-NoProfile -ExecutionPolicy Bypass -STA -File `"$(Join-Path $InstallDir 'tray.ps1')`""
  if ($silent) { $arguments += ' -Auto' }
  Start-Process powershell.exe -WindowStyle Hidden -WorkingDirectory $InstallDir -ArgumentList $arguments
}

$setupMutex = New-Object Threading.Mutex $false, 'Local\OpenMixedRationServerSetup'
$isAlone = try { $setupMutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $true }
if (-not $isAlone) { exit }
try {
  $mine = Read-Version $Dir
  if (-not $mine -or @($mine.files | Where-Object { -not (Test-Path -LiteralPath (Join-Path $Dir $_)) }).Count) { throw 'Es fehlen Dateien. Bitte den Server neu herunterladen und die ZIP-Datei ganz entpacken.' }
  $installed = Read-Version $InstallDir
  if ($installed -and ($installed.id -eq $mine.id -or [long]$installed.build -ge [long]$mine.build)) { Start-Tray $quiet; exit }

  # Beim eigenen Update beendet sich das Symbol selbst
  if ($isSelfUpdate) { for ($i = 0; $i -lt 40 -and (Get-TrayProcess $InstallDir); $i++) { Start-Sleep -Milliseconds 500 } }
  $wasHealthy = $isSelfUpdate -or (Test-Healthy)
  $old = $null
  if (-not (Test-Path -LiteralPath (Join-Path $InstallDir 'config.php'))) {
    $running = @(Get-RunningServer)
    $old = Find-OldServer $running
    if (@($running | Where-Object { -not $_.Folder }).Count) { throw 'Es läuft schon ein Server, sein Ordner ist aber nicht zu erkennen. Bitte sein schwarzes Fenster schließen und start-windows.bat im alten Ordner durch die neuen Dateien ersetzen, dann dort öffnen.' }
  }
  Stop-ServerIn $InstallDir
  if ($old) { Stop-ServerIn $old }

  if ($installed) {
    Remove-Item -LiteralPath $Previous -Recurse -Force -ErrorAction SilentlyContinue
    Copy-Program $InstallDir $Previous $installed.files
  }
  Copy-Program $Dir $InstallDir $mine.files
  if ($installed) { Remove-Files $InstallDir @($installed.files | Where-Object { $_ -notin $mine.files }) }
  $moved = @()
  if ($old) { $moved = @(Copy-OldServer $old) }
  # Die Verknüpfung im Autostart zeigt sonst noch auf den alten Ordner
  if (Test-Path -LiteralPath $LinkFile) { Set-Autostart $true }
  Set-Link $MenuFile ''
  Start-Tray ($quiet -or [bool]$installed)

  if ($installed -and $wasHealthy -and -not (Wait-Healthy 90)) {
    Stop-ServerIn $InstallDir
    Remove-Files $InstallDir @($mine.files | Where-Object { $_ -notin $installed.files })
    Copy-Program $Previous $InstallDir $installed.files
    Set-Content -LiteralPath $SkipFile -Value $mine.id
    Start-Tray $true
    if (-not $isSelfUpdate) { Show-Message 'Die neue Fassung ist nicht gestartet. Der Server läuft mit der vorigen weiter.' | Out-Null }
  }
  if ($old -and (Wait-Healthy 90)) {
    Remove-OldServer $old $moved $mine.files
    if (-not $quiet) { Show-Message "Dein bisheriger Server ist übernommen, die Geräte bleiben verbunden.`n`nKünftig aktualisiert er sich selbst. Die heruntergeladene Datei und ihren Ordner brauchst du nicht mehr." 'Information' | Out-Null }
  }
} catch {
  New-Item -ItemType Directory -Force $InstallDir | Out-Null
  "$([DateTime]::Now.ToString('s')) $($_.Exception.Message) $($_.InvocationInfo.PositionMessage)" | Set-Content -LiteralPath (Join-Path $InstallDir 'setup-error.txt') -Encoding UTF8
  Show-Message "Der Server konnte nicht installiert werden.`n`n$($_.Exception.Message)" 'Error' | Out-Null
} finally {
  $setupMutex.ReleaseMutex()
}
