# 데이터 모델 (DATA_MODEL)

기준 문서: 설계서 §5-1~5-7, §06 데이터 관계. 설계서의 snake_case 개념 이름은 코드에서 camelCase로 표기한다(대응표는 맨 아래).

## 1. 공통 규칙

| 항목 | 규칙 |
|---|---|
| 식별자 | `id`: UUID v4 문자열. `crypto.randomUUID()`가 없으면(비보안 컨텍스트) `crypto.getRandomValues()`로 생성 |
| 날짜(LocalDate) | `YYYY-MM-DD` 문자열. **시간대가 없는 사용자 지역 달력 날짜**. 구매일, 마감일, 사건 발생일 등 |
| 시각(Timestamp) | `Date.prototype.toISOString()` UTC 문자열. 기록 생성/수정 시각(`createdAt`, `updatedAt`) |
| 금액(Money) | 원 단위 정수, 0 ~ 9,999,999,999. 모르면 `null` |
| 선택 텍스트 | 값이 없으면 빈 문자열 `''`. 날짜·숫자는 `null` |
| 오늘 | 사용자의 지역 시간대 기준 `getFullYear/getMonth/getDate`로 만든 LocalDate. `new Date('YYYY-MM-DD')`(UTC 해석)는 사용 금지 |
| 날짜 연산 | LocalDate → `Date.UTC(y,m-1,d)` 일수(epoch day)로 바꿔 계산. DST·시간대 영향 없음 |

## 2. 엔터티

### 2.1 Workspace (meta 키 `workspace`)
| 필드 | 타입 | 설명 |
|---|---|---|
| id | string | 워크스페이스 ID |
| name | string 1~40 | 표시 이름 (예: "내 물건") |
| kind | `PERSONAL` \| `DEMO` | 실제 / 체험용(샘플) |
| schemaVersion | number | 현재 1 |
| createdAt | Timestamp | |

기타 meta 키: `activity` `{ lastModifiedAt }`(모든 쓰기마다 갱신), `backup` `{ lastBackupAt, lastRestoreAt }`.

### 2.2 Product (제품) — 설계서 5-1
| 필드 | 타입 | 필수 | 규칙 |
|---|---|---|---|
| id | string | Y | product_id |
| name | string | Y | 1~100자 (공백 제거 후) |
| brand | string | N | ≤ 60자, 제조사/브랜드 |
| modelName | string | N | ≤ 60자, 모델명 *(확장)* |
| serialNumber | string | N | ≤ 60자, 시리얼 번호 *(확장)* |
| category | Category | Y | 기본값 `OTHER` |
| purchaseDate | LocalDate\|null | N | 유효한 날짜, 오늘 이후 불가 |
| purchasePrice | Money\|null | N | 0 이상 정수 |
| purchasePlace | string | N | ≤ 60자, 구매처 |
| description | string | N | ≤ 2000자, 메모 |
| status | ProductStatus | Y | 기본값 `IN_USE` |
| createdAt / updatedAt | Timestamp | Y | |

*(확장)* 표시는 설계서에 없던 필드다. 수리·보증 접수 때 모델명과 시리얼이 필요해 추가했다(DECISIONS DEC-12).

**Category**: `ELECTRONICS` 전자기기, `APPLIANCE` 가전제품, `FURNITURE` 가구 및 인테리어, `FASHION` 의류 및 액세서리, `HOUSEHOLD` 생활용품, `VEHICLE` 자동차 및 이동수단, `OTHER` 기타.

**ProductStatus**: `IN_USE` 사용 중, `STORED` 보관 중, `RETURNED` 반품 완료, `SOLD` 판매·양도, `DISPOSED` 폐기.
`IN_USE`와 `STORED`는 "관리 중"이다. 나머지 상태의 제품은 일정·할 일 목록에서 제외하지만 기록은 남긴다.

