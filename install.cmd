@echo off
rem Install dependencies for Christmas Chess (Windows).
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto :nonode
where npm >nul 2>nul
if errorlevel 1 goto :nonode

rem Vite requires Node ^20.19.0 || >=22.12.0
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit((a===20&&b>=19)||(a===22&&b>=12)||a>22?0:1)"
if errorlevel 1 (
  for /f "delims=" %%v in ('node -v') do echo Node.js %%v is too old. Need 20.19+ or 22.12+.
  exit /b 1
)

echo Installing dependencies with npm...
if exist package-lock.json (
  call npm ci
) else (
  call npm install
)
if errorlevel 1 exit /b 1
echo Done. Start the game with run.cmd
exit /b 0

:nonode
echo Node.js is not installed. Install Node.js 20.19+ or 22.12+ from https://nodejs.org and re-run.
exit /b 1
