@echo off
setlocal
cd /d "%~dp0"
echo ==========================================
echo           AIRTECH GSE DASHBOARD
echo ==========================================
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found.
  echo Install the current Node.js LTS version, then reopen this folder.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing dashboard packages for the first time...
  call npm install
  if errorlevel 1 (
    echo Package installation failed. Check your internet connection and Node.js installation.
    pause
    exit /b 1
  )
)
echo Starting AIRTECH GSE...
echo Keep this window open while using the dashboard.
call npm run dev
pause
