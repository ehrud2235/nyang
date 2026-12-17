// TC-13·TC-14·E2E-B02·시나리오 F: 백업 파일 만들기와 복구 (Phase 5)
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, test, type Download, type Locator, type Page } from '@playwright/test'
import { checksumInput } from '../../src/domain/backup'
import { RECEIPT_PNG, WARRANTY_PDF, pdfBytes, pngBytes, sha256, type FilePayload } from './fileFixtures'
import { BASE_URL, EARPHONE, FIXED_NOW, fillProductForm, fixClock, registerProduct, startFresh, timelineTypes, toast } from './helpers'

interface BackupJson {
  format: string
  version: number
  schemaVersion: number
  exportedAt: string
  workspace: { id: string; name: string; createdAt: string }
  counts: Record<string, number>
  checksum: { algorithm: string; scope: string; value: string }
  data: {
    products: { id: string; name: string }[]
    deadlines: unknown[]
    cases: unknown[]
    events: unknown[]
    attachments: { id: string; fileName: string; fileRef: string; sha256: string }[]
    files: { id: string; mimeType: string; size: number; sha256: string; base64: string }[]
  }
}

interface BackupFile {
  name: string
  buffer: Buffer
  json: BackupJson
}

async function bytesOf(download: Download): Promise<Buffer> {
  return readFileSync(await download.path())
}

/** 설정·데이터 → [백업 파일 만들기] → 내려받은 파일 */
async function makeBackup(page: Page): Promise<BackupFile> {
  await page.goto(`${BASE_URL}/#/settings`)
  const card = page.getByRole('region', { name: '백업·복구' })
  const pending = page.waitForEvent('download')
  await card.getByRole('button', { name: '백업 파일 만들기' }).click()
  const download = await pending
  await expect(toast(page, '백업 파일(')).toBeVisible()
  const buffer = await bytesOf(download)
  return { name: download.suggestedFilename(), buffer, json: JSON.parse(buffer.toString('utf8')) as BackupJson }
}

async function openRestore(page: Page): Promise<Locator> {
  await page.goto(`${BASE_URL}/#/settings`)
  await page.getByRole('region', { name: '백업·복구' }).getByRole('button', { name: '백업 파일로 복구' }).click()
  return page.getByRole('dialog', { name: '백업 파일로 복구' })
}

async function chooseBackup(dialog: Locator, file: { name: string; buffer: Buffer }) {
  await dialog.getByTestId('backup-file-input').setInputFiles({ name: file.name, mimeType: 'application/json', buffer: file.buffer })
}

/** 첨부 자료 칸의 [파일 추가] → 파일 고르기 → 종류 → 저장 */
async function uploadFile(page: Page, file: FilePayload, kind: string) {
  await page.getByRole('region', { name: '첨부 자료' }).getByRole('button', { name: '파일 추가' }).click()
  const dialog = page.getByRole('dialog', { name: /파일 추가/ })
  await dialog.getByTestId('file-input').setInputFiles([file])
  await expect(dialog.getByTestId('pending-file')).toHaveAttribute('data-state', 'ready')
  await dialog.getByLabel('자료 종류').selectOption({ label: kind })
  await dialog.getByRole('button', { name: /저장/ }).click()
  await expect(dialog).toBeHidden()
}

/** 영수증을 붙여 등록하고 보증서를 더한 이어폰 (반품 마감·보증 일정 포함) */
async function earphoneWithFiles(page: Page) {
  await page.goto(`${BASE_URL}/#/products/new`)
  await fillProductForm(page, { ...EARPHONE, returnDueDate: '2026-12-22', warrantyEndDate: '2027-12-07' })
  await page.getByTestId('file-input').setInputFiles([RECEIPT_PNG])
  await expect(page.getByTestId('pending-file')).toHaveAttribute('data-state', 'ready')
  await page.getByRole('button', { name: '등록하기' }).click()
  await expect(page.getByTestId('product-name')).toHaveText('무선 이어폰')
  await uploadFile(page, WARRANTY_PDF, '보증서')
  return page.url()
}

