// Phase 1 핵심 흐름: E2E-W01, TC-01, TC-02, E2E-V01, 삭제
import { expect, test } from '@playwright/test'
import { BASE_URL, EARPHONE, fillProductForm, registerProduct, startFresh } from './helpers'

test('E2E-W01 첫 방문: 소개 화면에서 관리 공간을 만들면 첫 등록 안내가 나온다', async ({ page }) => {
  await startFresh(page)
  await expect(page.getByRole('link', { name: '첫 물건 등록하기' })).toBeVisible()
  // 등록 전에는 의미 없는 통계 대신 할 일 안내만 보인다
  await expect(page.getByText('최근 등록한 물건')).toHaveCount(0)
  await page.goto(`${BASE_URL}/#/products`)
  await expect(page.getByText('아직 등록한 물건이 없어요')).toBeVisible()
})

test('TC-01 제품 등록: 저장 후 상세·대시보드·목록에 나온다', async ({ page }) => {
  await startFresh(page)
  await page.getByRole('link', { name: '첫 물건 등록하기' }).click()
  await fillProductForm(page, EARPHONE)
  await page.getByRole('button', { name: '등록하기' }).click()

  await expect(page.getByRole('status').filter({ hasText: '물건을 등록했습니다' })).toBeVisible()
  await expect(page.getByTestId('product-name')).toHaveText('무선 이어폰')
  const info = page.getByTestId('purchase-info')
  await expect(info).toContainText('2026.12.08 (화)')
  await expect(info).toContainText('159,000원')
  await expect(info).toContainText('온라인 쇼핑몰')
  // 타임라인: 구매(12/08) → 등록(오늘)
  const timeline = page.getByTestId('timeline').locator('li')
  await expect(timeline).toHaveCount(2)
  await expect(timeline.nth(0)).toHaveAttribute('data-type', 'PURCHASE_REGISTERED')
  await expect(timeline.nth(1)).toHaveAttribute('data-type', 'PRODUCT_CREATED')

  await page.goto(`${BASE_URL}/#/`)
  await expect(page.getByRole('heading', { name: '오늘 확인할 일' })).toBeVisible()
  await expect(page.getByTestId('product-row').filter({ hasText: '무선 이어폰' })).toBeVisible()
  await expect(page.getByTestId('recent-activity')).toContainText('무선 이어폰')

  await page.goto(`${BASE_URL}/#/products`)
  await expect(page.getByTestId('product-card')).toHaveCount(1)
  await page.getByTestId('product-card').click()
  await expect(page.getByTestId('product-name')).toHaveText('무선 이어폰')
})

test('TC-02 제품 수정: 바뀐 값이 상세와 타임라인에 반영된다', async ({ page }) => {
  await startFresh(page)
  await registerProduct(page, EARPHONE)

  await page.getByRole('link', { name: '수정' }).click()
  await expect(page.getByRole('heading', { name: '물건 정보 수정' })).toBeVisible()
  await expect(page.getByLabel('구매가격')).toHaveValue('159,000')
  await page.getByLabel('구매가격').fill('149000')
  await page.getByLabel('상태').selectOption({ label: '보관 중' })
  await page.getByRole('button', { name: '변경 내용 저장' }).click()

  await expect(page.getByRole('status').filter({ hasText: '변경 내용을 저장했습니다' })).toBeVisible()
  await expect(page.getByTestId('purchase-info')).toContainText('149,000원')
  await expect(page.getByText('보관 중').first()).toBeVisible()
  // 타임라인 순서: 구매(12/08) → 등록 → 수정 (같은 날은 기록 시각 순)
  await expect(page.locator('[data-testid="timeline"] li')).toHaveCount(3)
  expect(await page.locator('[data-testid="timeline"] li').evaluateAll((els) => els.map((e) => e.getAttribute('data-type')))).toEqual([
    'PURCHASE_REGISTERED',
    'PRODUCT_CREATED',
    'PRODUCT_UPDATED',
  ])
  const updated = page.locator('[data-testid="timeline"] li[data-type="PRODUCT_UPDATED"]')
  await expect(updated).toContainText('구매가격: 159,000원 → 149,000원')
  await expect(updated).toContainText('상태: 사용 중 → 보관 중')

  // 아무것도 바꾸지 않고 저장하면 기록을 남기지 않는다
  await page.getByRole('link', { name: '수정' }).click()
  await page.getByRole('button', { name: '변경 내용 저장' }).click()
  await expect(page.getByRole('status').filter({ hasText: '변경된 내용이 없습니다' })).toBeVisible()
  await expect(page.locator('[data-testid="timeline"] li[data-type="PRODUCT_UPDATED"]')).toHaveCount(1)
})

