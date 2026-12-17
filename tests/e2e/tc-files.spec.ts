// TC-09 증빙 파일 등록·다시 열기, 파일 검사(형식·크기·중복), 기록·관리 건 첨부, 보관함 (Phase 4)
import { readFileSync } from 'node:fs'
import { expect, test, type Download, type Page } from '@playwright/test'
import { MANUAL_TXT, RECEIPT_PNG, WARRANTY_PDF, pdfBytes, pngBytes, sha256, type FilePayload } from './fileFixtures'
import { BASE_URL, fillProductForm, registerProduct, startFresh, timelineTypes, toast } from './helpers'

const PURIFIER = { name: '공기청정기', category: '가전제품', purchaseDate: '2026-06-10', purchasePlace: '가전 매장' }

async function downloadedHash(download: Download): Promise<string> {
  return sha256(readFileSync(await download.path()))
}

/** 첨부 자료 칸의 [파일 추가] → 파일 고르기 → (종류·메모) → 저장 */
async function uploadFiles(page: Page, files: FilePayload[], opts: { kind?: string; note?: string; region?: string } = {}) {
  await page.getByRole('region', { name: opts.region ?? '첨부 자료' }).getByRole('button', { name: '파일 추가' }).click()
  const dialog = page.getByRole('dialog', { name: /파일 추가/ })
  await dialog.getByTestId('file-input').setInputFiles(files)
  await expect(dialog.getByTestId('pending-file').and(page.locator('[data-state="checking"]'))).toHaveCount(0)
  if (opts.kind) await dialog.getByLabel('자료 종류').selectOption({ label: opts.kind })
  if (opts.note) await dialog.getByLabel('메모').fill(opts.note)
  await dialog.getByRole('button', { name: /저장/ }).click()
  await expect(dialog).toBeHidden()
}

function row(page: Page, fileName: string) {
  return page.getByTestId('attachment-row').filter({ has: page.getByTestId('attachment-open').getByText(fileName, { exact: true }) })
}

