// E2E-D01~D03: 샘플 체험 공간과 모든 데이터 삭제 (Phase 6, R-01·RISK-10·DEC-16·DEC-66)
import { expect, test, type Page } from '@playwright/test'
import { BASE_URL, EARPHONE, fixClock, registerProduct, startFresh, toast } from './helpers'

/** 실제 저장소(afterbuy)의 내용 전체. 파일 내용은 크기·형식으로 바꿔 비교한다. 연결은 바로 닫는다 */
async function dumpRealDb(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('afterbuy')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    try {
      const out: Record<string, unknown[]> = {}
      for (const store of Array.from(db.objectStoreNames)) {
        const rows = await new Promise<unknown[]>((resolve, reject) => {
          const req = db.transaction(store).objectStore(store).getAll()
          req.onsuccess = () => resolve(req.result)
          req.onerror = () => reject(req.error)
        })
        out[store] = rows.map((row) =>
          Object.fromEntries(Object.entries(row as Record<string, unknown>).map(([k, v]) => [k, v instanceof Blob ? `blob:${v.size}:${v.type}` : v])),
        )
      }
      return out
    } finally {
      db.close()
    }
  })
}

const databaseNames = (page: Page) => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name).sort())

test('E2E-D01 체험 모드: 시작 화면에서 샘플을 열면 배너가 늘 보이고, 다른 탭의 실제 공간과 섞이지 않으며, 체험을 끝내면 샘플만 지워진다', async ({ context }) => {
  await fixClock(context)
  const demo = await context.newPage()
  await demo.goto(`${BASE_URL}/#/`)
  await demo.getByRole('button', { name: '샘플로 둘러보기' }).click()
  const banner = demo.getByRole('complementary', { name: '체험 모드' })
  await expect(banner).toBeVisible()
  await expect(demo.getByRole('heading', { name: '오늘 확인할 일' })).toBeVisible()

  // 오늘(12.16) 기준 샘플: 기한 지난 유지보수, 반품 마감 D-2, 보증 만료 D-24, 진행 중인 수리
  const urgent = demo.getByTestId('urgent-tasks').getByTestId('task-row')
  await expect(urgent).toHaveCount(3)
  await expect(urgent.nth(0)).toContainText('고무 패킹 교체')
  await expect(urgent.nth(0)).toContainText('3일 지남')
  await expect(urgent.nth(1)).toContainText('무선 이어폰')
  await expect(urgent.nth(1)).toContainText('D-2')
  await expect(urgent.nth(2)).toContainText('D-24')
  await expect(demo.getByTestId('active-cases').getByTestId('case-row')).toHaveCount(1)
  // 체험 공간은 백업하지 않으므로 백업을 권하지 않는다
  await expect(demo.getByTestId('backup-reminder')).toHaveCount(0)

  // 다른 화면에서도 배너가 보이고, 샘플 이력으로 찾을 수 있다
  await demo.getByRole('navigation', { name: '주 메뉴' }).first().getByRole('link', { name: '내 물건' }).click()
  await expect(banner).toBeVisible()
  await expect(demo.getByTestId('product-card')).toHaveCount(5)
  await demo.getByRole('searchbox', { name: '검색' }).fill('끊김')
  await expect(demo.getByTestId('product-card')).toHaveCount(1)
  await expect(demo.getByTestId('history-match')).toContainText('사건 기록')

  // 다른 탭은 실제 공간이다: 아직 없으므로 시작 화면. 실제 공간을 만들고 물건을 등록한다
  const real = await context.newPage()
  await real.goto(`${BASE_URL}/#/`)
  await expect(real.getByRole('heading', { name: '내 관리 공간 만들기' })).toBeVisible()
  await expect(real.getByRole('complementary', { name: '체험 모드' })).toHaveCount(0)
  await real.getByLabel('공간 이름').fill('우리집')
  await real.getByRole('button', { name: '시작하기' }).click()
  await registerProduct(real, { name: '실제 냉장고', category: '가전제품', purchaseDate: '2026-11-30' })
  const before = await dumpRealDb(real)
  expect(before.products).toHaveLength(1)

  // 체험 공간에서 등록한 물건은 실제 공간에 들어가지 않는다
  await registerProduct(demo, { name: '체험 중 등록한 스탠드' })
  await expect(banner).toBeVisible()
  await real.goto(`${BASE_URL}/#/products`)
  await expect(real.getByTestId('product-card')).toHaveCount(1)
  await expect(real.getByTestId('product-card')).toContainText('실제 냉장고')
  expect(await dumpRealDb(real)).toEqual(before)

  // 체험 끝내기 → 이 탭도 실제 공간(우리집)으로 돌아오고, 체험 저장소는 지워진다
  await banner.getByRole('button', { name: '체험 끝내기' }).click()
  const confirm = demo.getByRole('dialog', { name: '체험을 끝낼까요?' })
  await expect(confirm).toContainText('내 관리 공간(실제 데이터)은 그대로입니다')
  await confirm.getByRole('button', { name: '체험 끝내기' }).click()
  await expect(demo.getByRole('heading', { name: '오늘 확인할 일' })).toBeVisible()
  await expect(banner).toHaveCount(0)
  await expect(demo).toHaveURL(`${BASE_URL}/#/`)
  await demo.getByRole('navigation', { name: '주 메뉴' }).first().getByRole('link', { name: '내 물건' }).click()
  await expect(demo.getByTestId('product-card')).toHaveCount(1)
  await expect(demo.getByTestId('product-card')).toContainText('실제 냉장고')
  expect(await databaseNames(demo)).toEqual(['afterbuy'])
  expect(await dumpRealDb(demo)).toEqual(before)

  // 다시 열어도 실제 공간 그대로
  await real.reload()
  await expect(real.getByTestId('product-card')).toHaveCount(1)
})

