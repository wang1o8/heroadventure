@echo off
setlocal
cd /d "%~dp0"
set "NODE=%ProgramFiles%\nodejs\node.exe"
if not exist "%NODE%" set "NODE=node.exe"
"%NODE%" node_modules\vite\bin\vite.js --host 127.0.0.1 --open
if errorlevel 1 pause
