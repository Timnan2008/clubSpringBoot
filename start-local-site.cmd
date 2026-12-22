@echo off
rem Local website launcher for Windows (Spring Boot on port 8088).
rem Usage: double-click this file, or run "start-local-site.cmd" in a terminal.
rem Stop the site with: start-local-site.cmd stop
rem No database (only pages that do not query MySQL, e.g. /download/desktop): start-local-site.cmd -NoDatabase

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-local-site.ps1" %*
set "CODE=%ERRORLEVEL%"
if not "%CODE%"=="0" pause
exit /b %CODE%
