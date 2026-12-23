@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto nonode
if exist "node_modules" goto launch
echo First run: installing dependencies
call npm.cmd ci --ignore-scripts --no-audit --no-fund
if errorlevel 1 goto fail
call npm.cmd approve-scripts electron esbuild
call npm.cmd deny-scripts electron-winstaller
call npm.cmd rebuild electron esbuild
:launch
call npm.cmd start
if errorlevel 1 pause
exit /b 0
:nonode
echo Node.js not found. Install Node 22+ from https://nodejs.org
pause
exit /b 1
:fail
pause
exit /b 1
