// E2E-M01: 360px 모바일에서 핵심 기능(등록·상세·상태 변경·첨부·백업)이 가로 넘침 없이, 누름 영역 44px 이상으로 동작한다 (R-13)
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { RECEIPT_PNG } from './fileFixtures'
import { EARPHONE, fillProductForm, startFresh } from './helpers'

const WIDTH = 360
test.use({ viewport: { width: WIDTH, height: 740 } })

/** 화면의 가로 넘침과 44px보다 작은 누름 영역을 모은다. 라디오·체크박스는 감싼 label을, 작은 알약은 보이지 않는 누름 영역(::after)을 잰다 */
async function audit(page: Page, label: string) {
  const r = await page.evaluate(() => {
    const small: string[] = []
    for (const el of document.querySelectorAll<HTMLElement>('button, a[href], select, input:not([type=hidden]):not([type=file]), textarea, [role=tab]')) {
      const target = (el instanceof HTMLInputElement && (el.type === 'radio' || el.type === 'checkbox') && el.closest('label')) || el
      const box = target.getBoundingClientRect()
      if (box.width === 0 || box.height === 0 || getComputedStyle(target).visibility === 'hidden') continue
      const after = getComputedStyle(target, '::after')
      const height = Math.max(box.height, after.position === 'absolute' ? parseFloat(after.height) || 0 : 0)
      if (height < 43.5 || box.width < 43.5) {
        const name = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('name') || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 30)
        small.push(`${name} ${Math.round(box.width)}×${Math.round(height)}`)
      }
    }
    return { scrollWidth: document.documentElement.scrollWidth, small }
  })
  expect(r.scrollWidth, `${label}: 가로로 넘친다`).toBeLessThanOrEqual(WIDTH)
  expect(r.small, `${label}: 44px보다 작은 누름 영역`).toEqual([])
}

/**
 * 구역 바로가기를 누르고, 스크롤이 멈춘 뒤 구역 위쪽이 고정된 머리 영역 바로 아래(0~24px)에 오는지 잰다.
 * 페이지 끝이라 더 내려갈 수 없으면 가리지 않는지만 본다. 초점도 그 구역으로 가야 한다.
 * (움직이는 도중에 재면 구역이 아직 아래쪽에 있어 위치가 틀려도 통과하므로, 멈출 때까지 기다린다)
 */
async function jumpTo(page: Page, name: string, id: string) {
  const before = await page.evaluate(() => window.scrollY)
  await page.getByRole('navigation', { name: '구역 바로가기' }).getByRole('button', { name }).click()
  const r = await page.evaluate(
    async ({ id, before }) => {
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
      // 움직이기 시작할 때까지(최대 약 1초), 그다음 10프레임 연속 멈춰 있을 때까지 기다린다
      for (let i = 0; i < 60 && window.scrollY === before; i++) await frame()
      let still = 0
      let last = window.scrollY
      for (let i = 0; i < 300 && still < 10; i++) {
        await frame()
        still = window.scrollY === last ? still + 1 : 0
        last = window.scrollY
      }
      const stickyBottom = Math.max(0, ...Array.from(document.querySelectorAll<HTMLElement>('[data-sticky]'), (e) => e.getBoundingClientRect().bottom))
      const gap = Math.round(document.getElementById(id)!.getBoundingClientRect().top - stickyBottom)
      const atEnd = Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight - 1
      return { gap, atEnd }
    },
    { id, before },
  )
  expect(r.gap, `${name}: 구역 위쪽이 고정된 머리 영역에 가린다`).toBeGreaterThanOrEqual(0)
  if (!r.atEnd) expect(r.gap, `${name}: 구역이 머리 영역 바로 아래로 오지 않는다`).toBeLessThanOrEqual(24)
  await expect(page.locator(`#${id}`).getByRole('heading').first()).toBeInViewport()
  await expect(page.locator(`#${id}`)).toBeFocused()
  return r
}

