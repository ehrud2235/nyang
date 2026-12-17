// Product Management (설계서 5-1): createProduct, updateProduct, deleteProduct, getProductDetail, searchProducts
import { formatDate } from '../domain/dates'
import { NotFoundError, ValidationError } from '../domain/errors'
import { newId } from '../domain/ids'
import { CATEGORY_LABEL, PRODUCT_FIELD_LABEL, PRODUCT_STATUS_LABEL, formatWon } from '../domain/labels'
import { searchProducts as searchProductsInSnapshot, type ProductQuery, type ProductSearchResult } from '../domain/search'
import { buildTimeline, type TimelineItem } from '../domain/timeline'
import type { Attachment, Deadline, Product, ServiceCase, Snapshot, TimelineEvent } from '../domain/types'
import {
  validateProduct,
  validateRegistration,
  type ProductFields,
  type ProductFormValues,
  type RegistrationExtras,
} from '../domain/validation'
import type { ChangeSet } from '../data/repository'
import { planAddAttachments, type FileBatch } from './attachmentService'
import { mergeChanges } from './changes'
import { makeEvent, type ServiceContext } from './context'
import { planCreateDeadline } from './deadlineService'

export interface ProductPlan {
  product: Product
  changes: ChangeSet
}

function requireValid(values: ProductFormValues, today: string): ProductFields {
  const r = validateProduct(values, today)
  if (!r.ok) throw new ValidationError(r.errors)
  return r.value
}

export function planCreateProduct(ctx: ServiceContext, values: ProductFormValues): ProductPlan {
  const fields = requireValid(values, ctx.today)
  const product: Product = { id: newId(), ...fields, createdAt: ctx.now, updatedAt: ctx.now }
  const created = makeEvent(
    {
      productId: product.id,
      type: 'PRODUCT_CREATED',
      date: ctx.today,
      title: '제품 등록',
      description: CATEGORY_LABEL[product.category],
    },
    ctx.now,
  )
  return { product, changes: { put: { products: [product], events: [created] } } }
}

export async function createProduct(ctx: ServiceContext, values: ProductFormValues): Promise<Product> {
  const plan = planCreateProduct(ctx, values)
  await ctx.repo.commit(plan.changes, ctx.now)
  return plan.product
}

/**
 * 등록 폼 저장: 제품 + (입력했다면) 반품 마감일·보증 기간 + 증빙 파일을 한 트랜잭션으로 만든다.
 * 제품·일정 입력 오류를 한 번에 모아 보여 준다. 기록 순서: 등록 → 반품 마감 → 보증 → 첨부.
 */
export async function registerProduct(ctx: ServiceContext, values: ProductFormValues, extras: RegistrationExtras, files?: FileBatch): Promise<Product> {
  const check = validateRegistration(values, extras, ctx.today)
  if (!check.ok) throw new ValidationError(check.errors)
  const plan = planCreateProduct(ctx, values)
  const parts: ChangeSet[] = [plan.changes]
  let offset = 1
  for (const fields of [check.value.deadlines.returnDeadline, check.value.deadlines.warranty]) {
    if (fields) parts.push(planCreateDeadline(ctx, plan.product.id, fields, { eventOffsetMs: offset++ }).changes)
  }
  if (files && files.files.length > 0) {
    parts.push(planAddAttachments(ctx, { productId: plan.product.id }, files.files, { kind: files.kind, note: files.note, newProduct: true, eventOffsetMs: offset++ }).changes)
  }
  await ctx.repo.commit(mergeChanges(...parts), ctx.now)
  return plan.product
}

const TRACKED_FIELDS: (keyof ProductFields)[] = [
  'name',
  'brand',
  'modelName',
  'serialNumber',
  'category',
  'purchaseDate',
  'purchasePrice',
  'purchasePlace',
  'description',
  'status',
]

export interface FieldChange {
  field: string
  from: string | number | null
  to: string | number | null
}

export function diffProduct(before: Product, after: ProductFields): FieldChange[] {
  return TRACKED_FIELDS.filter((k) => before[k] !== after[k]).map((k) => ({
    field: k,
    from: before[k],
    to: after[k],
  }))
}

