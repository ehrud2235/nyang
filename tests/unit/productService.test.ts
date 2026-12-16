// UT-SVC-P: 제품 서비스 (R-01 등록, R-02 수정, R-03 삭제)
import { describe, expect, it } from 'vitest'
import { NotFoundError, ValidationError } from '../../src/domain/errors'
import {
  createProduct,
  deleteProduct,
  describeChange,
  getProductDetail,
  summarizeProductDeletion,
  updateProduct,
} from '../../src/services/productService'
import { productToForm } from '../../src/domain/validation'
import { renameWorkspace } from '../../src/services/workspaceService'
import { NOW, TODAY, attachment, ctxOf, deadline, event, form, freshRepo, serviceCase } from './helpers'

describe('UT-SVC-P-01 등록', () => {
  it('제품과 등록 기록을 함께 저장한다', async () => {
    const repo = await freshRepo()
    const p = await createProduct(
      await ctxOf(repo),
      form({ name: '무선 이어폰', category: 'ELECTRONICS', purchaseDate: '2026-12-08', purchasePrice: '159,000', purchasePlace: '온라인 쇼핑몰' }),
    )
    const snap = await repo.loadSnapshot()
    expect(snap.products).toEqual([p])
    expect(p).toMatchObject({ name: '무선 이어폰', purchasePrice: 159000, purchaseDate: '2026-12-08', status: 'IN_USE', createdAt: NOW, updatedAt: NOW })
    expect(snap.events).toHaveLength(1)
    expect(snap.events[0]).toMatchObject({ productId: p.id, type: 'PRODUCT_CREATED', date: TODAY, origin: 'SYSTEM' })
    repo.close()
  })

  it('잘못된 입력이면 저장하지 않고 필드별 오류를 던진다', async () => {
    const repo = await freshRepo()
    const err = await createProduct(await ctxOf(repo), form({ name: ' ', purchasePrice: 'abc' })).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ValidationError)
    expect(Object.keys((err as ValidationError).fields).sort()).toEqual(['name', 'purchasePrice'])
    expect((await repo.loadSnapshot()).products).toEqual([])
    repo.close()
  })
})

describe('UT-SVC-P-02 수정', () => {
  it('바뀐 항목만 기록하고 수정 시각을 갱신한다', async () => {
    const repo = await freshRepo()
    const p = await createProduct(await ctxOf(repo), form({ name: '키보드', purchasePrice: '159000' }))
    const later = '2026-12-16T05:00:00.000Z'
    const plan = await updateProduct(await ctxOf(repo, TODAY, later), p.id, { ...productToForm(p), purchasePrice: '149,000', brand: '로지텍' })
    expect(plan.diff.map((d) => d.field).sort()).toEqual(['brand', 'purchasePrice'])

    const snap = await repo.loadSnapshot()
    expect(snap.products[0]).toMatchObject({ purchasePrice: 149000, brand: '로지텍', createdAt: NOW, updatedAt: later })
    const updated = snap.events.find((e) => e.type === 'PRODUCT_UPDATED')!
    expect(updated.description).toContain('구매가격: 159,000원 → 149,000원')
    expect(updated.description).toContain('제조사: 없음 → 로지텍')
    repo.close()
  })

  it('바뀐 것이 없으면 아무것도 저장하지 않는다', async () => {
    const repo = await freshRepo()
    const p = await createProduct(await ctxOf(repo), form({ name: '키보드' }))
    const before = await repo.loadSnapshot()
    const plan = await updateProduct(await ctxOf(repo, TODAY, '2026-12-16T09:00:00.000Z'), p.id, productToForm(p))
    expect(plan.diff).toEqual([])
    const after = await repo.loadSnapshot()
    expect(after.events).toHaveLength(1)
    expect(after.activity.lastModifiedAt).toBe(before.activity.lastModifiedAt)
    expect(after.products[0]!.updatedAt).toBe(NOW)
    repo.close()
  })

  it('없는 제품을 수정하면 NotFoundError', async () => {
    const repo = await freshRepo()
    await expect(updateProduct(await ctxOf(repo), 'missing', form({ name: 'a' }))).rejects.toBeInstanceOf(NotFoundError)
    repo.close()
  })

  it('변경 설명 문장', () => {
    expect(describeChange({ field: 'status', from: 'IN_USE', to: 'SOLD' })).toBe('상태: 사용 중 → 판매·양도')
    expect(describeChange({ field: 'purchaseDate', from: null, to: '2026-12-08' })).toBe('구매일: 없음 → 2026.12.08')
  })
})

