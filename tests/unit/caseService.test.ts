// UT-SVC-C: 관리 건·기록 서비스 (R-08 수리·교환 관리, R-07 사용자 기록)
import { describe, expect, it, vi } from 'vitest'
import { NotFoundError, ValidationError } from '../../src/domain/errors'
import { emptyCaseForm, emptyDeadlineForm, type CaseFormValues } from '../../src/domain/validation'
import type { CaseType } from '../../src/domain/types'
import { changeCaseStatus, createCase, deleteCase, getCaseDetail, summarizeCaseDeletion, updateCase } from '../../src/services/caseService'
import { createDeadline, planCreateDeadline } from '../../src/services/deadlineService'
import { createProduct } from '../../src/services/productService'
import { addRecord, deleteRecord, recordToValues, updateRecord } from '../../src/services/recordService'
import { NOW, TODAY, attachment, ctxOf, event, form, freshRepo } from './helpers'

const t = (sec: number) => `2026-12-16T03:00:${String(sec).padStart(2, '0')}.000Z`

async function setup() {
  const repo = await freshRepo()
  const p = await createProduct(await ctxOf(repo), form({ name: '모니터', purchaseDate: '2026-11-02' }))
  return { repo, p }
}

function values(type: CaseType, overrides: Partial<CaseFormValues> = {}): CaseFormValues {
  return { ...emptyCaseForm(type, TODAY), ...overrides }
}

describe('UT-SVC-C-01 관리 건 만들기', () => {
  it('건과 시작 기록(시작일 날짜)을 함께 저장한다', async () => {
    const { repo, p } = await setup()
    const c = await createCase(
      await ctxOf(repo),
      p.id,
      values('REPAIR', { title: '화면 깜빡임', openedDate: '2026-12-14', counterparty: '서비스센터', referenceNumber: 'A-123' }),
    )
    const snap = await repo.loadSnapshot()
    expect(snap.cases).toEqual([c])
    expect(c).toMatchObject({ status: 'SUBMITTED', openedDate: '2026-12-14', closedDate: null, createdAt: NOW })
    const ev = snap.events.find((e) => e.type === 'CASE_OPENED')!
    expect(ev).toMatchObject({ caseId: c.id, date: '2026-12-14', title: '수리 접수: 화면 깜빡임', description: '서비스센터 · 접수번호 A-123', data: { status: 'SUBMITTED' } })
    repo.close()
  })

  it('준비 중으로 만들면 "준비", 유형마다 시작 문구가 다르다', async () => {
    const { repo, p } = await setup()
    await createCase(await ctxOf(repo), p.id, values('RETURN', { title: '색상 불량', status: 'DRAFT' }))
    await createCase(await ctxOf(repo), p.id, values('EXCHANGE', { title: '불량 화소' }))
    await createCase(await ctxOf(repo), p.id, values('INQUIRY', { title: '설정 문의' }))
    const titles = (await repo.loadSnapshot()).events.filter((e) => e.type === 'CASE_OPENED').map((e) => e.title)
    expect(titles.sort()).toEqual(['교환 신청: 불량 화소', '문의: 설정 문의', '반품 준비: 색상 불량'].sort())
    repo.close()
  })

  it('잘못된 입력·없는 제품은 저장하지 않는다', async () => {
    const { repo, p } = await setup()
    await expect(createCase(await ctxOf(repo), p.id, values('REPAIR', { title: '' }))).rejects.toBeInstanceOf(ValidationError)
    await expect(createCase(await ctxOf(repo), p.id, values('REPAIR', { title: '수리', status: 'COMPLETED' }))).rejects.toBeInstanceOf(ValidationError)
    await expect(createCase(await ctxOf(repo), 'missing', values('REPAIR', { title: '수리' }))).rejects.toBeInstanceOf(NotFoundError)
    expect((await repo.loadSnapshot()).cases).toEqual([])
    repo.close()
  })
})

