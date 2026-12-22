@echo off
setlocal EnableExtensions EnableDelayedExpansion

cd /d "%~dp0"
set "ROOT_DIR=%CD%"
set "LOG_DIR=%ROOT_DIR%\logs"

if not exist "%LOG_DIR%" mkdir "%LOG_DIR%"

echo ============================================================================
echo   TRENX - See What's Trending. Know What's Next. (INGSOL)
echo   Starting local services...
echo ============================================================================
echo.

REM --- Locate Python executable ---
set "PYTHON_EXE="
if exist "C:\Users\aliam\AppData\Local\Python\pythoncore-3.14-64\python.exe" (
    set "PYTHON_EXE=C:\Users\aliam\AppData\Local\Python\pythoncore-3.14-64\python.exe"
) else if exist "C:\Users\aliam\AppData\Local\Python\bin\python.exe" (
    set "PYTHON_EXE=C:\Users\aliam\AppData\Local\Python\bin\python.exe"
) else (
    for /f "delims=" %%P in ('where python 2^>nul') do (
        if not defined PYTHON_EXE set "PYTHON_EXE=%%P"
    )
)

if not defined PYTHON_EXE (
    echo [FAILED] Python executable not found.
    pause
    exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
    echo [FAILED] npm was not found on PATH.
    pause
    exit /b 1
)

echo [INFO] Using Python: %PYTHON_EXE%
echo [INFO] Logs directory: %LOG_DIR%
echo.

REM --- 1. Python Trends Service (Port 8001, 30s timeout) ---
call :handle_service 8001 "Python Trends service" "http://127.0.0.1:8001/health" "app.main:app" "%LOG_DIR%\trends-service.log" "%LOG_DIR%\trends-8001.pid" "TRENX-Trends-8001" "cd /d ""%ROOT_DIR%\trends-service"" && ""%PYTHON_EXE%"" -m uvicorn app.main:app --host 127.0.0.1 --port 8001 > ""%LOG_DIR%\trends-service.log"" 2>&1" 30
set "TRENDS_STATUS=!SVC_STATUS!"

REM --- 2. Node.js Backend (Port 4000, 30s timeout) ---
call :handle_service 4000 "Node.js backend" "http://localhost:4000/api/health" "backend" "%LOG_DIR%\backend.log" "%LOG_DIR%\backend-4000.pid" "TRENX-Backend-4000" "cd /d ""%ROOT_DIR%"" && npm --prefix backend run dev > ""%LOG_DIR%\backend.log"" 2>&1" 30
set "BACKEND_STATUS=!SVC_STATUS!"

REM --- 3. React/Vite Frontend (Port 5173, 30s timeout) ---
call :handle_service 5173 "React/Vite frontend" "http://localhost:5173" "frontend" "%LOG_DIR%\frontend.log" "%LOG_DIR%\frontend-5173.pid" "TRENX-Frontend-5173" "cd /d ""%ROOT_DIR%"" && npm --prefix frontend run dev > ""%LOG_DIR%\frontend.log"" 2>&1" 30
set "FRONTEND_STATUS=!SVC_STATUS!"

echo.
echo ============================================================================
echo   Service Summary:
echo     - Trends Service (8001): !TRENDS_STATUS!  ^| http://127.0.0.1:8001/health
echo     - Backend API    (4000): !BACKEND_STATUS!  ^| http://localhost:4000/api/health
echo     - Frontend       (5173): !FRONTEND_STATUS!  ^| http://localhost:5173
echo ============================================================================
echo.

if "!FRONTEND_STATUS!"=="READY" goto :open_browser
if "!FRONTEND_STATUS!"=="ALREADY RUNNING" goto :open_browser
echo [WARN] Frontend is not ready; browser was not opened. See %LOG_DIR%\frontend.log
exit /b 1

:open_browser
if not "%TRENX_NO_BROWSER%"=="1" (
    echo [INFO] Opening http://localhost:5173 in your default browser...
    start "" "http://localhost:5173"
)
exit /b 0

