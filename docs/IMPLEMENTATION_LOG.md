# 구현 기록 (IMPLEMENTATION_LOG)

## ▶ 재개 지점 (항상 최신으로 유지)
- 현재 단계: **Phase 1 완료** (핵심 흐름 등록 → 저장 → 대시보드 → 상세 → 수정 → 브라우저 재실행 유지 검증)
- 다음 작업: **Phase 2 일정 관리** (반품 마감·보증·할 일 Deadline, 긴급도·보증 상태, 대시보드 "지금 처리할 일", 관리 센터 1차, TC-05·TC-06)
- 브랜치: `claude/practical-pasteur-i4g5th`
- 재개 방법:
  1. `npm install`
  2. `npm run check` (타입 검사 + 단위 + E2E)로 현재 상태가 모두 통과하는지 확인한다.
  3. 이 문서의 마지막 Phase 기록과 "다음 Phase 주의 사항"부터 이어 간다.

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

---

## Phase 1 — 핵심 수직 기능 (2026-12-16)

### 구현 범위
| 영역 | 파일 | 내용 |
|---|---|---|
| 도메인 | `src/domain/types.ts`, `labels.ts`, `dates.ts`, `ids.ts`, `validation.ts`, `errors.ts`, `timeline.ts`, `search.ts`(기초), `dashboard.ts`(기초) | 전체 엔티티 타입, 한글 라벨, 날짜 계산(epoch day), 입력 검증, 타임라인 병합·정렬, 제품 검색·정렬 |
| 저장소 | `src/data/repository.ts`, `idbRepository.ts`, `workspaces.ts` | Repository 인터페이스, IndexedDB 7개 저장소, ChangeSet 단일 트랜잭션 commit, replaceAll, 실제/체험 DB 이름 분리 |
| 서비스 | `src/services/context.ts`, `productService.ts`, `workspaceService.ts` | 등록(+등록 기록), 수정(변경 항목 diff → "정보 수정" 기록, 변경 없으면 저장 안 함), 연쇄 삭제, 삭제 요약, 상세 조회 |
| 앱 | `src/app/router.ts`, `WorkspaceContext.tsx`, `features.ts`, `src/App.tsx`, `src/main.tsx` | 해시 라우터, 저장소 열기·스냅샷·오늘 날짜 갱신·`run()` 래퍼, 단계별 메뉴 공개 |
| 화면 | `src/ui/pages/WelcomePage`, `DashboardPage`, `ProductsPage`, `ProductFormPage`, `ProductDetailPage`, `SettingsPage`, `NotFoundPage` | 시작 화면(관리 공간 만들기), 첫 사용 안내, 목록(검색·정렬·카드/목록 보기 기억), 등록·수정 폼, 상세(구매·기본 정보, 전체 타임라인, 정렬 전환), 설정(관리 공간 이름 바꾸기, 저장 위치·용량·자동 삭제 방지 상태) |
| 공통 UI | `src/ui/components/*`, `src/ui/layout/Shell.tsx` | 버튼, 입력 필드(오류·도움말·aria 연결), 모달·확인 대화상자, 알림, 카드·배지, PC 사이드바 / 모바일 하단 메뉴 |

요구사항 대응: R-01(체험 저장소 분리는 구조만, 화면은 Phase 6), R-02, R-03, R-07(구매·등록·수정까지), R-10(최근 등록·최근 활동까지), R-11(제품 텍스트 검색·정렬까지), NFR-01, NFR-02, NFR-09(일부).

### 테스트 결과

**ENV-CLOUD-UNIT** (Linux 컨테이너, Node 22.23.5, Vitest 5.1.2 + fake-indexeddb 6.2.9) — 5개 파일, 76개 테스트 모두 통과. 8회 반복 실행에서도 모두 통과(이름 바꾸기 테스트 추가 전 75개 기준, 추가 후 1회 재확인).

| 테스트 ID | 파일 | 결과 |
|---|---|---|
| UT-DATE-01~04 | `tests/unit/dates.test.ts` | 통과. 시간대 5종(서울, LA, 키리티마티 +14, 파고파고 -11, UTC)에서 같은 순간의 "오늘", 서울 자정 직전/직후, LA 서머타임 전환일 계산 |
| UT-VAL-01~03 | `tests/unit/validation.test.ts` | 통과. 금액(콤마·원·음수·소수·문자·한도), 날짜(존재하지 않는 날짜), 제품명 공백, 글자 수, 미래 구매일, 잘못된 카테고리·상태 |
| UT-REPO-01~04 | `tests/unit/repository.test.ts` | 통과. 워크스페이스 1회 생성, Blob 저장·조회, **중간 실패 시 전체 롤백**(잘못된 레코드, 저장 불가 값), replaceAll 실패 시 기존 데이터 유지, 연결 닫고 다시 열어도 유지 |
| UT-SVC-P-01~04, UT-SVC-W-01 | `tests/unit/productService.test.ts` | 통과. 등록+등록 기록, 검증 오류 시 저장 안 함, 수정 diff 기록, 변경 없음 무저장, 없는 제품, **연쇄 삭제(다른 제품 데이터 보존)**, 상세 타임라인 순서, 관리 공간 이름 바꾸기(빈 이름·40자 초과 거부) |
| UT-TL-01, UT-SRCH-01, UT-DASH-01 | `tests/unit/timeline-search.test.ts` | 통과. 날짜→구매 우선→기록 시각 정렬, 관리 건 필터, 다중 단어 검색, 정렬 3종, 최근 등록·활동 |