test('E2E-M01 360px: 등록·상세(구역 바로가기)·상태 변경·첨부·백업과 목록 화면이 넘치지 않고 누르기 쉽다', async ({ page }) => {
  await startFresh(page)
  await audit(page, '첫 대시보드')
  const bottomNav = page.getByRole('navigation', { name: '주 메뉴' }).last()

  // 등록 (영수증 첨부)
  await bottomNav.getByRole('link', { name: '물건 등록' }).click()
  await fillProductForm(page, { ...EARPHONE, returnDueDate: '2026-12-18', warrantyEndDate: '2027-12-07', warrantyProvider: '제조사' })
  await page.getByTestId('file-input').setInputFiles([RECEIPT_PNG])
  await expect(page.getByTestId('pending-file')).toHaveAttribute('data-state', 'ready')
  await audit(page, '등록')
  await page.getByRole('button', { name: '등록하기' }).click()
  await expect(page.getByTestId('product-name')).toHaveText('무선 이어폰')
  await audit(page, '상세')

  // 구역 바로가기: 고정된 상단 바 바로 아래로 구역 제목이 오고, 초점이 그 구역으로 간다
  await jumpTo(page, '타임라인', 'timeline')
  await page.evaluate(() => window.scrollTo(0, 0))
  await jumpTo(page, '첨부', 'files')

  // 첨부: 미리 보기 대화상자의 버튼이 화면 안에 있다
  await page.getByTestId('attachment-row').getByTestId('attachment-open').click()
  const preview = page.getByRole('dialog', { name: RECEIPT_PNG.name })
  await expect(preview.getByTestId('attachment-preview')).toBeVisible()
  await expect(preview.getByRole('button', { name: '내려받기' })).toBeInViewport()
  await audit(page, '첨부 미리 보기')
  await preview.getByRole('button', { name: '닫기' }).click()

  // 상태 변경: 수리 접수 → 관리 건 → 상태 변경
  await page.evaluate(() => window.scrollTo(0, 0))
  // 가운데 구역이라 페이지 끝에 걸리지 않으므로 머리 영역 바로 아래(0~24px)인지 정확히 잰다
  expect((await jumpTo(page, '보증·수리', 'warranty')).atEnd, '보증·수리 구역은 페이지 끝에 걸리지 않아야 한다').toBe(false)
  await page.getByRole('region', { name: '보증 및 수리' }).getByRole('button', { name: '수리 접수' }).click()
  const form = page.getByRole('dialog', { name: '수리 접수' })
  await form.getByLabel('제목').fill('왼쪽 이어버드 소리 끊김')
  await audit(page, '수리 접수 대화상자')
  await form.getByRole('button', { name: '만들기' }).click()
  await expect(page.getByTestId('case-status')).toHaveText('접수됨')
  await audit(page, '관리 건')
  await page.getByRole('button', { name: '상태 변경' }).click()
  const status = page.getByRole('dialog', { name: '상태 변경' })
  await expect(status.getByRole('radio', { name: '진행 중', exact: true })).toBeChecked()
  await audit(page, '상태 변경 대화상자')
  await expect(status.getByRole('button', { name: '변경' })).toBeInViewport()
  await status.getByRole('button', { name: '변경' }).click()
  await expect(page.getByTestId('case-status')).toHaveText('진행 중')

  // 목록 화면
  await bottomNav.getByRole('link', { name: '내 물건' }).click()
  await page.getByRole('button', { name: '필터', exact: true }).click()
  await audit(page, '내 물건(필터 열림)')
  await bottomNav.getByRole('link', { name: /관리 센터/ }).click()
  await expect(page.getByTestId('open-tasks').getByTestId('task-row')).toHaveCount(2)
  await audit(page, '관리 센터')
  await bottomNav.getByRole('link', { name: '보관함' }).click()
  await expect(page.getByTestId('archive-list').getByTestId('attachment-row')).toHaveCount(1)
  await audit(page, '보관함')
  await bottomNav.getByRole('link', { name: '대시보드' }).click()
  await expect(page.getByTestId('urgent-tasks').getByTestId('task-row')).toHaveCount(1)
  await audit(page, '대시보드')

  // 백업 만들기 → 복구 검사 화면(표 포함)
  await page.getByRole('link', { name: '설정·데이터' }).click()
  await audit(page, '설정')
  const card = page.getByRole('region', { name: '백업·복구' })
  const pending = page.waitForEvent('download')
  await card.getByRole('button', { name: '백업 파일 만들기' }).click()
  const download = await pending
  const buffer = readFileSync(await download.path())
  await card.getByRole('button', { name: '백업 파일로 복구' }).click()
  const dialog = page.getByRole('dialog', { name: '백업 파일로 복구' })
  await dialog.getByTestId('backup-file-input').setInputFiles({ name: download.suggestedFilename(), mimeType: 'application/json', buffer })
  await expect(dialog.getByTestId('backup-integrity')).toContainText('첨부 파일 1개 내용(SHA-256) 일치')
  await audit(page, '복구 검사')
  for (const table of await dialog.locator('table').all()) {
    const box = (await table.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(WIDTH)
  }
  await expect(dialog.getByRole('button', { name: '합치기', exact: true })).toBeInViewport()
})
