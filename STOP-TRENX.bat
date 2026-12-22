@echo off
setlocal EnableExtensions EnableDelayedExpansion

cd /d "%~dp0"
set "ROOT_DIR=%CD%"
set "LOG_DIR=%ROOT_DIR%\logs"

echo ============================================================================
echo   TRENX - Stopping TRENX services (ports 8001, 4000, 5173)
echo ============================================================================
echo.

call :stop_trenx_service 8001 "Python Trends service" "app.main:app" "%LOG_DIR%\trends-8001.pid"
call :stop_trenx_service 4000 "Node.js backend" "backend" "%LOG_DIR%\backend-4000.pid"
call :stop_trenx_service 5173 "React/Vite frontend" "frontend" "%LOG_DIR%\frontend-5173.pid"

taskkill /FI "WINDOWTITLE eq TRENX-*" /T /F >nul 2>&1

echo.
echo [DONE] TRENX shutdown complete.
exit /b 0

:stop_trenx_service
set "TARGET_PORT=%~1"
set "SERVICE_NAME=%~2"
set "ID_HINT=%~3"
set "PID_FILE=%~4"
set "SAVED_PID="
set "KILLED_PIDS= "
set "ACTION_TAKEN=0"

if exist "%PID_FILE%" (
    set /p SAVED_PID=<"%PID_FILE%"
)

for /f "tokens=5" %%P in ('netstat -ano 2^>nul ^| findstr /R /C:":%TARGET_PORT% .*LISTENING"') do (
    if not "%%P"=="0" (
        echo !KILLED_PIDS! | findstr /C:" %%P " >nul 2>&1
        if errorlevel 1 (
            call :verify_trenx_pid %%P "%ID_HINT%" "%SAVED_PID%"
            if "!IS_TRENX_PID!"=="1" (
                set "KILLED_PIDS=!KILLED_PIDS!%%P "
                set "ACTION_TAKEN=1"
                echo [STOPPING] %SERVICE_NAME% ^(port %TARGET_PORT%, PID %%P^)...
                taskkill /PID %%P /T /F >nul 2>&1
                if errorlevel 1 (
                    echo [FAILED] Could not terminate TRENX PID %%P on port %TARGET_PORT%.
                ) else (
                    echo [STOPPED] %SERVICE_NAME% ^(port %TARGET_PORT%, PID %%P^) and child processes stopped.
                )
            ) else (
                set "ACTION_TAKEN=1"
                echo [SKIPPED] Port %TARGET_PORT% is used by an unrelated process ^(PID %%P^). Not terminated.
            )
        )
    )
)

if defined SAVED_PID (
    echo !KILLED_PIDS! | findstr /C:" !SAVED_PID! " >nul 2>&1
    if errorlevel 1 (
        powershell -NoProfile -Command "$p = Get-Process -Id %SAVED_PID% -ErrorAction SilentlyContinue; if ($p) { exit 0 } else { exit 1 }" >nul 2>&1
        if not errorlevel 1 (
            call :verify_trenx_pid %SAVED_PID% "%ID_HINT%" "%SAVED_PID%"
            if "!IS_TRENX_PID!"=="1" (
                set "ACTION_TAKEN=1"
                taskkill /PID %SAVED_PID% /T /F >nul 2>&1
                echo [STOPPED] %SERVICE_NAME% tracked PID %SAVED_PID% stopped.
            )
        )
    )
)

if exist "%PID_FILE%" del /f /q "%PID_FILE%" >nul 2>&1

if "!ACTION_TAKEN!"=="0" (
    echo [OK] %SERVICE_NAME% ^(port %TARGET_PORT%^) is not running.
)
exit /b 0

:verify_trenx_pid
set "IS_TRENX_PID=0"
set "CHK_PID=%~1"
set "CHK_HINT=%~2"
set "CHK_SAVED=%~3"

powershell -NoProfile -Command "$p = Get-CimInstance Win32_Process -Filter ('ProcessId=' + %CHK_PID%) -ErrorAction SilentlyContinue; if (-not $p) { exit 1 }; $cmd = $p.CommandLine; if (($cmd -like '*%CHK_HINT%*') -or ($cmd -like '*TRENX*') -or ('%CHK_PID%' -eq '%CHK_SAVED%')) { exit 0 } else { exit 1 }" >nul 2>&1
if not errorlevel 1 set "IS_TRENX_PID=1"
exit /b 0