### 2.3 Deadline (일정) — 설계서 5-2
| 필드 | 타입 | 필수 | 규칙 |
|---|---|---|---|
| id | string | Y | deadline_id |
| productId | string | Y | Product.id |
| caseId | string\|null | N | 관리 건의 후속 일정(예: 판매자 답변 확인)일 때 ServiceCase.id |
| type | DeadlineType | Y | |
| title | string | Y | 1~60자, 유형별 기본값 제공 |
| dueDate | LocalDate | Y | 마감일/만료일/예정일 |
| status | `OPEN` \| `DONE` \| `SKIPPED` | Y | |
| completedDate | LocalDate\|null | N | completed_at. DONE/SKIPPED가 된 날짜 |
| note | string | N | ≤ 1000자 |
| startDate | LocalDate\|null | N | WARRANTY_END: 보증 시작일 (dueDate보다 늦을 수 없음) |
| provider | string | N | WARRANTY_END: 보증 제공 주체(제조사, 판매처, 카드사 등) ≤ 60자 |
| repeat | `{ every, unit }`\|null | N | MAINTENANCE만. every 1~999, unit `DAY`\|`WEEK`\|`MONTH`\|`YEAR` |
| createdAt / updatedAt | Timestamp | Y | |

**DeadlineType**과 정보 출처(설계서 "중요 정책"에 따라 서로 다른 유형으로 분리):

| 유형 | 의미 | 출처 | 임박 기준 |
|---|---|---|---|
| `RETURN_DEADLINE` | 반품·교환 마감일 | 판매자 정책(사용자 확인) | 3일 이내 |
| `WARRANTY_END` | 보증 종료일 | 제조사/판매처 보증(사용자 확인) | 30일 이내 |
| `MAINTENANCE` | 유지보수 예정일(반복 가능) | 사용자 개인 일정 | 7일 이내 |
| `CUSTOM_REMINDER` | 기타 할 일(판매자 문의 예정 등) | 사용자 개인 일정 | 3일 이내 |

**시스템은 마감일을 계산해 만들지 않는다.** 모든 dueDate는 사용자가 입력한다.
단, 반복 유지보수를 완료하면 "다음 예정일 = 완료일 + 반복 주기"를 **제안**한다. 사용자가 확인·수정한 값을 저장한다(DEC-08).

**유지보수 반복·다음 일정 규칙** (Phase 4 구현, DEC-44·45):
- `repeat`는 `MAINTENANCE`에만 저장한다. 다른 유형은 입력이 와도 `null`로 저장한다. 비우면 한 번만 하는 일정이다.
- 제안 날짜: 완료(DONE) = 처리한 날짜 + 주기. 건너뜀(SKIPPED) = 원래 예정일에서 주기를 이어 가, 처리한 날 이후가 되는 첫 날짜(예정일에서 매번 다시 계산하므로 1/31 → 2/28 → 3/31처럼 월말 보정이 쌓이지 않는다). 반복이 없으면 제안하지 않는다.
- 다음 예정일은 처리 화면에서 사용자가 확인한 값으로만 만든다. 비우면 만들지 않는다. 처리한 날짜보다 늦어야 한다.
- 다음 일정은 제목·메모·반복·관리 건 연결을 이어받는 새 `Deadline`이다. 처리 기록의 `data.nextDeadlineId`가 그 id를 가리킨다.
- 처리를 되돌리면(`reopen`), 함께 만든 다음 일정이 **아직 손대지 않은 상태**(OPEN, `updatedAt = createdAt`, 등록 기록 말고 다른 기록 없음)일 때만 같은 저장에서 지운다. 화면은 지우기 전에 확인을 받는다. 고치거나 처리한 다음 일정은 남긴다.

### 2.4 ServiceCase (관리 건) — 설계서 5-3
| 필드 | 타입 | 필수 | 규칙 |
|---|---|---|---|
| id | string | Y | case_id |
| productId | string | Y | |
| type | `RETURN` \| `EXCHANGE` \| `REPAIR` \| `INQUIRY` \| `OTHER` | Y | 반품/교환/수리/문의/기타 |
| title | string | Y | 1~80자 |
| description | string | N | ≤ 2000자 |
| status | CaseStatus | Y | current_status |
| openedDate | LocalDate | Y | 시작·접수일, 오늘 이후 불가 |
| closedDate | LocalDate\|null | N | 종료 상태가 된 날짜, 재개하면 null |
| counterparty | string | N | 판매처·서비스센터 등 ≤ 60자 |
| referenceNumber | string | N | 접수번호 ≤ 60자 |
| cost | Money\|null | N | 비용(수리비 등) |
| createdAt / updatedAt | Timestamp | Y | |

**CaseStatus**: `DRAFT` 준비 중, `SUBMITTED` 접수됨, `WAITING` 회신·입고 대기, `IN_PROGRESS` 진행 중, `COMPLETED` 완료, `REJECTED` 거절됨, `CANCELLED` 취소됨.
`COMPLETED`, `REJECTED`, `CANCELLED`가 종료 상태다. 종료된 건도 다시 열 수 있다. 상태를 바꿀 때마다 이벤트가 남는다.

