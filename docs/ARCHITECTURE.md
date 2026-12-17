# 아키텍처 (ARCHITECTURE)

기준: 설계서 §06(구성 8요소, 기술 스택, 아키텍처 원칙), §5-7(Local-First).

## 1. 기술 스택 (설계서 지정)

| 영역 | 선택 | 버전(착수 시점) |
|---|---|---|
| 언어/프레임워크 | TypeScript, React | TS 7.0, React 19.3 |
| 빌드 | Vite | 8.4 |
| UI | Tailwind CSS(v4, @tailwindcss/vite), Lucide Icons(lucide-react) | 4.3 / 1.93 |
| 저장 | IndexedDB(`idb` 래퍼) | idb 8.0 |
| PWA | Web App Manifest + Service Worker(빌드 시 생성) | — |
| 테스트 | Vitest(+fake-indexeddb), Playwright(@playwright/test) | 5.1 / 1.63 |
| 배포 | 정적 파일(`dist/`), 해시 라우팅이라 서버 설정 불필요 | — |

백엔드·외부 API 없음. 사용자 데이터는 어떤 서버로도 전송되지 않는다.

## 2. 계층 구조

```
┌──────────────────────────── Application UI (src/ui, src/app) ─────────────────────────────┐
│ pages: Dashboard · Products · ProductForm · ProductDetail · Case · Tasks · Archive · Settings│
│ app: 해시 라우터, WorkspaceContext(스냅샷·today·서비스 실행·오류 처리)                       │
└───────────────────────────────▲──────────────────────────────────────────────────────────┘
                                │ 호출(입력값) / 결과(스냅샷 갱신)
┌───────────────────────────── Application Services (src/services) ─────────────────────────┐
│ productService · deadlineService · caseService · attachmentService · eventService ·        │
│ backupService — 검증 → 변경 묶음(ChangeSet) 생성 → repository.commit() 한 번에 저장         │
└──────────────▲───────────────────────────────────────────────▲────────────────────────────┘
               │ 순수 함수                                       │ 인터페이스
┌──────────── Domain (src/domain, 순수 TS) ───────────┐  ┌──── Persistence (src/data) ───────┐
│ types · labels · dates · validation · deadlines ·   │  │ Repository 인터페이스               │
│ cases · attachments · timeline(Timeline Engine) ·   │  │ IdbRepository(IndexedDB 구현)       │
│ dashboard(Dashboard Aggregator) · search · files ·  │  │ workspaces(실제/체험 DB 선택)        │
│ sha256 · backup(형식·검증)                           │  │ sampleData(체험용)                  │
└─────────────────────────────────────────────────────┘  └─────────────────────────────────────┘
```

의존 방향은 `ui → app → services → (domain, data 인터페이스)`이다. `domain`은 React와 IndexedDB를 모른다.
그래서 날짜, 검증, 대시보드 같은 핵심 규칙을 Node에서 단위 테스트할 수 있다(원칙: 독립적으로 테스트 가능).

### 설계서 구성 요소 ↔ 모듈

| 설계서 §06 | 모듈 |
|---|---|
| 1 Application UI | `src/ui/**`, `src/app/**` |
| 2 Product Management | `services/productService.ts` (createProduct, updateProduct, deleteProduct, getProductDetail, searchProducts) + `domain/validation.ts` |
| 3 Deadline Management | `services/deadlineService.ts` + `domain/deadlines.ts`, `domain/dates.ts` |
| 4 Service Case Management | `services/caseService.ts` + `domain/cases.ts` |
| 5 Attachment Management | `services/attachmentService.ts` + `domain/files.ts`(형식 검사), `domain/sha256.ts`, `domain/attachments.ts`(보관함 목록·검색·중복) / 화면: `ui/components/FilePicker.tsx`·`attachments.tsx`·`fileActions.ts`, `ui/dialogs/attachmentDialogs.tsx`, `ui/pages/ArchivePage.tsx` |
| 6 Timeline Engine | `domain/timeline.ts` + `services/eventService.ts` |
| 7 Dashboard Aggregator | `domain/dashboard.ts` |
| 8 Local Persistence Layer | `data/repository.ts`, `data/idbRepository.ts`, `data/workspaces.ts` |

## 3. 저장소 인터페이스 (향후 동기화 대비)

