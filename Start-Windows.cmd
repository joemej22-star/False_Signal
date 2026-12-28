@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 22 or 24 with npm, then reopen this file.
  pause
  exit /b 1
)
if not exist "node_modules\three\package.json" (
  call npm run install
  if errorlevel 1 (
    echo npm run install did not finish. Read the error above.
    pause
    exit /b 1
  )
)
if not defined PORT set "PORT=3000"
echo Open http://localhost:%PORT% after the server starts. Press Ctrl+C to stop.
call npm run start
pause
