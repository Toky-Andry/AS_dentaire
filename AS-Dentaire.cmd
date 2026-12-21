@echo off
cd /d "%~dp0"
if not exist dist\app.js node build.mjs
node server.mjs --desktop
if errorlevel 1 pause
