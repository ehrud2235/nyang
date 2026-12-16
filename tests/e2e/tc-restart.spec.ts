// TC-04 / 시나리오 E: 브라우저를 완전히 종료했다가 다시 실행해도 데이터가 유지된다.
// 같은 사용자 데이터 폴더(userDataDir)로 Chromium을 두 번 실행한다. (클라우드 헤드리스 환경 결과이며 실제 Windows PC 검증과는 별개)
import { chromium, expect, test } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BASE_URL, EARPHONE, fixClock, registerProduct } from './helpers'

test('TC-04 브라우저 재실행 후 등록·수정한 데이터가 그대로 있다', async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), 'afterbuy-profile-'))
  const launch = () => chromium.launchPersistentContext(userDataDir, { locale: 'ko-KR', timezoneId: 'Asia/Seoul', viewport: { width: 1366, height: 860 } })
  try {
    // 1회차: 공간 생성 → 등록 → 수정
    let context = await launch()
    await fixClock(context)
    let page = context.pages()[0] ?? (await context.newPage())
    await page.goto(`${BASE_URL}/#/`)
    await page.getByLabel('공간 이름').fill('우리 집')
    await page.getByRole('button', { name: '시작하기' }).click()
    await registerProduct(page, { ...EARPHONE, serialNumber: 'SN-0001', description: '흰색, 케이스 포함' })
    await page.getByRole('link', { name: '수정' }).click()
    await page.getByLabel('구매가격').fill('149000')
    await page.getByRole('button', { name: '변경 내용 저장' }).click()
    await expect(page.getByTestId('purchase-info')).toContainText('149,000원')
    const detailUrl = page.url()

    // 설정에서 관리 공간 이름 바꾸기
    await page.goto(`${BASE_URL}/#/settings`)
    await page.getByRole('button', { name: '이름 바꾸기' }).click()
    await page.getByRole('dialog').getByLabel('공간 이름').fill('우리 집 물건')
    await page.getByRole('dialog').getByRole('button', { name: '저장' }).click()
    await expect(page.getByTestId('workspace-name')).toHaveText('우리 집 물건')

    // 새로고침으로는 당연히 유지
    await page.goto(detailUrl)
    await page.reload()
    await expect(page.getByTestId('purchase-info')).toContainText('149,000원')
    await context.close() // 브라우저 프로세스 종료

    // 2회차: 같은 프로필로 새로 실행
    context = await launch()
    await fixClock(context)
    page = context.pages()[0] ?? (await context.newPage())
    await page.goto(`${BASE_URL}/#/`)
    await expect(page.getByRole('heading', { name: '오늘 확인할 일' })).toBeVisible()
    await expect(page.getByRole('heading', { name: '내 관리 공간 만들기' })).toHaveCount(0)
    await expect(page.getByTestId('product-row').filter({ hasText: '무선 이어폰' })).toBeVisible()

    await page.goto(detailUrl)
    await expect(page.getByTestId('product-name')).toHaveText('무선 이어폰')
    const info = page.getByTestId('purchase-info')
    await expect(info).toContainText('2026.12.08 (화)')
    await expect(info).toContainText('149,000원')
    await expect(info).toContainText('온라인 쇼핑몰')
    await expect(page.getByText('SN-0001')).toBeVisible()
    await expect(page.getByText('흰색, 케이스 포함')).toBeVisible()
    await expect(page.locator('[data-testid="timeline"] li')).toHaveCount(3)
    expect(await page.locator('[data-testid="timeline"] li').evaluateAll((els) => els.map((e) => e.getAttribute('data-type')))).toEqual([
      'PURCHASE_REGISTERED',
      'PRODUCT_CREATED',
      'PRODUCT_UPDATED',
    ])
    await expect(page.locator('[data-testid="timeline"] li[data-type="PRODUCT_UPDATED"]')).toContainText('구매가격: 159,000원 → 149,000원')
    await page.goto(`${BASE_URL}/#/settings`)
    await expect(page.getByTestId('workspace-name')).toHaveText('우리 집 물건')
    await context.close()
  } finally {
    rmSync(userDataDir, { recursive: true, force: true })
  }
})