test('TC-09: 등록할 때 영수증을 함께 올리고, 보증서를 더한 뒤 미리 보기·내려받기·새로 고침 후에도 같은 파일을 연다', async ({ page }) => {
  await startFresh(page)
  await page.goto(`${BASE_URL}/#/products/new`)
  await fillProductForm(page, PURIFIER)
  await page.getByTestId('file-input').setInputFiles([RECEIPT_PNG])
  await expect(page.getByTestId('pending-file')).toHaveAttribute('data-state', 'ready')
  await expect(page.getByTestId('pending-file')).toContainText('올릴 수 있음')
  await expect(page.getByLabel('자료 종류')).toHaveValue('RECEIPT')
  await page.getByRole('button', { name: '등록하기' }).click()
  await expect(toast(page, '물건을 등록했습니다 · 파일 1개 첨부')).toBeVisible()

  // 상세: 종류별 묶음, 썸네일, 타임라인의 첨부 기록과 파일 칩
  const files = page.getByRole('region', { name: '첨부 자료' })
  await expect(files.getByTestId('attachment-row')).toHaveCount(1)
  await expect(row(page, '영수증.png')).toHaveAttribute('data-kind', 'RECEIPT')
  await expect(row(page, '영수증.png')).toContainText('구매 영수증 · PNG · 101 B · 2026.12.16 추가')
  await expect(files.getByTestId('attachment-thumb')).toBeVisible()
  expect(await timelineTypes(page)).toEqual(['PURCHASE_REGISTERED', 'PRODUCT_CREATED', 'ATTACHMENT_ADDED'])
  await expect(page.getByTestId('timeline-attachment')).toHaveText('영수증.png')

  // 보증서 PDF 추가 (종류·메모)
  await uploadFiles(page, [WARRANTY_PDF], { kind: '보증서', note: '2년 무상 보증 표기' })
  await expect(toast(page, '파일 1개를 저장했습니다')).toBeVisible()
  await expect(files.getByRole('region', { name: '보증서 1개' })).toBeVisible()
  await expect(row(page, 'warranty-card.pdf')).toContainText('2년 무상 보증 표기')
  await expect(files).toContainText('2개 · 691 B')

  // 내려받기: 이름과 내용이 원본과 같다
  let pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'warranty-card.pdf 내려받기' }).click()
  let download = await pending
  expect(download.suggestedFilename()).toBe('warranty-card.pdf')
  expect(await downloadedHash(download)).toBe(sha256(WARRANTY_PDF.buffer))

  // 이미지 미리 보기: 실제로 그려지고, 표시한 내용이 원본과 같다
  await row(page, '영수증.png').getByTestId('attachment-open').click()
  const preview = page.getByRole('dialog', { name: '영수증.png' })
  const img = preview.getByTestId('attachment-preview')
  await expect(img).toBeVisible()
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(40)
  const shownHash = await img.evaluate(async (el: HTMLImageElement) => {
    const buf = await (await fetch(el.src)).arrayBuffer()
    const digest = await crypto.subtle.digest('SHA-256', buf)
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
  })
  expect(shownHash).toBe(sha256(RECEIPT_PNG.buffer))
  pending = page.waitForEvent('download')
  await preview.getByRole('button', { name: '내려받기' }).click()
  download = await pending
  expect(download.suggestedFilename()).toBe('영수증.png')
  expect(await downloadedHash(download)).toBe(sha256(RECEIPT_PNG.buffer))
  await page.keyboard.press('Escape')
  await expect(preview).toBeHidden()

  // PDF 열기: PDF를 띄울 수 없는 브라우저(이 테스트의 헤드리스 셸)에서는 원래 이름으로 내려받는다
  expect(await page.evaluate(() => navigator.pdfViewerEnabled)).toBe(false)
  pending = page.waitForEvent('download')
  await row(page, 'warranty-card.pdf').getByTestId('attachment-open').click()
  download = await pending
  expect(download.suggestedFilename()).toBe('warranty-card.pdf')
  expect(await downloadedHash(download)).toBe(sha256(WARRANTY_PDF.buffer))

  // 새로 고침(앱 재실행) 뒤에도 파일 내용이 그대로 남는다
  await page.reload()
  await expect(page.getByRole('region', { name: '첨부 자료' }).getByTestId('attachment-row')).toHaveCount(2)
  pending = page.waitForEvent('download')
  await page.getByRole('button', { name: '영수증.png 내려받기' }).click()
  download = await pending
  expect(await downloadedHash(download)).toBe(sha256(RECEIPT_PNG.buffer))
  // 타임라인의 파일 칩으로도 연다
  await page.getByTestId('timeline-attachment').filter({ hasText: '영수증.png' }).click()
  await expect(page.getByRole('dialog', { name: '영수증.png' }).getByTestId('attachment-preview')).toBeVisible()
})