```ts
interface Repository {
  getWorkspace(): Promise<Workspace | null>
  createWorkspace(input): Promise<Workspace>
  loadSnapshot(): Promise<Snapshot>            // 파일 내용을 제외한 전체 레코드
  commit(changes: ChangeSet): Promise<void>    // 여러 저장소 put/delete를 단일 트랜잭션으로
  getFile(fileRef): Promise<Blob | null>
  exportAll(): Promise<ExportBundle>           // 백업용: 레코드 + 파일
  replaceAll(bundle): Promise<void>            // 전체 교체(원자적)
  merge(bundle, plan): Promise<void>           // 병합(원자적)
  close(): void
}
```

- **ChangeSet** 형태는 `{ put: { products?, deadlines?, cases?, events?, attachments?, files? }, delete: { …: id[] }, meta? }`이다.
  - 서비스는 "무엇을 바꿀지"를 순수하게 계산하고, 저장은 commit 한 번으로 끝낸다.
  - 쓰기 도중 오류가 나면 트랜잭션 전체가 롤백되어 반쪽 저장이 생기지 않는다(원칙: 삭제·수정 일관성).
- 쓰기가 끝나면 UI는 `loadSnapshot()`으로 다시 읽는다. 화면은 항상 "실제로 저장된 상태"를 보여 준다.
- 개인 데이터는 수백~수천 건 규모라 전체 스냅샷 재조회 비용이 작다.
- 동기화 백엔드를 붙일 때는 같은 인터페이스의 원격/하이브리드 구현을 추가한다. UI와 서비스는 그대로 둔다.

## 4. 화면 구조와 라우팅

- 해시 라우팅을 쓴다(`#/`, `#/products`, `#/products/new`, `#/products/:id`, `#/products/:id/edit`, `#/cases/:id`, `#/tasks`, `#/archive`, `#/settings`).
  - 정적 호스팅에서 서버 리라이트 없이 새로고침과 딥링크가 동작한다.
  - 의존성 없는 소형 라우터(`app/router.ts`)를 쓴다.
- `WorkspaceContext`가 하는 일:
  - 앱 시작 시 워크스페이스 존재 여부를 확인하고, 없으면 시작 화면(워크스페이스 만들기 / 백업에서 복구 / 샘플 체험)을 띄운다.
  - 서비스 실행 래퍼 `run()`이 오류를 사용자 문구로 바꾸고 토스트로 알린다.
  - `today`(지역 날짜)를 1분마다, 그리고 탭 복귀 시 갱신한다. 자정을 넘기면 D-day가 바뀐다.

## 5. 저장·파일 처리

- IndexedDB `afterbuy` DB(체험 모드는 `afterbuy-demo`)를 쓴다. 스키마는 DATA_MODEL §5에 있다.
- 파일은 `files` 저장소에 Blob으로 저장한다. 첨부 메타데이터와 분리돼 있어 목록 조회가 가볍다.
- 업로드 검증 순서 (파일을 고르는 즉시 `prepareFile`, 결과는 목록에 파일마다 표시):
  1. 개수(한 번에 10개, 넘는 파일은 거부로 표시)
  2. 크기(1 byte ~ 20 MB, 파일을 읽기 전)
  3. 확장자 허용 목록(HEIC·HEIF는 이유를 붙여 거부)
  4. 앞부분 4 KB의 시그니처(magic bytes)와 확장자 일치(이름을 바꾼 HEIC·AVIF도 내용으로 거부)
  5. SHA-256 계산(WebCrypto, 쓸 수 없으면 자체 구현). 같은 제품에 같은 내용이 있거나 함께 고른 파일끼리 같으면 중복 경고(DEC-48)
  6. 저장 직전: 고른 파일 전체 크기로 저장 공간 여유 확인(`navigator.storage.estimate`, DEC-51)
- 해시를 계산한 바이트로 새 Blob을 만들어 저장한다. 고른 뒤 원본 파일이 바뀌어도 저장 내용과 해시가 어긋나지 않는다.
- 서비스(`planAddAttachments`)는 화면 검사와 별개로 개수·종류·메모와 준비된 파일 정보(형식·크기·해시 형식·Blob 크기)를 다시 확인한다. 첨부·파일·기록은 붙일 대상(물건 등록, 사건·상담 기록, 상태 변경)과 같은 트랜잭션에 저장한다.
- 여는 방식(DEC-50):
  - 이미지는 화면 안 미리보기. 목록 썸네일은 화면에 보일 때만 원본으로 그린다(축소본 저장 없음).
  - PDF는 새 탭. 누르는 순간 빈 탭을 열고(팝업 차단 방지) 파일을 읽은 뒤 Blob URL로 보낸다. `opener`를 끊고, 같은 파일의 URL은 다시 쓰며 첨부를 지우면 정리한다. PDF 뷰어가 없는 브라우저(`navigator.pdfViewerEnabled === false`)와 팝업이 막힌 경우는 원래 파일명으로 내려받는다.
  - 문서는 원래 파일명으로 내려받는다(`a[download]`, URL은 60초 뒤 정리).
