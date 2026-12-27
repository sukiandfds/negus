@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-windows.ps1" %*
set "negus_result=%errorlevel%"
if "%~1"=="" pause
exit /b %negus_result%
