@echo off
cd /d "%~dp0"
if not exist "maps\*.webp" (
  echo First start: drawing the maps from your game files. This only happens once.
  call "Make Maps.bat" auto
)
title Silksong Fish Tracker
where py >nul 2>nul
if errorlevel 1 (python server.py) else (py -3 server.py)
if errorlevel 1 pause
