// 사용성 시나리오 A~F 재현 (USER_JOURNEY §2, 설계서 §08) — Phase 7
// 사람이 하는 조작(누르기·입력·고르기·파일 선택·주소 열기·뒤로)을 세고, 자동화가 조작한 시간을 남긴다.
// 걸린 시간은 기계 속도이므로 사람 목표 시간(A 1분, B 10초, C 1분)의 근거로 쓰지 않는다. 사람 기준은 docs/WINDOWS_TEST.md에서 잰다.
// 결과 형식: 콘솔 'SCENARIO {...}' 한 줄 + 테스트 주석(annotation). (클라우드 헤드리스 Chromium 결과이며 실제 Windows PC 검증과는 별개)
import { chromium, expect, test, type Download, type Locator, type Page, type TestInfo } from '@playwright/test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RECEIPT_PNG, pdfBytes, sha256, type FilePayload } from './fileFixtures'
import { BASE_URL, EARPHONE, fixClock, registerProduct, startFresh, timelineTypes, toast } from './helpers'

interface StepMark {
  step: string
  actions: number
  ms: number
}

/** 사람 조작을 세는 기록기. 확인(assert)과 준비 작업은 세지 않는다. */
function recorder(testInfo: TestInfo, scenario: string) {
  let actions = 0
  let lastActions = 0
  const started = Date.now()
  let lastAt = started
  const marks: StepMark[] = []
  const act = async <T>(run: () => Promise<T>): Promise<T> => {
    actions += 1
    return run()
  }
  return {
    click: (l: Locator) => act(() => l.click()),
    fill: (l: Locator, value: string) => act(() => l.fill(value)),
    select: (l: Locator, label: string) => act(async () => void (await l.selectOption({ label }))),
    check: (l: Locator) => act(() => l.check()),
    files: (l: Locator, files: FilePayload[]) => act(() => l.setInputFiles(files)),
    open: (page: Page, url: string) => act(async () => void (await page.goto(url))),
    back: (page: Page) => act(async () => void (await page.goBack())),
    /** 앞 단계 끝: 그 단계의 조작 수와 걸린 시간 */
    mark(step: string) {
      const now = Date.now()
      marks.push({ step, actions: actions - lastActions, ms: now - lastAt })
      lastAt = now
      lastActions = actions
    },
    done() {
      const ms = Date.now() - started
      const summary = { scenario, actions, ms, steps: marks }
      testInfo.annotations.push({ type: 'scenario', description: `${scenario}: 조작 ${actions}회 · ${(ms / 1000).toFixed(1)}초(자동화)` })
      console.log(`SCENARIO ${JSON.stringify(summary)}`)
      return summary
    },
  }
}

async function bytesOf(download: Download): Promise<Buffer> {
  return readFileSync(await download.path())
}

async function downloadedHash(page: Page, fileName: string): Promise<string> {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: `${fileName} 내려받기` }).click()
  return sha256(await bytesOf(await pending))
}

const nav = (page: Page, name: string) => page.getByRole('navigation', { name: '주 메뉴' }).first().getByRole('link', { name })