**ENV-CLOUD-E2E** (같은 컨테이너, Playwright 1.63.0 + Chromium build 1243 **헤드리스**, 빌드본 `vite preview` :5180, ko-KR, Asia/Seoul, 기준 시각 2026-12-16 10:00 KST에서 흐르는 시계) — 8개 테스트 모두 통과. 3회 반복 실행(24회)에서도 모두 통과.

| 테스트 ID | 파일 | 결과 |
|---|---|---|
| E2E-W01 | `tests/e2e/tc-core.spec.ts` | 통과. 첫 방문 → 관리 공간 만들기 → 첫 등록 안내, 빈 목록 안내 |
| TC-01 | 〃 | 통과. 등록 → 상세(구매일·가격·구매처) → 타임라인(구매→등록) → 대시보드 최근 등록·활동 → 목록 |
| TC-02 | 〃 | 통과. 가격·상태 수정 → 상세 반영, 타임라인 순서(구매→등록→수정)와 변경 문장, 무변경 저장 시 기록 없음 |
| E2E-V01 | 〃 | 통과. 빈 제품명(오류·포커스·aria-invalid), 미래 구매일, 문자 가격, 음수 가격 → 저장되지 않음 |
| TC-03(제품 부분) | 〃 + UT-SVC-P-03 | 통과. 삭제 안내에 연결 기록 개수 표시, 취소 시 유지, 확인 시 삭제, 삭제된 주소는 안내 화면. 일정·관리 건·첨부가 있는 제품의 화면 삭제는 Phase 3~4에서 E2E 보강 |
| (검색·보기) | 〃 | 통과. 제조사 검색, 결과 없음 안내·초기화, 목록 보기 선택 유지(새로고침 후) |
| **TC-04 / 시나리오 E** | `tests/e2e/tc-restart.spec.ts` | 통과. 영구 프로필로 Chromium 실행 → 등록·수정·공간 이름 바꾸기 → **브라우저 종료** → 같은 프로필로 재실행 → 제품·수정값·시리얼·메모·타임라인 3건(순서 포함)·바꾼 공간 이름 유지 |
| (모바일 핵심 흐름) | `tests/e2e/core.mobile.spec.ts` | 통과(Pixel 7 에뮬레이션). 하단 + 로 등록, 저장 버튼이 하단 메뉴와 겹치지 않음, 수정, 대시보드·목록에서 가로 넘침 없음 |

**ENV-WIN**: 미실시. 이 세션에는 Windows PC가 연결되어 있지 않다. TC-04는 클라우드 헤드리스 Chromium 결과이며 실제 Windows Chrome·Edge 결과가 아니다.

### 발견해서 고친 문제
| ID | 내용 | 발견 | 조치 |
|---|---|---|---|
| BUG-P1-01 | 묶음 저장 중 동기 오류로 트랜잭션을 취소할 때, 이미 보낸 요청들의 AbortError가 처리되지 않은 Promise 거부로 남음(데이터 손상은 없음) | UT-REPO-03 | `abortQuietly()`가 취소 후 모든 요청을 `Promise.allSettled`로 정리 |
| BUG-P1-02 | 모바일 대시보드에서 긴 변경 요약이 있으면 화면이 옆으로 넘침(그리드 auto 트랙이 한 줄 텍스트 폭만큼 늘어남) | 화면 캡처 검토 | 그리드에 `grid-cols-1`(minmax(0,1fr)) 명시, 카드에 `min-w-0`. 회귀 테스트는 두 수정을 모두 되돌리면 실패하는 것을 확인함 |
| UX-P1-03 | 알림이 최대 4개까지 쌓이고, 모바일에서 저장 버튼 바를 가림 | 화면 캡처 검토 | 최대 3개·같은 알림 합치기, 모바일은 머리글 아래(위쪽)에 표시 |
| UX-P1-04 | 최근 활동에 "정보 수정 · 정보 수정"처럼 같은 말이 반복 | 화면 캡처 검토 | 유형 라벨 대신 변경 요약을 한 줄로 표시 |
| TEST-P1-05 | 같은 날·같은 기록 시각의 사건 순서가 무작위 id로 정해져 단위 테스트가 가끔 실패 | 반복 실행 | 테스트 데이터의 기록 시각을 분리. E2E는 고정 시계 대신 흐르는 시계 사용(DEC-24) |

### 설계 대비 차이 / 남은 일
- 대시보드는 Phase 1 범위(최근 등록·최근 활동)만 있다. "지금 처리할 일" 우선순위 영역은 Phase 2에서 만든다.
- 관리 센터·보관함·백업·체험 모드 메뉴는 기능 플래그로 숨겨 두었다(`src/app/features.ts`). 해당 Phase에서 공개한다.
- 시작 화면 안내("나중에 설정에서 바꿀 수 있어요")에 맞춰 설정에 관리 공간 이름 바꾸기를 넣었다(설계서에 명시되지 않은 작은 보조 기능).

### 다음 Phase 주의 사항
- 한 번의 저장(commit)에서 사건을 여러 개 만들면 기록 시각이 같아져 같은 날 순서가 id로 정해진다. Phase 3(관리 건 생성 + 첫 기록 등)에서는 같은 묶음 안의 사건에 1ms씩 차이를 두어 입력 순서를 보존한다.
- Vite 8은 같은 프로젝트에서 preview 서버를 하나만 허용한다. E2E 실행 전 수동으로 띄운 preview가 있으면 종료한다(Playwright는 :5180 서버를 재사용하므로 오래된 빌드를 검사할 수 있음).

