// 모바일(Pixel 7) 핵심 흐름: 하단 메뉴의 + 로 등록 → 상세 → 수정 → 목록
import { expect, test } from '@playwright/test'
import { BASE_URL, EARPHONE, fillProductForm, startFresh } from './helpers'

test('모바일 핵심 흐름: 등록·수정이 하단 메뉴에 가리지 않고 동작한다', async ({ page }) => {
  await startFresh(page)
  const bottomNav = page.getByRole('navigation', { name: '주 메뉴' }).last()
  await expect(bottomNav).toBeVisible()
  await bottomNav.getByRole('link', { name: '물건 등록' }).click()
  await expect(page.getByRole('heading', { name: '물건 등록', exact: true })).toBeVisible()

  await fillProductForm(page, EARPHONE)
  // 저장 버튼 영역이 하단 메뉴와 겹치지 않는다
  const submit = page.getByRole('button', { name: '등록하기' })
  await expect(submit).toBeInViewport()
  const [btn, nav] = await Promise.all([submit.boundingBox(), bottomNav.boundingBox()])
  expect(btn!.y + btn!.height).toBeLessThanOrEqual(nav!.y)
  await submit.click()

  await expect(page.getByTestId('product-name')).toHaveText('무선 이어폰')
  await expect(page.getByTestId('purchase-info')).toContainText('159,000원')
  await page.getByRole('link', { name: '수정' }).click()
  await page.getByLabel('구매처').fill('동네 전자상가')
  await page.getByLabel('구매가격').fill('149000')
  await page.getByRole('button', { name: '변경 내용 저장' }).click()
  await expect(page.getByTestId('purchase-info')).toContainText('동네 전자상가')

  // 모바일 Chrome은 내용이 넘치면 레이아웃 뷰포트(innerWidth)까지 넓히므로 기기 너비와 직접 비교한다
  const deviceWidth = page.viewportSize()!.width
  const noHorizontalOverflow = async () => (await page.evaluate(() => document.documentElement.scrollWidth)) <= deviceWidth
  expect(await noHorizontalOverflow()).toBe(true)
  // 긴 변경 요약이 있는 최근 활동에서도 화면이 옆으로 넘치지 않는다
  await bottomNav.getByRole('link', { name: '대시보드' }).click()
  await expect(page.getByTestId('recent-activity')).toContainText('구매가격: 159,000원 → 149,000원 / 구매처: 온라인 쇼핑몰 → 동네 전자상가')
  expect(await noHorizontalOverflow()).toBe(true)

  await bottomNav.getByRole('link', { name: '내 물건' }).click()
  await expect(page).toHaveURL(`${BASE_URL}/#/products`)
  await expect(page.getByTestId('product-card')).toHaveCount(1)
  expect(await noHorizontalOverflow()).toBe(true)
})
