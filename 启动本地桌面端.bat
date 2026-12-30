@echo off
chcp 65001 >nul
title 2027方案A双证通关系统（本地桌面端服务）
echo ========================================================
echo   正在启动 2027方案A（高项 + CDGA）本地桌面端刷题系统...
echo   启动后浏览器将自动打开 http://localhost:8765
echo   可在 Edge/Chrome 地址栏右侧点击【安装应用】固定到任务栏！
echo ========================================================
cd /d "%~dp0web"
where python >nul 2>nul
if %errorlevel%==0 (
    start "" "http://localhost:8765"
    python -m http.server 8765
) else (
    start "" "%~dp0web\index.html"
)
