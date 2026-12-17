// TC-12: 물건과 이력을 함께 찾는 검색, 필터·정렬 (Phase 6, R-11)
import { expect, test, type Page } from '@playwright/test'
import { BASE_URL, EARPHONE, registerProduct, startFresh } from './helpers'

async function addCaseRecord(page: Page, date: string, text: string) {
  await page.getByRole('button', { name: '기록 추가', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '상담·처리 기록 추가' })
  await dialog.getByLabel('날짜').fill(date)
  await dialog.getByLabel('내용').fill(text)
  await dialog.getByRole('button', { name: '기록' }).click()
  await expect(dialog).toBeHidden()
}

/** 이어폰(보증 30일 안에 만료), 공기청정기(1년 넘음·전자랜드), 수리 중인 모니터(상담 기록) */
async function threeProducts(page: Page) {
  await startFresh(page)
  await registerProduct(page, { ...EARPHONE, warrantyEndDate: '2027-01-05' })
  await registerProduct(page, { name: '공기청정기', category: '가전제품', purchaseDate: '2025-06-01', purchasePlace: '전자랜드' })
  await registerProduct(page, { name: '27인치 모니터', category: '전자기기', purchaseDate: '2026-10-02', purchasePlace: '전자상가' })
  await page.getByRole('region', { name: '보증 및 수리' }).getByRole('button', { name: '수리 접수' }).click()
  const form = page.getByRole('dialog', { name: '수리 접수' })
  await form.getByLabel('제목').fill('화면 깜빡임')
  await form.getByRole('button', { name: '만들기' }).click()
  await expect(page).toHaveURL(/#\/cases\//)
  await addCaseRecord(page, '2026-12-16', '서비스센터 통화\n패널 교체가 필요하다고 안내받음')
}

test('TC-12: 제품명·구매처·상담 내용으로 찾고, 이력에서 찾은 곳을 보여 주며, 상세에 다녀와도 결과가 그대로다', async ({ page }) => {
  await threeProducts(page)
  await page.goto(`${BASE_URL}/#/products`)
  const search = page.getByRole('searchbox', { name: '검색' })
  const cards = page.getByTestId('product-card')
  await expect(cards).toHaveCount(3)

  // 제품명(띄어쓰기 없이)·구매처는 물건 정보에서 찾는다
  await search.fill('무선이어폰')
  await expect(cards).toHaveCount(1)
  await expect(cards).toContainText('무선 이어폰')
  await search.fill('전자랜드')
  await expect(cards).toHaveCount(1)
  await expect(cards).toContainText('공기청정기')
  await expect(cards.getByTestId('history-match')).toHaveCount(0)

  // 상담 내용은 이력에서 찾고, 어디서 찾았는지와 찾은 글자를 보여 준다
  await search.fill('패널')
  await expect(cards).toHaveCount(1)
  await expect(cards).toContainText('27인치 모니터')
  const match = cards.getByTestId('history-match')
  await expect(match).toContainText('이력에서 일치 · 상담·처리 기록')
  await expect(match).toContainText('패널 교체가 필요하다고 안내받음')
  await expect(match.locator('mark')).toHaveText('패널')
  await expect(page.getByTestId('result-count')).toHaveText('1개 찾음 · 전체 3개')
  await expect(page).toHaveURL(/#\/products\?q=%ED%8C%A8%EB%84%90$/)

  // 자동 기록 문구로는 찾지 않는다 ('제품 등록'은 모든 물건에 있다)
  await search.fill('등록')
  await expect(page.getByText('조건에 맞는 물건이 없어요')).toBeVisible()

  // 상세에 다녀와도 같은 검색 결과
  await search.fill('패널')
  await cards.click()
  await expect(page.getByTestId('product-name')).toHaveText('27인치 모니터')
  await page.goBack()
  await expect(search).toHaveValue('패널')
  await expect(cards).toHaveCount(1)
})

test('TC-12 필터·정렬: 카테고리·구매일·구매처·관리 상태·보증을 조합하고, 결과가 없으면 필터를 초기화한다', async ({ page }) => {
  await threeProducts(page)
  await page.goto(`${BASE_URL}/#/products`)
  const cards = page.getByTestId('product-card')
  await page.getByRole('button', { name: '필터', exact: true }).click()
  const filters = page.getByRole('group', { name: '필터', exact: true })
  const applied = page.getByRole('group', { name: '적용한 필터' })

  // 카테고리 → 칩으로 해제
  await filters.getByLabel('카테고리').selectOption({ label: '가전제품' })
  await expect(cards).toHaveCount(1)
  await expect(cards).toContainText('공기청정기')
  await expect(page.getByRole('button', { name: '필터 1개 적용됨' })).toBeVisible()
  await applied.getByRole('button', { name: '카테고리: 가전제품 필터 해제' }).click()
  await expect(cards).toHaveCount(3)
  await expect(applied).toHaveCount(0)

  // 구매일: 1년 넘음, 기간 지정(시작·끝 포함)
  await filters.getByLabel('구매일').selectOption({ label: '1년 넘음' })
  await expect(cards).toHaveCount(1)
  await expect(cards).toContainText('공기청정기')
  await filters.getByLabel('구매일').selectOption({ label: '기간 지정' })
  await expect(cards).toHaveCount(3)
  await filters.getByLabel('시작').fill('2026-10-02')
  await filters.getByLabel('끝').fill('2026-12-08')
  await expect(cards).toHaveCount(2)
  await expect(applied).toContainText('구매일: 2026.10.02 ~ 2026.12.08')
  await filters.getByLabel('구매일').selectOption({ label: '전체' })

  // 관리 상태: 진행 중인 관리 건 / 보증: 30일 안에 만료
  await filters.getByLabel('관리 상태').selectOption({ label: '진행 중인 관리 건 있음' })
  await expect(cards).toHaveCount(1)
  await expect(cards).toContainText('27인치 모니터')
  await filters.getByLabel('관리 상태').selectOption({ label: '전체' })
  await filters.getByLabel('보증').selectOption({ label: '30일 안에 만료' })
  await expect(cards).toHaveCount(1)
  await expect(cards).toContainText('무선 이어폰')

  // 구매처까지 더하면 맞는 물건이 없다 → [필터 초기화]는 검색어와 필터를 모두 지운다
  await filters.getByLabel('구매처').selectOption({ label: '전자랜드 (1)' })
  await expect(page.getByText('조건에 맞는 물건이 없어요')).toBeVisible()
  await page.getByRole('button', { name: '필터 초기화' }).click()
  await expect(cards).toHaveCount(3)
  await expect(applied).toHaveCount(0)

  // 정렬: 보증 만료 임박순. 새로 고쳐도 조건이 남는다
  await page.getByLabel('정렬').selectOption({ label: '보증 만료 임박순' })
  await filters.getByLabel('카테고리').selectOption({ label: '전자기기' })
  await expect(cards).toHaveCount(2)
  await expect(cards.first()).toContainText('무선 이어폰')
  await page.reload()
  await expect(cards).toHaveCount(2)
  await expect(cards.first()).toContainText('무선 이어폰')
  await expect(page.getByLabel('정렬')).toHaveValue('warranty')
  await expect(page.getByRole('group', { name: '적용한 필터' })).toContainText('카테고리: 전자기기')

  // 메뉴의 [내 물건]은 조건 없는 목록
  await page.getByRole('navigation', { name: '주 메뉴' }).first().getByRole('link', { name: '내 물건' }).click()
  await expect(cards).toHaveCount(3)
  await expect(page.getByRole('group', { name: '적용한 필터' })).toHaveCount(0)
})
