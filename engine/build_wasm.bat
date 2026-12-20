@echo off
setlocal

echo ==================================================
echo  OptiHora - Compilacion del Motor C++17 a WASM
echo ==================================================

where em++ >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] No se encontro 'em++' en el PATH.
    echo Activa Emscripten SDK primero, por ejemplo:
    echo     C:\emsdk\emsdk_env.bat
    exit /b 1
)

set OUT_DIR=..\frontend\public\wasm
if not exist "%OUT_DIR%" mkdir "%OUT_DIR%"

echo Compilando solver.cpp + bindings.cpp con -O3 y embind...
em++ -std=c++17 -O3 ^
    solver.cpp bindings.cpp ^
    --bind ^
    -s MODULARIZE=1 ^
    -s EXPORT_ES6=1 ^
    -s EXPORT_NAME="createOptiHoraModule" ^
    -s ENVIRONMENT="web,worker" ^
    -s ALLOW_MEMORY_GROWTH=1 ^
    -s SINGLE_FILE=0 ^
    -o "%OUT_DIR%\optihora_engine.js"

if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Fallo la compilacion a WebAssembly.
    exit /b 1
)

echo.
echo [OK] Compilacion exitosa:
echo      %OUT_DIR%\optihora_engine.js
echo      %OUT_DIR%\optihora_engine.wasm
endlocal
