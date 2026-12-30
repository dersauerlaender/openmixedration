@echo off
rem Server auf dem eigenen Windows-PC. Doppelklick startet ihn als Symbol neben der Uhr (tray.ps1), dieses Fenster schliesst sich gleich.
rem Im entpackten Download installiert oder aktualisiert er sich zuerst (setup.ps1).
rem "auto": Start bei der Windows-Anmeldung, ohne die Startseite zu oeffnen
setlocal
cd /d "%~dp0"
if not exist relay.php goto unpack
if not exist tray.ps1 goto unpack
if not exist setup.ps1 goto unpack

set "OMR_DIR=%~dp0"
set "OMR_SCRIPT=setup.ps1"
if /i "%OMR_DIR%"=="%LOCALAPPDATA%\OpenMixedRation Server\" set "OMR_SCRIPT=tray.ps1"
set "OMR_AUTO="
if /i "%~1"=="auto" set "OMR_AUTO=-Auto"
powershell -NoProfile -Command "$q = [char]34; Start-Process powershell.exe -WindowStyle Hidden -ArgumentList ('-NoProfile -ExecutionPolicy Bypass -STA -File ' + $q + $env:OMR_DIR + $env:OMR_SCRIPT + $q + ' ' + $env:OMR_AUTO)"
if not errorlevel 1 exit /b
echo Der Server liess sich nicht starten.
goto end

:unpack
echo Bitte die ZIP-Datei zuerst entpacken: Rechtsklick auf die ZIP-Datei, "Alle extrahieren".
echo Danach start-windows.bat im neuen Ordner oeffnen.

:end
echo.
pause
