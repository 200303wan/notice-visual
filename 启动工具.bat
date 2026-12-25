@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ===================================================
echo   通知秒懂工坊 (NoticeVisual) 正在启动...
echo   首次打开请稍等 3 秒，将自动打开浏览器
echo   关闭本黑框即可停止服务
echo ===================================================
start "" cmd /c "timeout /t 3 >nul && start http://localhost:5173"
npm.cmd run dev
pause
