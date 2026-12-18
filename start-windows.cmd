@echo off
rem AFTERBUY (san-daeum) Windows launcher. Double-click this file. Saved as UTF-8 without BOM, CRLF.
chcp 65001 >nul
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0"
title 산 다음 (AFTERBUY)

echo.
echo   산 다음 (AFTERBUY)을 준비합니다.
echo   데이터는 이 PC의 브라우저에만 저장됩니다. 항상 http://localhost:5180 으로 여세요.
echo.

rem 1. Node.js check: Vite 8 needs 20.19+ or 22.12+
where node >nul 2>nul
if errorlevel 1 goto :no_node
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit((a===20&&b>=19)||(a===22&&b>=12)||a>=23?0:1)"
if errorlevel 1 goto :old_node

rem 2. Already serving on 5180? (0 = this app, 2 = another program, 1 = nothing)
node -e "require('http').get('http://localhost:5180/',r=>{let s='';r.setEncoding('utf8');r.on('data',c=>s+=c);r.on('end',()=>process.exit(s.includes('AFTERBUY')?0:2))}).on('error',()=>process.exit(1)).setTimeout(2000,function(){this.destroy();process.exit(1)})"
if %errorlevel%==0 goto :already
if %errorlevel%==2 goto :port_busy

rem 3. Install packages on first run, or when package-lock.json is newer than the last install
node -e "const fs=require('fs');try{process.exit(fs.statSync('package-lock.json').mtimeMs>fs.statSync('node_modules/.package-lock.json').mtimeMs?1:0)}catch(e){process.exit(1)}"
if not errorlevel 1 goto :build
echo   필요한 구성 요소를 설치합니다. 처음 한 번은 몇 분 걸릴 수 있습니다...
call npm ci --no-audit --no-fund
if errorlevel 1 goto :install_failed

:build
echo   앱을 빌드합니다...
call npm run build --silent
if errorlevel 1 goto :build_failed

echo.
echo   http://localhost:5180 을 엽니다. 브라우저가 자동으로 열립니다.
echo   이 창을 닫으면 앱 서버가 멈춥니다. 다음에도 이 파일을 실행하세요.
echo.
call npm run preview --silent -- --open
if errorlevel 1 goto :preview_failed
goto :eof

:already
echo   이미 실행 중입니다. 브라우저에서 엽니다.
start "" "http://localhost:5180/"
goto :eof

:no_node
echo   [필요] Node.js가 설치되어 있지 않습니다.
echo   https://nodejs.org/ko/download 에서 LTS 버전을 설치한 뒤 이 파일을 다시 실행하세요.
echo   필요한 버전: 20.19 이상(20.x) 또는 22.12 이상
goto :fail

:old_node
for /f "delims=" %%v in ('node -v') do set "NODE_VER=%%v"
echo   [필요] 지금 Node.js 버전은 %NODE_VER% 입니다. 20.19 이상(20.x) 또는 22.12 이상이 필요합니다.
echo   https://nodejs.org/ko/download 에서 LTS 버전을 설치한 뒤 다시 실행하세요.
goto :fail

:port_busy
echo   [확인] 5180 포트를 다른 프로그램이 쓰고 있습니다. 그 프로그램을 끈 뒤 다시 실행하세요.
echo   데이터가 주소(포트 포함)별로 저장되므로 다른 포트로 바꾸지 않습니다.
goto :fail

:install_failed
echo   [오류] 구성 요소 설치에 실패했습니다. 인터넷 연결을 확인하고 다시 실행하세요.
goto :fail

:build_failed
echo   [오류] 빌드에 실패했습니다. 위의 메시지를 확인하세요.
goto :fail

:preview_failed
echo   [오류] 앱 서버를 시작하지 못했습니다. 5180 포트를 다른 프로그램이 쓰고 있지 않은지 확인하세요.
goto :fail

:fail
echo.
pause
exit /b 1
