// E2E-P01~P03: 오프라인 사용, 새 버전 적용, 설치 조건 (Phase 6, DEC-18·DEC-67)
// 서버를 테스트 중에 꺼야 하므로 빌드 결과(dist)를 내주는 전용 서버를 띄운다 (distServer.ts).
import { expect, test, type Page } from '@playwright/test'
import { nextVersion, serveDist, type DistServer } from './distServer'
import { MANUAL_TXT, RECEIPT_PNG } from './fileFixtures'
import { fixClock, toast } from './helpers'

let server: DistServer
test.beforeEach(async () => {
  server = await serveDist()
})
test.afterEach(async () => {
  await server.stop()
})

/** 이 화면이 서비스워커 아래에서 동작할 때까지 (첫 방문은 설치·활성화 뒤 화면을 맡는다) */
async function controlled(page: Page) {
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 15_000 })
}

async function createWorkspace(page: Page, name: string) {
  await expect(page.getByRole('heading', { name: '내 관리 공간 만들기' })).toBeVisible()
  await page.getByLabel('공간 이름').fill(name)
  await page.getByRole('button', { name: '시작하기' }).click()
  await expect(page.getByRole('heading', { name: '첫 물건을 등록해 보세요' })).toBeVisible()
}

const updateBanner = (page: Page) => page.getByRole('complementary', { name: '새 버전 안내' })

