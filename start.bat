@echo off
rem 6.3: double-click to install, build and start Mudrik on Windows. Options: start.bat -Dev  /  start.bat -SkipInstall
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\run_local.ps1" %*
if errorlevel 1 pause