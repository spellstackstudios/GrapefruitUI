@echo off
setlocal
set "PATH=%PATH%;%APPDATA%\npm;%USERPROFILE%\.local\bin;%USERPROFILE%\.grok\bin;%LOCALAPPDATA%\agy\bin"
node.exe "%~dp0server.cjs" %*
