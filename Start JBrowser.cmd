@echo off
rem Start JBrowser built from source, with its own profile (bookmarks, history, settings) in
rem C:\mozilla-source\profiles\dev. Starting it again while it runs opens a new window.
setlocal
set "EXE=C:\mozilla-source\firefox\obj-jbrowser\dist\bin\jbrowser.exe"
set "PROFILE=C:\mozilla-source\profiles\dev"
if not exist "%EXE%" (
  echo JBrowser hasn't been built yet: see https://jbrowser.app/docs/latest/build/setup.html
  pause
  exit /b 1
)
if not exist "%PROFILE%" mkdir "%PROFILE%"
start "" "%EXE%" -profile "%PROFILE%" %*