describe('UT-SVC-C-02 상태 변경', () => {
  it('날짜·메모를 기록하고, 완료하면 종료일과 비용, 다시 열면 종료일을 지운다', async () => {
    const { repo, p } = await setup()
    const c = await createCase(await ctxOf(repo), p.id, values('REPAIR', { title: '화면 깜빡임', openedDate: '2026-12-10' }))
    await changeCaseStatus(await ctxOf(repo, TODAY, t(1)), c.id, { status: 'IN_PROGRESS', date: '2026-12-12', note: '입고 완료', cost: '' })
    const done = await changeCaseStatus(await ctxOf(repo, TODAY, t(2)), c.id, { status: 'COMPLETED', date: '2026-12-15', note: '메인보드 교체', cost: '45,000' })
    expect(done).toMatchObject({ status: 'COMPLETED', closedDate: '2026-12-15', cost: 45000 })
    const reopened = await changeCaseStatus(await ctxOf(repo, TODAY, t(3)), c.id, { status: 'IN_PROGRESS', date: TODAY, note: '같은 증상 재발', cost: '' })
    expect(reopened).toMatchObject({ status: 'IN_PROGRESS', closedDate: null, cost: 45000 })

    const changes = (await repo.loadSnapshot()).events.filter((e) => e.type === 'CASE_STATUS_CHANGED').sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    expect(changes.map((e) => [e.date, e.title, e.description])).toEqual([
      ['2026-12-12', '접수됨 → 진행 중', '입고 완료'],
      ['2026-12-15', '진행 중 → 완료', '메인보드 교체\n비용 45,000원'],
      [TODAY, '다시 열기: 완료 → 진행 중', '같은 증상 재발'],
    ])
    expect(changes[1].data).toEqual({ from: 'IN_PROGRESS', to: 'COMPLETED', note: '메인보드 교체', cost: 45000 })
    repo.close()
  })

  it('완료가 아닌 상태에서는 비용을 바꾸지 않는다', async () => {
    const { repo, p } = await setup()
    const c = await createCase(await ctxOf(repo), p.id, values('REPAIR', { title: '수리', cost: '10000' }))
    const r = await changeCaseStatus(await ctxOf(repo), c.id, { status: 'REJECTED', date: TODAY, note: '보증 대상 아님', cost: '99999' })
    expect(r).toMatchObject({ status: 'REJECTED', closedDate: TODAY, cost: 10000 })
    repo.close()
  })

  it('잘못된 변경은 저장하지 않는다', async () => {
    const { repo, p } = await setup()
    const c = await createCase(await ctxOf(repo), p.id, values('REPAIR', { title: '수리', openedDate: '2026-12-10' }))
    const before = await repo.loadSnapshot()
    await expect(changeCaseStatus(await ctxOf(repo), c.id, { status: 'SUBMITTED', date: TODAY, note: '', cost: '' })).rejects.toBeInstanceOf(ValidationError)
    await expect(changeCaseStatus(await ctxOf(repo), c.id, { status: 'WAITING', date: '2026-12-09', note: '', cost: '' })).rejects.toBeInstanceOf(ValidationError)
    await expect(changeCaseStatus(await ctxOf(repo), 'missing', { status: 'WAITING', date: TODAY, note: '', cost: '' })).rejects.toBeInstanceOf(NotFoundError)
    expect(await repo.loadSnapshot()).toEqual(before)
    repo.close()
  })

  it('반품 건을 완료하며 제품을 반품 완료로 바꾸면 한 번에 저장하고 상태 변경 기록 다음에 제품 수정 기록이 온다', async () => {
    const { repo, p } = await setup()
    const c = await createCase(await ctxOf(repo), p.id, values('RETURN', { title: '불량 화소' }))
    const commit = vi.spyOn(repo, 'commit')
    await changeCaseStatus(await ctxOf(repo, TODAY, t(5)), c.id, { status: 'COMPLETED', date: TODAY, note: '환불 완료', cost: '' }, { markProductReturned: true })
    expect(commit).toHaveBeenCalledTimes(1)
    const snap = await repo.loadSnapshot()
    expect(snap.products[0].status).toBe('RETURNED')
    const status = snap.events.find((e) => e.type === 'CASE_STATUS_CHANGED')!
    const updated = snap.events.find((e) => e.type === 'PRODUCT_UPDATED')!
    expect(updated.description).toBe('상태: 사용 중 → 반품 완료')
    expect(updated.createdAt > status.createdAt).toBe(true)
    repo.close()
  })

  it('반품 건 완료가 아니면 제품 상태를 함께 바꿀 수 없다', async () => {
    const { repo, p } = await setup()
    const c = await createCase(await ctxOf(repo), p.id, values('REPAIR', { title: '수리' }))
    await expect(
      changeCaseStatus(await ctxOf(repo), c.id, { status: 'COMPLETED', date: TODAY, note: '', cost: '' }, { markProductReturned: true }),
    ).rejects.toBeInstanceOf(ValidationError)
    expect((await repo.loadSnapshot()).products[0].status).toBe('IN_USE')
    repo.close()
  })
})