Phase 3에서 정한 규칙:
- **만들기**: `DRAFT`·`SUBMITTED`·`WAITING`·`IN_PROGRESS` 중 하나로 만든다(종료 상태로 바로 만들지 않음). `CASE_OPENED` 기록이 함께 저장된다.
- **상태 변경은 정보 수정과 분리한다**(DEC-36). 상태 변경에는 날짜·메모가 필요하고 `CASE_STATUS_CHANGED`가 남는다. 정보 수정은 상태를 바꾸지 않는다.
  - 날짜: 오늘 이전, 시작일 이후, **마지막 상태 변경일 이후**(같은 날 허용, DEC-37)
  - 종료 상태로 바꾸면 `closedDate` = 그 날짜, 다시 열면 `closedDate = null`
  - 비용은 `COMPLETED`로 바꿀 때만 기록한다. 빈 값이면 기존 비용을 유지한다.
  - 화면은 `DRAFT`로 되돌리는 선택지를 두지 않는다(그만두면 `CANCELLED`, DEC-43). 서비스 규칙은 막지 않는다.
- **정보 수정**: 시작일은 이 건의 다른 기록(시작·정보 수정·후속 일정 기록 제외)이나 종료일보다 늦을 수 없다. 바뀐 것이 없으면 저장하지 않는다. 바뀌면 `CASE_OPENED`의 날짜·제목·설명을 맞추고 `CASE_UPDATED`를 남긴다.
- **반품·교환 신청과 반품 마감 일정**(선택, DEC-40): 접수 이후 상태(`SUBMITTED`·`WAITING`·`IN_PROGRESS`·`COMPLETED`)의 `RETURN`·`EXCHANGE` 건을 만들거나 그 상태로 바꿀 때, 같은 제품의 `OPEN` 반품 마감 일정을 그 날짜로 `DONE` 처리할 수 있다. 처리 메모는 "반품 신청과 함께 처리"처럼 남는다.
- **반품 완료와 제품 상태**(선택, DEC-41): `RETURN` 건을 `COMPLETED`로 바꿀 때 제품 상태를 `RETURNED`로 함께 바꿀 수 있다(제품 수정 기록이 남음).
- 위 선택 동작은 상태 변경과 **한 트랜잭션**으로 저장한다. 기록 시각을 1ms씩 늦춰 "상태 변경 → 반품 마감 처리 → 제품 수정" 순서를 지킨다.

### 2.5 TimelineEvent (이벤트) — 설계서 5-3 "이벤트 기록", 5-5
| 필드 | 타입 | 설명 |
|---|---|---|
| id | string | |
| productId | string | |
| caseId | string\|null | 관리 건 이벤트면 연결 |
| deadlineId | string\|null | 일정 이벤트면 연결 |
| type | EventType | 아래 표 |
| date | LocalDate | 사건이 일어난 날(타임라인 정렬 기준) |
| title | string | 표시 제목(생성 시점 스냅숏) |
| description | string | 설명/상담 내용 ≤ 2000자 |
| attachmentIds | string[] | 관련 증빙 파일 |
| data | object\|null | 구조화 정보(예: `{from,to}` 상태, `{fields}` 변경 항목, `{cost}`) |
| origin | `SYSTEM` \| `USER` | 사용자가 직접 기록한 사건은 USER(수정·삭제 가능) |
| createdAt | Timestamp | 같은 날짜 내 정렬 보조 |