test('E2E-P01 한 번 연 뒤에는 서버가 꺼지고 인터넷이 끊겨도 앱을 열고, 등록·파일 첨부·체험·백업을 그대로 쓴다', async ({ page, context }) => {
  await fixClock(page)
  await page.goto(`${server.url}/#/`)
  await createWorkspace(page, '오프라인 집')
  await controlled(page)

  await page.goto(`${server.url}/#/settings`)
  const appCard = page.getByRole('region', { name: '앱·오프라인' })
  await expect(appCard.getByTestId('offline-status')).toHaveText('준비됨')
  await expect(appCard.getByTestId('app-build')).toHaveText(/^[0-9a-f]{12}$/)
  const build = await appCard.getByTestId('app-build').textContent()

  // 서버를 끄고 인터넷도 끊는다
  await server.stop()
  await context.setOffline(true)
  await page.reload()
  await expect(appCard.getByTestId('app-build')).toHaveText(build!)
  expect(await page.evaluate(() => navigator.onLine)).toBe(false)

  // 새 버전 확인은 실패를 알린다
  await appCard.getByRole('button', { name: '새 버전 확인' }).click()
  await expect(page.getByRole('alert').filter({ hasText: '새 버전을 확인하지 못했습니다' })).toBeVisible()

  // 체험: 처음 쓰는 지연 로딩 파일(demoService)도 미리 저장돼 있다
  await page.getByRole('link', { name: '대시보드' }).first().click()
  await page.getByRole('button', { name: '샘플로 둘러보기' }).click()
  await expect(page.getByRole('complementary', { name: '체험 모드' })).toBeVisible()
  await page.getByRole('link', { name: '내 물건' }).first().click()
  await expect(page.getByTestId('result-count')).toHaveText('전체 5개')
  await page.getByRole('complementary', { name: '체험 모드' }).getByRole('button', { name: '체험 끝내기' }).click()
  await page.getByRole('dialog', { name: '체험을 끝낼까요?' }).getByRole('button', { name: '체험 끝내기' }).click()
  await expect(page.getByRole('heading', { name: '첫 물건을 등록해 보세요' })).toBeVisible()

  // 등록 + 영수증 파일 고르기
  await page.getByRole('link', { name: '물건 등록' }).first().click()
  await page.getByLabel('제품명').fill('거실 공기청정기')
  await page.getByLabel('구매일').fill('2026-12-10')
  await page.getByTestId('file-input').setInputFiles([RECEIPT_PNG])
  await expect(page.getByTestId('pending-file')).toHaveCount(1)
  await page.getByRole('button', { name: '등록하기' }).click()
  await expect(page.getByTestId('product-name')).toHaveText('거실 공기청정기')

  // 미리 보기(이 기기에 저장한 파일)
  await page.getByTestId('attachment-open').filter({ hasText: '영수증.png' }).click()
  const preview = page.getByRole('dialog', { name: /영수증\.png/ })
  await expect(preview.locator('img')).toBeVisible()
  expect(await preview.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(40)
  await preview.getByRole('button', { name: '닫기' }).first().click()

  // 상세에서 파일 하나 더
  await page.getByRole('region', { name: '첨부 자료' }).getByRole('button', { name: '파일 추가' }).click()
  const dialog = page.getByRole('dialog', { name: /파일 추가/ })
  await dialog.getByTestId('file-input').setInputFiles([MANUAL_TXT])
  await expect(dialog.getByTestId('pending-file').and(page.locator('[data-state="checking"]'))).toHaveCount(0)
  await dialog.getByRole('button', { name: /저장/ }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByTestId('attachment-row')).toHaveCount(2)

  // 백업 파일 내려받기
  await page.getByRole('link', { name: '설정·데이터' }).first().click()
  const pending = page.waitForEvent('download')
  await page.getByRole('region', { name: '백업·복구' }).getByRole('button', { name: '백업 파일 만들기' }).click()
  const download = await pending
  const { readFile } = await import('node:fs/promises')
  const backup = JSON.parse((await readFile(await download.path())).toString('utf8')) as { data: { products: { name: string }[]; attachments: unknown[] } }
  expect(backup.data.products.map((p) => p.name)).toEqual(['거실 공기청정기'])
  expect(backup.data.attachments).toHaveLength(2)

  // 다시 열어도(여전히 오프라인) 그대로
  await page.goto(`${server.url}/#/products`)
  await expect(page.getByTestId('result-count')).toHaveText('전체 1개')
  await page.getByRole('link', { name: /거실 공기청정기/ }).first().click()
  await expect(page.getByTestId('attachment-row')).toHaveCount(2)
})

test('E2E-P02 새 버전은 [지금 적용]을 눌러야 바뀌고, 다른 탭에서 작성 중인 내용은 새로 불러오지 않고 지킨다', async ({ context }) => {
  await fixClock(context)
  const a = await context.newPage()
  await a.goto(`${server.url}/#/`)
  await createWorkspace(a, '우리집')
  await controlled(a)
  await a.goto(`${server.url}/#/settings`)
  const v1 = (await a.getByTestId('app-build').textContent())!
  expect(v1).toMatch(/^[0-9a-f]{12}$/)

  // 탭 B: 이름 바꾸기 대화상자에 입력 중
  const b = await context.newPage()
  await b.goto(`${server.url}/#/settings`)
  await expect(b.getByTestId('app-build')).toHaveText(v1)
  await b.getByRole('button', { name: '이름 바꾸기' }).click()
  const rename = b.getByRole('dialog', { name: '관리 공간 이름 바꾸기' })
  await rename.getByLabel('공간 이름').fill('작성 중인 이름')

  // 탭 A: 등록 화면에서 입력 중
  await a.getByRole('link', { name: '물건 등록' }).first().click()
  await a.getByLabel('제품명').fill('작성 중인 물건')

  // 서버에 새 버전이 올라오고 브라우저가 확인한다
  server.setServiceWorker(nextVersion('next'))
  await a.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()))
  await expect(updateBanner(a)).toContainText('새 버전이 있습니다')
  await expect(updateBanner(b)).toContainText('새 버전이 있습니다')
  await expect(a.getByLabel('제품명')).toHaveValue('작성 중인 물건')
  await expect(a.getByTestId('app-build')).toHaveCount(0)

  // 입력 화면에서는 한 번 더 묻고, 취소하면 그대로
  await updateBanner(a).getByRole('button', { name: '지금 적용' }).click()
  const confirm = a.getByRole('dialog', { name: '새 버전을 적용할까요?' })
  await expect(confirm).toContainText('작성 중인 내용은 저장되지 않습니다')
  await confirm.getByRole('button', { name: '취소' }).click()
  await expect(a.getByLabel('제품명')).toHaveValue('작성 중인 물건')

  // [나중에]는 이 탭에서만 숨긴다
  await updateBanner(a).getByRole('button', { name: '나중에' }).click()
  await expect(updateBanner(a)).toHaveCount(0)
  await expect(updateBanner(b)).toBeVisible()

  // 설정에서 적용 → 이 탭만 새로 불러온다
  await a.getByRole('link', { name: '설정·데이터' }).first().click()
  const appCard = a.getByRole('region', { name: '앱·오프라인' })
  await expect(appCard).toContainText('적용 대기 중')
  const reloaded = a.waitForEvent('load')
  await appCard.getByRole('button', { name: '지금 적용' }).click()
  await reloaded
  await expect(a.getByTestId('app-build')).toHaveText(`${v1}-next`)
  await expect(updateBanner(a)).toHaveCount(0)

  // 탭 B는 새로 불러오지 않았다: 입력이 그대로이고 안내만 바뀐다
  await expect(updateBanner(b)).toContainText('다른 탭에서 새 버전을 적용했습니다')
  await expect(rename.getByLabel('공간 이름')).toHaveValue('작성 중인 이름')
  await rename.getByRole('button', { name: '취소' }).click()
  const reloadedB = b.waitForEvent('load')
  await updateBanner(b).getByRole('button', { name: '새로고침' }).click()
  await reloadedB
  await expect(b.getByTestId('app-build')).toHaveText(`${v1}-next`)
  await expect(b.getByTestId('workspace-name')).toHaveText('우리집')
  await expect(updateBanner(b)).toHaveCount(0)

  // 앱 파일 캐시는 지금 버전과 바로 전 버전만 남는다
  const keys = await a.evaluate(() => caches.keys())
  expect(keys.sort()).toEqual([`afterbuy-app-${v1}`, `afterbuy-app-${v1}-next`, 'afterbuy-meta'].sort())

  // 같은 버전을 다시 확인하면 안내가 뜨지 않는다
  await a.getByRole('region', { name: '앱·오프라인' }).getByRole('button', { name: '새 버전 확인' }).click()
  await expect(toast(a, '지금 쓰는 버전이 최신입니다')).toBeVisible()
  await expect(updateBanner(a)).toHaveCount(0)
})

