@echo off
rem Testserver auf dem eigenen Windows-PC. Doppelklick startet ihn, Fenster schliessen beendet ihn.
setlocal
cd /d "%~dp0"
set "PORT=8787"
rem "auto": Start bei der Windows-Anmeldung (autostart-windows.bat), ohne die Startseite zu oeffnen
if /i "%~1"=="auto" set "OMR_NO_BROWSER=1"

if not exist relay.php (
  echo Bitte die ZIP-Datei zuerst entpacken: Rechtsklick auf die ZIP-Datei, "Alle extrahieren".
  echo Danach start-windows.bat im neuen Ordner oeffnen.
  goto end
)

call :find
if not defined PHPDIR (
  echo PHP ist auf diesem PC noch nicht vorhanden.
  where winget >nul 2>nul
  if errorlevel 1 goto manual
  echo Es wird jetzt ueber den Windows-Paketmanager winget installiert, wenn du zustimmst.
  choice /c JN /m "PHP installieren"
  if errorlevel 2 goto end
  winget install --id PHP.PHP.8.4 --exact %OMR_WINGET_ARGS%
  call :find
)
if not defined PHPDIR (
  echo Die Installation hat nicht geklappt.
  goto manual
)
set "PHP="%PHPDIR%php.exe" -n -d extension_dir="%PHPDIR%ext" -d extension=pdo_sqlite"

echo.
%PHP% setup-local.php
if errorlevel 1 goto end
echo.
echo Adresse fuer Geraete im selben WLAN:
set "OMR_RELAY_LAN_IP="
set "TRIES=0"
:lan
for /f %%A in ('powershell -NoProfile -Command "(Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway } | Select-Object -First 1).IPv4Address.IPAddress"') do if not defined OMR_RELAY_LAN_IP set "OMR_RELAY_LAN_IP=%%A"
rem Direkt nach der Anmeldung ist das WLAN manchmal noch nicht da: bis zu einer Minute warten
set /a TRIES+=1
if not defined OMR_RELAY_LAN_IP if /i "%~1"=="auto" if %TRIES% lss 12 (
  ping -n 6 127.0.0.1 >nul
  goto lan
)
if defined OMR_RELAY_LAN_IP (echo   http://%OMR_RELAY_LAN_IP%:%PORT%) else echo   Dieser PC ist gerade in keinem Netzwerk.
echo Oder ueber den Namen des PCs, wenn Router und Geraet das koennen:
echo   http://%COMPUTERNAME%.local:%PORT%
echo.
echo Fragt die Windows-Firewall nach, nur "Private Netzwerke" erlauben.
echo Im Browser oeffnet sich gleich die Startseite: http://localhost:%PORT%/start
echo Dieses Fenster offen lassen. Schliessen beendet den Server.
echo Soll er mit Windows von selbst starten: autostart-windows.bat oeffnen.
echo.
if not defined OMR_NO_BROWSER start "" /b powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep 2; Start-Process 'http://localhost:%PORT%/start'"
%PHP% -S 0.0.0.0:%PORT% relay.php
echo.
echo Der Server ist beendet. Laeuft er vielleicht schon in einem anderen Fenster?
goto end

:manual
echo.
echo PHP von Hand einrichten:
echo   1. https://windows.php.net/download oeffnen, bei PHP 8.4 "x64 Non Thread Safe" als Zip laden
echo   2. Den Inhalt der Zip-Datei in einen Ordner "php" neben dieser Datei entpacken
echo   3. start-windows.bat noch einmal oeffnen

:end
echo.
pause
exit /b

:find
set "PHPDIR="
if exist "%~dp0php\php.exe" set "PHPDIR=%~dp0php\"
if defined PHPDIR exit /b
for /d %%D in ("%LOCALAPPDATA%\Microsoft\WinGet\Packages\PHP.PHP.*") do if exist "%%D\php.exe" set "PHPDIR=%%D\"
if defined PHPDIR exit /b
for /f "delims=" %%P in ('where php 2^>nul') do if exist "%%~dpPext\php_pdo_sqlite.dll" set "PHPDIR=%%~dpP"
exit /b
