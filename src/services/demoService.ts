// 샘플 체험 공간 (DEC-16·DEC-66): 별도 저장소(afterbuy-demo)에 가상의 물건과 기록을 만든다.
// 실제 사용자가 하듯 서비스 함수로 만들어, 일정·관리 건·타임라인·첨부가 실제와 같은 규칙으로 쌓인다.
// 날짜는 오늘을 기준으로 정해 언제 체험해도 반품 마감 임박, 보증 만료 임박, 기한 지난 유지보수,
// 진행 중인 수리가 보인다. 모든 이름·회사·번호는 지어낸 것이다.
import type { Repository } from '../data/repository'
import { addDays, addMonths, formatDate } from '../domain/dates'
import type { LocalDate, Timestamp } from '../domain/types'
import { emptyProductForm, emptyRegistrationExtras, type CaseFormValues, type DeadlineFormValues, type ProductFormValues, type RegistrationExtras } from '../domain/validation'
import { prepareFile, type FileBatch } from './attachmentService'
import { changeCaseStatus, createCase } from './caseService'
import type { ServiceContext } from './context'
import { createDeadline, resolveDeadline } from './deadlineService'
import { registerProduct } from './productService'
import { addRecord } from './recordService'

export const DEMO_WORKSPACE_NAME = '샘플 체험 공간'

export interface ReceiptInfo {
  store: string
  date: LocalDate
  item: string
  price: number
}

/** 영수증 그림(PNG)을 만든다. 만들 수 없으면 null */
export type ReceiptDrawer = (info: ReceiptInfo) => Promise<Blob | null>

export interface SeedOptions {
  /** 사용자 지역의 오늘 */
  today: LocalDate
  /** 지금 시각. 샘플 기록의 시각은 모두 이보다 이르다 */
  now: Date
  /** 없거나 null을 돌려주면 영수증 첨부 없이 만든다 */
  drawReceipt?: ReceiptDrawer
}

export interface SeededDemo {
  products: number
  attachments: number
}

function form(values: Partial<ProductFormValues>): ProductFormValues {
  return { ...emptyProductForm(), ...values }
}

function extras(values: Partial<RegistrationExtras>): RegistrationExtras {
  return { ...emptyRegistrationExtras(), ...values }
}

function caseForm(values: Partial<CaseFormValues> & Pick<CaseFormValues, 'type' | 'title' | 'openedDate'>): CaseFormValues {
  return { status: 'SUBMITTED', counterparty: '', referenceNumber: '', cost: '', description: '', ...values }
}

function maintenance(title: string, dueDate: LocalDate, repeatEvery: string, repeatUnit: string, note = ''): DeadlineFormValues {
  return { type: 'MAINTENANCE', title, dueDate, startDate: '', provider: '', note, repeatEvery, repeatUnit }
}

/** 보증 1년을 끝나는 날로 정한다: (끝 − 1년 + 1일) ~ 끝 */
function oneYearUntil(end: LocalDate): { start: LocalDate; end: LocalDate } {
  return { start: addDays(addMonths(end, -12), 1), end }
}

/** 보증 1년을 시작일로 정한다: 시작 ~ (시작 + 1년 − 1일) */
function oneYearFrom(start: LocalDate): { start: LocalDate; end: LocalDate } {
  return { start, end: addDays(addMonths(start, 12), -1) }
}

/**
 * 비어 있는 체험 저장소에 샘플 공간을 만든다. 실제 저장소에는 절대 쓰지 않는다(호출하는 쪽이 체험 DB를 넘긴다).
 * 중간에 실패하면 예외를 던진다. 호출하는 쪽은 체험 DB를 지워 반쯤 만든 상태를 남기지 않는다.
 */