async function downloadedAttachmentHash(page: Page, fileName: string): Promise<string> {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: `${fileName} 내려받기` }).click()
  return sha256(await bytesOf(await pending))
}

test('TC-13: 백업 파일에 기록과 첨부가 모두 들어 있고 체크섬·파일 SHA-256이 맞다', async ({ page }) => {
  await startFresh(page)
  await earphoneWithFiles(page)

  await page.goto(`${BASE_URL}/#/settings`)
  const card = page.getByRole('region', { name: '백업·복구' })
  await expect(card.getByTestId('last-backup')).toHaveText('아직 없음백업 필요')
  await expect(card.getByTestId('backup-estimate')).toContainText('첨부 2개 포함')

  const backup = await makeBackup(page)
  expect(backup.name).toMatch(/^afterbuy-backup-20261216-10\d\d\.json$/)
  const { json } = backup
  expect(json).toMatchObject({
    format: 'afterbuy-backup',
    version: 1,
    schemaVersion: 1,
    workspace: { name: '내 물건' },
    checksum: { algorithm: 'SHA-256', scope: 'records+file-manifest' },
  })
  expect(json.counts).toMatchObject({ products: 1, deadlines: 2, cases: 0, attachments: 2, files: 2 })
  expect(json.counts.events).toBe(json.data.events.length)
  expect(json.data.products.map((p) => p.name)).toEqual(['무선 이어폰'])
  // 체크섬: 기록 전체 + 파일 목록(id·형식·크기·SHA-256)
  expect(sha256(Buffer.from(checksumInput(json.data), 'utf8'))).toBe(json.checksum.value)
  // 파일 내용(base64)은 올린 파일과 같고, 파일·첨부의 SHA-256이 맞다
  for (const original of [RECEIPT_PNG, WARRANTY_PDF]) {
    const att = json.data.attachments.find((a) => a.fileName === original.name)!
    const file = json.data.files.find((f) => f.id === att.fileRef)!
    const bytes = Buffer.from(file.base64, 'base64')
    expect(sha256(bytes)).toBe(sha256(original.buffer))
    expect(file).toMatchObject({ mimeType: original.mimeType, size: original.buffer.length, sha256: att.sha256 })
    expect(att.sha256).toBe(sha256(original.buffer))
  }

  // 마지막 백업 시각이 남고 '백업 필요' 표시가 사라진다 (새로 고쳐도 그대로)
  await expect(card.getByTestId('last-backup')).toHaveText(/^2026\.12\.16 10:\d\d$/)
  await page.reload()
  await expect(card.getByTestId('last-backup')).toHaveText(/^2026\.12\.16 10:\d\d$/)
})

