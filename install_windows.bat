@echo off
setlocal EnableExtensions DisableDelayedExpansion
title Crunchyroll installer

rem Installs Crunchyroll on a Samsung TV (Tizen) in Developer Mode, from Windows 10 or newer.
rem
rem Needs only sdb, Samsung's device bridge: it uses one that is already installed
rem (Tizen Studio or the VS Code extension) or downloads the official one from
rem download.tizen.org into .\sdb next to this file, with the curl and tar that
rem come with Windows.
rem
rem Usage: install_windows.bat [TV IP] [app .wgt]

set "APP_ID=qXuEoRvlCp.Crunchyroll"
set "SDB_VERSION=4.2.36"
set "SDB_URL=https://download.tizen.org/sdk/tizenstudio/official/binary/sdb_4.2.36_windows-64.zip"
set "SDB_SHA256=829c504db12ce3e9a598a457762a030d606836cec916c45438623618fc94333c"
set "HERE=%~dp0"
set "TMPF=%TEMP%\crunchyroll-install"

echo Crunchyroll installer for Samsung TVs
echo.
echo Before you go on, on the TV:
echo   1. Open Apps, press 1 2 3 4 5 on the remote and turn Developer Mode on.
echo   2. Set Host PC IP to this computer's IP:
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do echo        %%a
echo   3. Restart the TV (hold the power button until it turns off and on).
echo.

set "WGT=%~2"
if not defined WGT set "WGT=%HERE%crunchyroll_online.wgt"
if exist "%WGT%" goto :have_wgt
echo Error: App not found: "%WGT%"
goto :fail
:have_wgt

set "TV_IP=%~1"
if not defined TV_IP set /p "TV_IP=TV IP (Settings > General > Network > Network Status > IP Settings): "
if not defined TV_IP goto :no_ip
for /f "tokens=1 delims=:" %%a in ("%TV_IP%") do set "TV_IP=%%a"
set "TARGET=%TV_IP%:26101"

rem An sdb that is already installed, or the one downloaded on a previous run.
set "SDB="
for %%i in (sdb.exe) do set "SDB=%%~$PATH:i"
if not defined SDB if exist "%USERPROFILE%\.tizen-extension-platform\server\sdktools\data\tools\sdb.exe" set "SDB=%USERPROFILE%\.tizen-extension-platform\server\sdktools\data\tools\sdb.exe"
if not defined SDB if exist "C:\tizen-studio\tools\sdb.exe" set "SDB=C:\tizen-studio\tools\sdb.exe"
if not defined SDB if exist "%USERPROFILE%\tizen-studio\tools\sdb.exe" set "SDB=%USERPROFILE%\tizen-studio\tools\sdb.exe"
if not defined SDB if exist "%HERE%sdb\sdb.exe" set "SDB=%HERE%sdb\sdb.exe"
if defined SDB goto :have_sdb

echo Downloading sdb %SDB_VERSION% from download.tizen.org...
where curl >nul 2>nul || goto :no_curl
curl -fsSL -o "%TMPF%-sdb.zip" "%SDB_URL%" || goto :download_failed
set "SUM="
for /f "skip=1 delims=" %%h in ('certutil -hashfile "%TMPF%-sdb.zip" SHA256') do if not defined SUM set "SUM=%%h"
set "SUM=%SUM: =%"
if /i not "%SUM%"=="%SDB_SHA256%" goto :bad_checksum
if not exist "%HERE%sdb" mkdir "%HERE%sdb"
tar -xf "%TMPF%-sdb.zip" -C "%HERE%sdb" --strip-components=2 data/tools/sdb.exe || goto :download_failed
del "%TMPF%-sdb.zip" >nul 2>&1
set "SDB=%HERE%sdb\sdb.exe"
:have_sdb
echo Using sdb: "%SDB%"

echo.
echo Connecting to the TV at %TV_IP%...
"%SDB%" connect %TARGET% >nul 2>&1
"%SDB%" -s %TARGET% get-state > "%TMPF%-state.txt" 2>nul
set "STATE="
for /f "usebackq delims=" %%s in ("%TMPF%-state.txt") do set "STATE=%%s"
if not "%STATE%"=="device" goto :no_connection

