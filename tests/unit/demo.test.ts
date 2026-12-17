// UT-DEMO: 샘플 체험 공간 만들기와 체험 저장소 분리 (Phase 6, R-01·DEC-16·DEC-66)
import { openDB } from 'idb'
import { describe, expect, it } from 'vitest'
import { deleteDatabaseSafely, openIdbRepository } from '../../src/data/idbRepository'
import { DEMO_DB_NAME, REAL_DB_NAME, deleteAllDatabases, deleteDemoDatabase } from '../../src/data/workspaces'
import { buildDashboard } from '../../src/domain/dashboard'
import { addDays, diffDays } from '../../src/domain/dates'
import { summarizeProducts } from '../../src/domain/deadlines'
import { searchProducts, DEFAULT_LIST_STATE } from '../../src/domain/search'
import type { LocalDate } from '../../src/domain/types'
import { createBackup, inspectBackup } from '../../src/services/backupService'
import { DEMO_WORKSPACE_NAME, seedDemoWorkspace, type ReceiptDrawer } from '../../src/services/demoService'
import { registerProduct } from '../../src/services/productService'
import { emptyRegistrationExtras } from '../../src/domain/validation'
import { HEAD } from './fileFixtures'
import { ctxOf, form } from './helpers'

let counter = 0
const freshName = () => `afterbuy-demo-test-${process.pid}-${++counter}`
const pngReceipt: ReceiptDrawer = async () => new Blob([HEAD.png as Uint8Array<ArrayBuffer>, new Uint8Array(64)], { type: 'image/png' })

/** today의 지역 시각 10:00 */
function morningOf(today: LocalDate): Date {
  const [y, m, d] = today.split('-').map(Number)
  return new Date(y, m - 1, d, 10, 0)
}

async function seeded(today: LocalDate, options: { drawReceipt?: ReceiptDrawer } = { drawReceipt: pngReceipt }) {
  const repo = await openIdbRepository(freshName())
  const result = await seedDemoWorkspace(repo, { today, now: morningOf(today), drawReceipt: options.drawReceipt })
  return { repo, result, snap: await repo.loadSnapshot() }
}

const byName = <T extends { name: string }>(list: T[], name: string) => {
  const found = list.find((x) => x.name === name)
  if (!found) throw new Error(`없음: ${name}`)
  return found
}

