@echo off
cd /d "%~dp0"
if not exist dist\app.js node build.mjs
node demo.mjs --desktop
if errorlevel 1 pause