test('시나리오 A: 이어폰을 사고 구매 정보·반품 마감·보증·영수증을 한 화면에서 등록하면, 상세와 대시보드에 다음 일정이 보인다', async ({ page }, testInfo) => {
  // NFR-05: 처음 열기부터 등록(파일 첨부)·대시보드까지 이 앱 주소 밖으로 나가는 요청이 없다
  const external: string[] = []
  page.on('request', (r) => {
    const url = new URL(r.url())
    if (url.protocol.startsWith('http') && url.host !== new URL(BASE_URL).host) external.push(r.url())
  })
  // 산 지 나흘째(12.05). 반품 마감 12.08은 D-3이라 '지금 처리할 일'에 들어간다.
  await startFresh(page, '내 물건', new Date('2026-12-05T10:00:00+09:00'))
  const s = recorder(testInfo, 'A')

  // 1. 대시보드에서 [첫 물건 등록하기]
  await s.click(page.getByRole('link', { name: '첫 물건 등록하기' }))
  await expect(page.getByRole('heading', { name: '물건 등록', exact: true })).toBeVisible()
  s.mark('등록 화면 열기')

  // 2. 구매 정보
  await s.fill(page.getByLabel('제품명'), '무선 이어폰')
  await s.select(page.getByLabel('카테고리'), '전자기기')
  await s.fill(page.getByLabel('제조사'), '소리나라')
  await s.fill(page.getByLabel('구매일'), '2026-12-01')
  await s.fill(page.getByLabel('구매가격'), '159000')
  await s.fill(page.getByLabel('구매처'), '온라인 쇼핑몰')
  s.mark('구매 정보 입력')

  // 3. 사용자가 판매처·보증서에서 확인한 날짜
  await s.fill(page.getByLabel('반품 마감일'), '2026-12-08')
  await s.fill(page.getByLabel('보증 종료일'), '2027-12-01')
  s.mark('반품 마감·보증 입력')

  // 4. 영수증 사진
  await s.files(page.getByTestId('file-input'), [RECEIPT_PNG])
  await expect(page.getByTestId('pending-file')).toHaveAttribute('data-state', 'ready')
  s.mark('영수증 첨부')

  // 5. 저장 → 상세: 다음 일정에 반품 마감 D-3, 머리글 배지에 보증 만료일
  await s.click(page.getByRole('button', { name: '등록하기' }))
  await expect(page.getByTestId('product-name')).toHaveText('무선 이어폰')
  const next = page.getByTestId('next-tasks')
  await expect(next).toContainText('반품 마감')
  await expect(next).toContainText('D-3')
  await expect(page.getByTestId('warranty-badge')).toContainText('보증 중 · 2027.12.01까지')
  await expect(page.getByTestId('purchase-info')).toContainText('159,000원')
  await expect(page.getByRole('region', { name: '첨부 자료' })).toContainText('영수증.png')
  s.mark('저장 후 상세 확인')

  // 6. 대시보드: 3일 안의 반품 마감은 '지금 처리할 일'
  await s.click(nav(page, '대시보드'))
  const urgent = page.getByTestId('urgent-tasks').getByTestId('task-row')
  await expect(urgent).toHaveCount(1)
  await expect(urgent).toContainText('무선 이어폰')
  await expect(urgent).toContainText('D-3')
  s.mark('대시보드 확인')

  expect(s.done().actions).toBe(12)
  expect(external).toEqual([])
})