REM ============================================================================
REM :handle_service <port> <name> <healthUrl> <idHint> <logFile> <pidFile> <winTitle> <cmd> <timeoutSec>
REM ============================================================================
:handle_service
set "S_PORT=%~1"
set "S_NAME=%~2"
set "S_URL=%~3"
set "S_HINT=%~4"
set "S_LOG=%~5"
set "S_PIDFILE=%~6"
set "S_TITLE=%~7"
set "S_CMD=%~8"
set "S_TIMEOUT=%~9"
set "SVC_STATUS=FAILED"

call :check_port_and_identity %S_PORT% "%S_HINT%" "%S_URL%"
if "!PORT_STATE!"=="TRENX_RUNNING" (
    echo [ALREADY RUNNING] %S_NAME% on port %S_PORT% ^(PID !FOUND_PID!^). Skipping duplicate start.
    >"%S_PIDFILE%" echo !FOUND_PID!
    set "SVC_STATUS=ALREADY RUNNING"
    exit /b 0
)
if "!PORT_STATE!"=="UNRELATED" (
    echo [FAILED] %S_NAME%: port %S_PORT% is occupied by an unrelated process ^(PID !FOUND_PID!^).
    echo          Log: %S_LOG%
    set "SVC_STATUS=FAILED"
    exit /b 1
)

echo [STARTING] %S_NAME% on port %S_PORT% ^(timeout %S_TIMEOUT%s^)...
start "%S_TITLE%" /min cmd /c "%S_CMD%"

call :wait_for_health "%S_URL%" %S_PORT% %S_TIMEOUT%
if "!HEALTH_OK!"=="1" (
    call :find_listening_pid %S_PORT%
    if defined FOUND_PID >"%S_PIDFILE%" echo !FOUND_PID!
    echo [READY] %S_NAME% passed health check ^(%S_URL%^).
    set "SVC_STATUS=READY"
) else (
    echo [FAILED] %S_NAME% did not pass health check within %S_TIMEOUT%s.
    echo          Check log file: %S_LOG%
    set "SVC_STATUS=FAILED"
)
exit /b 0

:find_listening_pid
set "FOUND_PID="
for /f "tokens=5" %%P in ('netstat -ano 2^>nul ^| findstr /R /C:":%~1 .*LISTENING"') do (
    if not "%%P"=="0" (
        if not defined FOUND_PID set "FOUND_PID=%%P"
    )
)
exit /b 0

:check_port_and_identity
set "PORT_STATE=FREE"
call :find_listening_pid %~1
if not defined FOUND_PID exit /b 0

powershell -NoProfile -Command "$p = Get-CimInstance Win32_Process -Filter ('ProcessId=' + %FOUND_PID%) -ErrorAction SilentlyContinue; $cmd = if ($p) { $p.CommandLine } else { '' }; $isTrenx = ($cmd -like '*%~2*') -or ($cmd -like '*TRENX*'); if (-not $isTrenx) { try { $r = Invoke-WebRequest -Uri '%~3' -TimeoutSec 2 -UseBasicParsing; if ($r.StatusCode -eq 200 -and ($r.Content -match 'trenx|pytrends_next|TRENX')) { $isTrenx = $true } } catch {} }; if ($isTrenx) { exit 0 } else { exit 2 }" >nul 2>&1
if errorlevel 2 (
    set "PORT_STATE=UNRELATED"
) else (
    set "PORT_STATE=TRENX_RUNNING"
)
exit /b 0

:wait_for_health
set "HEALTH_OK=0"
powershell -NoProfile -Command "$url = '%~1'; $deadline = (Get-Date).AddSeconds(%~3); while ((Get-Date) -lt $deadline) { try { $r = Invoke-WebRequest -Uri $url -TimeoutSec 2 -UseBasicParsing; if ($r.StatusCode -ge 200 -and $r.StatusCode -lt 300) { exit 0 } } catch {}; Start-Sleep -Seconds 1 }; exit 1" >nul 2>&1
if not errorlevel 1 set "HEALTH_OK=1"
exit /b 0
