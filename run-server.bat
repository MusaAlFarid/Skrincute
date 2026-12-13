@echo off
cd /d "%~dp0server"
where node >nul 2>nul || (echo Node.js is not installed. Download it from https://nodejs.org & pause & exit /b 1)
if not exist node_modules call npm install --no-audit --no-fund
call npx playwright install chromium
node server.js
pause
