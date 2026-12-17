// NFR-06 성능 확인용 큰 데이터: 물건 500개·이벤트 5,000개를 백업 파일 형식으로 만든다.
// 앱의 백업 검사(checkRecords·resolveReferences)로 형식과 연결을 확인한 뒤 내보내므로, 복구하면 앱이 만든 데이터처럼 읽힌다.
import { createHash } from 'node:crypto'
import { BACKUP_FORMAT, BACKUP_VERSION, CHECKSUM_SCOPE, checkRecords, checksumInput, countsOf, resolveReferences, type BackupRecords } from '../../src/domain/backup'
import { addDays, addMonths } from '../../src/domain/dates'
import { CATEGORIES, SCHEMA_VERSION, type Deadline, type Product, type ServiceCase, type TimelineEvent } from '../../src/domain/types'

const TODAY = '2026-12-16'
const ITEMS = ['냉장고', '세탁기', '에어컨', '공기청정기', '무선 이어폰', '노트북', '태블릿', '모니터', '전기밥솥', '로봇청소기', '커피머신', '의자', '책상', '패딩', '운동화', '자전거', '블렌더', '선풍기', '가습기', '스피커']
const BRANDS = ['하늘전자', '바다가전', '소리나무', '깔끔하우스', '쿡앤밥', '포근', '달리기', '바른자세']
const PLACES = ['온라인 쇼핑몰', '대형마트', '백화점', '동네 전자상가', '공식 스토어', '중고 거래', '아울렛', '해외 직구']
const NOTES = ['필터 청소', '소음이 조금 있음', '배터리 오래 감', '설명서 보관함에 둠', '보증서 사진 찍어 둠', '전원 버튼 헐거움', '정기 점검 받음', '케이블 교체', '화면 밝기 조정', '바퀴 청소']

const ts = (date: string, n: number) => `${date}T${String(9 + (n % 10)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}:00.000+09:00`

export interface PerfBackup {
  name: string
  buffer: Buffer
  counts: { products: number; deadlines: number; cases: number; events: number }
}