export async function seedDemoWorkspace(repo: Repository, options: SeedOptions): Promise<SeededDemo> {
  const { today, now } = options
  if (await repo.getWorkspace()) throw new Error('체험 저장소가 비어 있지 않습니다')

  const dayOf = (daysAgo: number) => addDays(today, -daysAgo)
  /** daysAgo일 전 그날의 지역 시각 hh:mm. 1일 전 이상만 쓰므로 항상 지금보다 이르다 */
  const stamp = (daysAgo: number, hh: number, mm: number): Timestamp => {
    const [y, m, d] = dayOf(daysAgo).split('-').map(Number)
    const at = new Date(y, m - 1, d, hh, mm)
    return (at.getTime() < now.getTime() ? at : new Date(now.getTime() - daysAgo * 60_000)).toISOString()
  }
  const step = async <T>(daysAgo: number, hh: number, mm: number, fn: (ctx: ServiceContext) => Promise<T>): Promise<T> => {
    const ctx: ServiceContext = { repo, snapshot: await repo.loadSnapshot(), today: dayOf(daysAgo), now: stamp(daysAgo, hh, mm) }
    return fn(ctx)
  }

  await repo.createWorkspace({ name: DEMO_WORKSPACE_NAME, kind: 'DEMO' }, stamp(45, 21, 0))

  // 40일 전: 쓰고 있던 물건을 한꺼번에 등록
  const robotWarranty = oneYearUntil(addDays(today, 24)) // 30일 안에 만료
  const robot = await step(40, 10, 12, (ctx) =>
    registerProduct(
      ctx,
      form({
        name: '로봇청소기',
        category: 'APPLIANCE',
        brand: '깔끔하우스',
        modelName: 'RC-770',
        serialNumber: 'KH770-0001',
        purchaseDate: robotWarranty.start,
        purchasePrice: '489000',
        purchasePlace: '동네 전자상가',
        description: '거실·안방 매일 오전 10시 청소 예약. 먼지통은 주 1회 비움.',
      }),
      extras({ warrantyStartDate: robotWarranty.start, warrantyEndDate: robotWarranty.end, warrantyProvider: '깔끔하우스 고객센터' }),
    ),
  )
  const cookerWarranty = oneYearUntil(addDays(today, -66)) // 보증 끝남
  const cooker = await step(40, 10, 20, (ctx) =>
    registerProduct(
      ctx,
      form({
        name: '전기밥솥',
        category: 'APPLIANCE',
        brand: '쿡앤밥',
        modelName: 'CB-IH06',
        purchaseDate: cookerWarranty.start,
        purchasePrice: '239000',
        purchasePlace: '대형마트',
        description: '6인용 IH. 내솥 코팅이 벗겨지지 않게 나무 주걱만 사용.',
      }),
      extras({ warrantyStartDate: cookerWarranty.start, warrantyEndDate: cookerWarranty.end, warrantyProvider: '쿡앤밥 서비스센터' }),
    ),
  )
  await step(40, 10, 31, (ctx) =>
    registerProduct(
      ctx,
      form({
        name: '태블릿 PC (예전 것)',
        category: 'ELECTRONICS',
        brand: '하늘전자',
        modelName: 'Sky Tab 10',
        purchaseDate: addMonths(today, -30),
        purchasePrice: '420000',
        purchasePlace: '온라인 쇼핑몰',
        description: '새 태블릿을 사면서 중고 거래로 판매함. 판매 전에 초기화하고 계정 로그아웃.',
        status: 'SOLD',
      }),
      extras({}),
    ),
  )
  // 이미 끝난 보증은 확인했다고 표시해 둔다(할 일에 남지 않게)
  const cookerWarrantyDeadline = (await repo.loadSnapshot()).deadlines.find((d) => d.productId === cooker.id && d.type === 'WARRANTY_END')
  if (cookerWarrantyDeadline)
    await step(40, 10, 22, (ctx) => resolveDeadline(ctx, cookerWarrantyDeadline.id, { status: 'DONE', date: dayOf(40), note: '보증이 끝난 것 확인. 이제 수리는 유상' }))
  const robotCare = await step(40, 10, 40, (ctx) => createDeadline(ctx, robot.id, maintenance('브러시·필터 청소', dayOf(21), '1', 'MONTH', '물걸레 패드도 함께 세탁')))
  await step(40, 10, 45, (ctx) => createDeadline(ctx, cooker.id, maintenance('고무 패킹 교체', dayOf(3), '6', 'MONTH', '패킹이 헐거워지면 김이 옆으로 샘')))
  await step(20, 20, 5, (ctx) =>
    resolveDeadline(ctx, robotCare.id, { status: 'DONE', date: dayOf(20), note: '브러시에 엉킨 머리카락 제거, 필터 털어 냄', nextDueDate: addMonths(dayOf(20), 1) }),
  )

  // 21일 전: 패딩 구매 → 교환
  const padding = await step(21, 19, 30, (ctx) =>
    registerProduct(
      ctx,
      form({ name: '롱패딩', category: 'FASHION', brand: '포근', modelName: 'PG-W100', purchaseDate: dayOf(21), purchasePrice: '189000', purchasePlace: '백화점' }),
      extras({ returnDueDate: dayOf(14) }),
    ),
  )
  const exchange = await step(19, 12, 10, (ctx) =>
    createCase(
      ctx,
      padding.id,
      caseForm({ type: 'EXCHANGE', title: '사이즈 교환 (95 → 100)', openedDate: dayOf(19), counterparty: '백화점 매장', description: '어깨가 끼어서 한 치수 큰 것으로 교환 요청' }),
      { resolveReturnDeadlines: true },
    ),
  )
  await step(12, 18, 0, (ctx) => changeCaseStatus(ctx, exchange.id, { status: 'COMPLETED', date: dayOf(12), note: '매장에서 100 사이즈로 교환 받음', cost: '' }))

  // 9일 전부터: 로봇청소기 수리 진행 중
  const repair = await step(9, 11, 0, (ctx) =>
    createCase(
      ctx,
      robot.id,
      caseForm({
        type: 'REPAIR',
        title: '충전 거치대에 올려도 충전이 안 됨',
        openedDate: dayOf(9),
        counterparty: '깔끔하우스 서비스센터',
        referenceNumber: `AS-${dayOf(9).replaceAll('-', '').slice(2)}-0457`,
        description: '거치대 표시등은 켜지는데 본체가 충전되지 않음',
      }),
    ),
  )
  await step(9, 11, 20, (ctx) =>
    addRecord(ctx, { productId: robot.id, caseId: repair.id }, { date: dayOf(9), text: '서비스센터 전화 상담\n충전 단자 접촉 불량 같다며 택배 수리를 안내받음. 보증 기간 안이라 무상' }),
  )
  await step(7, 9, 40, (ctx) => changeCaseStatus(ctx, repair.id, { status: 'IN_PROGRESS', date: dayOf(7), note: '택배로 본체 발송 (거치대는 집에 보관)', cost: '' }))

  // 5일 전: 이어폰 구매·등록 (영수증 첨부)
  const earphoneWarranty = oneYearFrom(dayOf(5))
  const receiptInfo: ReceiptInfo = { store: '온라인 쇼핑몰', date: dayOf(5), item: '무선 이어폰 SN-Buds 2', price: 159000 }
  const receipt = await makeReceiptBatch(options.drawReceipt, receiptInfo)
  const earphone = await step(5, 21, 10, (ctx) =>
    registerProduct(
      ctx,
      form({
        name: '무선 이어폰',
        category: 'ELECTRONICS',
        brand: '소리나무',
        modelName: 'SN-Buds 2',
        purchaseDate: dayOf(5),
        purchasePrice: '159000',
        purchasePlace: '온라인 쇼핑몰',
        description: '노이즈 캔슬링. 충전 케이스는 무선 충전 가능.',
      }),
      extras({ returnDueDate: addDays(today, 2), warrantyStartDate: earphoneWarranty.start, warrantyEndDate: earphoneWarranty.end, warrantyProvider: '소리나무 고객센터' }),
      receipt ?? undefined,
    ),
  )
  await step(3, 15, 30, (ctx) =>
    addRecord(ctx, { productId: robot.id, caseId: repair.id }, { date: dayOf(3), text: '수리 기사 연락\n충전 단자 교체 예정. 이번 주 안에 다시 보내 준다고 함' }),
  )
  await step(2, 22, 15, (ctx) => addRecord(ctx, { productId: earphone.id }, { date: dayOf(2), text: '왼쪽 이어버드 소리가 가끔 끊김\n반품 마감 전까지 며칠 더 써 보고 결정하기' }))

  const snap = await repo.loadSnapshot()
  return { products: snap.products.length, attachments: snap.attachments.length }
}

