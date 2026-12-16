# 산 다음 (AFTERBUY)

> 사고 나서부터 진짜 관리가 시작된다.

구매한 물건의 반품, 교환, 보증기간, 수리, 유지보수를 한곳에서 관리하는 개인용 웹 앱입니다.
데이터는 이 브라우저(IndexedDB)에만 저장되며 서버로 전송되지 않습니다.

## 실행

```bash
npm install
npm run dev        # 개발 서버 http://localhost:5180
npm run build      # 정적 빌드 (dist/)
npm run preview    # 빌드본 실행 http://localhost:5180
```

> 데이터는 **주소(포트 포함)별로 따로 저장**됩니다. 항상 `http://localhost:5180`으로 접속하세요.

## 테스트

```bash
npm run typecheck
npm test           # 단위·통합 테스트 (Vitest)
npm run test:e2e   # 브라우저 E2E (Playwright, 처음 한 번: npx playwright install chromium)
```

## 문서
- 설계서 원문: `docs/source/DESIGN_DOCUMENT.md`
- 개발 문서: `docs/` (제품 브리프, 사용자 여정, 정보 구조, 요구사항, 아키텍처, 데이터 모델, 구현 계획, 테스트 계획, 결정 기록, 구현 기록)
