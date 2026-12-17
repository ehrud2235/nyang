// TC-09 PDF 새 탭 열기: PDF 뷰어가 있는 전체 Chromium(새 헤드리스 모드)에서 확인한다.
// 기본 헤드리스 셸에는 PDF 뷰어가 없어 이 경우 내려받기로 바뀐다(tc-files.spec.ts에서 확인).
import { expect, test } from '@playwright/test'
import { WARRANTY_PDF, sha256 } from './fileFixtures'
import { registerProduct, startFresh, toast } from './helpers'

test.use({ channel: 'chromium' })

test('TC-09: PDF는 새 탭에서 열리고, 탭의 내용이 원본과 같으며 앱 창을 건드릴 수 없다', async ({ page }) => {
  await startFresh(page)
  await registerProduct(page, { name: '공기청정기', category: '가전제품' })
  await page.getByRole('region', { name: '첨부 자료' }).getByRole('button', { name: '파일 추가' }).click()
  const dialog = page.getByRole('dialog', { name: '파일 추가' })
  await dialog.getByTestId('file-input').setInputFiles([WARRANTY_PDF])
  await dialog.getByLabel('자료 종류').selectOption({ label: '보증서' })
  await dialog.getByRole('button', { name: '1개 저장' }).click()
  await expect(toast(page, '파일 1개를 저장했습니다')).toBeVisible()

  expect(await page.evaluate(() => navigator.pdfViewerEnabled)).toBe(true)
  const popupPromise = page.waitForEvent('popup')
  await page.getByTestId('attachment-open').filter({ hasText: 'warranty-card.pdf' }).click()
  const popup = await popupPromise
  await popup.waitForURL(/^blob:/)
  const tabHash = await page.evaluate(async (u) => {
    const buf = await (await fetch(u)).arrayBuffer()
    const digest = await crypto.subtle.digest('SHA-256', buf)
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
  }, popup.url())
  expect(tabHash).toBe(sha256(WARRANTY_PDF.buffer))
  expect(await popup.evaluate(() => window.opener)).toBeNull()

  // 같은 파일을 다시 열면 같은 주소를 다시 쓴다(열 때마다 메모리를 더 쓰지 않음)
  const again = page.waitForEvent('popup')
  await page.getByTestId('attachment-open').filter({ hasText: 'warranty-card.pdf' }).click()
  const popup2 = await again
  await popup2.waitForURL(/^blob:/)
  expect(popup2.url()).toBe(popup.url())
})