export function makePerfBackup(products = 500, eventsPerProduct = 10): PerfBackup {
  const records: BackupRecords = { products: [], deadlines: [], cases: [], events: [], attachments: [] }
  for (let i = 0; i < products; i++) {
    const n = i + 1
    const purchaseDate = addDays(TODAY, -((i * 7) % 1100) - 1)
    const productId = `perf-p-${n}`
    const status = i % 25 === 0 ? 'SOLD' : i % 40 === 0 ? 'DISPOSED' : i % 9 === 0 ? 'STORED' : 'IN_USE'
    const product: Product = {
      id: productId,
      name: `${ITEMS[i % ITEMS.length]} ${n}`,
      brand: BRANDS[i % BRANDS.length]!,
      modelName: `M-${1000 + n}`,
      serialNumber: `SN${String(n).padStart(6, '0')}`,
      category: CATEGORIES[i % CATEGORIES.length]!,
      purchaseDate,
      purchasePrice: 10_000 + ((i * 7919) % 2_000_000),
      purchasePlace: PLACES[i % PLACES.length]!,
      description: i % 3 === 0 ? `${NOTES[i % NOTES.length]} — 성능 확인용 데이터 ${n}` : '',
      status,
      createdAt: ts(purchaseDate, i),
      updatedAt: ts(purchaseDate, i),
    }
    records.products.push(product)

    const warranty: Deadline = {
      id: `perf-w-${n}`,
      productId,
      caseId: null,
      type: 'WARRANTY_END',
      title: '보증 종료',
      dueDate: addDays(addMonths(purchaseDate, 12), -1),
      status: 'OPEN',
      completedDate: null,
      note: '',
      startDate: purchaseDate,
      provider: `${product.brand} 고객센터`,
      repeat: null,
      createdAt: ts(purchaseDate, i + 1),
      updatedAt: ts(purchaseDate, i + 1),
    }
    records.deadlines.push(warranty)
    if (i % 10 === 0) {
      records.deadlines.push({ ...warranty, id: `perf-m-${n}`, type: 'MAINTENANCE', title: NOTES[i % NOTES.length]!, dueDate: addDays(TODAY, (i % 60) - 20), startDate: null, provider: '', repeat: { every: 1, unit: 'MONTH' } })
    }
    if (i % 5 === 0) {
      records.cases.push({
        id: `perf-c-${n}`,
        productId,
        type: i % 2 === 0 ? 'REPAIR' : 'EXCHANGE',
        title: `${ITEMS[i % ITEMS.length]} 점검 요청 ${n}`,
        description: '전원이 가끔 꺼짐',
        status: i % 3 === 0 ? 'IN_PROGRESS' : 'COMPLETED',
        openedDate: addDays(purchaseDate, 3),
        closedDate: i % 3 === 0 ? null : addDays(purchaseDate, 10),
        counterparty: `${product.brand} 서비스센터`,
        referenceNumber: `AS-${n}`,
        cost: null,
        createdAt: ts(addDays(purchaseDate, 3), i),
        updatedAt: ts(addDays(purchaseDate, 3), i),
      } satisfies ServiceCase)
    }
    for (let j = 0; j < eventsPerProduct; j++) {
      const date = addDays(purchaseDate, j)
      const base = { productId, caseId: null, deadlineId: null, attachmentIds: [], data: null, createdAt: ts(date, j) }
      const event: TimelineEvent =
        j === 0
          ? { ...base, id: `perf-e-${n}-${j}`, type: 'PRODUCT_CREATED', date, title: '물건 등록', description: '', origin: 'SYSTEM' }
          : j === 1
            ? { ...base, id: `perf-e-${n}-${j}`, deadlineId: warranty.id, type: 'DEADLINE_CREATED', date, title: '보증 기간 등록', description: '', origin: 'SYSTEM' }
            : j === 2 && i % 5 === 0
              ? { ...base, id: `perf-e-${n}-${j}`, caseId: `perf-c-${n}`, type: 'CASE_OPENED', date, title: '관리 건 시작', description: '', origin: 'SYSTEM' }
              : j === 3 && i % 5 === 0
                ? { ...base, id: `perf-e-${n}-${j}`, caseId: `perf-c-${n}`, type: 'CASE_NOTE', date, title: '상담 기록', description: `택배 수리 접수 ${n}`, origin: 'USER' }
                : { ...base, id: `perf-e-${n}-${j}`, type: 'USER_EVENT', date, title: NOTES[(i + j) % NOTES.length]!, description: `사용 기록 ${n}-${j}`, origin: 'USER' }
      records.events.push(event)
    }
  }

  // 앱의 복구 검사와 같은 기준으로 확인: 형식 오류나 끊긴 연결이 하나라도 있으면 만들지 않는다
  const raw = { ...records, files: [] as unknown[] }
  const checked = checkRecords(raw as Parameters<typeof checkRecords>[0])
  const resolved = resolveReferences(checked.records, new Map())
  const problems = [...checked.problems, ...resolved.problems]
  if (problems.length) throw new Error(`성능 데이터에 문제가 있습니다: ${problems[0]!.message}`)

  const data = { ...records, files: [] }
  const json = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: '2026-12-16T09:00:00.000+09:00',
    workspace: { id: 'perf-workspace', name: '성능 확인', createdAt: '2024-01-01T09:00:00.000+09:00' },
    counts: countsOf(records, []),
    checksum: { algorithm: 'SHA-256', scope: CHECKSUM_SCOPE, value: createHash('sha256').update(checksumInput(data), 'utf8').digest('hex') },
    data,
  }
  return {
    name: 'afterbuy-backup-perf.json',
    buffer: Buffer.from(JSON.stringify(json), 'utf8'),
    counts: { products: records.products.length, deadlines: records.deadlines.length, cases: records.cases.length, events: records.events.length },
  }
}
