// 모바일(Pixel 7) 백업·복구 (R-13): 설정에서 백업 파일을 만들고, 복구 대화상자가 화면 안에서 끝까지 동작한다
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { RECEIPT_PNG } from './fileFixtures'
import { BASE_URL, EARPHONE, fillProductForm, startFresh } from './helpers'

test('E2E-B05 모바일: 백업 파일 만들기와 복구(합치기)가 화면 안에서 동작한다', async ({ page }) => {
  await startFresh(page)
  const bottomNav = page.getByRole('navigation', { name: '주 메뉴' }).last()
  await bottomNav.getByRole('link', { name: '물건 등록' }).click()
  await fillProductForm(page, EARPHONE)
  await page.getByTestId('file-input').setInputFiles([RECEIPT_PNG])
  await expect(page.getByTestId('pending-file')).toHaveAttribute('data-state', 'ready')
  await page.getByRole('button', { name: '등록하기' }).click()
  await expect(page.getByTestId('product-name')).toHaveText('무선 이어폰')

  await page.getByRole('link', { name: '설정·데이터' }).click()
  const card = page.getByRole('region', { name: '백업·복구' })
  const create = card.getByRole('button', { name: '백업 파일 만들기' })
  await create.scrollIntoViewIfNeeded()
  await expect(create).toBeInViewport()
  const pending = page.waitForEvent('download')
  await create.click()
  const download = await pending
  const buffer = readFileSync(await download.path())
  expect(download.suggestedFilename()).toMatch(/^afterbuy-backup-\d{8}-\d{4}\.json$/)
  await expect(card.getByTestId('last-backup')).toHaveText(/^2026\.12\.16 /)

  await card.getByRole('button', { name: '백업 파일로 복구' }).click()
  const dialog = page.getByRole('dialog', { name: '백업 파일로 복구' })
  await expect(dialog.getByRole('button', { name: '백업 파일 고르기' })).toBeInViewport()
  await dialog.getByTestId('backup-file-input').setInputFiles({ name: download.suggestedFilename(), mimeType: 'application/json', buffer })
  await expect(dialog.getByTestId('backup-integrity')).toContainText('첨부 파일 1개 내용(SHA-256) 일치')
  const merge = dialog.getByRole('button', { name: '합치기', exact: true })
  await expect(merge).toBeInViewport()
  // 모바일 Chrome은 내용이 넘치면 레이아웃 뷰포트까지 넓히므로 기기 너비와 직접 비교한다
  const deviceWidth = page.viewportSize()!.width
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(deviceWidth)
  const box = await dialog.boundingBox()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(deviceWidth)

  await merge.click()
  const done = dialog.getByTestId('restore-done')
  await expect(done).toContainText('합치기를 마쳤습니다')
  // 같은 백업을 합치면 모두 '같음'이라 바뀌는 것이 없다
  await expect(done.getByTestId('merge-summary').locator('[data-store="products"] td')).toHaveText(['0', '0', '0', '1'])
  await expect(dialog.getByRole('link', { name: '대시보드 보기' })).toBeInViewport()
  await dialog.getByRole('link', { name: '대시보드 보기' }).click()
  await expect(page).toHaveURL(`${BASE_URL}/#/`)
  await expect(page.getByTestId('recent-activity')).toContainText('무선 이어폰')
})