- 저장 공간이 부족하면(`QuotaExceededError`) 트랜잭션이 롤백되고 "저장 공간 부족" 안내가 뜬다(RISK-02).
- 워크스페이스를 만들 때 `navigator.storage.persist()`를 요청한다. 결과는 설정 화면에 표시한다(RISK-01).

## 6. 백업·복구 파이프라인

모듈: `domain/backup.ts`(형식·검사·참조 정리·합치기 계획·백업 권장, 순수 함수), `domain/jsonScan.ts`(큰 파일 읽기), `services/backupService.ts`(만들기·검사·복구), `ui/dialogs/backupDialogs.tsx`(화면).

**내보내기:** `exportAll()` → 파일마다 SHA-256을 계산하고 base64 Blob으로 바꾼다 → 기록 + 파일 목록으로 체크섬을 계산한다(DEC-55) → JSON 뼈대 사이에 파일 Blob을 끼워 Blob 하나로 만들고 `afterbuy-backup-YYYYMMDD-HHmm.json`으로 내려받는다 → 메타 `backup.lastBackupAt`을 기록한다('마지막 변경'은 그대로, DEC-61). 문자열 하나로 합치지 않으므로 파일 크기가 브라우저 문자열 한도에 걸리지 않는다.

**가져오기**(설정 화면과 첫 화면 모두에서 가능):
1. 파일을 읽고 검사한다(DATA_MODEL §6 순서). 이 단계는 아무것도 저장하지 않고, 사용자가 취소할 수 있다.
   - 바이트를 앞에서부터 읽으며 긴 문자열 값(파일 내용)만 떼어 두고 나머지를 `JSON.parse` 한다(DEC-55). 진행률(읽기 %, 파일 확인 n/N)을 보여 준다.
   - 파일 전체를 쓸 수 없는 문제(1~4단계)는 이유와 함께 "지금 데이터는 바뀌지 않았습니다"를 보여 주고 다른 파일을 고르게 한다.
   - 결과 요약: 파일 이름·크기, 만든 때, 관리 공간 이름, 무결성(체크섬 일치, 파일 n개 SHA-256 일치·손상 m개), 종류별 개수, 문제·참고 목록.
2. 방식을 고른다(지금 물건이 있을 때만, DEC-60).
   - **합치기(기본):** 없는 ID는 추가, 같은 내용은 건너뛰기, 다르면 `updatedAt`이 더 최근인 쪽. 기록·첨부는 지금 것을 남긴다.
   - **전체 교체:** 현재 데이터를 지우고 백업으로 바꾼다. 대화상자 안에 [지금 데이터 백업하기]를 두고, 실행할 때 확인 문구 '교체'를 입력해야 한다.
   - 첫 화면(관리 공간 없음)이나 물건이 없는 공간은 전체 교체만 한다.
3. 모든 쓰기를 **단일 readwrite 트랜잭션**으로 실행한다(`replaceAll` 또는 `commit`). 파일 해시·Blob 변환처럼 IndexedDB 밖의 비동기 작업은 검사 단계에서 끝낸다(트랜잭션 자동 커밋 방지). 저장소는 ID가 없는 레코드를 받으면 예외를 던져 트랜잭션을 되돌린다. 실패하면 기존 데이터가 그대로다(UT-BK-06).
4. 체크섬이 맞는 파일 안에 문제 항목이 있는 경우(구버전·수동 편집·손상된 첨부 등):
   - 그대로는 복구하지 않는다. 사용자가 "문제 항목을 빼고 복구"를 고르면 DEC-57에 따라 빼거나 연결을 풀고 복구한다.
   - 뺀 물건에 딸린 레코드도 함께 빠진다.
5. 복구 뒤: 화면 데이터를 다시 읽고, 새 탭에 열어 둔 파일 주소를 정리한다. 첫 화면에서 복구하면 저장소 자동 삭제 방지(`persist()`)를 요청하고 대시보드로 간다. 결과 화면에 복구한 개수(합치기는 종류별 추가·바뀜·유지·같음)와 이름·구매일이 같은 물건 안내를 보여 준다.