rem What the TV says about itself decides the install command, as Tizen Studio does:
rem Tizen 4.0 TVs with an armv7 CPU and an sdbd plugin older than 3.4 use "appinstall",
rem every other TV "vd_appinstall".
set "CAP_platform_version=unknown"
set "CAP_cpu_arch="
set "CAP_sdbd_plugin_version=unknown"
set "CAP_sdk_toolpath=/home/owner/share/tmp/sdk_tools"
"%SDB%" -s %TARGET% capability > "%TMPF%-caps.txt" 2>nul
for /f "usebackq tokens=1,* delims=:" %%a in ("%TMPF%-caps.txt") do if not "%%b"=="" set "CAP_%%a=%%b"
set "CMD=vd_appinstall"
set "OTHER=appinstall"
if not "%CAP_platform_version:~0,3%"=="4.0" goto :have_cmd
echo %CAP_cpu_arch% | findstr /c:"armv7" >nul || goto :have_cmd
set "PLUGIN=%CAP_sdbd_plugin_version:~0,3%"
if "%PLUGIN%"=="unk" goto :have_cmd
if not "%PLUGIN%" LSS "3.4" goto :have_cmd
set "CMD=appinstall"
set "OTHER=vd_appinstall"
:have_cmd
echo Connected (Tizen %CAP_platform_version%)

set "REMOTE=%CAP_sdk_toolpath%/tmp/crunchyroll.wgt"
echo Sending the app...
"%SDB%" -s %TARGET% push "%WGT%" "%REMOTE%" >nul 2>&1 || goto :push_failed

echo Installing...
call :install %CMD%
findstr /l /c:"install completed" "%TMPF%-install.txt" >nul && goto :installed
rem The TV did not run the command at all: it speaks the other protocol.
findstr /l /c:"app_id[" "%TMPF%-install.txt" >nul && goto :check_certificate
call :install %OTHER%
set "CMD=%OTHER%"
findstr /l /c:"install completed" "%TMPF%-install.txt" >nul && goto :installed

:check_certificate
findstr /i /l /c:"certificate" "%TMPF%-install.txt" >nul || goto :install_failed
echo.
echo The Crunchyroll already on this TV was installed by another installer
echo (signed with a different certificate), so it can't be updated in place.
choice /c YN /n /m "Uninstall it and install this one? Your sign-in on the TV will be lost. [Y/N] "
if errorlevel 2 goto :install_failed
set "UNINSTALL=vd_appuninstall"
if "%CMD%"=="appinstall" set "UNINSTALL=appuninstall"
"%SDB%" -s %TARGET% shell 0 %UNINSTALL% %APP_ID% >nul 2>&1
call :install %CMD%
findstr /l /c:"install completed" "%TMPF%-install.txt" >nul && goto :installed

:install_failed
echo.
echo The TV did not install the app. Its answer was:
type "%TMPF%-install.txt"
echo.
echo Installation failed. Please open an issue with the text above:
echo   https://github.com/jhassan8/crunchyroll-tizen/issues
goto :fail

:installed
echo.
echo Crunchyroll is installed. You can find it in the TV's Apps.
"%SDB%" -s %TARGET% shell 0 execute %APP_ID% >nul 2>&1
"%SDB%" disconnect %TARGET% >nul 2>&1
call :cleanup
pause
exit /b 0

:install
"%SDB%" -s %TARGET% shell 0 %1 %APP_ID% %REMOTE% > "%TMPF%-install.txt" 2>&1
exit /b 0

:cleanup
del "%TMPF%-state.txt" "%TMPF%-caps.txt" "%TMPF%-install.txt" >nul 2>&1
exit /b 0

:no_ip
echo Error: The TV IP is required.
goto :fail

:no_curl
echo Error: curl was not found. This installer needs Windows 10 (1803) or newer.
goto :fail

:download_failed
echo Error: Could not download sdb.
goto :fail

:bad_checksum
echo Error: The downloaded sdb does not match its expected checksum.
del "%TMPF%-sdb.zip" >nul 2>&1
goto :fail

:no_connection
echo.
echo Error: Could not connect to the TV at %TV_IP%. Check that:
echo   - the TV is on and on the same network as this computer,
echo   - Developer Mode is on, with Host PC IP set to this computer's IP,
echo   - the TV was restarted after changing Developer Mode.
goto :fail

:push_failed
echo Error: Could not send the app to the TV.
goto :fail

:fail
call :cleanup
echo.
pause
exit /b 1