| EventType | 생성 시점 |
|---|---|
| `PRODUCT_CREATED` | 제품 등록 (date = 등록한 날) |
| `PRODUCT_UPDATED` | 제품 정보 수정 (변경 항목 기록) |
| `PURCHASE_REGISTERED` | **저장하지 않음.** 구매일로부터 타임라인 엔진이 파생한다(구매일 변경 시 자동 일치) |
| `DEADLINE_CREATED` / `DEADLINE_UPDATED` | 일정 등록 / 일정 수정(바뀐 항목을 설명에 기록)·처리 취소("다시 열기") |
| `DEADLINE_COMPLETED` | 일정 완료·건너뜀. date = 사용자가 고른 처리 날짜(오늘 이후 불가), `data = { status, note }`. **처리 메모는 일정의 note를 바꾸지 않고 이 기록에 남긴다**(Phase 2, DEC-28) |
| `MAINTENANCE_COMPLETED` | 유지보수 완료(DONE). date = 처리한 날짜, 제목 "필터 교체 완료", 설명 = 예정일·메모·비용·다음 예정일, `data = { status, note, cost, nextDueDate, nextDeadlineId }`. 유지보수 **건너뜀**은 `DEADLINE_COMPLETED`로 남기되 data는 같은 모양(cost는 null) |
| `CASE_OPENED` | 관리 건 생성. date = 시작일, 제목 "수리 접수: 화면 깜빡임"(준비 중으로 만들면 "수리 준비: …"), 설명 = 상대방·접수번호·비용, `data = { status }`(만들 때 상태. 정보를 고쳐도 "접수/준비" 표현을 유지하는 데 쓴다) |
| `CASE_STATUS_CHANGED` | 상태 변경. date = 사용자가 고른 날짜, 제목 "접수됨 → 진행 중"(다시 열면 "다시 열기: 완료 → 진행 중"), 설명 = 메모·비용, `data = { from, to, note, cost }` |
| `CASE_UPDATED` | **Phase 3 추가.** 관리 건 정보 수정. date = 고친 날, 설명 = 바뀐 항목("제목: A → B") |
| `CASE_NOTE` | 상담·처리 기록(origin `USER`). 관리 건 시작일 이후·오늘 이전 날짜만 |
| `ATTACHMENT_ADDED` | 증빙 파일 추가. **한 번에 올린 파일 묶음마다 하나**. 제목 "첨부 추가: 영수증.png 외 1개", attachmentIds = 그 묶음, `data = { kind, count }`. 사건·상담 기록이나 상태 변경과 함께 올린 파일은 그 기록의 attachmentIds에 붙고 이 기록을 따로 만들지 않는다(DEC-47) |
| `USER_EVENT` | 사용자 기록 사건(origin `USER`. 배송 완료, 이상 발견, 판매자 문의 등). 오늘 이전 날짜만(앞으로 할 일은 할 일로 등록) |

**사용자 기록(`USER_EVENT`·`CASE_NOTE`)의 제목·설명** (DEC-38): 화면에서는 "내용" 하나만 입력한다. 첫 줄이 제목, 나머지가 설명이 된다. 첫 줄이 60자를 넘으면 제목은 59자 + "…"로 줄이고 설명에 전체 내용을 둔다. 다시 고칠 때는 두 값을 합쳐 원래 내용으로 되돌린다. 고쳐도 `createdAt`은 바꾸지 않는다(같은 날 안의 순서 유지).

**`CASE_UPDATED` 추가 영향 분석** (데이터 모델 변경, Phase 3):
- 이벤트 종류 값이 하나 늘었다. 저장 구조·IndexedDB 스키마·색인은 바뀌지 않는다(`type`에는 색인이 없음). DB 버전은 1 그대로다.
- 기존 저장 데이터에는 이 값이 없으므로 이전(migration)이 필요 없다. Phase 3 이전 데이터는 그대로 읽힌다.
- 이 값을 만드는 것은 관리 건 정보 수정뿐이다. 타임라인 표시(아이콘·이름 "관리 건 수정")를 추가했다.
- Phase 5 백업 검사는 `EVENT_TYPES` 목록(`src/domain/types.ts`)을 기준으로 해야 이 값을 받아들인다. 백업 v1 형식은 바뀌지 않는다.

### 2.6 Attachment (첨부 자료) — 설계서 5-4
| 필드 | 타입 | 설명 |
|---|---|---|
| id | string | attachment_id |
| productId | string | 반드시 제품에 연결 |
| caseId | string\|null | 관리 건에도 연결 가능 |
| kind | `RECEIPT` \| `PHOTO` \| `WARRANTY` \| `MANUAL` \| `REPAIR_DOC` \| `OTHER` | 영수증/제품 사진/보증서/설명서/수리 내역서/기타 |
| fileName | string | ≤ 150자 |
| fileType | `IMAGE` \| `PDF` \| `DOCUMENT` | 내용(시그니처) 검사로 결정 |
| mimeType | string | |
| fileSize | number | bytes, 1 ~ 20 MB |
| fileRef | string | file_reference → StoredFile.id |
| sha256 | string | 무결성·중복 확인용 |
| note | string | ≤ 300자 |
| createdAt | Timestamp | |

