# 구현 기록 (IMPLEMENTATION_LOG)

## ▶ 재개 지점 (항상 최신으로 유지)
- 현재 단계: **Phase 0 완료 직전** (문서 작성 완료, 프로젝트 골격 준비 중)
- 다음 작업: Phase 1 핵심 수직 기능(제품 등록 → 저장 → 대시보드 → 상세 → 수정 → 재실행 유지)
- 브랜치: `claude/practical-pasteur-i4g5th`
- 재개 방법:
  1. `npm install`
  2. `npm test`, `npm run test:e2e`로 현재 상태를 확인한다.
  3. 이 문서의 마지막 Phase 기록부터 이어 간다.

---

## Phase 0 — 설계 검토 (2026-12-16)

### 작업 디렉터리·기존 파일 점검
- 레포 `nyang`에는 이전 프로젝트인 CHEAT CAT 게임(React+Vite+three.js)이 있었다.
  - 사용자 지시("기존 파일 다 지워도 좋다")에 따라 전부 삭제했다.
  - 이전 코드는 git 기록(커밋 `1ceb03e`)에 남아 있다.
- 사용자가 보낸 설계서와 작업 원칙을 `docs/source/`에 원문으로 보존했다.

### 실행 환경 점검 (ENV-CLOUD)
| 항목 | 값 |
|---|---|
| OS | Linux 컨테이너(클라우드) |
| Node / npm | v22.23.5 / 10.9.9 |
| 브라우저 | Playwright 1.63.0 + Chromium build 1243(헤드리스), Firefox·WebKit 없음 |
| Windows PC | 연결되어 있지 않음 → 실제 Windows 검증은 Phase 7에서 연결 가능 여부를 다시 확인 |
| npm 레지스트리 | 접근 가능 |

### 패키지 호환성 확인
- vite 8.4 ↔ @vitejs/plugin-react 6.3(peer vite ^8) ↔ @tailwindcss/vite 4.3(peer vite ^5~^8) ↔ vitest 5.1(peer vite ^6~^8): 호환된다.
- Node의 structuredClone이 Blob을 지원해 fake-indexeddb로 Blob 저장 테스트가 가능하다.

### 산출 문서
PRODUCT_BRIEF, USER_JOURNEY, INFORMATION_ARCHITECTURE, REQUIREMENTS, ARCHITECTURE, DATA_MODEL, IMPLEMENTATION_PLAN, TEST_PLAN, DECISIONS, IMPLEMENTATION_LOG(이 문서).

### 설계 검토에서 확인한 쟁점
- 설계서 정책(DEC-03)에 따라 반품 마감일·보증 기간 자동 계산 도우미는 만들지 않는다(DEC-08).
- 설계서 5-1에 없는 모델명·시리얼을 선택 필드로 추가한다(DEC-12, 데이터 모델 확장이지만 신규 프로젝트라 영향 없음).
- 관리 건 이벤트와 타임라인 이벤트를 한 저장소로 통합한다(DEC-10).
