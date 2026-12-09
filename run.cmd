@echo off
rem Run Christmas Chess (Windows).
rem   run.cmd         build and serve the optimized game (default)
rem   run.cmd dev     dev server with hot reload
rem Optional: set PORT=8080 before running.
setlocal
cd /d "%~dp0"

set "MODE=%~1"
if "%MODE%"=="" set "MODE=play"
if "%PORT%"=="" set "PORT=5173"

if not exist node_modules (
  call "%~dp0install.cmd"
  if errorlevel 1 exit /b 1
)

if /i "%MODE%"=="dev" goto :dev
if /i "%MODE%"=="play" goto :play
echo Usage: run.cmd [play^|dev]
exit /b 2

:dev
call npm run dev -- --port %PORT% --open
exit /b %errorlevel%

:play
call npm run build
if errorlevel 1 exit /b 1
call npm run preview -- --port %PORT% --open
exit /b %errorlevel%
