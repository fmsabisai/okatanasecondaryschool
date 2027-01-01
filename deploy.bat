@echo off
REM ==========================================================================
REM  Okatana Secondary School Portal - one-click Windows deployment
REM
REM  Usage (double-click, or from a Command Prompt in this folder):
REM     deploy.bat              Builds the site and deploys Hosting, Firestore
REM                             rules and indexes and Realtime Database rules.
REM                             Works on the free Spark plan (no Cloud Storage).
REM     deploy.bat all          Same as above, plus the Cloud Functions that
REM                             mirror roles into Auth custom claims.
REM                             (Cloud Functions need the Firebase Blaze plan.)
REM
REM  Requirements: Node.js 18.18 or newer from https://nodejs.org
REM  The Firebase CLI is installed automatically if it is missing.
REM ==========================================================================

setlocal EnableExtensions
cd /d "%~dp0"

set "DEPLOY_SCOPE=%~1"
set "FIREBASE_PROJECT=okatanasecondaryschool"

echo.
echo === Okatana Secondary School Portal deployment ===
echo Project: %FIREBASE_PROJECT%
echo.

REM ---- 1. Check Node.js and npm -------------------------------------------
where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js was not found. Install the LTS version from https://nodejs.org and run this script again.
  goto :fail
)
where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm was not found. Reinstall Node.js from https://nodejs.org and run this script again.
  goto :fail
)
for /f "delims=" %%v in ('node -v') do set "NODE_VERSION=%%v"
echo Node.js %NODE_VERSION% detected.

REM ---- 2. Check the Firebase CLI ------------------------------------------
where firebase >nul 2>nul
if errorlevel 1 (
  echo Firebase CLI not found. Installing firebase-tools globally...
  call npm install -g firebase-tools
  if errorlevel 1 (
    echo [ERROR] Could not install firebase-tools. Run "npm install -g firebase-tools" in an Administrator Command Prompt.
    goto :fail
  )
)

REM ---- 3. Make sure we are logged in to Firebase ---------------------------
call firebase projects:list >nul 2>nul
if errorlevel 1 (
  echo You are not logged in to Firebase. A browser window will open for sign-in.
  call firebase login
  if errorlevel 1 (
    echo [ERROR] Firebase login failed.
    goto :fail
  )
)

REM ---- 4. Install dependencies --------------------------------------------
echo.
echo Installing website dependencies...
call npm install
if errorlevel 1 (
  echo [ERROR] npm install failed.
  goto :fail
)

if /I "%DEPLOY_SCOPE%"=="all" (
  echo.
  echo Installing Cloud Functions dependencies...
  pushd functions
  call npm install
  if errorlevel 1 (
    popd
    echo [ERROR] npm install in the functions folder failed.
    goto :fail
  )
  popd
)

REM ---- 5. Build the production bundle -------------------------------------
echo.
echo Building the production site into the dist folder...
call npm run build
if errorlevel 1 (
  echo [ERROR] The build failed. Fix the errors shown above and run this script again.
  goto :fail
)

REM ---- 6. Deploy ------------------------------------------------------------
echo.
if /I "%DEPLOY_SCOPE%"=="all" (
  echo Deploying Hosting, Firestore, Realtime Database and Cloud Functions...
  call firebase deploy --project %FIREBASE_PROJECT% --only hosting,firestore,database,functions
) else (
  echo Deploying Hosting, Firestore and Realtime Database...
  call firebase deploy --project %FIREBASE_PROJECT% --only hosting,firestore,database
)
if errorlevel 1 (
  echo [ERROR] firebase deploy failed. Read the message above; the most common causes are
  echo         Firestore or Realtime Database not yet created in the Firebase console.
  goto :fail
)

echo.
echo === Deployment complete ===
echo Live site: https://%FIREBASE_PROJECT%.web.app
echo Custom domain (once connected in Firebase Hosting): https://www.okatanass.com
echo.
pause
endlocal
exit /b 0

:fail
echo.
echo Deployment stopped.
pause
endlocal
exit /b 1