/** 변경 내용을 사람이 읽는 문장으로: "구매가격: 159,000원 → 149,000원" */
export function describeChange(c: FieldChange): string {
  const show = (v: string | number | null): string => {
    if (v === null || v === '') return '없음'
    if (c.field === 'purchasePrice' && typeof v === 'number') return formatWon(v)
    if (c.field === 'purchaseDate') return formatDate(String(v), false)
    if (c.field === 'category') return CATEGORY_LABEL[v as keyof typeof CATEGORY_LABEL] ?? String(v)
    if (c.field === 'status') return PRODUCT_STATUS_LABEL[v as keyof typeof PRODUCT_STATUS_LABEL] ?? String(v)
    if (c.field === 'description') return String(v).length > 30 ? `${String(v).slice(0, 30)}…` : String(v)
    return String(v)
  }
  const label = PRODUCT_FIELD_LABEL[c.field] ?? c.field
  return `${label}: ${show(c.from)} → ${show(c.to)}`
}

export interface UpdatePlan extends ProductPlan {
  diff: FieldChange[]
}

export function planUpdateProduct(ctx: ServiceContext, id: string, values: ProductFormValues): UpdatePlan {
  const before = ctx.snapshot.products.find((p) => p.id === id)
  if (!before) throw new NotFoundError()
  const fields = requireValid(values, ctx.today)
  const diff = diffProduct(before, fields)
  const product: Product = { ...before, ...fields, updatedAt: diff.length ? ctx.now : before.updatedAt }
  if (diff.length === 0) return { product, diff, changes: {} }
  const event = makeEvent(
    {
      productId: id,
      type: 'PRODUCT_UPDATED',
      date: ctx.today,
      title: '정보 수정',
      description: diff.map(describeChange).join('\n'),
      data: { changes: diff },
    },
    ctx.now,
  )
  return { product, diff, changes: { put: { products: [product], events: [event] } } }
}

export async function updateProduct(ctx: ServiceContext, id: string, values: ProductFormValues): Promise<UpdatePlan> {
  const plan = planUpdateProduct(ctx, id, values)
  if (plan.diff.length > 0) await ctx.repo.commit(plan.changes, ctx.now)
  return plan
}

export interface DeletionSummary {
  deadlines: number
  cases: number
  events: number
  attachments: number
  fileBytes: number
}

export function summarizeProductDeletion(snapshot: Snapshot, id: string): DeletionSummary {
  const attachments = snapshot.attachments.filter((a) => a.productId === id)
  return {
    deadlines: snapshot.deadlines.filter((d) => d.productId === id).length,
    cases: snapshot.cases.filter((c) => c.productId === id).length,
    events: snapshot.events.filter((e) => e.productId === id).length,
    attachments: attachments.length,
    fileBytes: attachments.reduce((sum, a) => sum + a.fileSize, 0),
  }
}

/** 제품과 연결된 모든 데이터를 한 트랜잭션으로 삭제 (DATA_MODEL §3) */
export function planDeleteProduct(ctx: ServiceContext, id: string): ChangeSet {
  const s = ctx.snapshot
  if (!s.products.some((p) => p.id === id)) throw new NotFoundError()
  const attachments = s.attachments.filter((a) => a.productId === id)
  return {
    delete: {
      products: [id],
      deadlines: s.deadlines.filter((d) => d.productId === id).map((d) => d.id),
      cases: s.cases.filter((c) => c.productId === id).map((c) => c.id),
      events: s.events.filter((e) => e.productId === id).map((e) => e.id),
      attachments: attachments.map((a) => a.id),
      files: attachments.map((a) => a.fileRef),
    },
  }
}

export async function deleteProduct(ctx: ServiceContext, id: string): Promise<void> {
  await ctx.repo.commit(planDeleteProduct(ctx, id), ctx.now)
}

export interface ProductDetail {
  product: Product
  deadlines: Deadline[]
  cases: ServiceCase[]
  events: TimelineEvent[]
  attachments: Attachment[]
  timeline: TimelineItem[]
}

export function getProductDetail(snapshot: Snapshot, id: string): ProductDetail | null {
  const product = snapshot.products.find((p) => p.id === id)
  if (!product) return null
  const events = snapshot.events.filter((e) => e.productId === id)
  return {
    product,
    deadlines: snapshot.deadlines.filter((d) => d.productId === id),
    cases: snapshot.cases.filter((c) => c.productId === id),
    events,
    attachments: snapshot.attachments.filter((a) => a.productId === id),
    timeline: buildTimeline(product, events),
  }
}

export function searchProducts(snapshot: Snapshot, query: ProductQuery, today: string): ProductSearchResult[] {
  return searchProductsInSnapshot(snapshot, query, today)
}