describe('UT-SVC-C-03 정보 수정', () => {
  it('바뀐 항목을 기록하고 시작 기록의 날짜·제목을 맞춘다. 상태는 바꾸지 않는다', async () => {
    const { repo, p } = await setup()
    const c = await createCase(await ctxOf(repo), p.id, values('REPAIR', { title: '화면 깜빡임', openedDate: '2026-12-14' }))
    const r = await updateCase(await ctxOf(repo, TODAY, t(9)), c.id, {
      ...values('REPAIR', { title: '화면 깜빡임 수리', openedDate: '2026-12-13', referenceNumber: 'B-77', cost: '30000', status: 'COMPLETED' }),
    })
    expect(r.changed).toEqual(['제목: 화면 깜빡임 → 화면 깜빡임 수리', '시작일: 2026.12.14 → 2026.12.13', '접수번호: 없음 → B-77', '비용: 없음 → 30,000원'])
    const snap = await repo.loadSnapshot()
    expect(snap.cases[0]).toMatchObject({ status: 'SUBMITTED', title: '화면 깜빡임 수리', openedDate: '2026-12-13', updatedAt: t(9) })
    expect(snap.events.find((e) => e.type === 'CASE_OPENED')).toMatchObject({ date: '2026-12-13', title: '수리 접수: 화면 깜빡임 수리', description: '접수번호 B-77 · 비용 30,000원' })
    expect(snap.events.find((e) => e.type === 'CASE_UPDATED')).toMatchObject({ title: '관리 건 정보 수정', date: TODAY })
    repo.close()
  })

  it('바뀐 것이 없으면 저장하지 않고, 시작일을 기록보다 늦출 수 없다', async () => {
    const { repo, p } = await setup()
    const c = await createCase(await ctxOf(repo), p.id, values('REPAIR', { title: '수리', openedDate: '2026-12-10' }))
    await changeCaseStatus(await ctxOf(repo), c.id, { status: 'IN_PROGRESS', date: '2026-12-12', note: '', cost: '' })
    const before = await repo.loadSnapshot()
    const same = await updateCase(await ctxOf(repo), c.id, values('REPAIR', { title: ' 수리 ', openedDate: '2026-12-10' }))
    expect(same.changed).toEqual([])
    const err = await updateCase(await ctxOf(repo), c.id, values('REPAIR', { title: '수리', openedDate: '2026-12-13' })).catch((e: unknown) => e)
    expect((err as ValidationError).fields).toEqual({ openedDate: '이 건의 기록(2026.12.12)보다 늦을 수 없습니다' })
    expect(await repo.loadSnapshot()).toEqual(before)
    repo.close()
  })
})

