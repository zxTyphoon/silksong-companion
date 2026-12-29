@echo off
title Silksong Companion: drawing maps and icons
cd /d "%~dp0"
rem The libraries go into a .venv folder in here, so nothing else on this PC changes.
if exist ".venv\Scripts\pip.exe" goto install
where py >nul 2>nul
if errorlevel 1 (python -m venv .venv) else (py -3 -m venv .venv)
:install
".venv\Scripts\python.exe" -m pip install --quiet --disable-pip-version-check -r requirements.txt
if not errorlevel 1 ".venv\Scripts\python.exe" make_art.py
if "%~1"=="" pause
exit /b 0