/** PNG 머리의 가로·세로 */
function pngSize(buffer: Buffer) {
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
}

test('E2E-P03 매니페스트·아이콘을 브라우저가 읽고, 설치 조건 오류가 없다', async ({ page }) => {
  await page.goto(`${server.url}/#/`)
  await controlled(page)
  const cdp = await page.context().newCDPSession(page)
  const manifest = await cdp.send('Page.getAppManifest')
  expect(manifest.errors).toEqual([])
  const parsed = JSON.parse(manifest.data ?? '{}') as { name: string; short_name: string; display: string; start_url: string; icons: { src: string; sizes: string; purpose: string }[] }
  expect(parsed).toMatchObject({ name: '산 다음 · AFTERBUY', short_name: '산 다음', display: 'standalone', start_url: './' })
  for (const icon of parsed.icons) {
    const response = await page.request.get(new URL(icon.src, `${server.url}/manifest.webmanifest`).href)
    expect(response.status()).toBe(200)
    expect(response.headers()['content-type']).toBe('image/png')
    const [w, h] = icon.sizes.split('x').map(Number)
    expect(pngSize(await response.body())).toEqual({ width: w, height: h })
  }
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors')
  // 자동 테스트 브라우저는 시크릿 프로필이라 'in-incognito'만은 피할 수 없다
  expect(installabilityErrors.filter((e) => e.errorId !== 'in-incognito')).toEqual([])
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', './icons/apple-touch-icon.png')
})