test('TC-14·시나리오 F: 다른 PC(새 브라우저)의 시작 화면에서 복구하면 기록·첨부가 그대로다', async ({ page, browser }) => {
  await startFresh(page, '우리 집')
  await earphoneWithFiles(page)
  await page.getByRole('region', { name: '전체 타임라인' }).getByRole('button', { name: '사건 기록' }).click()
  const record = page.getByRole('dialog', { name: '사건 기록 추가' })
  await record.getByLabel('내용').fill('왼쪽 유닛 소리 끊김\n다음 주 센터 방문')
  await record.getByRole('button', { name: '기록', exact: true }).click()
  await expect(record).toBeHidden()
  const originalTypes = await timelineTypes(page)
  const backup = await makeBackup(page)
  const productId = backup.json.data.products[0]!.id

  // 다른 PC: 저장된 것이 없는 새 브라우저
  const other = await browser.newContext({ locale: 'ko-KR', timezoneId: 'Asia/Seoul', viewport: { width: 1366, height: 860 }, acceptDownloads: true })
  const p2 = await other.newPage()
  await fixClock(p2, new Date('2026-12-20T09:00:00+09:00'))
  await p2.goto(`${BASE_URL}/#/`)
  await expect(p2.getByRole('heading', { name: '내 관리 공간 만들기' })).toBeVisible()
  await p2.getByRole('button', { name: '백업 파일에서 복구' }).click()
  const dialog = p2.getByRole('dialog', { name: '백업 파일로 복구' })
  await chooseBackup(dialog, backup)
  await expect(dialog.getByTestId('backup-integrity')).toHaveText('무결성 확인: 체크섬 일치 · 첨부 파일 2개 내용(SHA-256) 일치')
  await expect(dialog).toContainText(`‘우리 집’ 관리 공간 · 2026.12.16 10:`)
  await expect(dialog.getByTestId('backup-counts').locator('[data-store="products"]')).toContainText('1개')
  await expect(dialog.getByTestId('backup-counts').locator('[data-store="attachments"]')).toContainText('2개')
  await expect(dialog).toContainText('백업 파일의 관리 공간을 이 브라우저에 그대로 만듭니다.')
  await expect(dialog.getByRole('radio')).toHaveCount(0)
  await dialog.getByRole('button', { name: '복구하기' }).click()

  await expect(toast(p2, '백업 파일에서 복구했습니다. 물건 1개, 첨부 2개')).toBeVisible()
  await expect(p2.getByRole('heading', { name: '오늘 확인할 일' })).toBeVisible()
  // 복구한 상태는 백업 파일과 같으므로 백업 권장은 없다
  await expect(p2.getByTestId('backup-reminder')).toHaveCount(0)
  await expect(p2.getByTestId('urgent-tasks')).toContainText('무선 이어폰')

  // 물건 상세: 같은 주소(같은 ID), 같은 타임라인, 같은 첨부 파일
  await p2.goto(`${BASE_URL}/#/products/${productId}`)
  await expect(p2.getByTestId('product-name')).toHaveText('무선 이어폰')
  expect(await timelineTypes(p2)).toEqual(originalTypes)
  await expect(p2.getByTestId('timeline')).toContainText('다음 주 센터 방문')
  expect(await downloadedAttachmentHash(p2, '영수증.png')).toBe(sha256(RECEIPT_PNG.buffer))
  expect(await downloadedAttachmentHash(p2, 'warranty-card.pdf')).toBe(sha256(WARRANTY_PDF.buffer))

  // 새로 고쳐도 그대로이고, 설정에는 백업의 공간 이름과 복구 시각이 있다
  await p2.reload()
  await expect(p2.getByTestId('product-name')).toHaveText('무선 이어폰')
  await p2.goto(`${BASE_URL}/#/settings`)
  await expect(p2.getByTestId('workspace-name')).toHaveText('우리 집')
  await expect(p2.getByRole('region', { name: '백업·복구' })).toContainText('마지막 복구2026.12.20 09:')
  await other.close()
})

