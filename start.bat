@echo off
rem Starts backend (FastAPI on port 8000) and frontend (Vite on port 5173).
rem Close both opened windows to stop the servers.
setlocal
cd /d "%~dp0"

if not exist "backend\.venv\Scripts\python.exe" (
  echo [ERROR] backend\.venv not found. Run this once:
  echo   cd backend
  echo   python -m venv .venv
  echo   .venv\Scripts\python.exe -m pip install -r requirements.txt
  pause
  exit /b 1
)

if not exist "frontend\node_modules" (
  echo [ERROR] frontend\node_modules not found. Run this once:
  echo   cd frontend
  echo   npm install
  pause
  exit /b 1
)

start "Crime City Backend :8000" cmd /k "cd /d "%~dp0backend" && .venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000"
start "Crime City Frontend :5173" cmd /k "cd /d "%~dp0frontend" && npm run dev"

timeout /t 4 /nobreak >nul
start "" "http://localhost:5173"
endlocal