describe('UT-SVC-C-04 상담·사건 기록', () => {
  it('관리 건 기록은 CASE_NOTE, 제품 기록은 USER_EVENT (첫 줄이 제목)', async () => {
    const { repo, p } = await setup()
    const c = await createCase(await ctxOf(repo), p.id, values('REPAIR', { title: '수리', openedDate: '2026-12-10' }))
    const note = await addRecord(await ctxOf(repo), { productId: p.id, caseId: c.id }, { date: '2026-12-11', text: '서비스센터 통화\n부품 입고까지 3일' })
    const ev = await addRecord(await ctxOf(repo), { productId: p.id }, { date: '2026-12-05', text: '제품 이상 발견' })
    expect(note).toMatchObject({ type: 'CASE_NOTE', caseId: c.id, origin: 'USER', title: '서비스센터 통화', description: '부품 입고까지 3일' })
    expect(ev).toMatchObject({ type: 'USER_EVENT', caseId: null, origin: 'USER', title: '제품 이상 발견', description: '', date: '2026-12-05' })
    expect(recordToValues(note)).toEqual({ date: '2026-12-11', text: '서비스센터 통화\n부품 입고까지 3일' })
    repo.close()
  })

  it('관리 건 시작일보다 이른 기록, 미래 기록, 다른 제품의 건은 거부한다', async () => {
    const { repo, p } = await setup()
    const other = await createProduct(await ctxOf(repo), form({ name: '키보드' }))
    const c = await createCase(await ctxOf(repo), p.id, values('REPAIR', { title: '수리', openedDate: '2026-12-10' }))
    await expect(addRecord(await ctxOf(repo), { productId: p.id, caseId: c.id }, { date: '2026-12-09', text: '통화' })).rejects.toBeInstanceOf(ValidationError)
    await expect(addRecord(await ctxOf(repo), { productId: p.id }, { date: '2026-12-17', text: '예정' })).rejects.toBeInstanceOf(ValidationError)
    await expect(addRecord(await ctxOf(repo), { productId: other.id, caseId: c.id }, { date: TODAY, text: '통화' })).rejects.toBeInstanceOf(NotFoundError)
    expect((await repo.loadSnapshot()).events.filter((e) => e.origin === 'USER')).toEqual([])
    repo.close()
  })

  it('직접 남긴 기록만 고치고 지울 수 있고, 고쳐도 기록 시각(같은 날 순서)은 그대로다', async () => {
    const { repo, p } = await setup()
    const ev = await addRecord(await ctxOf(repo, TODAY, t(1)), { productId: p.id }, { date: TODAY, text: '배송 완료' })
    const r = await updateRecord(await ctxOf(repo, TODAY, t(30)), ev.id, { date: '2026-12-15', text: '배송 완료\n문 앞 보관' })
    expect(r.changed).toBe(true)
    expect(r.event).toMatchObject({ date: '2026-12-15', title: '배송 완료', description: '문 앞 보관', createdAt: t(1) })
    expect((await updateRecord(await ctxOf(repo), ev.id, { date: '2026-12-15', text: '배송 완료\n문 앞 보관' })).changed).toBe(false)

    const system = (await repo.loadSnapshot()).events.find((e) => e.type === 'PRODUCT_CREATED')!
    await expect(updateRecord(await ctxOf(repo), system.id, { date: TODAY, text: '변경' })).rejects.toThrow('직접 남긴 기록만')
    await expect(deleteRecord(await ctxOf(repo), system.id)).rejects.toThrow('직접 남긴 기록만')
    await deleteRecord(await ctxOf(repo), ev.id)
    expect((await repo.loadSnapshot()).events.map((e) => e.type)).toEqual(['PRODUCT_CREATED'])
    repo.close()
  })
})

describe('UT-SVC-C-05 관리 건 삭제', () => {
  it('건·기록·후속 일정(과 그 기록)을 지우고, 첨부와 첨부 기록은 제품에 남긴다. 다른 건은 그대로', async () => {
    const { repo, p } = await setup()
    const c = await createCase(await ctxOf(repo), p.id, values('REPAIR', { title: '수리', openedDate: '2026-12-10' }))
    const keep = await createCase(await ctxOf(repo), p.id, values('INQUIRY', { title: '다른 문의' }))
    await changeCaseStatus(await ctxOf(repo), c.id, { status: 'IN_PROGRESS', date: TODAY, note: '', cost: '' })
    await addRecord(await ctxOf(repo), { productId: p.id, caseId: c.id }, { date: TODAY, text: '통화' })
    // 후속 일정 (관리 건에 연결)
    const ctx = await ctxOf(repo)
    const plan = planCreateDeadline(ctx, p.id, { type: 'CUSTOM_REMINDER', title: '입고 확인', dueDate: '2026-12-20', startDate: null, provider: '', note: '', repeat: null }, { caseId: c.id })
    await repo.commit(plan.changes, NOW)
    await createDeadline(await ctxOf(repo), p.id, { ...emptyDeadlineForm('RETURN_DEADLINE'), dueDate: '2026-12-20' })
    // Phase 4에서 만들어질 첨부와 첨부 기록을 직접 넣는다
    const a = attachment(p.id, 'file-1', { caseId: c.id, fileName: '수리 내역서.pdf' })
    const added = event(p.id, { caseId: c.id, type: 'ATTACHMENT_ADDED', title: '첨부: 수리 내역서.pdf', attachmentIds: [a.id] })
    await repo.commit({ put: { attachments: [a], events: [added] } }, NOW)

    const snap = await repo.loadSnapshot()
    expect(summarizeCaseDeletion(snap, c.id)).toEqual({ records: 4, followUps: 1, attachments: 1 })
    await deleteCase(await ctxOf(repo), c.id)
    const after = await repo.loadSnapshot()
    expect(after.cases.map((x) => x.id)).toEqual([keep.id])
    expect(after.deadlines.map((d) => d.type)).toEqual(['RETURN_DEADLINE'])
    expect(after.events.filter((e) => e.caseId === c.id)).toEqual([])
    expect(after.events.filter((e) => e.deadlineId === plan.deadline.id)).toEqual([])
    expect(after.attachments).toEqual([{ ...a, caseId: null }])
    expect(after.events.find((e) => e.id === added.id)).toMatchObject({ caseId: null, type: 'ATTACHMENT_ADDED' })
    expect(after.events.filter((e) => e.caseId === keep.id)).toHaveLength(1)
    await expect(deleteCase(await ctxOf(repo), c.id)).rejects.toBeInstanceOf(NotFoundError)
    repo.close()
  })
})

