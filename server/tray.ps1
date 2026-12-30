# Symbol neben der Uhr: startet und überwacht den Server (relay.php) ohne offenes Fenster. Geöffnet von start-windows.bat.
# Copyright (C) 2026 Christian Osebold (dersauerlaender), AGPL-3.0-or-later. Nur Windows-Bordmittel (Windows PowerShell 5.1).
# -Auto: Start mit Windows, ohne Startseite und Begrüßung. -Load: nur Funktionen laden (Test).
# Datei als UTF-8 mit BOM speichern, sonst liest Windows PowerShell die Umlaute falsch.
param([switch]$Auto, [switch]$Load)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing, System.Net.Http

$Dir = $PSScriptRoot
$Port = 8787
$Relay = Join-Path $Dir 'relay.php'
$Title = 'OpenMixedRation Server'
$LinkFile = Join-Path ([Environment]::GetFolderPath('Startup')) 'OpenMixedRation Server.lnk'
$MaxFails = 5

function Show-Message([string]$text, [string]$icon = 'Warning', [string]$buttons = 'OK') {
  # Unsichtbares Fenster im Vordergrund als Besitzer, sonst öffnet sich die Meldung hinter anderen Fenstern
  $owner = New-Object Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false }
  try { [Windows.Forms.MessageBox]::Show($owner, $text, $Title, $buttons, $icon) } finally { $owner.Dispose() }
}

# --- PHP ---------------------------------------------------------------------------------------------------------------

function Find-Php {
  $own = Join-Path $Dir 'php\php.exe'
  if (Test-Path -LiteralPath $own) { return $own }
  $found = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\PHP.PHP.*\php.exe" -ErrorAction SilentlyContinue | Select-Object -Last 1
  if ($found) { return $found.FullName }
  foreach ($c in @(Get-Command php.exe -All -ErrorAction SilentlyContinue)) {
    if (Test-Path -LiteralPath (Join-Path (Split-Path $c.Source) 'ext\php_pdo_sqlite.dll')) { return $c.Source }
  }
}

