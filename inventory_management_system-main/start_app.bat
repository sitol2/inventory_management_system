@echo off
echo Starting Inventory System...

REM Check if node_modules exists, install if not
if not exist "node_modules" (
    echo Installing dependencies...
    call npm install
)

REM Check if dist exists, build if not
if not exist "dist" (
    echo Building frontend...
    call npm run build
) else (
    echo Frontend already built. Skipping build step...
)

REM Start the server and open browser
echo Starting server...
timeout /t 5
start "" "http://localhost:3001"
node server/server.js
pause
