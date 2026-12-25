@echo off
cd /d "%~dp0"
docker compose up --build --wait
if errorlevel 1 (
  echo Start Docker Desktop, check port 3003 and run docker compose logs
  pause
  exit /b 1
)
start "" "http://127.0.0.1:3003"