test('TC-09: 형식·크기가 맞지 않는 파일은 이유를 보여 주고 받지 않으며, 같은 파일은 확인한 뒤에만 더한다', async ({ page }) => {
  await startFresh(page)
  await registerProduct(page, PURIFIER)
  await page.getByRole('region', { name: '첨부 자료' }).getByRole('button', { name: '파일 추가' }).click()
  const dialog = page.getByRole('dialog', { name: '파일 추가' })
  // 아무것도 고르지 않고 저장
  await dialog.getByRole('button', { name: '저장' }).click()
  await expect(dialog.getByText('올릴 파일을 고르세요')).toBeVisible()

  const big = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(20 * 1024 * 1024 + 1 - 9, 0x41)])
  await dialog.getByTestId('file-input').setInputFiles([
    { name: '가짜 사진.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('사진이 아니라 글자입니다') },
    { name: 'IMG_0001.heic', mimeType: 'image/heic', buffer: Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0, 0, 0, 0]) },
    { name: '큰 설명서.pdf', mimeType: 'application/pdf', buffer: big },
    { name: '빈 파일.txt', mimeType: 'text/plain', buffer: Buffer.alloc(0) },
    { name: 'setup.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') },
    RECEIPT_PNG,
  ])
  const items = dialog.getByTestId('pending-file')
  await expect(items).toHaveCount(6)
  await expect(items.and(page.locator('[data-state="checking"]'))).toHaveCount(0)
  await expect(items.and(page.locator('[data-state="rejected"]'))).toHaveCount(5)
  await expect(items.nth(0)).toContainText('파일 내용이 JPG 이미지 형식이 아닙니다')
  await expect(items.nth(1)).toContainText('HEIC 사진은 Windows 브라우저에서 미리 볼 수 없어 받지 않습니다')
  await expect(items.nth(2)).toContainText('20MB를 넘는 파일은 올릴 수 없습니다(이 파일 20.0 MB)')
  await expect(items.nth(3)).toContainText('빈 파일(0바이트)입니다')
  await expect(items.nth(4)).toContainText('지원하지 않는 형식입니다(.exe)')
  await expect(items.nth(5)).toHaveAttribute('data-state', 'ready')
  await dialog.getByRole('button', { name: '1개 저장' }).click()
  await expect(toast(page, '파일 1개를 저장했습니다 (5개는 올리지 않음)')).toBeVisible()
  await expect(page.getByTestId('attachment-row')).toHaveCount(1)

  // 같은 내용의 파일: 경고하고, '그래도 추가'를 고르기 전에는 저장하지 않는다
  await page.getByRole('region', { name: '첨부 자료' }).getByRole('button', { name: '파일 추가' }).click()
  await dialog.getByTestId('file-input').setInputFiles([{ ...RECEIPT_PNG, name: '영수증 사본.png' }])
  const dup = dialog.getByTestId('pending-file')
  await expect(dup).toHaveAttribute('data-state', 'duplicate')
  await expect(dup).toContainText('이 물건에 내용이 같은 파일이 이미 있습니다: 영수증.png (2026.12.16 추가)')
  await dialog.getByRole('button', { name: '저장' }).click()
  await expect(dialog.getByText('올릴 수 있는 파일이 없습니다')).toBeVisible()
  await dup.getByLabel('그래도 추가').check()
  await dialog.getByRole('button', { name: '1개 저장' }).click()
  await expect(toast(page, '파일 1개를 저장했습니다')).toBeVisible()
  await expect(page.getByTestId('attachment-row')).toHaveCount(2)

  // 한 번에 10개까지: 11번째 파일은 이유와 함께 받지 않는다
  await page.getByRole('region', { name: '첨부 자료' }).getByRole('button', { name: '파일 추가' }).click()
  const many = Array.from({ length: 11 }, (_, i) => ({ name: `메모 ${i + 1}.txt`, mimeType: 'text/plain', buffer: Buffer.from(`메모 ${i + 1}`) }))
  await dialog.getByTestId('file-input').setInputFiles(many)
  await expect(items).toHaveCount(11)
  await expect(items.and(page.locator('[data-state="ready"]'))).toHaveCount(10)
  await expect(items.nth(10)).toContainText('한 번에 10개까지 올릴 수 있습니다')
  // 고른 파일을 빼면 목록에서 사라진다
  await dialog.getByRole('button', { name: '메모 11.txt 빼기' }).click()
  await expect(items).toHaveCount(10)
  await dialog.getByRole('button', { name: '취소' }).click()
  await expect(page.getByTestId('attachment-row')).toHaveCount(2)
})

