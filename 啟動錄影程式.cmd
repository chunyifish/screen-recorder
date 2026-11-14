@echo off
cd /d "%~dp0"
if exist "dist\realtime-mp4\win-unpacked\Screen Recorder.exe" (
  start "" "dist\realtime-mp4\win-unpacked\Screen Recorder.exe"
) else if exist "dist\preview-update\win-unpacked\Screen Recorder.exe" (
  start "" "dist\preview-update\win-unpacked\Screen Recorder.exe"
) else if exist "dist\win-unpacked\Screen Recorder.exe" (
  start "" "dist\win-unpacked\Screen Recorder.exe"
) else (
  call npm.cmd start
)