test('E2E-V01 잘못된 입력: 오류를 보여 주고 저장하지 않는다', async ({ page }) => {
  await startFresh(page)
  await page.goto(`${BASE_URL}/#/products/new`)

  await page.getByRole('button', { name: '등록하기' }).click()
  await expect(page.getByText('제품명을 입력하세요')).toBeVisible()
  await expect(page.getByRole('alert').filter({ hasText: '입력값 1개를 확인해 주세요' })).toBeVisible()
  await expect(page.getByLabel('제품명')).toBeFocused()
  await expect(page.getByLabel('제품명')).toHaveAttribute('aria-invalid', 'true')

  await fillProductForm(page, { name: '키보드', purchaseDate: '2026-12-20', purchasePrice: '12만원' })
  await expect(page.getByText('제품명을 입력하세요')).toHaveCount(0) // 고치면 바로 사라진다
  await page.getByRole('button', { name: '등록하기' }).click()
  await expect(page.getByText('구매일이 오늘 이후입니다. 날짜를 확인하세요')).toBeVisible()
  await expect(page.getByText('숫자만 입력하세요')).toBeVisible()
  await expect(page.getByLabel('구매일')).toBeFocused()

  await page.getByLabel('구매가격').fill('-3000')
  await page.getByRole('button', { name: '등록하기' }).click()
  await expect(page.getByText('0 이상의 금액을 입력하세요')).toBeVisible()

  // 저장되지 않았는지 확인
  await page.goto(`${BASE_URL}/#/products`)
  await expect(page.getByText('아직 등록한 물건이 없어요')).toBeVisible()
})

test('삭제: 연결 데이터 안내 후 확인해야 지워지고, 취소하면 그대로다', async ({ page }) => {
  await startFresh(page)
  await registerProduct(page, EARPHONE)
  const detailUrl = page.url()

  await page.getByRole('button', { name: '삭제' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('물건을 삭제할까요?')
  await expect(dialog).toContainText('되돌릴 수 없습니다')
  await expect(dialog).toContainText('타임라인 기록 1개')
  await dialog.getByRole('button', { name: '취소' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByTestId('product-name')).toHaveText('무선 이어폰')

  await page.getByRole('button', { name: '삭제' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '삭제' }).click()
  await expect(page.getByRole('status').filter({ hasText: "'무선 이어폰'을 삭제했습니다" })).toBeVisible()
  await expect(page.getByText('아직 등록한 물건이 없어요')).toBeVisible()

  // 삭제 후 뒤로 가기는 삭제된 화면이 아니라 그 전 화면으로 간다 (기록을 교체하므로)
  await page.goBack()
  await expect(page.getByRole('heading', { name: '오늘 확인할 일' })).toBeVisible()
  // 삭제된 물건 주소로 직접 들어오면 안내 화면
  await page.goto(detailUrl)
  await expect(page.getByRole('heading', { name: '찾을 수 없어요' })).toBeVisible()
  await expect(page.getByText('이 물건을 찾을 수 없습니다. 삭제되었거나 다른 탭에서 삭제되었을 수 있습니다.')).toBeVisible()
  // 없는 주소는 삭제 안내 없이 주소를 확인하라고 한다
  await page.goto(`${BASE_URL}/#/nowhere`)
  await expect(page.getByText('요청한 화면을 찾을 수 없습니다. 주소가 바르게 입력되었는지 확인하세요.', { exact: true })).toBeVisible()
})

test('검색과 보기 방식', async ({ page }) => {
  await startFresh(page)
  await registerProduct(page, EARPHONE)
  await registerProduct(page, { name: '기계식 키보드', brand: '로지텍', purchaseDate: '2025-11-02' })
  await page.goto(`${BASE_URL}/#/products`)
  await expect(page.getByTestId('product-card')).toHaveCount(2)

  await page.getByRole('searchbox', { name: '검색' }).fill('로지텍')
  await expect(page.getByTestId('product-card')).toHaveCount(1)
  await expect(page.getByTestId('product-card')).toContainText('기계식 키보드')
  await page.getByRole('searchbox', { name: '검색' }).fill('없는물건')
  await expect(page.getByText('조건에 맞는 물건이 없어요')).toBeVisible()
  await page.getByRole('button', { name: '검색어 지우기' }).click()
  await expect(page.getByTestId('product-card')).toHaveCount(2)

  await page.getByRole('button', { name: '목록으로 보기' }).click()
  await expect(page.getByTestId('product-row')).toHaveCount(2)
  await page.reload()
  await expect(page.getByTestId('product-row')).toHaveCount(2) // 보기 방식 기억
})