test('첨부를 사건 기록에 붙이고, 정보를 고치고, 삭제하면 기록에서도 빠지되 기록은 남는다', async ({ page }) => {
  await startFresh(page)
  await registerProduct(page, PURIFIER)
  const photo: FilePayload = { name: '고장 사진.png', mimeType: 'image/png', buffer: pngBytes(20, 20, [30, 30, 200]) }

  await page.getByRole('region', { name: '전체 타임라인' }).getByRole('button', { name: '사건 기록' }).click()
  const dialog = page.getByRole('dialog', { name: '사건 기록 추가' })
  await dialog.getByLabel('날짜').fill('2026-12-15')
  await dialog.getByLabel('내용').fill('전원 버튼 고장\n눌러도 켜지지 않음')
  await dialog.getByTestId('file-input').setInputFiles([photo])
  await expect(dialog.getByTestId('pending-file')).toHaveAttribute('data-state', 'ready')
  await expect(dialog.getByLabel('첨부 자료 종류')).toHaveValue('PHOTO')
  await dialog.getByRole('button', { name: '기록' }).click()
  await expect(toast(page, '기록을 남겼습니다 · 파일 1개 첨부')).toBeVisible()

  // 기록에 붙은 파일은 따로 '첨부 추가' 기록을 만들지 않는다
  expect(await timelineTypes(page)).toEqual(['PURCHASE_REGISTERED', 'USER_EVENT', 'PRODUCT_CREATED'])
  const event = page.getByTestId('timeline').locator('li[data-type="USER_EVENT"]')
  await expect(event.getByTestId('timeline-attachment')).toHaveText('고장 사진.png')
  await expect(row(page, '고장 사진.png')).toHaveAttribute('data-kind', 'PHOTO')

  // 정보 수정: 종류·메모
  await page.getByRole('button', { name: '고장 사진.png 정보 수정' }).click()
  const edit = page.getByRole('dialog', { name: '첨부 정보 수정' })
  await edit.getByLabel('자료 종류').selectOption({ label: '기타 문서' })
  await edit.getByLabel('메모').fill('AS 접수 때 보여 줄 사진')
  await edit.getByRole('button', { name: '저장' }).click()
  await expect(toast(page, '첨부 정보를 수정했습니다')).toBeVisible()
  await expect(row(page, '고장 사진.png')).toHaveAttribute('data-kind', 'OTHER')
  await expect(row(page, '고장 사진.png')).toContainText('AS 접수 때 보여 줄 사진')

  // 삭제: 경고에 연결된 기록 수를 알리고, 취소하면 그대로 둔다
  await page.getByRole('button', { name: '고장 사진.png 삭제' }).click()
  const confirm = page.getByRole('dialog', { name: '첨부 파일을 삭제할까요?' })
  await expect(confirm).toContainText('이 파일이 붙은 기록 1개에서도 빠집니다')
  await confirm.getByRole('button', { name: '취소' }).click()
  await expect(row(page, '고장 사진.png')).toHaveCount(1)
  await page.getByRole('button', { name: '고장 사진.png 삭제' }).click()
  await confirm.getByRole('button', { name: '삭제' }).click()
  await expect(toast(page, '첨부 파일을 삭제했습니다')).toBeVisible()
  await expect(page.getByTestId('attachment-row')).toHaveCount(0)
  await expect(page.getByRole('region', { name: '첨부 자료' })).toContainText('영수증·보증서·제품 사진을 올려 두면')
  await expect(event).toContainText('전원 버튼 고장')
  await expect(event.getByTestId('timeline-attachment')).toHaveCount(0)
  await page.reload()
  await expect(page.getByTestId('timeline').locator('li[data-type="USER_EVENT"]')).toContainText('전원 버튼 고장')
  await expect(page.getByTestId('attachment-row')).toHaveCount(0)
})