test('시나리오 B: 한 달 전 산 키보드를 검색하면 결과 카드에서 보증 기간을 바로 보고, 상세에 다녀와도 검색 결과가 그대로다', async ({ page }, testInfo) => {
  await startFresh(page)
  // 준비: 물건 세 개 (조작 수에 넣지 않음)
  await registerProduct(page, { ...EARPHONE, warrantyEndDate: '2027-12-07' })
  await registerProduct(page, { name: '기계식 키보드', category: '전자기기', brand: '타자공방', purchaseDate: '2026-11-15', purchasePrice: '89000', purchasePlace: '전자상가', warrantyStartDate: '2026-11-15', warrantyEndDate: '2027-11-15', warrantyProvider: '제조사' })
  await registerProduct(page, { name: '공기청정기', category: '가전제품', purchaseDate: '2026-06-10', purchasePlace: '가전 매장' })
  await page.goto(`${BASE_URL}/#/`)
  await expect(page.getByRole('heading', { name: '오늘 확인할 일' })).toBeVisible()

  const s = recorder(testInfo, 'B')
  // 1. 내 물건 → "키보드" 검색
  await s.click(nav(page, '내 물건'))
  await s.fill(page.getByRole('searchbox', { name: '검색' }), '키보드')
  const card = page.getByTestId('product-card')
  await expect(card).toHaveCount(1)
  s.mark('검색')

  // 2. 결과 카드의 보증 배지
  await expect(card).toContainText('기계식 키보드')
  await expect(card).toContainText('보증 중 · 2027.11.15까지')
  s.mark('보증 배지 확인')

  // 3. 상세 상단: 구매일·구매처·가격, 보증 기간·제공 주체
  await s.click(card)
  await expect(page.getByTestId('product-name')).toHaveText('기계식 키보드')
  const info = page.getByTestId('purchase-info')
  await expect(info).toContainText('2026.11.15')
  await expect(info).toContainText('89,000원')
  await expect(info).toContainText('전자상가')
  await expect(page.getByTestId('warranty-item')).toContainText('2026.11.15 ~ 2027.11.15')
  await expect(page.getByTestId('warranty-item')).toContainText('· 제조사')
  s.mark('상세 확인')

  // 4. 뒤로 → 같은 검색 결과
  await s.back(page)
  await expect(page).toHaveURL(/#\/products\?(.*&)?q=%ED%82%A4%EB%B3%B4%EB%93%9C/)
  await expect(page.getByRole('searchbox', { name: '검색' })).toHaveValue('키보드')
  await expect(page.getByTestId('product-card')).toHaveCount(1)
  s.mark('뒤로 가기')

  expect(s.done().actions).toBe(4)
})

test('시나리오 C: 고장 난 모니터를 수리 접수하고, 진행·완료(비용·수리 내역서)를 기록하면 대시보드와 타임라인에 순서대로 남는다', async ({ page }, testInfo) => {
  await startFresh(page)
  await registerProduct(page, { name: '27인치 모니터', category: '전자기기', purchaseDate: '2026-10-02', purchasePlace: '전자상가', warrantyEndDate: '2027-10-01' })
  const s = recorder(testInfo, 'C')

  // 1~2. 상세 → [수리 접수] → 제목·접수처·접수번호·접수일
  await s.click(page.getByRole('region', { name: '보증 및 수리' }).getByRole('button', { name: '수리 접수' }))
  const form = page.getByRole('dialog', { name: '수리 접수' })
  await s.fill(form.getByLabel('제목'), '화면 깜빡임')
  await s.fill(form.getByLabel('시작일'), '2026-12-12')
  await s.fill(form.getByLabel('접수처·상대방'), '서비스센터')
  await s.fill(form.getByLabel('접수번호'), 'R-1212')
  await s.click(form.getByRole('button', { name: '만들기' }))
  await expect(page.getByTestId('case-status')).toHaveText('접수됨')
  s.mark('수리 접수')

  // 3. 며칠 뒤: 진행 중 + 상담 내용
  await s.click(page.getByRole('button', { name: '상태 변경' }).first())
  let dialog = page.getByRole('dialog', { name: '상태 변경' })
  await s.check(dialog.getByRole('radio', { name: '진행 중', exact: true }))
  await s.fill(dialog.getByLabel('날짜'), '2026-12-14')
  await s.fill(dialog.getByLabel('메모'), '센터 상담: 메인보드 교체 필요')
  await s.click(dialog.getByRole('button', { name: '변경' }))
  await expect(page.getByTestId('case-status')).toHaveText('진행 중')
  s.mark('진행 중 기록')

  // 4. 완료: 비용·결과와 수리 내역서
  await s.click(page.getByRole('button', { name: '상태 변경' }).first())
  dialog = page.getByRole('dialog', { name: '상태 변경' })
  await s.check(dialog.getByRole('radio', { name: '완료', exact: true }))
  await s.fill(dialog.getByLabel('메모'), '메인보드 교체 완료')
  await s.fill(dialog.getByLabel('최종 비용'), '45000')
  const report: FilePayload = { name: 'repair-report.pdf', mimeType: 'application/pdf', buffer: pdfBytes('Mainboard replaced') }
  await s.files(dialog.getByTestId('file-input'), [report])
  await expect(dialog.getByTestId('pending-file')).toHaveAttribute('data-state', 'ready')
  await s.click(dialog.getByRole('button', { name: '변경' }))
  await expect(toast(page, "상태를 '완료'로 바꿨습니다 · 파일 1개 첨부")).toBeVisible()
  await expect(page.getByTestId('case-info')).toContainText('45,000원')
  s.mark('완료 기록')

  // 대시보드: 진행 중인 관리 건에서 빠지고 완료된 작업에
  await s.click(nav(page, '대시보드'))
  await expect(page.getByTestId('active-cases')).toHaveCount(0)
  const done = page.getByTestId('recently-done')
  await s.click(done.getByText('완료된 작업'))
  await expect(done.getByTestId('case-row')).toContainText('화면 깜빡임')
  s.mark('대시보드 확인')

  // 5. 제품 타임라인: 접수 → 진행 → 완료가 날짜순
  await s.click(done.getByTestId('case-row').getByTestId('case-product'))
  await expect(page.getByTestId('product-name')).toHaveText('27인치 모니터')
  const types = await timelineTypes(page)
  expect(types.filter((t) => t?.startsWith('CASE_'))).toEqual(['CASE_OPENED', 'CASE_STATUS_CHANGED', 'CASE_STATUS_CHANGED'])
  const items = page.getByTestId('timeline').locator('li')
  const texts = await items.allInnerTexts()
  const at = (needle: string) => texts.findIndex((t) => t.includes(needle))
  expect(at('수리 접수: 화면 깜빡임')).toBeGreaterThanOrEqual(0)
  expect(at('접수됨 → 진행 중')).toBeGreaterThan(at('수리 접수: 화면 깜빡임'))
  expect(at('진행 중 → 완료')).toBeGreaterThan(at('접수됨 → 진행 중'))
  expect(texts[at('진행 중 → 완료')]).toContain('비용 45,000원')
  s.mark('타임라인 확인')

  expect(s.done().actions).toBe(20)
})

test('시나리오 D: 필터 교체를 6개월마다로 등록하면 7일 전부터 지금 처리할 일에 나오고, 완료하면 다음 예정일(완료일+6개월)을 만든다', async ({ page }, testInfo) => {
  // 12.16 23:50에 시작해 자정을 넘긴다: 예정일 12.24는 등록할 때 D-8, 자정 뒤 D-7
  await startFresh(page, '내 물건', new Date('2026-12-16T23:50:00+09:00'))
  await registerProduct(page, { name: '공기청정기', category: '가전제품', purchaseDate: '2026-06-10', purchasePlace: '가전 매장' })
  const s = recorder(testInfo, 'D')

  // 1. 상세 → [유지보수 추가] → 이름·다음 예정일·반복 6개월
  await s.click(page.getByRole('button', { name: '유지보수 추가' }))
  const add = page.getByRole('dialog', { name: '유지보수 일정 추가' })
  await s.fill(add.getByLabel('제목'), '필터 교체')
  await s.fill(add.getByLabel('예정일'), '2026-12-24')
  await s.fill(add.getByRole('textbox', { name: '반복 주기' }), '6')
  await s.select(add.getByLabel('반복 단위'), '개월')
  await s.click(add.getByRole('button', { name: '추가' }))
  await expect(toast(page, '유지보수 일정을 추가했습니다')).toBeVisible()
  await expect(page.getByTestId('maintenance-list').getByTestId('repeat-label')).toHaveText('· 6개월마다')
  s.mark('유지보수 등록')

  // 2. D-8: 다가오는 일정에만 있다 → 자정이 지나 D-7이 되면 지금 처리할 일
  await s.click(nav(page, '대시보드'))
  await expect(page.getByTestId('upcoming-tasks')).toContainText('필터 교체')
  await expect(page.getByTestId('urgent-tasks')).toHaveCount(0)
  await page.clock.fastForward('15:00')
  const urgent = page.getByTestId('urgent-tasks').getByTestId('task-row')
  await expect(urgent).toContainText('필터 교체')
  await expect(urgent).toContainText('D-7')
  await expect(urgent.getByTestId('task-repeat')).toHaveText('· 6개월마다')
  s.mark('7일 전 알림 확인')

  // 3. 완료: 처리한 날짜·메모·비용, 다음 예정일 제안 확인
  await s.click(urgent.getByRole('button', { name: '완료', exact: true }))
  const done = page.getByRole('dialog', { name: '필터 교체 · 완료' })
  await expect(done.getByLabel('처리한 날짜')).toHaveValue('2026-12-17')
  await expect(done.getByLabel('다음 예정일')).toHaveValue('2027-06-17')
  await s.fill(done.getByLabel('비용'), '32000')
  await s.fill(done.getByLabel('메모'), '정품 필터로 교체')
  await s.click(done.getByRole('button', { name: '완료', exact: true }))
  await expect(toast(page, '완료로 표시했습니다 · 다음 예정일 2027.06.17')).toBeVisible()
  await expect(page.getByTestId('urgent-tasks')).toHaveCount(0)
  s.mark('완료 기록')

  // 4. 상세의 유지보수 이력과 타임라인
  await s.click(page.getByTestId('recently-done').getByText('완료된 작업'))
  await s.click(page.getByTestId('recently-done').getByTestId('task-product'))
  const history = page.getByTestId('maintenance-history')
  await expect(history).toContainText('완료 2026.12.17')
  await expect(history).toContainText('비용 32,000원')
  await expect(history).toContainText('다음 예정일 2027.06.17')
  await expect(page.getByTestId('maintenance-list')).toContainText('2027.06.17')
  await expect(page.getByTestId('timeline').locator('li[data-type="MAINTENANCE_COMPLETED"]')).toContainText('필터 교체 완료')
  s.mark('이력 확인')

  expect(s.done().actions).toBe(13)
})

test('시나리오 E: 등록·첨부 뒤 브라우저를 완전히 닫았다가 다시 열면, 대시보드·내 물건·상세·첨부 파일이 그대로다', async ({}, testInfo) => {
  const userDataDir = mkdtempSync(join(tmpdir(), 'afterbuy-scenario-e-'))
  const launch = () => chromium.launchPersistentContext(userDataDir, { locale: 'ko-KR', timezoneId: 'Asia/Seoul', viewport: { width: 1366, height: 860 }, acceptDownloads: true })
  try {
    // 1회차(준비): 공간 만들기 → 영수증을 붙여 등록 → 메모 수정
    let context = await launch()
    await fixClock(context)
    let page = context.pages()[0] ?? (await context.newPage())
    await page.goto(`${BASE_URL}/#/`)
    await page.getByLabel('공간 이름').fill('우리 집')
    await page.getByRole('button', { name: '시작하기' }).click()
    await page.goto(`${BASE_URL}/#/products/new`)
    await page.getByLabel('제품명').fill('무선 이어폰')
    await page.getByLabel('구매일').fill('2026-12-08')
    await page.getByLabel('반품 마감일').fill('2026-12-22')
    await page.getByTestId('file-input').setInputFiles([RECEIPT_PNG])
    await expect(page.getByTestId('pending-file')).toHaveAttribute('data-state', 'ready')
    await page.getByRole('button', { name: '등록하기' }).click()
    await expect(page.getByTestId('product-name')).toHaveText('무선 이어폰')
    await page.getByRole('link', { name: '수정' }).click()
    await page.getByLabel('메모').fill('왼쪽 유닛 가끔 끊김')
    await page.getByRole('button', { name: '변경 내용 저장' }).click()
    await expect(page.getByText('왼쪽 유닛 가끔 끊김', { exact: true })).toBeVisible()
    await context.close() // 브라우저 프로세스 종료

    // 2회차: 같은 프로필로 다시 실행해 주소를 연다
    context = await launch()
    await fixClock(context)
    page = context.pages()[0] ?? (await context.newPage())
    const s = recorder(testInfo, 'E')
    await s.open(page, `${BASE_URL}/`)
    await expect(page.getByRole('heading', { name: '오늘 확인할 일' })).toBeVisible()
    await expect(page.getByRole('heading', { name: '내 관리 공간 만들기' })).toHaveCount(0)
    await expect(page.getByTestId('upcoming-tasks')).toContainText('무선 이어폰')
    s.mark('다시 열어 대시보드 확인')

    await s.click(nav(page, '내 물건'))
    await expect(page.getByTestId('product-card')).toHaveCount(1)
    await s.click(page.getByTestId('product-card'))
    await expect(page.getByTestId('product-name')).toHaveText('무선 이어폰')
    await expect(page.getByText('왼쪽 유닛 가끔 끊김', { exact: true })).toBeVisible()
    await expect(page.getByTestId('return-list')).toContainText('2026.12.22')
    s.mark('내 물건 → 상세 확인')

    const pending = page.waitForEvent('download')
    await s.click(page.getByRole('button', { name: '영수증.png 내려받기' }))
    expect(sha256(await bytesOf(await pending))).toBe(sha256(RECEIPT_PNG.buffer))
    s.mark('첨부 파일 확인')
    expect(s.done().actions).toBe(4)
    await context.close()
  } finally {
    rmSync(userDataDir, { recursive: true, force: true })
  }
})

test('시나리오 F: 백업 파일을 만들어 다른 브라우저의 시작 화면에서 복구하면 물건·일정·관리 건·타임라인·첨부가 같고, 바뀐 파일은 거부한다', async ({ page, browser }, testInfo) => {
  // 준비: 이어폰(반품 마감·보증·영수증)과 수리 건
  await startFresh(page, '우리 집')
  await page.goto(`${BASE_URL}/#/products/new`)
  await page.getByLabel('제품명').fill('무선 이어폰')
  await page.getByLabel('구매일').fill('2026-12-08')
  await page.getByLabel('반품 마감일').fill('2026-12-22')
  await page.getByLabel('보증 종료일').fill('2027-12-07')
  await page.getByTestId('file-input').setInputFiles([RECEIPT_PNG])
  await expect(page.getByTestId('pending-file')).toHaveAttribute('data-state', 'ready')
  await page.getByRole('button', { name: '등록하기' }).click()
  await expect(page.getByTestId('product-name')).toHaveText('무선 이어폰')
  const productUrl = page.url()
  await page.getByRole('region', { name: '보증 및 수리' }).getByRole('button', { name: '수리 접수' }).click()
  const form = page.getByRole('dialog', { name: '수리 접수' })
  await form.getByLabel('제목').fill('왼쪽 소리 끊김')
  await form.getByRole('button', { name: '만들기' }).click()
  await expect(page.getByTestId('case-status')).toHaveText('접수됨')
  await page.goto(productUrl)
  const originalTypes = await timelineTypes(page)

  const s = recorder(testInfo, 'F')
  // 1. 설정 → [백업 파일 만들기]
  await s.click(page.getByRole('link', { name: '설정·데이터' }))
  const pending = page.waitForEvent('download')
  await s.click(page.getByRole('region', { name: '백업·복구' }).getByRole('button', { name: '백업 파일 만들기' }))
  const download = await pending
  const buffer = await bytesOf(download)
  const name = download.suggestedFilename()
  s.mark('백업 파일 만들기')

  // 2. 다른 브라우저(새 프로필): 시작 화면의 [백업 파일에서 복구] → 파일 고르기
  const other = await browser.newContext({ locale: 'ko-KR', timezoneId: 'Asia/Seoul', viewport: { width: 1366, height: 860 }, acceptDownloads: true })
  const p2 = await other.newPage()
  await fixClock(p2, new Date('2026-12-20T09:00:00+09:00'))
  await s.open(p2, `${BASE_URL}/`)
  await s.click(p2.getByRole('button', { name: '백업 파일에서 복구' }))
  const dialog = p2.getByRole('dialog', { name: '백업 파일로 복구' })
  await s.files(dialog.getByTestId('backup-file-input'), [{ name, mimeType: 'application/json', buffer }])
  s.mark('다른 브라우저에서 파일 고르기')

  // 3. 검사 결과(날짜·개수·무결성)를 보고 복구
  await expect(dialog.getByTestId('backup-integrity')).toHaveText('무결성 확인: 체크섬 일치 · 첨부 파일 1개 내용(SHA-256) 일치')
  await expect(dialog).toContainText('‘우리 집’ 관리 공간 · 2026.12.16 10:')
  const counts = dialog.getByTestId('backup-counts')
  await expect(counts.locator('[data-store="products"]')).toContainText('1개')
  await expect(counts.locator('[data-store="attachments"]')).toContainText('1개')
  await s.click(dialog.getByRole('button', { name: '복구하기' }))
  await expect(toast(p2, '백업 파일에서 복구했습니다. 물건 1개, 첨부 1개')).toBeVisible()
  s.mark('검사 결과 보고 복구')

  // 4. 같은 물건·일정·관리 건·타임라인·첨부 내용 (확인은 조작 수에 넣지 않음)
  await expect(p2.getByTestId('active-cases')).toContainText('왼쪽 소리 끊김')
  await p2.goto(productUrl)
  await expect(p2.getByTestId('product-name')).toHaveText('무선 이어폰')
  await expect(p2.getByTestId('return-list')).toContainText('2026.12.22')
  await expect(p2.getByTestId('warranty-item')).toContainText('2027.12.07')
  await expect(p2.getByTestId('repair-cases').getByTestId('case-row')).toContainText('왼쪽 소리 끊김')
  expect(await timelineTypes(p2)).toEqual(originalTypes)
  expect(await downloadedHash(p2, '영수증.png')).toBe(sha256(RECEIPT_PNG.buffer))
  s.mark('복구 내용 확인')

  // 5. 바뀐 파일은 거부하고 지금 데이터는 그대로
  const edited = Buffer.from(buffer.toString('utf8').replace('"무선 이어폰"', '"고친 이름"'), 'utf8')
  await p2.goto(`${BASE_URL}/#/settings`)
  await p2.getByRole('region', { name: '백업·복구' }).getByRole('button', { name: '백업 파일로 복구' }).click()
  const again = p2.getByRole('dialog', { name: '백업 파일로 복구' })
  await again.getByTestId('backup-file-input').setInputFiles({ name: 'edited.json', mimeType: 'application/json', buffer: edited })
  await expect(again.getByTestId('restore-fatal')).toHaveAttribute('data-code', 'CHECKSUM')
  await expect(again.getByTestId('restore-fatal')).toContainText('지금 데이터는 바뀌지 않았습니다.')
  await again.getByRole('button', { name: '닫기' }).last().click()
  await p2.goto(`${BASE_URL}/#/products`)
  await expect(p2.getByTestId('product-card')).toHaveCount(1)
  await expect(p2.getByTestId('product-card')).toContainText('무선 이어폰')
  s.mark('바뀐 파일 거부 확인')

  expect(s.done().actions).toBe(6)
  await other.close()
})