describe('UT-DEMO-01 샘플 공간 내용', () => {
  it('오늘을 기준으로 기한 지난 유지보수, 반품 마감 D-2, 보증 만료 D-24, 다가오는 유지보수, 진행 중인 수리가 보이고 영수증이 첨부된다', async () => {
    const today = '2026-12-16'
    const { result, snap } = await seeded(today)
    expect(snap.workspace).toMatchObject({ name: DEMO_WORKSPACE_NAME, kind: 'DEMO' })
    expect(result).toEqual({ products: 5, attachments: 1 })
    expect(snap.products.map((p) => p.name).sort()).toEqual(['로봇청소기', '롱패딩', '무선 이어폰', '전기밥솥', '태블릿 PC (예전 것)'])
    expect(byName(snap.products, '태블릿 PC (예전 것)').status).toBe('SOLD')

    const dash = buildDashboard(snap, today)
    const urgent = dash.urgent.map((t) => `${t.product.name}:${t.deadline.type}:${t.daysLeft}`)
    expect(urgent).toEqual(['전기밥솥:MAINTENANCE:-3', '무선 이어폰:RETURN_DEADLINE:2', '로봇청소기:WARRANTY_END:24'])
    expect(dash.upcoming.map((t) => `${t.product.name}:${t.deadline.type}:${t.daysLeft}`)).toEqual(['로봇청소기:MAINTENANCE:10'])
    expect(dash.activeCases.map((c) => `${c.serviceCase.title}:${c.serviceCase.status}`)).toEqual(['충전 거치대에 올려도 충전이 안 됨:IN_PROGRESS'])

    const s = summarizeProducts(snap, today)
    const robot = byName(snap.products, '로봇청소기')
    expect(s.get(robot.id)?.warranty).toMatchObject({ state: 'EXPIRING', end: '2027-01-09', daysLeft: 24 })
    const cooker = byName(snap.products, '전기밥솥')
    expect(s.get(cooker.id)?.warranty.state).toBe('EXPIRED')
    // 끝난 보증은 '확인함'으로 처리해 할 일에 남지 않는다
    expect(snap.deadlines.find((d) => d.productId === cooker.id && d.type === 'WARRANTY_END')).toMatchObject({ status: 'DONE', completedDate: '2026-11-06' })
    expect(s.get(byName(snap.products, '무선 이어폰').id)?.warranty).toMatchObject({ state: 'ACTIVE', end: '2027-12-10' })
    // 다음 유지보수: 20일 전에 완료하고 한 달 뒤로 잡았다
    const robotCare = snap.deadlines.filter((d) => d.productId === robot.id && d.type === 'MAINTENANCE')
    expect(robotCare.map((d) => `${d.status}:${d.dueDate}:${d.completedDate}`).sort()).toEqual(['DONE:2026-11-25:2026-11-26', 'OPEN:2026-12-26:null'])

    // 교환 신청으로 반품 마감이 '처리 완료'가 되고, 교환 건은 완료
    const padding = byName(snap.products, '롱패딩')
    expect(snap.deadlines.find((d) => d.productId === padding.id && d.type === 'RETURN_DEADLINE')).toMatchObject({ status: 'DONE', completedDate: '2026-11-27' })
    expect(snap.cases.find((c) => c.productId === padding.id)).toMatchObject({ type: 'EXCHANGE', status: 'COMPLETED', closedDate: '2026-12-04' })

    const earphone = byName(snap.products, '무선 이어폰')
    expect(snap.attachments).toEqual([expect.objectContaining({ productId: earphone.id, kind: 'RECEIPT', fileType: 'IMAGE', mimeType: 'image/png' })])
  })

  it('모든 기록의 날짜는 오늘보다 이르고, 기록 시각은 지금보다 이르며 등록 순서대로다', async () => {
    const today = '2026-12-16'
    const { snap } = await seeded(today)
    const now = morningOf(today).toISOString()
    for (const e of snap.events) {
      expect(e.date <= addDays(today, -1)).toBe(true)
      expect(e.createdAt < now).toBe(true)
    }
    for (const p of snap.products) expect(p.createdAt >= snap.workspace.createdAt && p.createdAt < now).toBe(true)
    // 최근 등록순 첫째는 가장 나중에 등록한 이어폰
    const recent = searchProducts(snap, DEFAULT_LIST_STATE, today).map((r) => r.product.name)
    expect(recent[0]).toBe('무선 이어폰')
    expect(snap.activity.lastModifiedAt && snap.activity.lastModifiedAt < now).toBe(true)
  })

  it('이력 검색으로 상담 기록과 사건 기록을 찾는다', async () => {
    const today = '2026-12-16'
    const { snap } = await seeded(today)
    const find = (text: string) => searchProducts(snap, { ...DEFAULT_LIST_STATE, text }, today).map((r) => `${r.product.name}:${r.historyMatch?.source ?? '-'}`)
    expect(find('끊김')).toEqual(['무선 이어폰:사건 기록'])
    expect(find('택배 수리')).toEqual(['로봇청소기:상담·처리 기록'])
    expect(find('영수증')).toEqual(['무선 이어폰:첨부 파일'])
  })

  it('백업 형식으로 검사해도 문제 항목이 하나도 없다(관계·형식이 실제 데이터와 같은 규칙을 지킨다)', async () => {
    const { repo } = await seeded('2026-12-16')
    const { blob } = await createBackup(repo, morningOf('2026-12-16').toISOString())
    const r = await inspectBackup(Object.assign(blob, { name: 'demo.json' }))
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.inspection.problems).toEqual([])
  })
})

describe('UT-DEMO-02 어느 날 체험해도 만들어진다', () => {
  it.each(['2026-01-31', '2028-02-29', '2027-03-01', '2026-12-31', '2027-01-01', '2029-03-31'])('%s', async (today) => {
    const { result, snap } = await seeded(today)
    expect(result.products).toBe(5)
    const s = summarizeProducts(snap, today)
    const robot = s.get(byName(snap.products, '로봇청소기').id)!
    expect(robot.warranty).toMatchObject({ state: 'EXPIRING', daysLeft: 24 })
    expect(s.get(byName(snap.products, '전기밥솥').id)!.warranty.state).toBe('EXPIRED')
    const dash = buildDashboard(snap, today)
    expect(dash.urgent.map((t) => `${t.deadline.type}:${t.daysLeft}`)).toEqual(['MAINTENANCE:-3', 'RETURN_DEADLINE:2', 'WARRANTY_END:24'])
    expect(dash.upcoming).toHaveLength(1)
    expect(dash.upcoming[0].daysLeft).toBeGreaterThanOrEqual(8)
    expect(dash.upcoming[0].daysLeft).toBeLessThanOrEqual(11)
    // 보증 기간은 시작일 ≤ 종료일, 구매일 ≤ 시작일
    for (const d of snap.deadlines.filter((x) => x.type === 'WARRANTY_END')) {
      const p = snap.products.find((x) => x.id === d.productId)!
      expect(d.startDate! <= d.dueDate).toBe(true)
      expect(p.purchaseDate! <= d.startDate!).toBe(true)
      expect(diffDays(d.startDate!, d.dueDate)).toBeGreaterThanOrEqual(364)
    }
  })
})