test('관리 건 상태 변경에 수리 내역서를 붙이고, 보관함에서 종류·물건·검색으로 찾고 올린다', async ({ page }) => {
  await startFresh(page)
  await registerProduct(page, { name: '무선 이어폰', category: '전자기기' })
  await uploadFiles(page, [{ ...RECEIPT_PNG, name: '이어폰 영수증.png' }])
  await registerProduct(page, { name: '27인치 모니터', category: '전자기기', purchaseDate: '2026-10-02' })
  await uploadFiles(page, [{ name: '모니터 영수증.png', mimeType: 'image/png', buffer: pngBytes(10, 10, [0, 120, 0]) }])

  // 수리 건: 완료로 바꾸면서 수리 내역서를 붙인다 (기본 종류: 수리 내역서)
  await page.getByRole('region', { name: '보증 및 수리' }).getByRole('button', { name: '수리 접수' }).click()
  const form = page.getByRole('dialog', { name: '수리 접수' })
  await form.getByLabel('제목').fill('화면 깜빡임')
  await form.getByRole('textbox', { name: '시작일', exact: true }).fill('2026-12-10')
  await form.getByRole('button', { name: '만들기' }).click()
  await expect(page).toHaveURL(/#\/cases\//)
  await page.getByRole('button', { name: '상태 변경' }).first().click()
  const status = page.getByRole('dialog', { name: '상태 변경' })
  await status.getByRole('radio', { name: '완료', exact: true }).check()
  const report: FilePayload = { name: 'repair-report.pdf', mimeType: 'application/pdf', buffer: pdfBytes('Mainboard replaced') }
  await status.getByTestId('file-input').setInputFiles([report])
  await expect(status.getByTestId('pending-file')).toHaveAttribute('data-state', 'ready')
  await expect(status.getByLabel('첨부 자료 종류')).toHaveValue('REPAIR_DOC')
  await status.getByRole('button', { name: '변경' }).click()
  await expect(toast(page, "상태를 '완료'로 바꿨습니다 · 파일 1개 첨부")).toBeVisible()
  const caseFiles = page.getByRole('region', { name: '첨부 자료' })
  await expect(caseFiles.getByTestId('attachment-row')).toHaveCount(1)
  await expect(caseFiles).toContainText('repair-report.pdf')
  await expect(page.getByTestId('timeline').locator('li[data-type="CASE_STATUS_CHANGED"]').getByTestId('timeline-attachment')).toHaveText('repair-report.pdf')

  // 보관함: 전체 3개, 종류 칩, 관리 건 링크
  await page.getByRole('link', { name: '보관함' }).first().click()
  await expect(page.getByRole('heading', { name: '보관함', level: 1 })).toBeVisible()
  await expect(page.getByTestId('archive-summary')).toContainText('모두 3개')
  const kinds = page.getByRole('group', { name: '자료 종류' })
  await expect(kinds.getByRole('button')).toHaveText(['전체 3', '구매 영수증 2', '수리 내역서 1'])
  await kinds.getByRole('button', { name: /수리 내역서/ }).click()
  await expect(page.getByTestId('attachment-row')).toHaveCount(1)
  await expect(page.getByTestId('attachment-case')).toHaveText('수리 건 · 화면 깜빡임')
  await kinds.getByRole('button', { name: /전체/ }).click()
  await page.getByLabel('자료 검색').fill('이어폰')
  await expect(page.getByTestId('attachment-row')).toHaveCount(1)
  await expect(page.getByTestId('attachment-product')).toHaveText('무선 이어폰')
  await page.getByLabel('자료 검색').fill('')
  await page.getByLabel('물건으로 거르기').selectOption({ label: '27인치 모니터' })
  await expect(page.getByTestId('attachment-row')).toHaveCount(2)
  await page.getByLabel('자료 검색').fill('없는 단어')
  await expect(page.getByText('조건에 맞는 자료가 없어요')).toBeVisible()
  await page.getByRole('button', { name: '필터 초기화' }).click()
  await expect(page.getByTestId('attachment-row')).toHaveCount(3)

  // 보관함에서 올리기: 물건을 먼저 골라야 한다
  await page.getByRole('button', { name: '파일 추가' }).click()
  const upload = page.getByRole('dialog', { name: '파일 추가' })
  await upload.getByRole('button', { name: '저장' }).click()
  await expect(upload.getByText('파일을 둘 물건을 고르세요')).toBeVisible()
  await expect(upload.getByText('올릴 파일을 고르세요')).toBeVisible()
  await upload.getByLabel('물건').selectOption({ label: '무선 이어폰' })
  await upload.getByTestId('file-input').setInputFiles([MANUAL_TXT])
  await upload.getByLabel('자료 종류').selectOption({ label: '사용 설명서' })
  await upload.getByRole('button', { name: '1개 저장' }).click()
  await expect(toast(page, '파일 1개를 저장했습니다')).toBeVisible()
  await expect(page.getByTestId('archive-summary')).toContainText('모두 4개')
  await expect(kinds.getByRole('button', { name: /사용 설명서/ })).toHaveText('사용 설명서 1')
})

test('보관함 빈 화면: 물건이 없으면 등록 안내, 자료가 없으면 사용법', async ({ page }) => {
  await startFresh(page)
  await page.goto(`${BASE_URL}/#/archive`)
  await expect(page.getByText('먼저 물건을 등록하세요')).toBeVisible()
  await registerProduct(page, PURIFIER)
  await page.goto(`${BASE_URL}/#/archive`)
  await expect(page.getByText('아직 보관한 자료가 없어요')).toBeVisible()
  await expect(page.getByRole('button', { name: '파일 추가' })).toBeVisible()
})
