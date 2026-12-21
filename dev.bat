@echo off
cd /d "%~dp0"
set ADB=C:\Users\deserve\AppData\Local\android-sdk\platform-tools\adb.exe
bash android/build.sh
if errorlevel 1 goto fail
"%ADB%" -d install -r android\out\assistant.apk
if errorlevel 1 goto fail
"%ADB%" -d shell am force-stop com.deserve.assistant
"%ADB%" -d shell am start -n com.deserve.assistant/.MainActivity
echo.
echo Done. App restarted on the phone.
goto end
:fail
echo.
echo Build or install failed. Check the messages above.
:end
pause