describe('UT-DEMO-03 영수증 그림', () => {
  it('그림을 만들 수 없거나(null·오류) 그리는 함수가 없으면 첨부 없이 만든다', async () => {
    for (const drawReceipt of [async () => null, async () => Promise.reject(new Error('canvas 없음')), undefined] as (ReceiptDrawer | undefined)[]) {
      const { result, snap } = await seeded('2026-12-16', { drawReceipt })
      expect(result).toEqual({ products: 5, attachments: 0 })
      expect(snap.events.some((e) => e.type === 'ATTACHMENT_ADDED')).toBe(false)
    }
  })

  it('PNG가 아닌 내용이면 파일 검사에서 걸러 첨부하지 않는다', async () => {
    const { result } = await seeded('2026-12-16', { drawReceipt: async () => new Blob(['not a png'], { type: 'image/png' }) })
    expect(result.attachments).toBe(0)
  })
})

describe('UT-DEMO-04 비어 있지 않은 저장소', () => {
  it('관리 공간이 이미 있으면 샘플을 넣지 않고 오류를 낸다', async () => {
    const repo = await openIdbRepository(freshName())
    await repo.createWorkspace({ name: '내 물건', kind: 'PERSONAL' }, '2026-12-01T00:00:00.000Z')
    await registerProduct(await ctxOf(repo), form({ name: '실제 냉장고' }), emptyRegistrationExtras())
    await expect(seedDemoWorkspace(repo, { today: '2026-12-16', now: morningOf('2026-12-16') })).rejects.toThrow('비어 있지 않습니다')
    const snap = await repo.loadSnapshot()
    expect(snap.workspace.kind).toBe('PERSONAL')
    expect(snap.products.map((p) => p.name)).toEqual(['실제 냉장고'])
  })
})

describe('UT-DEMO-05 체험 저장소 지우기', () => {
  it('체험 저장소만 지우고 실제 저장소는 그대로 둔다', async () => {
    const real = await openIdbRepository(REAL_DB_NAME)
    await real.createWorkspace({ name: '우리집', kind: 'PERSONAL' }, '2026-12-01T00:00:00.000Z')
    await registerProduct(await ctxOf(real), form({ name: '실제 냉장고' }), emptyRegistrationExtras())
    const demo = await openIdbRepository(DEMO_DB_NAME)
    await seedDemoWorkspace(demo, { today: '2026-12-16', now: morningOf('2026-12-16') })
    demo.close()

    // 실제 저장소 연결이 열려 있어도 체험 저장소 삭제는 막히지 않는다
    expect(await deleteDemoDatabase(200)).toBe('deleted')
    const realSnap = await real.loadSnapshot()
    expect(realSnap.workspace.name).toBe('우리집')
    expect(realSnap.products.map((p) => p.name)).toEqual(['실제 냉장고'])
    const reopened = await openIdbRepository(DEMO_DB_NAME)
    expect(await reopened.getWorkspace()).toBeNull()
    reopened.close()
    real.close()
    await deleteAllDatabases(200)
  })

  it('열려 있던 이 앱의 연결은 알림을 받고 닫혀 바로 지워진다(이유: delete)', async () => {
    const name = freshName()
    const reasons: string[] = []
    const repo = await openIdbRepository(name, { onVersionChange: (reason) => reasons.push(reason) })
    await repo.createWorkspace({ name: '체험', kind: 'DEMO' }, '2026-12-01T00:00:00.000Z')
    expect(await deleteDatabaseSafely(name, 200)).toBe('deleted')
    expect(reasons).toEqual(['delete'])
  })

  it('연결을 닫지 않는 곳이 있으면 기다리다 blocked를 알리고, 그 연결이 닫히면 삭제가 끝난다', async () => {
    const name = freshName()
    const stubborn = await openDB(name, 1, { upgrade: (db) => void db.createObjectStore('meta') })
    await stubborn.put('meta', 'x', 'k')
    expect(await deleteDatabaseSafely(name, 50)).toBe('blocked')
    stubborn.close()
    await new Promise((r) => setTimeout(r, 50))
    const after = await openDB(name, 1, { upgrade: (db) => void db.createObjectStore('meta') })
    expect(await after.get('meta', 'k')).toBeUndefined()
    after.close()
  })

  it('모든 데이터 삭제는 실제·체험 저장소를 함께 지운다', async () => {
    const real = await openIdbRepository(REAL_DB_NAME)
    await real.createWorkspace({ name: '우리집', kind: 'PERSONAL' }, '2026-12-01T00:00:00.000Z')
    real.close()
    const demo = await openIdbRepository(DEMO_DB_NAME)
    await demo.createWorkspace({ name: DEMO_WORKSPACE_NAME, kind: 'DEMO' }, '2026-12-01T00:00:00.000Z')
    demo.close()
    expect(await deleteAllDatabases(200)).toBe('deleted')
    for (const name of [REAL_DB_NAME, DEMO_DB_NAME]) {
      const r = await openIdbRepository(name)
      expect(await r.getWorkspace()).toBeNull()
      r.close()
    }
  })
})
