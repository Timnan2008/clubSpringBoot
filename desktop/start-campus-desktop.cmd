@echo off
setlocal
cd /d "%~dp0" || goto failed
where npm.cmd >nul 2>&1 || goto missing_node
if not exist "node_modules\.bin\electron.cmd" goto install
if not exist "node_modules\.bin\esbuild.cmd" goto install
goto launch

:install
call npm.cmd ci || goto failed

:launch
call npm.cmd start || goto failed
exit /b 0

:missing_node
echo Install Node.js 22, then double-click this file again.
pause
exit /b 1

:failed
echo The desktop app could not start. See the error above.
pause
exit /b 1
