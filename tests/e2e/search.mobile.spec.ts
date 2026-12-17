// 모바일(Pixel 7) 검색·필터: 필터 패널을 열고 고른 뒤 결과로 돌아가며, 누름 영역과 화면 너비가 지켜진다 (Phase 6, R-11·R-13)
import { expect, test } from '@playwright/test'
import { EARPHONE, registerProduct, startFresh } from './helpers'

test('모바일 검색·필터: 고른 뒤 [결과 n개 보기]로 돌아오고, 칩과 보기 버튼은 44px 이상이며 옆으로 넘치지 않는다', async ({ page }) => {
  await startFresh(page)
  await registerProduct(page, EARPHONE)
  await registerProduct(page, { name: '공기청정기 대용량 거실용 프리미엄 에디션', category: '가전제품', purchaseDate: '2025-06-01', purchasePlace: '전자랜드' })

  const bottomNav = page.getByRole('navigation', { name: '주 메뉴' }).last()
  await bottomNav.getByRole('link', { name: '내 물건' }).click()
  const cards = page.getByTestId('product-card')
  await expect(cards).toHaveCount(2)
  const deviceWidth = page.viewportSize()!.width
  const noOverflow = async () => (await page.evaluate(() => document.documentElement.scrollWidth)) <= deviceWidth

  await page.getByRole('searchbox', { name: '검색' }).fill('전자랜드')
  await expect(cards).toHaveCount(1)
  await page.getByRole('searchbox', { name: '검색' }).fill('')
  await expect(cards).toHaveCount(2)

  const toggle = page.getByRole('button', { name: '필터', exact: true })
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  const filters = page.getByRole('group', { name: '필터', exact: true })
  await filters.getByLabel('카테고리', { exact: true }).selectOption({ label: '가전제품' })
  expect(await noOverflow()).toBe(true)
  const back = filters.getByRole('button', { name: '결과 1개 보기' })
  await back.scrollIntoViewIfNeeded()
  await expect(back).toBeInViewport()
  await back.click()

  // 패널이 닫히고 포커스는 필터 버튼으로 돌아오며, 고른 필터는 칩으로 남는다
  await expect(filters).toBeHidden()
  await expect(page.getByRole('button', { name: /^필터 1개 적용됨$/ })).toBeFocused()
  const chip = page.getByRole('button', { name: '카테고리: 가전제품 필터 해제' })
  await expect(chip).toBeVisible()
  await expect(cards).toHaveCount(1)
  await expect(cards.first()).toContainText('공기청정기')

  const heights = async () =>
    Promise.all([chip, page.getByRole('button', { name: '카드로 보기' }), page.getByRole('button', { name: '목록으로 보기' })].map(async (l) => (await l.boundingBox())!))
  for (const box of await heights()) {
    expect(box.height).toBeGreaterThanOrEqual(44)
    expect(box.width).toBeGreaterThanOrEqual(44)
  }
  expect(await noOverflow()).toBe(true)

  await page.getByRole('button', { name: '목록으로 보기' }).click()
  await expect(page.getByTestId('product-row')).toHaveCount(1)
  expect(await noOverflow()).toBe(true)

  await chip.click()
  await expect(page.getByTestId('product-row')).toHaveCount(2)
})
