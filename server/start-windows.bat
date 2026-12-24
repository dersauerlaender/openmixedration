@echo off
rem Testserver auf dem eigenen Windows-PC. Doppelklick startet ihn, Fenster schliessen beendet ihn.
setlocal
cd /d "%~dp0"
set "PORT=8787"

call :find
if not defined PHPDIR (
  echo PHP ist auf diesem PC noch nicht vorhanden.
  echo Es wird jetzt ueber den Windows-Paketmanager winget installiert, wenn du zustimmst.
  choice /c JN /m "PHP installieren"
  if errorlevel 2 goto end
  winget install --id PHP.PHP.8.4 --exact
  call :find
)
if not defined PHPDIR (
  echo PHP wurde nicht gefunden. Bitte das Fenster schliessen und noch einmal starten.
  goto end
)
set "PHP="%PHPDIR%php.exe" -n -d extension_dir="%PHPDIR%ext" -d extension=pdo_sqlite"

echo.
%PHP% setup-local.php
if errorlevel 1 goto end
echo.
echo Adresse fuer Geraete im selben WLAN:
powershell -NoProfile -Command "Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway } | ForEach-Object { '  http://' + $_.IPv4Address.IPAddress + ':%PORT%' }"
echo.
echo Fragt die Windows-Firewall nach, nur "Private Netzwerke" erlauben.
echo Dieses Fenster offen lassen. Schliessen beendet den Server.
echo.
%PHP% -S 0.0.0.0:%PORT% relay.php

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
