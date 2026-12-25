@echo off
rem Server bei jeder Windows-Anmeldung von selbst starten. Noch einmal oeffnen schaltet es wieder aus.
rem Legt nur eine Verknuepfung im Autostart-Ordner dieses Benutzers an.
setlocal
cd /d "%~dp0"
set "FOLDER=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "LINK=%FOLDER%\OpenMixedRation Server.lnk"
set "TARGET=%~dp0start-windows.bat"

if not exist relay.php (
  echo Bitte die ZIP-Datei zuerst entpacken: Rechtsklick auf die ZIP-Datei, "Alle extrahieren".
  echo Danach autostart-windows.bat im neuen Ordner oeffnen.
  goto end
)
if exist "%LINK%" goto off

echo Der Server startet dann nach jeder Windows-Anmeldung in einem verkleinerten Fenster.
echo Den Ordner danach nicht mehr verschieben.
choice /c JN /m "Automatisch starten"
if errorlevel 2 goto end
if not exist "%FOLDER%" mkdir "%FOLDER%"
powershell -NoProfile -Command "$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:LINK); $s.TargetPath = $env:TARGET; $s.Arguments = 'auto'; $s.WorkingDirectory = Split-Path $env:TARGET; $s.WindowStyle = 7; $s.Save()"
if not exist "%LINK%" (
  echo Das hat nicht geklappt. Bitte den Server weiter mit start-windows.bat starten.
  goto end
)
echo Eingeschaltet. Jetzt gleich starten: start-windows.bat oeffnen, falls er noch nicht laeuft.
echo Der Server laeuft nur, solange der PC an ist und nicht schlaeft.
goto end

:off
echo Der Server startet zurzeit automatisch mit Windows.
choice /c JN /m "Ausschalten"
if errorlevel 2 goto end
del "%LINK%"
if exist "%LINK%" (echo Das hat nicht geklappt.) else echo Ausgeschaltet. Ein laufender Server laeuft weiter, bis du sein Fenster schliesst.

:end
echo.
pause