describe('UT-SVC-C-06 관리 건 화면 정보', () => {
  it('건·제품·후속 일정·이 건의 기록만 (구매 항목 없음)', async () => {
    const { repo, p } = await setup()
    const c = await createCase(await ctxOf(repo, TODAY, t(1)), p.id, values('REPAIR', { title: '수리', openedDate: '2026-12-10' }))
    await addRecord(await ctxOf(repo, TODAY, t(2)), { productId: p.id }, { date: '2026-12-11', text: '제품 기록' })
    await addRecord(await ctxOf(repo, TODAY, t(3)), { productId: p.id, caseId: c.id }, { date: '2026-12-11', text: '건 기록' })
    const d = getCaseDetail(await repo.loadSnapshot(), c.id)!
    expect(d.product.id).toBe(p.id)
    expect(d.timeline.map((i) => i.title)).toEqual(['수리 접수: 수리', '건 기록'])
    expect(getCaseDetail(await repo.loadSnapshot(), 'missing')).toBeNull()
    repo.close()
  })
})

describe('UT-SVC-C-07 상태 이력 순서 · 후속 일정 연결', () => {
  it('마지막 상태 변경보다 이른 날짜로는 바꿀 수 없다 (타임라인 순서와 상태 이력이 어긋나지 않게)', async () => {
    const { repo, p } = await setup()
    const c = await createCase(await ctxOf(repo), p.id, values('REPAIR', { title: '수리', openedDate: '2026-12-10' }))
    await changeCaseStatus(await ctxOf(repo), c.id, { status: 'WAITING', date: '2026-12-14', note: '', cost: '' })
    const err = await changeCaseStatus(await ctxOf(repo), c.id, { status: 'IN_PROGRESS', date: '2026-12-13', note: '', cost: '' }).catch((e: unknown) => e)
    expect((err as ValidationError).fields).toEqual({ date: '마지막 상태 변경일(2026.12.14)보다 이를 수 없습니다' })
    // 같은 날은 된다
    await expect(changeCaseStatus(await ctxOf(repo), c.id, { status: 'IN_PROGRESS', date: '2026-12-14', note: '', cost: '' })).resolves.toMatchObject({ status: 'IN_PROGRESS' })
    repo.close()
  })

  it('후속 일정은 같은 제품의 관리 건에만 연결되고, 등록 기록도 그 건에 붙는다', async () => {
    const { repo, p } = await setup()
    const other = await createProduct(await ctxOf(repo), form({ name: '키보드' }))
    const c = await createCase(await ctxOf(repo), p.id, values('REPAIR', { title: '수리' }))
    const d = await createDeadline(await ctxOf(repo), p.id, { ...emptyDeadlineForm('CUSTOM_REMINDER'), title: '수리품 찾기', dueDate: '2026-12-18' }, { caseId: c.id })
    expect(d.caseId).toBe(c.id)
    const snap = await repo.loadSnapshot()
    expect(snap.events.find((e) => e.deadlineId === d.id)).toMatchObject({ caseId: c.id, type: 'DEADLINE_CREATED' })
    expect(getCaseDetail(snap, c.id)!.followUps.map((x) => x.id)).toEqual([d.id])
    await expect(
      createDeadline(await ctxOf(repo), other.id, { ...emptyDeadlineForm('CUSTOM_REMINDER'), title: '엉뚱한 연결', dueDate: '2026-12-18' }, { caseId: c.id }),
    ).rejects.toBeInstanceOf(NotFoundError)
    expect((await repo.loadSnapshot()).deadlines).toHaveLength(1)
    repo.close()
  })
})