function Install-Php {
  if (Get-Command winget.exe -ErrorAction SilentlyContinue) {
    # OMR_WINGET_ARGS setzt nur der automatische Test
    if (-not $env:OMR_WINGET_ARGS) {
      $answer = Show-Message "Der Server braucht das kostenlose Programm PHP. Es ist auf diesem PC noch nicht vorhanden.`n`nJetzt über den Windows-Paketmanager winget installieren? Das dauert ein bis zwei Minuten, dabei ist ein Fenster offen. Mit `"Ja`" stimmst du den Bedingungen von winget und PHP zu." 'Question' 'YesNo'
      if ($answer -ne 'Yes') { return }
    }
    Start-Process winget.exe -ArgumentList "install --id PHP.PHP.8.4 --exact --accept-source-agreements --accept-package-agreements $env:OMR_WINGET_ARGS" -Wait
    $php = Find-Php
    if ($php) { return $php }
  }
  Show-Message "PHP ließ sich nicht automatisch installieren. Von Hand geht es so:`n`n1. https://windows.php.net/download öffnen und bei PHP 8.4 `"x64 Non Thread Safe`" als Zip laden.`n2. Den Inhalt in einen Ordner `"php`" neben start-windows.bat entpacken.`n3. start-windows.bat noch einmal öffnen." | Out-Null
}

function New-PhpProcess([string]$arguments) {
  $info = New-Object Diagnostics.ProcessStartInfo
  $info.FileName = $script:Php
  $info.Arguments = "-n -d extension_dir=`"$(Join-Path (Split-Path $script:Php) 'ext')`" -d extension=pdo_sqlite $arguments"
  $info.WorkingDirectory = $Dir
  $info.UseShellExecute = $false
  $info.CreateNoWindow = $true
  $info.EnvironmentVariables['OMR_RELAY_LAN_IP'] = [string]$script:LanIp
  [Diagnostics.Process]::Start($info)
}

# --- Netz --------------------------------------------------------------------------------------------------------------

function Get-LanIp {
  foreach ($n in [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
    if ($n.OperationalStatus -ne 'Up' -or $n.NetworkInterfaceType -in 'Loopback', 'Tunnel', 'Ppp') { continue }
    $p = $n.GetIPProperties()
    if (-not ($p.GatewayAddresses | Where-Object { $_.Address.AddressFamily -eq 'InterNetwork' -and "$($_.Address)" -ne '0.0.0.0' })) { continue }
    $ip = $p.UnicastAddresses | Where-Object { $_.Address.AddressFamily -eq 'InterNetwork' } | Select-Object -First 1
    if ($ip) { return "$($ip.Address)" }
  }
}

function Test-PortUsed {
  [bool]([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | Where-Object { $_.Port -eq $Port })
}

# Blieb nach einem Absturz des Symbols der eigene Server übrig, beenden. Server aus anderen Ordnern und fremde Programme nicht anfassen.
function Stop-Leftover {
  Get-CimInstance Win32_Process -Filter "Name='php.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains("`"$Relay`"") } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  for ($i = 0; $i -lt 20 -and (Test-PortUsed); $i++) { Start-Sleep -Milliseconds 100 }
}

# --- Start mit Windows -------------------------------------------------------------------------------------------------

function Test-Autostart {
  if (-not (Test-Path -LiteralPath $LinkFile)) { return $false }
  (New-Object -ComObject WScript.Shell).CreateShortcut($LinkFile).TargetPath -eq (Join-Path $Dir 'start-windows.bat')
}

function Set-Autostart([bool]$on) {
  if (-not $on) { Remove-Item -LiteralPath $LinkFile -ErrorAction SilentlyContinue; return }
  $s = (New-Object -ComObject WScript.Shell).CreateShortcut($LinkFile)
  $s.TargetPath = Join-Path $Dir 'start-windows.bat'
  $s.Arguments = 'auto'
  $s.WorkingDirectory = $Dir
  $s.WindowStyle = 7
  $s.Save()
}

# --- Symbol ------------------------------------------------------------------------------------------------------------

# Mischwagen wie im App-Symbol: grün = läuft, grau = startet; rot mit Ausrufezeichen = läuft nicht
function New-TrayIcon([string]$state) {
  $color = @{ running = '#2f7d3f'; starting = '#7a7f7b'; error = '#c0271d' }[$state]
  $bmp = New-Object Drawing.Bitmap 32, 32
  $g = [Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $back = New-Object Drawing.SolidBrush ([Drawing.ColorTranslator]::FromHtml($color))
  $path = New-Object Drawing.Drawing2D.GraphicsPath
  $path.AddArc(0, 0, 12, 12, 180, 90); $path.AddArc(19, 0, 12, 12, 270, 90); $path.AddArc(19, 19, 12, 12, 0, 90); $path.AddArc(0, 19, 12, 12, 90, 90)
  $path.CloseFigure()
  $g.FillPath($back, $path)
  if ($state -eq 'error') {
    $g.FillRectangle([Drawing.Brushes]::White, 13, 5, 6, 14)
    $g.FillEllipse([Drawing.Brushes]::White, 13, 22, 6, 6)
  } else {
    [Drawing.Point[]]$box = (New-Object Drawing.Point 4, 8), (New-Object Drawing.Point 28, 8), (New-Object Drawing.Point 25, 20), (New-Object Drawing.Point 7, 20)
    $g.FillPolygon([Drawing.Brushes]::White, $box)
    $g.FillEllipse([Drawing.Brushes]::White, 8, 21, 7, 7)
    $g.FillEllipse([Drawing.Brushes]::White, 17, 21, 7, 7)
  }
  $g.Dispose()
  [Drawing.Icon]::FromHandle($bmp.GetHicon())
}

function Set-State([string]$state, [string]$text, [string]$problem = '') {
  $isNew = $script:State -ne $state
  $script:State = $state
  $Tray.Icon = $Icons[$state]
  $tip = "${Title}: $text"
  $Tray.Text = $tip.Substring(0, [Math]::Min(63, $tip.Length))
  $StatusItem.Text = "Server $text"
  $PageItem.Enabled = $state -eq 'running'
  $CopyItem.Enabled = $state -eq 'running' -and [bool]$script:LanIp
  $CopyItem.Text = if ($script:LanIp) { "Adresse kopieren (${script:LanIp}:$Port)" } else { 'Adresse kopieren (kein Netzwerk)' }
  if ($problem -and $isNew) { $Tray.ShowBalloonTip(10000, $Title, $problem, 'Warning') }
}

# --- Server ------------------------------------------------------------------------------------------------------------

function Start-Server {
  $script:Checked = $null
  $script:Misses = 0
  $script:NextTry = [DateTime]::Now.AddSeconds(30)
  if (Test-PortUsed) { Stop-Leftover }
  if (Test-PortUsed) {
    Set-State 'error' 'läuft nicht: Anschluss belegt' "Es läuft schon ein Server oder ein anderes Programm auf Anschluss $Port. Ist noch ein schwarzes Server-Fenster offen, bitte schließen. Danach startet der Server hier von selbst."
    return
  }
  $script:LanIp = Get-LanIp
  $script:Server = New-PhpProcess "-S 0.0.0.0:$Port `"$Relay`""
  Set-State 'starting' 'startet …'
}

function Stop-Server {
  if ($script:Server -and -not $script:Server.HasExited) { $script:Server.Kill(); $script:Server.WaitForExit(3000) | Out-Null }
  $script:Server = $null
}

function Open-StartPage { Start-Process "http://localhost:$Port/start" }

function Watch-Server {
  if ($script:State -eq 'error') {
    if ([DateTime]::Now -ge $script:NextTry) { $script:NextTry = [DateTime]::Now.AddSeconds(30); if (-not (Test-PortUsed)) { $script:Fails = 0; Start-Server } }
    return
  }
  if ($script:Server.HasExited -or $script:Misses -ge 3) {
    Stop-Server
    $script:Fails++
    if ($script:Fails -ge $MaxFails) {
      $script:NextTry = [DateTime]::Now.AddMinutes(5)
      Set-State 'error' 'läuft nicht' 'Der Server startet nicht. Rechtsklick auf das Symbol und "Neu starten" wählen. Hilft das nicht, den PC neu starten.'
    } else { Start-Server }
    return
  }
  # Antwortet er? Die Anfrage läuft nebenher, damit das Menü nie hängt
  if ($script:Check) {
    if (-not $script:Check.IsCompleted) { return }
    $ok = $script:Check.Status -eq 'RanToCompletion' -and $script:Check.Result.Contains('openmixedration-relay')
    $script:Check = $null
    $script:Checked = [DateTime]::Now
    if (-not $ok) { $script:Misses++; return }
    $script:Misses = 0
    $script:Fails = 0
    if ($script:State -ne 'running') {
      Set-State 'running' 'läuft'
      if ($script:Greet) {
        $script:Greet = $false
        Open-StartPage
        $Tray.ShowBalloonTip(10000, $Title, 'Der Server läuft. Das Symbol neben der Uhr zeigt seinen Zustand, eventuell hinter dem Pfeil ^. Ein Klick darauf öffnet das Menü.', 'Info')
      }
    }
    return
  }
  $wait = if ($script:State -eq 'running') { 30 } else { 1 }
  if ($script:Checked -and ([DateTime]::Now - $script:Checked).TotalSeconds -lt $wait) { return }
  # Neue Adresse im Heimnetz oder WLAN erst später da: Die Startseite braucht die aktuelle Adresse
  if ($script:State -eq 'running') {
    $ip = Get-LanIp
    if ($ip -and $ip -ne $script:LanIp) { Stop-Server; Start-Server; return }
  }
  $script:Check = $Http.GetStringAsync("http://127.0.0.1:$Port/")
}

function Add-Item([string]$text, [scriptblock]$onClick) {
  $item = New-Object Windows.Forms.ToolStripMenuItem $text
  if ($onClick) { $item.add_Click($onClick) } else { $item.Enabled = $false }
  $Menu.Items.Add($item) | Out-Null
  $item
}

if ($Load) { return }

$mutex = New-Object Threading.Mutex $false, 'Local\OpenMixedRationServer'
$isFirst = try { $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $true }
if (-not $isFirst) {
  # Schon gestartet: noch einmal öffnen zeigt die Startseite
  if (-not $Auto) { Open-StartPage }
  exit
}

$Tray = $null
try {
  [Windows.Forms.Application]::EnableVisualStyles()
  $script:Php = Find-Php
  if (-not $script:Php) { $script:Php = Install-Php }
  if (-not $script:Php) { exit }

  $setup = New-PhpProcess 'setup-local.php'
  $setup.WaitForExit()
  if ($setup.ExitCode -ne 0) { throw 'Die Einrichtung hat nicht geklappt. Liegt der Ordner an einem Ort, an dem du Dateien speichern darfst?' }

  $Http = New-Object Net.Http.HttpClient (New-Object Net.Http.HttpClientHandler -Property @{ UseProxy = $false })
  $Http.Timeout = [TimeSpan]::FromSeconds(5)
  $Icons = @{}
  foreach ($s in 'running', 'starting', 'error') { $Icons[$s] = New-TrayIcon $s }

  $Menu = New-Object Windows.Forms.ContextMenuStrip
  $StatusItem = Add-Item 'Server startet …'
  $Menu.Items.Add('-') | Out-Null
  $PageItem = Add-Item 'Startseite mit QR-Code öffnen' { Open-StartPage }
  $CopyItem = Add-Item 'Adresse kopieren' { [Windows.Forms.Clipboard]::SetText("http://${script:LanIp}:$Port/") }
  $Menu.Items.Add('-') | Out-Null
  $null = Add-Item 'Neu starten' { $script:Fails = 0; Stop-Server; Start-Server }
  $AutoItem = Add-Item 'Mit Windows starten' {
    try { Set-Autostart (-not (Test-Autostart)) } catch { Show-Message 'Das hat nicht geklappt.' | Out-Null }
  }
  $Menu.Items.Add('-') | Out-Null
  $null = Add-Item 'Server beenden' { [Windows.Forms.Application]::Exit() }
  $Menu.add_Opening({ $AutoItem.Checked = Test-Autostart })

  $Tray = New-Object Windows.Forms.NotifyIcon
  $Tray.ContextMenuStrip = $Menu
  # Auch der Linksklick öffnet das Menü
  $showMenu = [Windows.Forms.NotifyIcon].GetMethod('ShowContextMenu', [Reflection.BindingFlags]'Instance, NonPublic')
  $Tray.add_MouseUp({ if ($_.Button -eq 'Left') { $showMenu.Invoke($Tray, $null) } })

  $script:Fails = 0
  $script:Greet = -not $Auto
  $Tray.Icon = $Icons['starting']
  $Tray.Visible = $true
  Start-Server

  $Timer = New-Object Windows.Forms.Timer -Property @{ Interval = 1000 }
  $Timer.add_Tick({ Watch-Server })
  $Timer.Start()
  [Windows.Forms.Application]::Run()
} catch {
  Show-Message "Der Server konnte nicht gestartet werden.`n`n$($_.Exception.Message)" 'Error' | Out-Null
} finally {
  if ($Timer) { $Timer.Stop() }
  Stop-Server
  if ($Tray) { $Tray.Visible = $false; $Tray.Dispose() }
  $mutex.ReleaseMutex()
}
