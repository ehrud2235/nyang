import { expect, type BrowserContext, type Page } from '@playwright/test'

/** 테스트 기준 시각: 2026-12-16(수) 10:00 KST */
export const FIXED_NOW = new Date('2026-12-16T10:00:00+09:00')
export const BASE_URL = 'http://localhost:5180'

/** 기준 시각에서 시작해 실제 속도로 흐르는 시계 (기록 시각이 서로 달라야 같은 날 기록의 순서가 결정된다) */
export async function fixClock(target: Page | BrowserContext, at: Date = FIXED_NOW) {
  await target.clock.install({ time: at })
}

/** 첫 방문 → 관리 공간 만들기 → 대시보드 */
export async function startFresh(page: Page, workspaceName = '내 물건', at: Date = FIXED_NOW) {
  await fixClock(page, at)
  await page.goto(`${BASE_URL}/#/`)
  await expect(page.getByRole('heading', { name: '내 관리 공간 만들기' })).toBeVisible()
  await page.getByLabel('공간 이름').fill(workspaceName)
  await page.getByRole('button', { name: '시작하기' }).click()
  await expect(page.getByRole('heading', { name: '첫 물건을 등록해 보세요' })).toBeVisible()
}

export interface ProductInput {
  name: string
  category?: string
  brand?: string
  modelName?: string
  serialNumber?: string
  purchaseDate?: string
  purchasePrice?: string
  purchasePlace?: string
  description?: string
  /** 등록 폼의 '반품 마감일·보증 기간' 칸 */
  returnDueDate?: string
  warrantyStartDate?: string
  warrantyEndDate?: string
  warrantyProvider?: string
}

export async function fillProductForm(page: Page, p: ProductInput) {
  await page.getByLabel('제품명').fill(p.name)
  if (p.category) await page.getByLabel('카테고리').selectOption({ label: p.category })
  if (p.brand !== undefined) await page.getByLabel('제조사').fill(p.brand)
  if (p.modelName !== undefined) await page.getByLabel('모델명').fill(p.modelName)
  if (p.serialNumber !== undefined) await page.getByLabel('시리얼 번호').fill(p.serialNumber)
  if (p.purchaseDate !== undefined) await page.getByLabel('구매일').fill(p.purchaseDate)
  if (p.purchasePrice !== undefined) await page.getByLabel('구매가격').fill(p.purchasePrice)
  if (p.purchasePlace !== undefined) await page.getByLabel('구매처').fill(p.purchasePlace)
  if (p.description !== undefined) await page.getByLabel('메모').fill(p.description)
  if (p.returnDueDate !== undefined) await page.getByLabel('반품 마감일').fill(p.returnDueDate)
  if (p.warrantyStartDate !== undefined) await page.getByLabel('보증 시작일').fill(p.warrantyStartDate)
  if (p.warrantyEndDate !== undefined) await page.getByLabel('보증 종료일').fill(p.warrantyEndDate)
  if (p.warrantyProvider !== undefined) await page.getByLabel('보증 제공').fill(p.warrantyProvider)
}

/** 알림(토스트) */
export function toast(page: Page, text: string) {
  return page.getByRole('status').filter({ hasText: text })
}

/** 타임라인 항목 종류 (화면 순서) */
export function timelineTypes(page: Page) {
  return page.locator('[data-testid="timeline"] li').evaluateAll((els) => els.map((e) => e.getAttribute('data-type')))
}

/** 등록 화면에서 입력하고 저장 → 상세 화면 */
export async function registerProduct(page: Page, p: ProductInput) {
  await page.goto(`${BASE_URL}/#/products/new`)
  await expect(page.getByRole('heading', { name: '물건 등록', exact: true })).toBeVisible()
  await fillProductForm(page, p)
  await page.getByRole('button', { name: '등록하기' }).click()
  await expect(page.getByTestId('product-name')).toHaveText(p.name)
}

export const EARPHONE: ProductInput = {
  name: '무선 이어폰',
  category: '전자기기',
  purchaseDate: '2026-12-08',
  purchasePrice: '159000',
  purchasePlace: '온라인 쇼핑몰',
}
