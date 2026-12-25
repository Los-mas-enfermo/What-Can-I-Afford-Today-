@echo off
title What can I Afford Today?
cd /d "%~dp0"
echo Keep this window open while using the app.
start "" http://127.0.0.1:8000/
python main.py
pause