**백업 권장:** `backupStatus()`가 마지막 백업·변경 여부·지난 일수를 계산한다. 조건(DEC-59)을 채우면 대시보드 "지금 처리할 일"에 [백업하기] 줄을 보인다.

## 7. PWA

- 빌드할 때 Vite 플러그인(`vite.config.ts`의 소형 플러그인)이 `sw.js`를 만든다. 빌드 산출물 목록으로 앱 셸을 미리 캐시하고, 버전은 산출물 해시로 정한다.
- 캐시 전략:
  - 내비게이션: 네트워크 우선, 실패하면 캐시된 `index.html`.
  - 해시된 정적 자산: 캐시 우선.
- 새 버전이 설치되면 화면 위에 "새 버전 적용" 배너를 띄운다. 사용자가 눌렀을 때만 교체한다(입력 중인 폼 보호).
- SW는 프로덕션 빌드와 보안 컨텍스트(https, localhost)에서만 등록한다.

## 8. 보안·개인정보

- 데이터는 브라우저 IndexedDB에 **암호화되지 않은 상태로** 저장된다. 첫 화면과 설정 화면에서 이 사실을 알린다.
  - 카드번호, 계좌, 비밀번호 같은 결제·민감 정보는 저장하지 말라고 안내한다(설계서 5-7).
- 백업 파일도 평문 JSON이다. 보관 위치에 주의하라고 안내한다.
- 사용자 입력은 React 텍스트 노드로만 렌더링하고 `dangerouslySetInnerHTML`은 쓰지 않는다. 파일 이름은 표시 전에 길이를 제한한다.
- 비보안 컨텍스트(예: `http://192.168.x.x`로 휴대폰 접속)에서는 `crypto.subtle`과 `randomUUID`가 없다. 그래서 SHA-256 자체 구현과 `getRandomValues` 기반 ID로 대체한다.

## 9. 실행·배포 환경

- 개발: `npm run dev`. 확인용 빌드: `npm run build` → `npm run preview`.
  - 둘 다 **고정 포트 5180**(strictPort)을 쓴다.
  - IndexedDB는 출처(프로토콜+호스트+포트)별로 분리된다. 포트가 바뀌면 데이터가 "사라진 것처럼" 보이는 사고를 막기 위해서다.
- Windows: `start-windows.cmd`를 두 번 클릭하면 설치(최초 1회), 빌드, 미리보기 서버 실행, 브라우저 열기까지 진행된다. 항상 `http://localhost:5180`으로 접속한다.
- 정적 호스팅: `dist/`를 그대로 올린다(상대 경로 base `./`).

## 10. 위험 분석

| ID | 위험 | 영향 | 대응 |
|---|---|---|---|
| RISK-01 | 브라우저 데이터 삭제·저장소 정리 | 전체 데이터 손실 | 백업/복구, 백업 권장 알림(대시보드), persist() 요청, 안내 문구 |
| RISK-02 | 대용량 파일로 저장 공간 초과 | 저장 실패 | 20 MB 제한, 허용 형식 제한, 용량 사전 확인, Quota 오류 안내 |
| RISK-03 | 날짜 해석 오류(UTC 파싱, 자정 경계) | 잘못된 D-day | LocalDate 문자열, epoch-day 연산, 여러 시간대 단위 테스트, 시스템이 기한을 만들지 않음 |
| RISK-04 | 브라우저 알림 한계 | 알림 누락 | 대시보드·관리 센터 표시가 기본, 알림은 MVP 제외 |
| RISK-05 | 동기화 확장 비용 | 재작성 | Repository 인터페이스 분리, 명확한 데이터 모델 |
| RISK-06 | 포트·주소 변경으로 다른 출처 | 데이터가 안 보임 | 고정 포트 5180, README·설정 화면 안내 |
| RISK-07 | 복구 중 오류 | 데이터 반쪽 손상 | 사전 전체 검증 + 단일 트랜잭션 + 사전 백업 권장 |
| RISK-08 | 여러 탭 동시 사용 | 오래된 화면 | 탭 복귀 시 스냅샷 재조회, DB 버전 변경 시 안내 |
| RISK-09 | 서비스워커 캐시로 구버전 고착 | 수정 미반영 | 해시 기반 버전, 업데이트 배너, 개발 모드에서는 SW 미사용 |
| RISK-10 | 체험 데이터와 실제 데이터 혼동 | 실제 데이터 오염 | 별도 DB, 상시 배너, 체험 종료 시 삭제 |