**StoredFile** (`files` 저장소): `{ id, blob: Blob }`. 메타데이터와 분리해서 목록 조회 때 파일 내용을 읽지 않는다.

허용 형식: 이미지(JPEG·PNG·GIF·WebP), PDF, 문서(TXT·DOCX·XLSX·PPTX·HWPX·HWP·DOC·XLS).
확장자와 파일 앞부분의 시그니처(magic bytes)가 모두 맞아야 한다. HEIC 등 브라우저가 미리 볼 수 없는 형식은 안내 문구와 함께 거부한다.

**검사·저장 규칙** (Phase 4 구현, `src/domain/files.ts`·`src/services/attachmentService.ts`):
- 순서: 크기(0바이트·20 MiB = 20×1024×1024 초과 거부) → 확장자(없음·HEIC/HEIF·목록 밖 거부) → 앞부분 4 KB의 시그니처. 내용이 HEIC·AVIF면 확장자와 관계없이 거부한다. TXT는 NUL 바이트가 없거나 UTF-16 BOM이 있어야 한다.
- 거부 사유 코드: `EMPTY`·`TOO_LARGE`·`NO_EXTENSION`·`UNSUPPORTED`·`HEIC`·`MISMATCH`·`TOO_MANY`(한 번에 10개 초과)·`READ_ERROR`. 사유 문구는 화면에 그대로 보인다.
- `fileName`: 제어 문자 제거, `\`·`/`는 `_`, 공백 정리, 150자가 넘으면 확장자를 살려 줄인다. `mimeType`은 브라우저 값이 아니라 확인한 형식의 값이다.
- `sha256`: 저장하는 바로 그 바이트의 SHA-256(소문자 16진수 64자). WebCrypto가 없으면 같은 결과를 내는 내장 구현을 쓴다.
- 같은 제품에 `sha256`이 같은 첨부가 있으면 화면이 경고하고, 사용자가 "그래도 추가"를 고른 파일만 저장한다(같은 묶음 안의 중복도 같다).
- 첨부·파일·기록은 한 트랜잭션으로 저장한다. 제품 등록·사건 기록·상태 변경과 함께 올리면 그 저장에 묶인다(일부만 저장되는 일이 없다).
- 종류(kind)·메모만 고칠 수 있다. 고쳐도 기록을 남기지 않는다(파일 자체는 그대로).

## 3. 관계와 일관성 규칙

```
Workspace 1 ─ * Product
Product 1 ─ * Deadline        (Deadline.caseId로 ServiceCase에 선택 연결)
Product 1 ─ * ServiceCase 1 ─ * TimelineEvent(caseId)
Product 1 ─ * TimelineEvent
Product 1 ─ * Attachment (caseId 선택) 1 ─ 1 StoredFile
```

| 동작 | 처리 (모두 단일 IndexedDB 트랜잭션) |
|---|---|
| 제품 삭제 | 제품의 일정·관리 건·이벤트·첨부·파일을 함께 삭제. 삭제 전 개수를 보여 주고 확인을 받음 |
| 관리 건 삭제 | 건의 이벤트, 후속 일정(caseId)과 그 일정의 이벤트를 삭제. **첨부 파일과 `ATTACHMENT_ADDED` 기록은 제품에 남기고** caseId만 비운다(증빙 보존). 확인 대화상자에 지워질 기록·후속 일정 수와 남는 첨부 수를 보여 준다 |
| 일정 삭제 | 해당 일정의 이벤트(deadlineId) 삭제 |
| 첨부 삭제 | 파일·메타데이터 삭제. `ATTACHMENT_ADDED` 기록은 남은 파일이 없으면 지우고, 있으면 남은 파일 이름으로 제목·`data.count`를 고친다. 다른 기록(사건·상담·상태 변경)은 attachmentIds에서만 빼고 내용은 남긴다. 확인 대화상자에 파일 이름·크기와 연결된 기록 수를 보여 준다 |
| 유지보수 처리 되돌리기 | 처리 기록(이벤트)은 남기고 다시 열기 기록을 더한다. 함께 만든 다음 일정은 손대지 않았을 때(열린 상태·수정 없음·다른 기록 없음)만 그 일정의 기록과 함께 같은 트랜잭션에서 지운다(확인 후, DEC-46) |
| 사용자 기록 수정·삭제 | origin `USER`인 `USER_EVENT`·`CASE_NOTE`만 가능(시스템 기록은 고칠 수 없음). 삭제 전 확인. 연결된 첨부는 보관함에 남음 |
| 후속 일정 만들기 | `Deadline.caseId`는 **같은 제품의** 관리 건만 가리킬 수 있다. 등록 기록에도 같은 caseId가 붙는다 |
| 제품 상태가 반품 완료·판매·폐기로 바뀜 | 데이터 삭제 없음. 할 일·대시보드에서만 제외 |

## 4. 파생 값 (저장하지 않음)

- **일정 긴급도**: `DONE`/`SKIPPED`는 그대로 둔다. `OPEN`이면 오늘과 마감일의 일수 차 d로 나눈다.
  - d < 0 `OVERDUE`(기한 지남)
  - d = 0 `TODAY`
  - d ≤ 유형별 임박 기준 `SOON`
  - 그 밖 `LATER`
- **남은 일수** d = dueDate − 오늘. 오늘은 사용자 기기의 지역 날짜이고, 달력 일수로 센다(시각·서머타임 무관). 화면은 1분마다, 그리고 창이 다시 보일 때 오늘을 다시 확인한다.
- **보증 상태** (Phase 2에서 규칙을 구체화, DEC-26): 제품의 WARRANTY_END 일정의 **기간만** 본다. 확인함·알림 끔 같은 처리 상태는 보증 상태에 영향을 주지 않는다.
  - 오늘을 포함하는 보증(시작일 ≤ 오늘 ≤ 종료일, 시작일이 없으면 처음부터)이 있으면 그중 가장 늦게 끝나는 것을 기준으로 한다.
    - 종료 다음 날까지 시작하는 다른 보증(연장 보증)이 있으면 이어서 마지막 종료일까지 계산한다. 하루라도 비면 잇지 않는다.
    - 남은 일수가 30일 초과면 `ACTIVE`(보증 중), 30일 이하(당일 포함)면 `EXPIRING`(곧 만료)
  - 없고 앞으로 시작할 보증이 있으면 가장 먼저 시작하는 것 기준 `NOT_STARTED`(시작 전)
  - 모두 지났으면 가장 늦게 끝난 것 기준 `EXPIRED`(만료). 보증 기록이 없으면 `NONE`
- **할 일 목록** (대시보드·관리 센터): 사용 중·보관 중 제품의 `OPEN` 일정만(DEC-19). 정렬은 마감일 → 유형(반품 마감, 할 일, 유지보수, 보증 만료) → 제목.
  - 관리 센터 묶음: d < 0 기한 지남, d = 0 오늘, d ≤ 7 7일 이내, d ≤ 30 30일 이내, 그 밖 나중
  - 대시보드 "지금 처리할 일" = `OVERDUE`·`TODAY`·`SOON`, "다가오는 일정" = 나머지 중 d ≤ 30. 둘 다 비면 가장 가까운 다음 일정 1개만 안내
  - "완료된 작업" = 최근 14일 안에 처리(completedDate)한 일정과 종료(closedDate)한 관리 건. 메뉴 배지 = "지금 처리할 일" 개수
- **관리 건 목록** (Phase 3, `src/domain/cases.ts`):
  - 진행 중 = 종료 상태가 아닌 건. **제품 상태와 관계없이** 보여 준다(반품 완료로 바꾼 뒤의 환불 대기처럼 끝나지 않은 일, DEC-34)
  - 마지막 기록일 = 이 건의 이벤트 중 가장 늦은 날짜(후속 일정 이벤트는 제외), 없으면 시작일. 7일 이상 기록이 없으면 강조한다(DEC-39)
  - 정렬: 준비 중 → 마지막 기록이 오래된 순 → 시작일 → id. 종료된 건은 종료일 최신순
  - 대시보드: 준비 중(`DRAFT`) 건은 "지금 처리할 일"에 함께 보이고 배지에 더한다(DEC-35). 나머지 진행 중 건은 "진행 중인 관리 건"
  - 진행 단계: 준비(`DRAFT`) → 접수(`SUBMITTED`) → 대기·진행(`WAITING`·`IN_PROGRESS`) → 종료(완료·거절됨·취소됨)
- **관리 상태(필터용, Phase 6 `src/domain/search.ts`)**:
  - 관리 중(사용 중·보관 중)
  - 제품 상태 하나(사용 중·보관 중·반품 완료·판매·폐기)
  - 진행 중 관리 건 있음
  - 기한 지난 일정 있음(관리 중인 물건의 기한 지난 일정, 대시보드와 같은 기준)
  - 초안의 "7일 이내 일정 있음"은 필터로 두지 않았다. 대시보드·관리 센터가 같은 정보를 보여 준다(DEC-64).
- **보증(필터·정렬용)**: 보증 일정의 상태로 판단한다. 보증 중(30일 안 만료 포함), 30일 안에 만료, 만료됨, 시작 전(시작일이 미래), 정보 없음(보증 일정 없음). 보증 만료 임박순 정렬도 같은 상태를 쓴다(DEC-64).

## 5. IndexedDB 스키마 (DB 버전 1)

| DB 이름 | 용도 |
|---|---|
| `afterbuy` | 실제 개인 워크스페이스 |
| `afterbuy-demo` | 샘플 체험 워크스페이스(실제 데이터와 물리적으로 분리) |

| 저장소 | keyPath | 인덱스 |
|---|---|---|
| meta | key | — |
| products | id | — |
| deadlines | id | productId, caseId |
| cases | id | productId |
| events | id | productId, caseId |
| attachments | id | productId, caseId |
| files | id | — |

스키마 변경 시 DB 버전을 올리고 `upgrade` 콜백에서 단계별로 마이그레이션한다.
앱보다 새 버전의 DB를 열면 `VersionError`가 난다. 이때는 "새 버전에서 만든 데이터"라는 안내를 보여 주고 데이터는 건드리지 않는다.

**체험 저장소(`afterbuy-demo`, Phase 6, DEC-66):**
- 스키마는 실제 저장소와 같다. 워크스페이스 `kind`는 `DEMO`다.
- [샘플로 둘러보기]를 누를 때 새로 만든다. 남아 있던 체험 저장소는 먼저 지운다.
- [체험 끝내기]를 누르면 지운다. 모든 데이터 삭제 때도 함께 지운다.
- 백업·복구 대상이 아니다. 체험 중에는 백업·복구를 막는다.

**IndexedDB 밖에 두는 값 (사용자 데이터 아님, 백업하지 않음):**

| 저장 위치 | 이름 | 내용 | 수명 |
|---|---|---|---|
| sessionStorage | `afterbuy.mode` | `demo`면 이 탭은 체험 저장소를 연다. 없으면 실제 저장소 | 탭을 닫을 때까지 |
| localStorage | `afterbuy.productView` | 내 물건 보기 방식(`card`·`list`) | 지울 때까지 |
| Cache Storage | `afterbuy-app-<버전>` | 그 버전의 앱 파일(HTML·JS·CSS·아이콘·매니페스트) | 지금 버전과 바로 전 버전만 남김(DEC-67) |
| Cache Storage | `afterbuy-meta` | `{ current, previous }` 버전 기록 | 서비스 워커가 관리 |

캐시를 지워도 사용자 데이터는 그대로다(다음 접속 때 앱 파일을 다시 받음). 반대로 브라우저의 "사이트 데이터 삭제"는 IndexedDB까지 지우므로 백업이 필요하다(RISK-01).

## 6. 백업 파일 형식 (v1)

```json
{
  "format": "afterbuy-backup",
  "version": 1,
  "schemaVersion": 1,
  "exportedAt": "2026-12-16T01:00:12.345Z",
  "workspace": { "id": "…", "name": "내 물건", "createdAt": "…" },
  "counts": { "products": 3, "deadlines": 4, "cases": 1, "events": 12, "attachments": 2, "files": 2, "fileBytes": 183020 },
  "checksum": { "algorithm": "SHA-256", "scope": "records+file-manifest", "value": "<64자 16진수>" },
  "data": {
    "products": [], "deadlines": [], "cases": [], "events": [], "attachments": [],
    "files": [{ "id": "…", "mimeType": "image/jpeg", "size": 1024, "sha256": "…", "base64": "…" }]
  }
}
```

- 파일: UTF-8(BOM 없음), 두 칸 들여쓰기, 이름 `afterbuy-backup-YYYYMMDD-HHmm.json`(지역 시각). `data`의 레코드는 저장소의 레코드를 그대로 담는다.
- `files[].id`는 첨부의 `fileRef`, `size`·`sha256`은 실제 파일 내용 기준이다. 저장된 내용이 첨부 정보의 SHA-256과 다르면(손상) 있는 그대로 넣고 만들 때 알린다.
- **체크섬(DEC-55):** 키를 정렬한 JSON(공백 없음, 값이 없는 키 제외)으로 `{products, deadlines, cases, events, attachments, files: [{id, mimeType, size, sha256}]}`를 만들어 SHA-256을 계산한다. 파일 내용(base64)은 넣지 않는다. 파일 내용은 파일별 SHA-256으로 확인하며, 그 SHA-256이 체크섬에 들어 있으므로 내용을 바꾸면 둘 중 하나가 반드시 맞지 않는다. 키 순서·들여쓰기를 바꿔 다시 저장한 파일도 같은 체크섬이 나온다.
- `counts`는 안내용이다. 체크섬에 들지 않으며, 실제 개수와 다르면 경고만 한다.
- 메타 `backup`: `{ lastBackupAt, lastRestoreAt }`. 백업 파일을 만들면 `lastBackupAt`(만들기 시작한 시각, '마지막 변경'은 바꾸지 않음), 복구하면 `lastRestoreAt`. 전체 교체 복구는 둘 다 복구 시각으로 둔다(DEC-58).

검증 순서 (앞의 1~4에서 걸리면 파일 전체를 쓰지 않는다):
1. 크기: 0바이트 `EMPTY`, 1 GiB 초과 `TOO_LARGE`
2. JSON: 첫 글자가 `{`가 아니면 `NOT_JSON`(UTF-8 BOM 허용), 문자열 중간에서 끝나거나 파싱 실패 `TRUNCATED`, UTF-8이 아니면 `BAD_ENCODING`. 128 KB가 넘는 문자열 값은 따로 떼어 읽는다(DEC-55). 기록 부분 200 MB, 값 하나 64 MB를 넘으면 `TOO_MUCH_TEXT`·`VALUE_TOO_LONG`
3. 형식·버전: `format`이 다르면 `NOT_BACKUP`, `version`·`schemaVersion`이 앱보다 새로우면 `NEWER_VERSION`, 머리 정보·체크섬·`data` 배열이 없거나 틀리면 `BAD_HEADER`
4. 체크섬 `CHECKSUM`
5. 레코드 형식(`SCHEMA`): 정해진 필드만 남긴다. 없는 선택 필드는 null → 빈 글자 → 빈 목록 순으로 채운다(예전 버전 백업 대비)
6. ID 중복: 내용까지 같으면 하나만 남기고 경고(`SAME_DUPLICATE`), 내용이 다르면 모두 문제(`DUPLICATE`)
7. 파일별 크기·SHA-256: 맞지 않으면 손상 파일
8. 참조 무결성: 물건 없음(`MISSING_PRODUCT`), 파일 없음·손상·정보 불일치·공유(`MISSING_FILE`·`FILE_DAMAGED`·`FILE_MISMATCH`·`SHARED_FILE`), 없는 관리 건·일정·첨부로의 연결(`BROKEN_LINK`), 첨부가 모두 빠지는 첨부 기록(`EMPTY_EVENT`), 아무 첨부도 쓰지 않는 파일(`ORPHAN_FILE`, 경고), 머리 개수 불일치(`COUNTS`, 경고)

파일별 SHA-256(7)을 참조 확인(8)보다 먼저 하는 것은 손상된 파일을 "어느 물건의 어느 첨부인지"로 알리기 위해서다(Phase 0 문서의 7·8 순서를 바꿈).
5~8의 오류(error)가 하나라도 있으면 그대로는 복구하지 않는다. 사용자가 "문제 항목을 빼고 복구"를 고르면 DEC-57에 따라 빼거나 연결을 풀고 복구한다. 경고(warning)는 복구에 지장이 없다.

## 7. 설계서 이름 대응표

| 설계서 | 코드 |
|---|---|
| product_id / product_name / brand / category | id / name / brand / category |
| purchase_date / purchase_price / purchase_place | purchaseDate / purchasePrice / purchasePlace |
| description / product_status / created_at / updated_at | description / status / createdAt / updatedAt |
| deadline_id / deadline_type / due_date / completed_at | id / type / dueDate / completedDate(LocalDate) |
| case_id / case_type / current_status | id / type / status |
| attachment_id / file_name / file_type / file_size / file_reference | id / fileName / fileType / fileSize / fileRef |
