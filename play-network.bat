@echo off
rem Starts Full Count so other computers and phones on your network can join.
rem Needs Node.js. If Windows asks, allow access on private networks.
cd /d "%~dp0"
node server.mjs --lan
pause