test('E2E-B06: 큰 첨부(15MB)도 백업에서 따로 떼어 읽어 다른 브라우저에 같은 내용으로 복구한다 (DEC-55)', async ({ page, browser }) => {
  test.setTimeout(120_000)
  // 내용을 무작위로 채운 PDF: base64가 128KB를 훨씬 넘어 스캐너가 따로 떼어 읽는다
  const big: FilePayload = { name: '두꺼운 설명서.pdf', mimeType: 'application/pdf', buffer: Buffer.concat([pdfBytes('Big manual'), randomBytes(15 * 1024 * 1024)]) }
  await startFresh(page)
  await registerProduct(page, EARPHONE)
  await uploadFile(page, big, '사용 설명서')
  const backup = await makeBackup(page)
  expect(backup.buffer.length).toBeGreaterThan(20 * 1024 * 1024)
  expect(backup.json.data.files).toHaveLength(1)
  expect(backup.json.data.files[0]).toMatchObject({ size: big.buffer.length, sha256: sha256(big.buffer) })

  const other = await browser.newContext({ locale: 'ko-KR', timezoneId: 'Asia/Seoul', viewport: { width: 1366, height: 860 }, acceptDownloads: true })
  const p2 = await other.newPage()
  await fixClock(p2, new Date('2026-12-20T09:00:00+09:00'))
  await p2.goto(`${BASE_URL}/#/`)
  await p2.getByRole('button', { name: '백업 파일에서 복구' }).click()
  const dialog = p2.getByRole('dialog', { name: '백업 파일로 복구' })
  await chooseBackup(dialog, backup)
  await expect(dialog.getByTestId('backup-integrity')).toHaveText('무결성 확인: 체크섬 일치 · 첨부 파일 1개 내용(SHA-256) 일치', { timeout: 30_000 })
  await dialog.getByRole('button', { name: '복구하기' }).click()
  await expect(toast(p2, '백업 파일에서 복구했습니다. 물건 1개, 첨부 1개')).toBeVisible({ timeout: 30_000 })
  await p2.goto(`${BASE_URL}/#/products/${backup.json.data.products[0]!.id}`)
  expect(await downloadedAttachmentHash(p2, big.name)).toBe(sha256(big.buffer))
  await other.close()
})

test('E2E-B02: 잘리거나 바뀌었거나 백업이 아닌 파일은 복구하지 않고, 지금 데이터는 그대로다', async ({ page }) => {
  await startFresh(page)
  await registerProduct(page, EARPHONE)
  const backup = await makeBackup(page)
  await registerProduct(page, { name: '공기청정기' })

  const dialog = await openRestore(page)
  const text = backup.buffer.toString('utf8')
  const broken = [
    { name: 'half.json', buffer: backup.buffer.subarray(0, Math.floor(backup.buffer.length / 2)), code: 'TRUNCATED' },
    { name: 'receipt.json', buffer: pngBytes(4, 4, [10, 20, 30]), code: 'NOT_JSON' },
    { name: 'edited.json', buffer: Buffer.from(text.replace('"무선 이어폰"', '"고친 이름"'), 'utf8'), code: 'CHECKSUM' },
    { name: 'other-app.json', buffer: Buffer.from('{"items": []}', 'utf8'), code: 'NOT_BACKUP' },
    { name: 'empty.json', buffer: Buffer.alloc(0), code: 'EMPTY' },
  ]
  for (const file of broken) {
    await chooseBackup(dialog, file)
    const fatal = dialog.getByTestId('restore-fatal')
    await expect(fatal).toHaveAttribute('data-code', file.code)
    await expect(fatal).toContainText(`‘${file.name}’은(는) 복구할 수 없습니다`)
    await expect(fatal).toContainText('지금 데이터는 바뀌지 않았습니다.')
  }
  await expect(dialog.getByTestId('restore-fatal')).toContainText('빈 파일입니다')
  await dialog.getByRole('button', { name: '닫기' }).last().click()
  await expect(dialog).toBeHidden()

  await page.goto(`${BASE_URL}/#/products`)
  await expect(page.getByTestId('product-card')).toHaveCount(2)
  await expect(page.getByTestId('product-card').filter({ hasText: '무선 이어폰' })).toHaveCount(1)
})

