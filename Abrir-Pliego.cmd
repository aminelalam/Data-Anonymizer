@echo off
setlocal
cd /d "%~dp0"
if not exist "dist\index.html" (
  echo Falta la compilacion. Consulta README.md para generar dist.
  pause
  exit /b 1
)
set "PLIEGO_NODE=node.exe"
where node.exe >nul 2>nul
if errorlevel 1 (
  set "PLIEGO_NODE=%TEMP%\node-v24.22.3-win-x64\node.exe"
  if not exist "%TEMP%\node-v24.22.3-win-x64\node.exe" (
    echo Se necesita Node 24 para servir dist. Consulta README.md.
    pause
    exit /b 1
  )
)
set "PORT=4173"
echo Abre http://127.0.0.1:4173/ en tu navegador. Cierra esta ventana para terminar.
"%PLIEGO_NODE%" scripts\serve.mjs
if errorlevel 1 pause

