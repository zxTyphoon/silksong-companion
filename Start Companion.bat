@echo off
cd /d "%~dp0"
if not exist "art\maps\main.webp" (
  echo First start: drawing the maps and icons from your game files. This only happens once.
  call ".\Draw Maps.bat" auto
)
title Silksong Companion
where py >nul 2>nul
if errorlevel 1 (python server.py %*) else (py -3 server.py %*)
if errorlevel 1 pause