describe('UT-SVC-P-03 삭제', () => {
  it('연결된 일정·관리 건·기록·첨부·파일을 함께 지우고 다른 제품은 건드리지 않는다', async () => {
    const repo = await freshRepo()
    const target = await createProduct(await ctxOf(repo), form({ name: '모니터' }))
    const other = await createProduct(await ctxOf(repo), form({ name: '이어폰' }))
    const c = serviceCase(target.id)
    await repo.commit(
      {
        put: {
          deadlines: [deadline(target.id), deadline(other.id)],
          cases: [c],
          events: [event(target.id, { caseId: c.id }), event(other.id)],
          attachments: [attachment(target.id, 'f-target', { fileSize: 1200 }), attachment(other.id, 'f-other')],
          files: [
            { id: 'f-target', blob: new Blob(['a']) },
            { id: 'f-other', blob: new Blob(['b']) },
          ],
        },
      },
      NOW,
    )

    const summary = summarizeProductDeletion(await repo.loadSnapshot(), target.id)
    expect(summary).toEqual({ deadlines: 1, cases: 1, events: 2, attachments: 1, fileBytes: 1200 })

    await deleteProduct(await ctxOf(repo), target.id)
    const snap = await repo.loadSnapshot()
    expect(snap.products.map((p) => p.name)).toEqual(['이어폰'])
    for (const list of [snap.deadlines, snap.events, snap.attachments]) {
      expect(list.every((r) => r.productId === other.id)).toBe(true)
    }
    expect(snap.cases).toEqual([])
    expect(await repo.getFile('f-target')).toBeNull()
    expect(await repo.getFile('f-other')).not.toBeNull()
    repo.close()
  })

  it('없는 제품은 삭제할 수 없다', async () => {
    const repo = await freshRepo()
    await expect(deleteProduct(await ctxOf(repo), 'missing')).rejects.toBeInstanceOf(NotFoundError)
    repo.close()
  })
})

describe('UT-SVC-P-04 상세 조회', () => {
  it('타임라인에 구매 → 등록 → 수정 순으로 나온다', async () => {
    const repo = await freshRepo()
    const p = await createProduct(await ctxOf(repo), form({ name: '이어폰', purchaseDate: '2026-12-08', purchasePrice: '159000' }))
    await updateProduct(await ctxOf(repo, TODAY, '2026-12-16T05:00:00.000Z'), p.id, { ...productToForm(p), purchasePlace: '전자상가' })
    const detail = getProductDetail(await repo.loadSnapshot(), p.id)!
    expect(detail.timeline.map((i) => i.type)).toEqual(['PURCHASE_REGISTERED', 'PRODUCT_CREATED', 'PRODUCT_UPDATED'])
    expect(detail.timeline[0]!.description).toBe('전자상가 · 159,000원')
    expect(getProductDetail(await repo.loadSnapshot(), 'missing')).toBeNull()
    repo.close()
  })
})

describe('UT-SVC-W-01 관리 공간 이름 바꾸기', () => {
  it('앞뒤 공백을 정리해 저장하고, 빈 이름·40자 초과는 거부한다', async () => {
    const repo = await freshRepo()
    const ws = await renameWorkspace(await ctxOf(repo), '  우리 집 물건 ')
    expect(ws.name).toBe('우리 집 물건')
    expect((await repo.loadSnapshot()).workspace).toMatchObject({ name: '우리 집 물건', kind: 'PERSONAL', schemaVersion: 1 })
    for (const bad of ['', '   ', '가'.repeat(41)]) {
      await expect(renameWorkspace(await ctxOf(repo), bad)).rejects.toBeInstanceOf(ValidationError)
    }
    expect((await repo.loadSnapshot()).workspace.name).toBe('우리 집 물건')
    repo.close()
  })
})

