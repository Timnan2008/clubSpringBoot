@echo off
rem Local check for the desktop client download fix (/download/desktop).
rem Usage:
rem   test-desktop-download.cmd          run the controller unit tests only
rem   test-desktop-download.cmd -Live    also start the local site and fetch /download/desktop over HTTP
rem The -Live part needs a reachable MySQL database, same as start-local-site.cmd.
rem Stop the site this script starts with: start-local-site.cmd stop (only if -KeepRunning was used).

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0test-desktop-download.ps1" %*
set "CODE=%ERRORLEVEL%"
if not "%CODE%"=="0" pause
exit /b %CODE%
