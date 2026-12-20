@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1" -Update
if errorlevel 1 echo Setup failed. Check the messages above.
pause