test('E2E-B03 합치기와 전체 교체: 합치기는 지금 데이터를 두고 더하고, 교체는 확인 문구를 입력해야 바꾼다', async ({ page }) => {
  await startFresh(page)
  await registerProduct(page, EARPHONE)
  const backup = await makeBackup(page)
  // 백업 뒤에 이어폰을 지우고 공기청정기를 등록했다
  await page.goto(`${BASE_URL}/#/products/${backup.json.data.products[0]!.id}`)
  await page.getByRole('button', { name: '삭제' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '삭제' }).click()
  await expect(toast(page, "'무선 이어폰'을 삭제했습니다")).toBeVisible()
  await registerProduct(page, { name: '공기청정기' })

  // 합치기(기본): 지운 이어폰이 다시 들어오고 공기청정기는 그대로
  let dialog = await openRestore(page)
  await expect(page.getByRole('region', { name: '백업·복구' }).getByTestId('last-backup')).toContainText('백업 뒤 바뀐 내용 있음')
  await chooseBackup(dialog, backup)
  await expect(dialog.getByRole('radio', { name: /^합치기/ })).toBeChecked()
  await dialog.getByRole('button', { name: '합치기', exact: true }).click()
  const done = dialog.getByTestId('restore-done')
  await expect(done).toContainText('합치기를 마쳤습니다')
  await expect(done.getByTestId('merge-summary').locator('[data-store="products"] td').first()).toHaveText('1')
  await dialog.getByRole('button', { name: '닫기' }).last().click()
  await page.goto(`${BASE_URL}/#/products`)
  await expect(page.getByTestId('product-card')).toHaveCount(2)

  // 전체 교체: 확인 문구 '교체'를 입력해야 실행된다
  dialog = await openRestore(page)
  await chooseBackup(dialog, backup)
  await dialog.getByRole('radio', { name: /^전체 교체/ }).check()
  await expect(dialog.getByRole('button', { name: '지금 데이터 백업하기' })).toBeVisible()
  await dialog.getByRole('button', { name: '지우고 복구하기' }).click()
  const confirm = page.getByRole('dialog', { name: '지금 데이터를 모두 바꿀까요?' })
  await expect(confirm).toContainText('지금 있는 물건 2개')
  // 취소하면 아무것도 바뀌지 않는다
  await confirm.getByRole('button', { name: '취소' }).click()
  await expect(confirm).toBeHidden()
  await expect(dialog.getByTestId('restore-review')).toBeVisible()
  await dialog.getByRole('button', { name: '지우고 복구하기' }).click()
  const run = confirm.getByRole('button', { name: '지우고 복구' })
  await expect(run).toBeDisabled()
  await confirm.getByLabel('확인 문구').fill('교체')
  await run.click()
  await expect(dialog.getByTestId('restore-done')).toContainText('복구를 마쳤습니다')
  await expect(dialog.getByTestId('restore-done')).toContainText('물건 1개')
  await dialog.getByRole('link', { name: '대시보드 보기' }).click()
  await expect(page.getByRole('heading', { name: '오늘 확인할 일' })).toBeVisible()
  await page.goto(`${BASE_URL}/#/products`)
  await expect(page.getByTestId('product-card')).toHaveCount(1)
  await expect(page.getByTestId('product-card')).toContainText('무선 이어폰')
})

test('E2E-B04 백업 권장: 바뀐 내용이 있고 14일이 지나면 대시보드에 [백업하기]가 나오고, 백업하면 사라진다', async ({ page, context }) => {
  await startFresh(page)
  await registerProduct(page, EARPHONE)
  await page.goto(`${BASE_URL}/#/`)
  await expect(page.getByTestId('no-urgent')).toBeVisible()
  await expect(page.getByTestId('backup-reminder')).toHaveCount(0)
  await page.close()

  // 15일 뒤 다시 열었다
  const later = await context.newPage()
  await fixClock(later, new Date(FIXED_NOW.getTime() + 15 * 86_400_000))
  await later.goto(`${BASE_URL}/#/`)
  const reminder = later.getByTestId('backup-reminder')
  await expect(reminder).toContainText('아직 백업 파일을 만든 적이 없습니다')
  // 관리 센터 배지에는 세지 않는다
  await expect(later.getByRole('navigation', { name: '주 메뉴' }).first().getByRole('link', { name: /관리 센터/ })).toHaveText('관리 센터')
  const pending = later.waitForEvent('download')
  await reminder.getByRole('button', { name: '백업하기' }).click()
  expect((await pending).suggestedFilename()).toMatch(/^afterbuy-backup-20261231-10\d\d\.json$/)
  await expect(reminder).toHaveCount(0)
  await expect(later.getByTestId('no-urgent')).toBeVisible()
})
