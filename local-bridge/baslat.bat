@echo off
chcp 65001 >nul
title Şişe Takip - Yerel Ağ Köprüsü

where python >nul 2>nul
if %errorlevel%==0 (
  python "%~dp0bridge.py" %*
) else (
  where py >nul 2>nul
  if %errorlevel%==0 (
    py "%~dp0bridge.py" %*
  ) else (
    echo [HATA] Python 3 bulunamadı. Lütfen python.org üzerinden Python 3 kurun.
    pause
    exit /b 1
  )
)

if %errorlevel% neq 0 (
  echo.
  echo Köprü bir hata ile kapandı.
  pause
)
