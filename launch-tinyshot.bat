@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul || (
  echo Node.js not found. Install Node 22+ from https://nodejs.org
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo First run: installing dependencies (scripts off by default)...
  call npm.cmd ci --ignore-scripts --no-audit --no-fund
  if errorlevel 1 ( pause & exit /b 1 )
  call npm.cmd approve-scripts electron esbuild
  call npm.cmd deny-scripts electron-winstaller
  call npm.cmd rebuild electron esbuild
)

call npm.cmd start
if errorlevel 1 pause
