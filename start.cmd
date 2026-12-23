@echo off
rem Starts the Paris Metro simulator and opens it in your browser.
title Metro Paris
cd /d "%~dp0"
set "NODE=node"
where node >nul 2>nul
if errorlevel 1 (
  if exist "%ProgramFiles%\nodejs\node.exe" (set "NODE=%ProgramFiles%\nodejs\node.exe") else (
    echo Node.js is not installed. Get it from https://nodejs.org and start this file again.
    pause
    exit /b 1
  )
)
if not exist node_modules\three\build\three.module.js call npm install
"%NODE%" server\server.mjs --open
if errorlevel 1 pause
