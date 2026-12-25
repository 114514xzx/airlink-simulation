@echo off
cd /d "%~dp0"
node tools\tencent.cjs --open
if errorlevel 1 pause