test('E2E-D02 체험 모드: 빈 대시보드에서 샘플을 열고, 새로고침해도 체험이 이어지며, 설정에서는 백업·복구가 막히고 체험을 끝낼 수 있다', async ({ page }) => {
  await startFresh(page, '우리집')
  const firstRun = page.getByRole('heading', { name: '첫 물건을 등록해 보세요' })
  await expect(firstRun).toBeVisible()
  await page.getByRole('button', { name: '샘플로 둘러보기' }).click()
  const banner = page.getByRole('complementary', { name: '체험 모드' })
  await expect(banner).toBeVisible()
  await expect(page.getByTestId('urgent-tasks').getByTestId('task-row')).toHaveCount(3)

  // 같은 탭에서 새로고침해도 체험 공간이 그대로다
  await page.reload()
  await expect(banner).toBeVisible()
  await expect(page.getByTestId('urgent-tasks').getByTestId('task-row')).toHaveCount(3)

  await page.goto(`${BASE_URL}/#/settings`)
  await expect(page.getByTestId('demo-backup-notice')).toBeVisible()
  await expect(page.getByRole('button', { name: '백업 파일 만들기' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '백업 파일로 복구' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: '위험 구역' })).toHaveCount(0)
  await expect(page.getByTestId('workspace-name')).toHaveText('샘플 체험 공간')

  const card = page.getByRole('region', { name: '체험 공간' })
  await card.getByRole('button', { name: '체험 끝내기' }).click()
  // 취소하면 체험이 이어진다
  await page.getByRole('dialog', { name: '체험을 끝낼까요?' }).getByRole('button', { name: '취소' }).click()
  await expect(banner).toBeVisible()
  await card.getByRole('button', { name: '체험 끝내기' }).click()
  await page.getByRole('dialog', { name: '체험을 끝낼까요?' }).getByRole('button', { name: '체험 끝내기' }).click()

  await expect(firstRun).toBeVisible()
  await expect(banner).toHaveCount(0)
  await page.goto(`${BASE_URL}/#/settings`)
  await expect(page.getByTestId('workspace-name')).toHaveText('우리집')
  await expect(page.getByRole('region', { name: '위험 구역' })).toBeVisible()
  expect(await databaseNames(page)).toEqual(['afterbuy'])
})

test('E2E-D03 모든 데이터 삭제: 확인 문구를 정확히 입력해야 지워지고, 취소하면 그대로이며, 지우기 전에 백업 파일을 만들 수 있다', async ({ page }) => {
  await startFresh(page, '우리집')
  await registerProduct(page, EARPHONE)
  await page.goto(`${BASE_URL}/#/settings`)
  const zone = page.getByRole('region', { name: '위험 구역' })
  await zone.getByRole('button', { name: '모든 데이터 삭제' }).click()
  const dialog = page.getByRole('dialog', { name: '모든 데이터 삭제' })
  await expect(dialog).toContainText('물건 1개')
  await expect(dialog).toContainText('마지막 백업: 없음')
  const confirm = dialog.getByRole('button', { name: '모두 삭제' })
  await expect(confirm).toBeDisabled()
  await dialog.getByLabel('확인 문구').fill('모든 데이터')
  await expect(confirm).toBeDisabled()
  await dialog.getByLabel('확인 문구').press('Enter')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '취소' }).click()
  await expect(dialog).toBeHidden()
  await page.goto(`${BASE_URL}/#/products`)
  await expect(page.getByTestId('product-card')).toHaveCount(1)

  await page.goto(`${BASE_URL}/#/settings`)
  await zone.getByRole('button', { name: '모든 데이터 삭제' }).click()
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: '먼저 백업 파일 만들기' }).click()
  expect((await download).suggestedFilename()).toMatch(/\.json$/)
  await expect(dialog).toContainText('마지막 백업: 2026.12.16')
  await dialog.getByLabel('확인 문구').fill('모든 데이터 삭제')
  await expect(confirm).toBeEnabled()
  await confirm.click()

  await expect(page.getByRole('heading', { name: '내 관리 공간 만들기' })).toBeVisible()
  await expect(toast(page, '모든 데이터를 지웠습니다')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: '내 관리 공간 만들기' })).toBeVisible()
  await page.getByLabel('공간 이름').fill('새 공간')
  await page.getByRole('button', { name: '시작하기' }).click()
  await page.goto(`${BASE_URL}/#/products`)
  await expect(page.getByText('아직 등록한 물건이 없어요')).toBeVisible()
})
