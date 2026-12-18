# 산 다음 (AFTERBUY)

> 사고 나서부터 진짜 관리가 시작된다.

구매한 물건의 반품, 교환, 보증기간, 수리, 유지보수를 한곳에서 관리하는 개인용 웹 앱입니다.
데이터는 이 브라우저(IndexedDB)에만 저장되며 서버로 전송되지 않습니다.

## Windows에서 실행 (가장 쉬운 방법)

1. Node.js LTS를 설치합니다: https://nodejs.org/ko/download (20.19 이상의 20.x, 또는 22.12 이상)
2. 이 폴더의 **`start-windows.cmd`를 더블클릭**합니다. 처음에는 구성 요소를 설치하느라 몇 분 걸리고, 끝나면 브라우저에 `http://localhost:5180`이 열립니다.
3. 검은 창을 닫으면 앱 서버가 멈춥니다. 다음에도 같은 파일을 실행하세요. 이미 실행 중이면 브라우저만 엽니다.

> 실제 Windows PC에서 확인할 항목과 결과는 `docs/WINDOWS_TEST.md`에 적습니다. Phase 7 완료 시점에는 아직 실제 Windows에서 확인하지 않았습니다.

## 실행 (개발자)

```bash
npm install
npm run dev        # 개발 서버 http://localhost:5180
npm run build      # 정적 빌드 (dist/)
npm run preview    # 빌드본 실행 http://localhost:5180
```

> 데이터는 **주소(포트 포함)별로 따로 저장**됩니다. 항상 `http://localhost:5180`으로 접속하세요.

- **오프라인·앱 설치:** 빌드본(`npm run preview`)을 한 번 열면 그다음부터는 서버가 꺼지거나 인터넷이 끊겨도 같은 주소로 열립니다. 설정 › 앱·오프라인에서 상태를 보고 앱으로 설치할 수 있습니다. 새 버전은 화면 위 배너의 [지금 적용]을 눌러야 바뀝니다. 개발 서버(`npm run dev`)에서는 오프라인 기능을 쓰지 않습니다.
- **샘플 체험:** 시작 화면이나 물건이 없는 대시보드의 [샘플로 둘러보기]로 가상의 데이터를 둘러볼 수 있습니다. 체험 데이터는 따로 저장되고 [체험 끝내기]를 누르면 지워집니다.

## 테스트

```bash
npm run typecheck
npm test           # 단위·통합 테스트 (Vitest)
npm run test:e2e   # 브라우저 E2E (Playwright, 처음 한 번: npx playwright install chromium)
```

## 문서
- 설계서 원문: `docs/source/DESIGN_DOCUMENT.md`
- 개발 문서: `docs/` (제품 브리프, 사용자 여정, 정보 구조, 요구사항, 아키텍처, 데이터 모델, 구현 계획, 테스트 계획, 결정 기록, 구현 기록, 사용성 점검 기록)
- 최종 보고서: `docs/FINAL_REPORT.md` (요구사항 상태, 테스트 결과, 알려진 제한, 미확인 항목)
- 실제 Windows PC 확인표: `docs/WINDOWS_TEST.md`