describe('UT-SVC-C-08 반품·교환 신청과 반품 마감 일정', () => {
  async function withReturn() {
    const { repo, p } = await setup()
    const d = await createDeadline(await ctxOf(repo), p.id, { ...emptyDeadlineForm('RETURN_DEADLINE'), dueDate: '2026-12-20' })
    return { repo, p, d }
  }

  it('신청 건을 만들며 열린 반품 마감 일정을 시작일 날짜로 처리 완료한다 (한 번에 저장, 건 기록 다음 순서)', async () => {
    const { repo, p, d } = await withReturn()
    const commit = vi.spyOn(repo, 'commit')
    const c = await createCase(await ctxOf(repo, TODAY, t(5)), p.id, values('EXCHANGE', { title: '불량 화소', openedDate: '2026-12-15' }), { resolveReturnDeadlines: true })
    expect(commit).toHaveBeenCalledTimes(1)
    const snap = await repo.loadSnapshot()
    expect(snap.deadlines.find((x) => x.id === d.id)).toMatchObject({ status: 'DONE', completedDate: '2026-12-15' })
    const done = snap.events.find((e) => e.type === 'DEADLINE_COMPLETED')!
    const opened = snap.events.find((e) => e.caseId === c.id)!
    expect(done).toMatchObject({ date: '2026-12-15', data: { status: 'DONE', note: '교환 신청과 함께 처리' } })
    expect(done.createdAt > opened.createdAt).toBe(true)
    repo.close()
  })

  it('준비 중 건이나 수리 건에는 쓸 수 없고, 처리할 일정이 없으면 건만 만든다', async () => {
    const { repo, p } = await withReturn()
    await expect(createCase(await ctxOf(repo), p.id, values('RETURN', { title: '준비', status: 'DRAFT' }), { resolveReturnDeadlines: true })).rejects.toBeInstanceOf(ValidationError)
    await expect(createCase(await ctxOf(repo), p.id, values('REPAIR', { title: '수리' }), { resolveReturnDeadlines: true })).rejects.toBeInstanceOf(ValidationError)
    expect((await repo.loadSnapshot()).cases).toEqual([])

    const { repo: repo2, p: p2 } = await setup()
    await createCase(await ctxOf(repo2), p2.id, values('RETURN', { title: '반품' }), { resolveReturnDeadlines: true })
    expect((await repo2.loadSnapshot()).cases).toHaveLength(1)
    repo.close()
    repo2.close()
  })

  it('준비 중이던 반품 건을 접수로 바꿀 때도 함께 처리할 수 있다. 기록 순서: 상태 변경 → 마감 처리 → 제품 수정', async () => {
    const { repo, p, d } = await withReturn()
    const c = await createCase(await ctxOf(repo), p.id, values('RETURN', { title: '색상 불량', status: 'DRAFT' }))
    expect((await repo.loadSnapshot()).deadlines[0].status).toBe('OPEN')
    await changeCaseStatus(await ctxOf(repo, TODAY, t(7)), c.id, { status: 'COMPLETED', date: TODAY, note: '', cost: '' }, { resolveReturnDeadlines: true, markProductReturned: true })
    const snap = await repo.loadSnapshot()
    expect(snap.deadlines.find((x) => x.id === d.id)?.status).toBe('DONE')
    expect(snap.products[0].status).toBe('RETURNED')
    // 같은 저장에서 만든 기록끼리도 기록 시각이 엄격히 증가해야 같은 날 안의 순서가 정해진다
    const at = (type: string) => snap.events.find((e) => e.type === type && e.createdAt >= t(7))!.createdAt
    expect(at('CASE_STATUS_CHANGED') < at('DEADLINE_COMPLETED')).toBe(true)
    expect(at('DEADLINE_COMPLETED') < at('PRODUCT_UPDATED')).toBe(true)
    repo.close()
  })
})
