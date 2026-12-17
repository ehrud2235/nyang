// 모바일(Pixel 7) 핵심 흐름: 하단 메뉴의 + 로 등록 → 상세 → 수정 → 목록, 반품 마감 처리·관리 센터, 수리 접수·상태 변경, 첨부·보관함·유지보수
import { expect, test } from '@playwright/test'
import { RECEIPT_PNG, type FilePayload } from './fileFixtures'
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

test('모바일: 반품 마감 처리 대화상자와 관리 센터가 화면 안에서 동작한다', async ({ page }) => {
  await startFresh(page)
  const bottomNav = page.getByRole('navigation', { name: '주 메뉴' }).last()
  await bottomNav.getByRole('link', { name: '물건 등록' }).click()
  await fillProductForm(page, { ...EARPHONE, name: '기계식 키보드 텐키리스 저소음 적축 한정판 모델', returnDueDate: '2026-12-17', warrantyEndDate: '2027-01-10' })
  await page.getByRole('button', { name: '등록하기' }).click()
  await expect(page.getByTestId('next-tasks')).toContainText('D-1')

  await bottomNav.getByRole('link', { name: '대시보드' }).click()
  const rows = page.getByTestId('urgent-tasks').getByTestId('task-row')
  await expect(rows).toHaveCount(2)
  await rows.first().getByRole('button', { name: '처리 완료' }).click()
  const dialog = page.getByRole('dialog')
  const submit = dialog.getByRole('button', { name: '처리 완료' })
  await expect(submit).toBeInViewport()
  await submit.click()
  await expect(rows).toHaveCount(1)

  const deviceWidth = page.viewportSize()!.width
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(deviceWidth)
  await bottomNav.getByRole('link', { name: /관리 센터/ }).click()
  await expect(page.getByTestId('open-tasks').getByTestId('task-row')).toHaveCount(1)
  await page.getByRole('tab', { name: /완료됨/ }).click()
  await expect(page.getByTestId('done-tasks').getByTestId('task-row')).toHaveCount(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(deviceWidth)
})

test('모바일: 수리 접수·상태 변경 대화상자와 관리 건 화면이 화면 안에서 동작한다', async ({ page }) => {
  await startFresh(page)
  const bottomNav = page.getByRole('navigation', { name: '주 메뉴' }).last()
  await bottomNav.getByRole('link', { name: '물건 등록' }).click()
  await fillProductForm(page, { ...EARPHONE, name: '울트라 와이드 커브드 게이밍 모니터 34인치 한정판' })
  await page.getByRole('button', { name: '등록하기' }).click()
  await expect(page.getByTestId('product-name')).toBeVisible()

  await page.getByRole('region', { name: '보증 및 수리' }).getByRole('button', { name: '수리 접수' }).click()
  const form = page.getByRole('dialog', { name: '수리 접수' })
  await form.getByLabel('제목').fill('전원이 켜졌다 꺼짐을 반복하는 증상으로 서비스센터 접수')
  await form.getByLabel('접수번호').fill('AS-2026-1216-0001')
  const create = form.getByRole('button', { name: '만들기' })
  await expect(create).toBeInViewport()
  await create.click()
  await expect(page.getByTestId('case-status')).toHaveText('접수됨')

  const deviceWidth = page.viewportSize()!.width
  const noOverflow = async () => (await page.evaluate(() => document.documentElement.scrollWidth)) <= deviceWidth
  expect(await noOverflow()).toBe(true)

  await page.getByRole('button', { name: '상태 변경' }).click()
  const dialog = page.getByRole('dialog', { name: '상태 변경' })
  await expect(dialog.getByRole('radio', { name: '진행 중', exact: true })).toBeChecked()
  const submit = dialog.getByRole('button', { name: '변경' })
  await expect(submit).toBeInViewport()
  await submit.click()
  await expect(page.getByTestId('case-status')).toHaveText('진행 중')
  expect(await noOverflow()).toBe(true)

  await bottomNav.getByRole('link', { name: '대시보드' }).click()
  await expect(page.getByTestId('active-cases').getByTestId('case-row')).toHaveCount(1)
  expect(await noOverflow()).toBe(true)
})

test('모바일: 영수증 사진을 올리고 미리 보기·내려받기, 보관함 하단 메뉴, 유지보수 완료가 화면 안에서 동작한다', async ({ page }) => {
  await startFresh(page)
  const bottomNav = page.getByRole('navigation', { name: '주 메뉴' }).last()
  await bottomNav.getByRole('link', { name: '물건 등록' }).click()
  await fillProductForm(page, { name: '공기청정기 대용량 거실용 프리미엄 에디션', category: '가전제품' })
  const longName: FilePayload = { ...RECEIPT_PNG, name: '2026-12-16 가전매장 카드 영수증 사진 원본 파일 이름이 아주 긴 경우.png' }
  await page.getByTestId('file-input').setInputFiles([longName])
  await expect(page.getByTestId('pending-file')).toHaveAttribute('data-state', 'ready')
  await page.getByRole('button', { name: '등록하기' }).click()
  await expect(page.getByTestId('product-name')).toBeVisible()

  const deviceWidth = page.viewportSize()!.width
  const noOverflow = async () => (await page.evaluate(() => document.documentElement.scrollWidth)) <= deviceWidth
  // 모바일에서는 첨부 줄의 버튼에 글자가 함께 보인다(손가락으로 누르기 쉽게)
  const row = page.getByTestId('attachment-row')
  await row.scrollIntoViewIfNeeded()
  await expect(row.getByText('내려받기')).toBeVisible()
  await expect(row.getByText('삭제')).toBeVisible()
  expect(await noOverflow()).toBe(true)

  await row.getByTestId('attachment-open').click()
  const preview = page.getByRole('dialog', { name: longName.name })
  await expect(preview.getByTestId('attachment-preview')).toBeVisible()
  const download = preview.getByRole('button', { name: '내려받기' })
  await expect(download).toBeInViewport()
  const pending = page.waitForEvent('download')
  await download.click()
  expect((await pending).suggestedFilename()).toBe(longName.name)
  await page.keyboard.press('Escape')

  // 유지보수: 추가 → 완료 대화상자의 버튼이 화면 안에 있다
  await page.getByRole('button', { name: '유지보수 추가' }).click()
  const add = page.getByRole('dialog', { name: '유지보수 일정 추가' })
  await add.getByLabel('제목').fill('필터 교체')
  await add.getByLabel('예정일').fill('2026-12-18')
  await add.getByRole('textbox', { name: '반복 주기' }).fill('6')
  await add.getByRole('button', { name: '추가' }).click()
  await page.getByTestId('maintenance-list').getByRole('button', { name: '완료', exact: true }).click()
  const done = page.getByRole('dialog', { name: '필터 교체 · 완료' })
  await expect(done.getByLabel('다음 예정일')).toHaveValue('2027-06-16')
  const submit = done.getByRole('button', { name: '완료', exact: true })
  await expect(submit).toBeInViewport()
  await submit.click()
  await expect(page.getByTestId('maintenance-history')).toContainText('완료 2026.12.16')
  expect(await noOverflow()).toBe(true)

  await bottomNav.getByRole('link', { name: '보관함' }).click()
  await expect(page.getByTestId('archive-list').getByTestId('attachment-row')).toHaveCount(1)
  expect(await noOverflow()).toBe(true)
})
