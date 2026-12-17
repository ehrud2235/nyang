// E2E-N06 (NFR-06): 물건 500개·이벤트 5,000개에서 대시보드·검색이 200ms 안에 응답하는지 실제 브라우저(헤드리스 Chromium)로 잰다.
// 재는 구간: 누르거나 입력한 순간부터 결과가 화면에 그려질 때까지(다음 그리기 두 번). 다섯 번 재서 가운값으로 판정한다.
// 클라우드 컨테이너의 측정값이며 사용자 PC 체감과 같지 않다. 값은 IMPLEMENTATION_LOG에 남긴다.
import { expect, test, type Page } from '@playwright/test'
import { BASE_URL, toast } from './helpers'
import { makePerfBackup } from './perfData'

const LIMIT_MS = 200
const RUNS = 5

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!

/** 링크를 누르고 selector가 나타나 그려질 때까지 */
function timeNavigation(page: Page, linkName: string, selector: string) {
  return page.evaluate(
    async ({ linkName, selector }) => {
      const link = [...document.querySelectorAll<HTMLAnchorElement>('a')].find((a) => a.textContent?.trim() === linkName && a.offsetParent !== null)
      if (!link) throw new Error(`링크 없음: ${linkName}`)
      const painted = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
      const start = performance.now()
      link.click()
      while (!document.querySelector(selector)) await new Promise((r) => requestAnimationFrame(r))
      await painted()
      return performance.now() - start
    },
    { linkName, selector },
  )
}

/** 검색칸에 입력하고 결과 개수 문구가 바뀌어 그려질 때까지 */
function timeSearch(page: Page, query: string) {
  return page.evaluate(async (query) => {
    const input = document.querySelector<HTMLInputElement>('input[type="search"]')!
    const count = document.querySelector('[data-testid="result-count"]')!
    const before = count.textContent
    const painted = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    const start = performance.now()
    setValue.call(input, query)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    while (document.querySelector('[data-testid="result-count"]')!.textContent === before) await new Promise((r) => requestAnimationFrame(r))
    await painted()
    return { ms: performance.now() - start, text: document.querySelector('[data-testid="result-count"]')!.textContent }
  }, query)
}

test('E2E-N06 물건 500개·이벤트 5,000개: 대시보드·내 물건 이동과 검색이 200ms 안에 그려진다', async ({ page }) => {
  test.setTimeout(120_000)
  const backup = makePerfBackup()
  expect(backup.counts).toMatchObject({ products: 500, events: 5000 })
  // 기대 결과는 만든 데이터에서 직접 센다
  const { data } = JSON.parse(backup.buffer.toString('utf8')) as { data: { products: { id: string; name: string; purchasePlace: string }[]; events: { productId: string; description: string }[] } }
  const expected = {
    name: data.products.filter((p) => p.name.includes('공기청정기')).length,
    history: new Set(data.events.filter((e) => e.description.includes('택배 수리')).map((e) => e.productId)).size,
    place: data.products.filter((p) => p.purchasePlace === '아울렛').length,
  }

  // 시계를 고정하지 않는다: 고정 시계는 performance.now와 requestAnimationFrame까지 바꿔 측정이 실제와 달라진다
  await page.goto(`${BASE_URL}/#/`)
  await page.getByRole('button', { name: '백업 파일에서 복구' }).click()
  const dialog = page.getByRole('dialog', { name: '백업 파일로 복구' })
  // 백업 검사(1.7MB, 기록 6천여 개): 예전 스캐너는 여기서 30초 넘게 걸렸다 (UT-BK-08에 회귀 테스트)
  let started = Date.now()
  await dialog.getByTestId('backup-file-input').setInputFiles({ name: backup.name, mimeType: 'application/json', buffer: backup.buffer })
  await expect(dialog.getByTestId('backup-integrity')).toContainText('체크섬 일치')
  const inspectMs = Date.now() - started
  expect(inspectMs).toBeLessThan(5000)
  started = Date.now()
  await dialog.getByRole('button', { name: '복구하기' }).click()
  await expect(toast(page, '백업 파일에서 복구했습니다. 물건 500개')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('heading', { name: '오늘 확인할 일' })).toBeVisible()
  const restoreMs = Date.now() - started

  // 앱 열기(저장소에서 전부 읽기 포함): 참고 값
  await page.reload()
  await expect(page.getByTestId('urgent-tasks')).toBeVisible()
  const coldStart = await page.evaluate(() => performance.now())

  const results: Record<string, number[]> = { '대시보드 이동': [], '검색(물건 이름)': [], '검색(이력 내용)': [], '검색(구매처)': [], '내 물건 이동(500개)': [], '관리 센터 이동': [] }
  for (let run = 0; run < RUNS; run++) {
    await page.goto(`${BASE_URL}/#/products`)
    await expect(page.getByTestId('result-count')).toHaveText('전체 500개')
    results['대시보드 이동']!.push(await timeNavigation(page, '대시보드', '[data-testid="urgent-tasks"]'))
    results['관리 센터 이동']!.push(await timeNavigation(page, '관리 센터', '[role="tablist"], [data-testid="task-list"], h1'))
    results['내 물건 이동(500개)']!.push(await timeNavigation(page, '내 물건', '[data-testid="result-count"]'))
    await expect(page.getByTestId('result-count')).toHaveText('전체 500개')

    const byName = await timeSearch(page, '공기청정기')
    expect(byName.text).toBe(`${expected.name}개 찾음 · 전체 500개`)
    results['검색(물건 이름)']!.push(byName.ms)
    const byHistory = await timeSearch(page, '택배 수리')
    expect(byHistory.text).toBe(`${expected.history}개 찾음 · 전체 500개`)
    results['검색(이력 내용)']!.push(byHistory.ms)
    const byPlace = await timeSearch(page, '아울렛')
    expect(byPlace.text).toBe(`${expected.place}개 찾음 · 전체 500개`)
    results['검색(구매처)']!.push(byPlace.ms)
  }

  const summary = Object.fromEntries(Object.entries(results).map(([k, v]) => [k, { median: Math.round(median(v)), max: Math.round(Math.max(...v)), runs: v.map(Math.round) }]))
  const reference = `백업 검사 ${inspectMs}ms · 복구 ${restoreMs}ms · 앱 열기 ${Math.round(coldStart)}ms`
  console.log(`E2E-N06 ${reference}`, JSON.stringify(summary))
  test.info().annotations.push({ type: 'E2E-N06', description: `${reference}; ${JSON.stringify(summary)}` })
  for (const key of ['대시보드 이동', '내 물건 이동(500개)', '검색(물건 이름)', '검색(이력 내용)', '검색(구매처)'] as const) {
    expect(summary[key]!.median, `${key} 가운값(ms)`).toBeLessThan(LIMIT_MS)
  }
})
