@echo off
cd /d "%~dp0"
if exist "dist\v0.2.1\win-unpacked\Screen Recorder.exe" (
  start "" "dist\v0.2.1\win-unpacked\Screen Recorder.exe"
) else if exist "dist\v0.2.0\win-unpacked\Screen Recorder.exe" (
  start "" "dist\v0.2.0\win-unpacked\Screen Recorder.exe"
) else if exist "dist\a2-redesign\win-unpacked\Screen Recorder.exe" (
  start "" "dist\a2-redesign\win-unpacked\Screen Recorder.exe"
) else if exist "dist\realtime-mp4\win-unpacked\Screen Recorder.exe" (
  start "" "dist\realtime-mp4\win-unpacked\Screen Recorder.exe"
) else if exist "dist\preview-update\win-unpacked\Screen Recorder.exe" (
  start "" "dist\preview-update\win-unpacked\Screen Recorder.exe"
) else if exist "dist\win-unpacked\Screen Recorder.exe" (
  start "" "dist\win-unpacked\Screen Recorder.exe"
) else (
  call npm.cmd start
)
