# 테스트 계획 (TEST_PLAN)

## 1. 테스트 수준과 환경

| 수준 | 도구 | 대상 | 환경 ID |
|---|---|---|---|
| 단위 | Vitest | `src/domain/*` 순수 로직, 서비스 계획 함수 | ENV-CLOUD-UNIT |
| 통합 | Vitest + fake-indexeddb | `IdbRepository`, 서비스 + 저장소(트랜잭션·연쇄 삭제·롤백·재오픈) | ENV-CLOUD-UNIT |
| E2E | Playwright(@playwright/test) | 빌드본(`vite preview`, 포트 5180)을 실제 Chromium으로 조작 | ENV-CLOUD-E2E |
| 수동(실환경) | 사람 | Windows PC의 Chrome·Edge에서 체크리스트 수행 | ENV-WIN |

| 환경 ID | 내용 |
|---|---|
| ENV-CLOUD-UNIT | 클라우드 Linux 컨테이너, Node 22, Vitest(node 환경), fake-indexeddb |
| ENV-CLOUD-E2E | 같은 컨테이너, Playwright 1.63 + Chromium(build 1243) **헤드리스**. Firefox·WebKit 없음 |
| ENV-WIN | 사용자의 실제 Windows PC(Chrome/Edge). **자동 테스트 결과로 대체하지 않는다** |

보고 규칙:
- 결과는 Phase마다 `IMPLEMENTATION_LOG.md`에 "환경 ID · 테스트 ID · 결과"로 남긴다.
- 클라우드 헤드리스 결과와 실제 Windows 결과는 항상 구분해서 적는다.
- 실행하지 않은 테스트는 "미실시"로 쓴다.

## 2. 설계서 핵심 테스트 (TC)

| ID | 질문 | 자동화 | 절차 요약 | 기대 결과 |
|---|---|---|---|---|
| TC-01 | 제품 등록 | E2E `tc-core.spec.ts` | 폼 입력 → 저장 | 상세 이동, 목록·대시보드 반영, 필수값 없으면 오류 |
| TC-02 | 제품 수정 | E2E `tc-core.spec.ts` | 수정 → 저장 | 값 변경, 타임라인 "정보 수정(변경 항목)" |
| TC-03 | 삭제 시 연결 데이터 처리 | UT-SVC + E2E | 일정·건·기록·첨부 있는 제품 삭제 | 안내에 개수 표시, 모든 연결 데이터 삭제, 다른 제품 영향 없음 |
| TC-04 | 재실행 후 유지 | E2E `tc-restart.spec.ts` | 영구 프로필로 브라우저 실행 → 등록 → **브라우저 종료** → 같은 프로필로 재실행 | 제품·일정·첨부 그대로 |
| TC-05 | 반품·보증 일정 등록 | E2E `tc-deadlines.spec.ts` + UT-SVC-D | 등록 폼/상세에서 반품 마감·보증 입력, 수정·삭제, 잘못된 날짜 | 상세에 D-day·출처·보증 상태 표시, 기록 남음, 잘못된 날짜는 저장 안 함 |
| TC-06 | 임박 작업이 대시보드에 | E2E `tc-deadlines.spec.ts` + UT-DASH | 지난 반품, 2일 남은 반품, 25일 남은 보증, 12일 뒤 할 일 / 처리·되돌리기 / 반품 완료 제품 | "지금 처리할 일"에 기한 지남 → 임박 순, 처리하면 완료된 작업·타임라인으로, 비활성 제품은 제외하고 개수만 안내 |
| TC-07 | 관리 건 생성 | E2E | 상세 → 수리 접수 | 건 생성, 타임라인 CASE_OPENED |
| TC-08 | 상태 변경·기록 | E2E | 상태 변경(날짜·메모), 상담 기록 | 상태 배지·기록 목록·타임라인 반영 |
| TC-09 | 증빙 등록·다시 열기 | E2E | PNG·PDF 업로드, 잘못된 형식·초과 크기 | 열기 시 같은 내용, 거부 사유 표시 |
| TC-10 | 타임라인 정확성 | UT-TL + E2E | 날짜 섞어 사건 추가 | 날짜순 정렬, 구매 사건 파생, 유형 구분 |
| TC-11 | 유지보수 등록·완료 | E2E | 반복 6개월 일정 → 완료 | 이력 추가, 다음 예정일 제안 반영 |
| TC-12 | 제품·이력 검색 | E2E + UT-SRCH | 제품명·구매처·상담 내용으로 검색, 필터 | 일치 제품 표시, 이력 일치 표시 |
| TC-13 | 백업 | E2E | 백업 파일 만들기 | JSON 다운로드, 개수·체크섬 포함 |
| TC-14 | 복구 | E2E | 새 프로필에서 복구, 손상 파일 복구 시도 | 데이터·파일 해시 일치. 손상 파일은 거부되고 기존 데이터 유지 |

## 3. 사용성 시나리오 (SC-A~F)
절차는 USER_JOURNEY §2를 따른다.
- 자동화 재현(`scenarios.spec.ts`): 각 시나리오를 스크립트로 끝까지 수행한다. 단계 수와 소요 시간을 기록하되 **참고 자료**로만 쓴다.
- 사용자 직접 수행: 설계서의 1분/10초/1분 기준은 실제 사용자 테스트로 확인한다(미실시 시 보고서에 명시).