async function makeReceiptBatch(draw: ReceiptDrawer | undefined, info: ReceiptInfo): Promise<FileBatch | null> {
  if (!draw) return null
  try {
    const blob = await draw(info)
    if (!blob) return null
    const prepared = await prepareFile(new File([blob], '이어폰 구매 영수증 (체험용 샘플).png', { type: 'image/png' }))
    return prepared.ok ? { files: [prepared.file], kind: 'RECEIPT', note: '체험용으로 만든 가상의 영수증' } : null
  } catch {
    return null // 그림을 못 만들면 첨부 없이 체험한다
  }
}

/** 브라우저 캔버스로 체험용 영수증 그림을 만든다. 캔버스를 쓸 수 없으면 null */
export const drawSampleReceipt: ReceiptDrawer = async (info) => {
  if (typeof document === 'undefined') return null
  const W = 360
  const H = 500
  const scale = 2
  const canvas = document.createElement('canvas')
  canvas.width = W * scale
  canvas.height = H * scale
  const g = canvas.getContext('2d')
  if (!g) return null
  g.scale(scale, scale)
  const FONT = "'Malgun Gothic', 'Apple SD Gothic Neo', 'Noto Sans KR', 'Noto Sans CJK KR', sans-serif"
  const text = (s: string, x: number, y: number, size: number, opts: { bold?: boolean; align?: CanvasTextAlign; color?: string } = {}) => {
    g.font = `${opts.bold ? 700 : 400} ${size}px ${FONT}`
    g.textAlign = opts.align ?? 'left'
    g.fillStyle = opts.color ?? '#292524'
    g.fillText(s, x, y)
  }
  const rule = (y: number) => {
    g.strokeStyle = '#a8a29e'
    g.setLineDash([4, 4])
    g.beginPath()
    g.moveTo(24, y)
    g.lineTo(W - 24, y)
    g.stroke()
    g.setLineDash([])
  }
  const won = (n: number) => `${n.toLocaleString('ko-KR')}원`

  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, W, H)
  g.fillStyle = '#fef3c7'
  g.fillRect(0, 0, W, 40)
  text('체험용 샘플 · 실제 영수증 아님', W / 2, 26, 14, { bold: true, align: 'center', color: '#92400e' })

  text('구매 영수증', W / 2, 84, 24, { bold: true, align: 'center' })
  text(info.store, W / 2, 112, 15, { align: 'center', color: '#57534e' })
  rule(134)
  text('주문일', 24, 162, 14, { color: '#57534e' })
  text(formatDate(info.date, false), W - 24, 162, 14, { align: 'right' })
  text('결제', 24, 188, 14, { color: '#57534e' })
  text('카드 (가상)', W - 24, 188, 14, { align: 'right' })
  rule(208)
  text(info.item, 24, 238, 15, { bold: true })
  text('수량 1', 24, 262, 14, { color: '#57534e' })
  text(won(info.price), W - 24, 262, 15, { align: 'right' })
  rule(284)
  text('합계', 24, 318, 17, { bold: true })
  text(won(info.price), W - 24, 318, 19, { bold: true, align: 'right' })
  rule(342)
  text('이 영수증은 ‘산 다음’ 체험 공간에서', W / 2, 384, 13, { align: 'center', color: '#78716c' })
  text('기능을 보여 주려고 만든 가상의 그림입니다.', W / 2, 404, 13, { align: 'center', color: '#78716c' })
  text('체험을 끝내면 함께 지워집니다.', W / 2, 424, 13, { align: 'center', color: '#78716c' })

  return new Promise<Blob | null>((resolve) => {
    try {
      canvas.toBlob((b) => resolve(b), 'image/png')
    } catch {
      resolve(null)
    }
  })
}
