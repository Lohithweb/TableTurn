@echo off
cd /d "%~dp0"
docker compose up --build --wait
if errorlevel 1 (
  echo Start Docker Desktop, check port 3010 and run docker compose logs
  pause
  exit /b 1
)
start "" "http://127.0.0.1:3010"
start "" "http://127.0.0.1:3010/?station=A"
start "" "http://127.0.0.1:3010/?station=B"