## 4. 단위·통합 테스트 목록

| ID 묶음 | 파일 | 확인 내용(정상·잘못된 입력 포함) |
|---|---|---|
| UT-DATE | `dates.test.ts` | 날짜 유효성(윤년·월말·형식), 일수 차, 월 더하기(말일 보정), D-day 문구, **시간대 4종(서울·LA·키리티마티 +14·파고파고 -11)에서 자정 직전/직후의 오늘** |
| UT-VAL | `validation.test.ts` | 제품·일정·관리 건·사건 입력: 필수값, 길이, 금액(음수·소수·문자·콤마), 미래 구매일, 시작>종료, 구매일보다 이른 반품·보증 날짜, 등록 폼 전체 오류 한 번에 |
| UT-DL | `deadlines.test.ts` | 긴급도(유형별 임박 기준 경계), 보증 상태 5종·연장 보증 잇기·처리 상태 무관, 할 일 정렬·비활성 제외, 관리 센터 묶음, 제품별 요약, 시간대별 오늘 기준 긴급도 |
| UT-KO | `korean.test.ts` | 조사 고르기(받침, ㄹ+으로, 숫자, 영문은 둘 다 표기) |
| UT-CASE | `cases.test.ts` | 상태 전이, 종료·재개 시 closedDate |
| UT-TL | `timeline-search.test.ts` | 정렬(날짜→생성시각), 구매 파생, 필터 |
| UT-DASH | `dashboard.test.ts` | 우선순위, 중복 없음, 다음 일정, 비활성 제품 제외, 완료 영역(14일), 최근 등록·활동 5개, 백업 권장(P5) |
| UT-SRCH | `timeline-search.test.ts`(P1 기초), `search.test.ts`(P6) | 이름·구매처·이력 검색, 한글·대소문자, 필터 조합, 정렬 |
| UT-FILE | `files.test.ts` | 시그니처 감지(JPEG/PNG/GIF/WebP/PDF/ZIP계열/OLE/TXT), 확장자 불일치, 0바이트, 20MB 초과, HEIC 거부 |
| UT-HASH | `sha256.test.ts` | 표준 벡터, 자체 구현=WebCrypto |
| UT-BK | `backup.test.ts` | 생성·검사, 체크섬 변조, 잘린 JSON, 다른 형식, 중복 ID, 누락 참조, 파일 해시 불일치, 교체/합치기 결과 |
| UT-REPO | `repository.test.ts` | commit 원자성(중간 실패 시 롤백), 연쇄 삭제, DB 닫고 다시 열어도 유지, replaceAll 실패 롤백 |
| UT-SVC | `productService.test.ts`(UT-SVC-P), `deadlineService.test.ts`(UT-SVC-D), 이후 서비스별 파일 | 제품 등록·수정·삭제, 일정 등록·수정·처리·되돌리기·삭제와 기록, 등록 폼 한 번 저장(원자성·기록 순서), 건·첨부 서비스 |

## 5. 추가 E2E

| ID | 내용 |
|---|---|
| E2E-W01 | 첫 접속 → 워크스페이스 생성 → 빈 대시보드 안내 |
| E2E-V01 | 잘못된 입력(빈 제품명, 미래 구매일, 음수 가격) 오류 표시와 저장 차단 |
| E2E-T01 | 관리 센터(`tc-deadlines.spec.ts`): 할 일 추가(물건 선택 필수), 묶음, 종류 필터, 검색(메모·물건 이름), 결과 없음·초기화, 완료 탭·되돌리기 |
| E2E-DATE | 자정 경계(`tc-deadlines.spec.ts`): 23:58에 D-1인 반품 마감이 화면을 다시 열지 않아도 자정 뒤 "오늘 마감"으로 바뀐다 |
| E2E-M01 | 모바일(Pixel 7 에뮬레이션, `*.mobile.spec.ts`): 등록·상세·상태 변경·첨부, 가로 스크롤 없음(스크롤 폭을 기기 폭과 비교). P1 등록·수정, P2 반품 마감 처리 대화상자·관리 센터를 `core.mobile.spec.ts`에서 검증 |
| E2E-D01 | 체험 모드: 샘플 표시·배너, 종료 후 실제 데이터 무변경 |
| E2E-B02 | 손상·변조 백업 거부, 기존 데이터 유지 |

## 6. 회귀 정책
- 모든 Phase 종료 시 `npm run typecheck && npm test && npm run test:e2e`를 전부 실행한다.
- 실패가 있으면 커밋하지 않는다(알려진 문제로 남길 때는 LOG에 기록).

## 7. 실제 Windows PC 체크리스트 (ENV-WIN)
`docs/WINDOWS_TEST.md`(Phase 7 작성): 설치·실행(start-windows.cmd), 시나리오 A~F, 브라우저 재시작, Edge↔Chrome 백업 이동, 파일 열기, 한글 파일명, 화면 배율 125%/150%.
