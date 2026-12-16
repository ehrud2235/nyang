// TC-07 관리 건 생성, TC-08 상태 변경·기록, TC-10 타임라인, TC-03 연결 데이터 삭제, 시나리오 C (Phase 3)
import { expect, test, type Page } from '@playwright/test'
import { BASE_URL, registerProduct, startFresh, timelineTypes, toast } from './helpers'

const MONITOR = { name: '27인치 모니터', category: '전자기기', purchaseDate: '2026-10-02', purchasePlace: '전자상가', warrantyEndDate: '2027-10-01' }

/** 상태 변경 대화상자에서 상태·날짜·메모(·비용)를 입력하고 저장 */
async function changeStatus(page: Page, to: string, opts: { date?: string; note?: string; cost?: string; submit?: string } = {}) {
  await page.getByRole('button', { name: '상태 변경' }).first().click()
  const dialog = page.getByRole('dialog', { name: '상태 변경' })
  await dialog.getByRole('radio', { name: to, exact: true }).check()
  if (opts.date) await dialog.getByLabel('날짜').fill(opts.date)
  if (opts.note) await dialog.getByLabel('메모').fill(opts.note)
  if (opts.cost) await dialog.getByLabel('최종 비용').fill(opts.cost)
  await dialog.getByRole('button', { name: opts.submit ?? '변경' }).click()
  return dialog
}

async function addCaseRecord(page: Page, date: string, text: string) {
  await page.getByRole('button', { name: '기록 추가', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '상담·처리 기록 추가' })
  await dialog.getByLabel('날짜').fill(date)
  await dialog.getByLabel('내용').fill(text)
  await dialog.getByRole('button', { name: '기록' }).click()
  await expect(dialog).toBeHidden()
}

test('시나리오 C · TC-07 · TC-08: 고장 난 모니터의 수리 접수부터 완료·다시 열기까지 기록한다', async ({ page }) => {
  await startFresh(page)
  await registerProduct(page, MONITOR)

  // TC-07 수리 접수: 상세의 보증 및 수리 칸에서 만든다
  const repair = page.getByRole('region', { name: '보증 및 수리' })
  await repair.getByRole('button', { name: '수리 접수' }).click()
  const form = page.getByRole('dialog', { name: '수리 접수' })
  await form.getByLabel('제목').fill('화면 깜빡임')
  await form.getByLabel('시작일').fill('2026-12-14')
  await form.getByLabel('접수처·상대방').fill('서비스센터')
  await form.getByLabel('접수번호').fill('R-1214')
  await form.getByLabel('설명').fill('전원을 켜고 10분 뒤부터 깜빡임')
  await form.getByRole('button', { name: '만들기' }).click()

  await expect(toast(page, '수리 건을 만들었습니다')).toBeVisible()
  await expect(page).toHaveURL(/#\/cases\//)
  await expect(page.getByTestId('case-title')).toHaveText('화면 깜빡임')
  await expect(page.getByTestId('case-status')).toHaveText('접수됨')
  await expect(page.getByTestId('case-steps').locator('[aria-current="step"]')).toHaveText('접수')
  await expect(page.getByTestId('case-info')).toContainText('R-1214')
  await expect(page.getByTestId('timeline')).toContainText('수리 접수: 화면 깜빡임')
  expect(await timelineTypes(page)).toEqual(['CASE_OPENED'])

  // TC-08 상태 변경(날짜·메모)과 상담 기록
  await changeStatus(page, '회신·입고 대기', { date: '2026-12-15', note: '부품 입고 대기 (3일 예상)' })
  await expect(toast(page, "상태를 '회신·입고 대기'로 바꿨습니다")).toBeVisible()
  await expect(page.getByTestId('case-status')).toHaveText('회신·입고 대기')
  await addCaseRecord(page, '2026-12-15', '서비스센터 통화\n부품은 금요일 도착 예정')
  await expect(toast(page, '기록을 남겼습니다')).toBeVisible()
  expect(await timelineTypes(page)).toEqual(['CASE_OPENED', 'CASE_STATUS_CHANGED', 'CASE_NOTE'])
  await expect(page.getByTestId('timeline').locator('li').nth(1)).toContainText('접수됨 → 회신·입고 대기')
  await expect(page.getByTestId('timeline').locator('li').nth(2)).toContainText('부품은 금요일 도착 예정')

  // 마지막 상태 변경보다 이른 날짜는 받지 않는다
  const early = await changeStatus(page, '진행 중', { date: '2026-12-14' })
  await expect(early.getByText('마지막 상태 변경일(2026.12.15)보다 이를 수 없습니다')).toBeVisible()
  await early.getByLabel('날짜').fill('2026-12-16')
  await early.getByLabel('메모').fill('수리 시작 안내')
  await early.getByRole('button', { name: '변경' }).click()
  await expect(page.getByTestId('case-status')).toHaveText('진행 중')

  // 완료: 비용과 종료일
  await changeStatus(page, '완료', { note: '메인보드 교체', cost: '45000' })
  await expect(page.getByTestId('case-status')).toHaveText('완료')
  await expect(page.getByTestId('case-info')).toContainText('45,000원')
  await expect(page.getByTestId('case-info')).toContainText('종료일')
  await expect(page.getByTestId('case-steps').locator('[aria-current="step"]')).toHaveText('완료')
  await expect(page.getByTestId('timeline').locator('li').last()).toContainText('비용 45,000원')

  // 다시 열기
  await changeStatus(page, '진행 중', { note: '같은 증상 재발', submit: '다시 열기' })
  await expect(page.getByTestId('case-status')).toHaveText('진행 중')
  await expect(page.getByTestId('timeline').locator('li').last()).toContainText('다시 열기: 완료 → 진행 중')
  await expect(page.getByTestId('case-info')).not.toContainText('종료일')

  // 직접 남긴 기록만 고칠 수 있다
  const note = page.getByTestId('timeline').locator('li', { hasText: '서비스센터 통화' })
  await note.getByRole('button', { name: '수정' }).click()
  const edit = page.getByRole('dialog', { name: '기록 수정' })
  await expect(edit.getByLabel('내용')).toHaveValue('서비스센터 통화\n부품은 금요일 도착 예정')
  await edit.getByLabel('내용').fill('서비스센터 통화\n부품은 목요일 도착 예정')
  await edit.getByRole('button', { name: '저장' }).click()
  await expect(toast(page, '기록을 수정했습니다')).toBeVisible()
  await expect(note).toContainText('목요일')
  await expect(page.getByTestId('timeline').locator('li[data-type="CASE_STATUS_CHANGED"]').first().getByRole('button', { name: '수정' })).toHaveCount(0)

  // 제품 상세: 수리·문의 진행 목록, 다음 할 일, 타임라인의 관리 건 링크
  await page.getByRole('navigation', { name: '위치' }).getByRole('link', { name: '27인치 모니터' }).click()
  await expect(page.getByTestId('product-name')).toHaveText('27인치 모니터')
  const row = page.getByTestId('repair-cases').getByTestId('case-row')
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('화면 깜빡임')
  await expect(row).toContainText('진행 중')
  await expect(page.getByTestId('next-tasks').getByTestId('next-case')).toContainText('화면 깜빡임')
  await expect(page.getByTestId('timeline').getByTestId('timeline-case-link').first()).toContainText('수리 건 · 화면 깜빡임')

  // 대시보드: 진행 중인 관리 건 (오늘 상태를 바꿨으므로 '오늘 기록')
  await page.getByRole('navigation', { name: '주 메뉴' }).first().getByRole('link', { name: '대시보드' }).click()
  const active = page.getByTestId('active-cases').getByTestId('case-row')
  await expect(active).toHaveCount(1)
  await expect(active).toContainText('화면 깜빡임')
  await expect(active).toContainText('오늘 기록')
  // 대시보드에서 바로 기록 추가
  await active.getByRole('button', { name: '기록 추가' }).click()
  const quick = page.getByRole('dialog', { name: '상담·처리 기록 추가' })
  await expect(quick).toContainText('관리 건: 화면 깜빡임')
  await quick.getByLabel('내용').fill('재입고 접수')
  await quick.getByRole('button', { name: '기록' }).click()
  await expect(toast(page, '기록을 남겼습니다')).toBeVisible()

  // 다시 열어도 데이터가 그대로 (새로고침)
  await page.reload()
  await expect(page.getByTestId('active-cases').getByTestId('case-row')).toContainText('화면 깜빡임')
  await page.getByTestId('active-cases').getByTestId('case-link').click()
  expect(await timelineTypes(page)).toEqual([
    'CASE_OPENED',
    'CASE_STATUS_CHANGED',
    'CASE_NOTE',
    'CASE_STATUS_CHANGED',
    'CASE_STATUS_CHANGED',
    'CASE_STATUS_CHANGED',
    'CASE_NOTE',
  ])
})

test('TC-07 입력 오류 · 반품 신청과 반품 마감 처리 · 반품 완료 시 물건 상태 변경', async ({ page }) => {
  await startFresh(page)
  await registerProduct(page, { name: '블루투스 스피커', category: '전자기기', purchaseDate: '2026-12-10', returnDueDate: '2026-12-20' })

  await page.getByRole('region', { name: '반품 및 교환' }).getByRole('button', { name: '반품 신청 기록' }).click()
  const form = page.getByRole('dialog', { name: '반품 신청 기록' })
  const opened = form.getByRole('textbox', { name: '시작일', exact: true })
  await opened.fill('2026-12-17')
  await form.getByRole('button', { name: '만들기' }).click()
  await expect(form.getByText('제목을 입력하세요')).toBeVisible()
  await expect(form.getByText('시작일은 오늘 이후일 수 없습니다')).toBeVisible()
  await expect(form.getByLabel('제목')).toBeFocused()

  await form.getByLabel('제목').fill('색상 불량')
  await opened.fill('2026-12-16')
  // 열린 반품 마감 일정이 있으면 함께 처리하는 선택지가 기본으로 켜져 있다
  const resolve = form.getByTestId('resolve-returns')
  await expect(resolve).toContainText("반품 마감일(2026.12.20)을 '처리 완료'로 표시")
  await expect(resolve.getByRole('checkbox')).toBeChecked()
  // 준비 중이면 아직 신청 전이므로 선택지를 보여 주지 않는다
  await form.getByLabel('현재 상태').selectOption({ label: '준비 중' })
  await expect(resolve).toBeHidden()
  await expect(page.getByRole('dialog', { name: '반품 신청 기록' })).toBeVisible()
  await form.getByLabel('현재 상태').selectOption({ label: '접수됨' })
  await form.getByRole('button', { name: '만들기' }).click()
  await expect(toast(page, '반품 건을 만들었습니다 · 반품 마감일을 처리 완료로 표시했습니다')).toBeVisible()
  await expect(page.getByTestId('case-status')).toHaveText('접수됨')

  // 반품 마감 일정은 처리 완료, 대시보드에 더 나오지 않는다
  await page.getByTestId('case-product').click()
  const item = page.getByTestId('return-list').getByTestId('deadline-item')
  await expect(item).toHaveAttribute('data-status', 'DONE')
  await expect(item).toContainText('처리 메모: 반품 신청과 함께 처리')
  await expect(page.getByTestId('return-cases').getByTestId('case-row')).toContainText('색상 불량')

  // 반품 완료 → 물건 상태도 반품 완료
  await page.getByTestId('return-cases').getByTestId('case-link').click()
  await page.getByRole('button', { name: '상태 변경' }).click()
  const dialog = page.getByRole('dialog', { name: '상태 변경' })
  await dialog.getByRole('radio', { name: '완료', exact: true }).check()
  await expect(dialog.getByTestId('mark-returned').getByRole('checkbox')).toBeChecked()
  await dialog.getByLabel('메모').fill('환불 완료')
  await dialog.getByRole('button', { name: '변경' }).click()
  await expect(page.getByTestId('case-status')).toHaveText('완료')
  await page.getByTestId('case-product').click()
  await expect(page.getByText('반품 완료', { exact: true }).first()).toBeVisible()
  expect(await timelineTypes(page)).toEqual(
    expect.arrayContaining(['CASE_OPENED', 'DEADLINE_COMPLETED', 'CASE_STATUS_CHANGED', 'PRODUCT_UPDATED']),
  )
  const types = await timelineTypes(page)
  expect(types.indexOf('PRODUCT_UPDATED')).toBeGreaterThan(types.indexOf('CASE_STATUS_CHANGED'))
  await expect(page.getByTestId('timeline')).toContainText('상태: 사용 중 → 반품 완료')

  // 대시보드: 지금 처리할 일 없음, 완료된 작업에 끝난 반품 건
  await page.goto(`${BASE_URL}/#/`)
  await expect(page.getByTestId('no-urgent')).toBeVisible()
  await page.getByTestId('recently-done').locator('summary').click()
  await expect(page.getByTestId('recently-done').getByTestId('case-row')).toContainText('색상 불량')
})

test('TC-10 사건 기록: 날짜를 섞어 넣어도 날짜순, 시스템 기록은 고칠 수 없다', async ({ page }) => {
  await startFresh(page)
  await registerProduct(page, { name: '전기 주전자', category: '가전제품', purchaseDate: '2026-12-01' })

  const timelineCard = page.getByRole('region', { name: '전체 타임라인' })
  const addEvent = async (date: string, text: string) => {
    await timelineCard.getByRole('button', { name: '사건 기록' }).click()
    const dialog = page.getByRole('dialog', { name: '사건 기록 추가' })
    await dialog.getByLabel('날짜').fill(date)
    await dialog.getByLabel('내용').fill(text)
    await dialog.getByRole('button', { name: '기록' }).click()
    return dialog
  }
  await expect(await addEvent('2026-12-10', '물이 새기 시작함')).toBeHidden()
  await expect(await addEvent('2026-12-03', '포장 상자 버림')).toBeHidden()
  const future = await addEvent('2026-12-20', '점검 예정')
  await expect(future.getByText("오늘 이후 날짜는 기록할 수 없습니다. 앞으로 할 일은 '할 일'로 등록하세요")).toBeVisible()
  await future.getByRole('button', { name: '취소' }).click()

  expect(await timelineTypes(page)).toEqual(['PURCHASE_REGISTERED', 'USER_EVENT', 'USER_EVENT', 'PRODUCT_CREATED'])
  const items = page.getByTestId('timeline').locator('li')
  await expect(items.nth(1)).toContainText('포장 상자 버림')
  await expect(items.nth(2)).toContainText('물이 새기 시작함')
  // 시스템 기록(구매·등록)에는 수정·삭제가 없다
  await expect(items.nth(0).getByRole('button')).toHaveCount(0)
  await expect(items.nth(3).getByRole('button')).toHaveCount(0)

  // 최신순으로 바꿔도 같은 기록, 순서만 반대
  await timelineCard.getByRole('button', { name: '오래된순' }).click()
  expect(await timelineTypes(page)).toEqual(['PRODUCT_CREATED', 'USER_EVENT', 'USER_EVENT', 'PURCHASE_REGISTERED'])
  await timelineCard.getByRole('button', { name: '최신순' }).click()

  // 삭제는 확인 후
  await items.nth(1).getByRole('button', { name: '삭제' }).click()
  const confirm = page.getByRole('dialog', { name: '기록을 삭제할까요?' })
  await expect(confirm).toContainText('포장 상자 버림')
  await confirm.getByRole('button', { name: '삭제' }).click()
  await expect(toast(page, '기록을 삭제했습니다')).toBeVisible()
  expect(await timelineTypes(page)).toEqual(['PURCHASE_REGISTERED', 'USER_EVENT', 'PRODUCT_CREATED'])
})

test('TC-03 관리 건 삭제와 물건 삭제: 연결된 기록·후속 일정을 함께 지우고 안내한다 · 관리 센터', async ({ page }) => {
  await startFresh(page)
  await registerProduct(page, MONITOR)
  const productUrl = page.url()

  // 수리 건 + 상태 변경 + 상담 기록 + 후속 일정
  await page.getByRole('region', { name: '보증 및 수리' }).getByRole('button', { name: '수리 접수' }).click()
  let form = page.getByRole('dialog', { name: '수리 접수' })
  await form.getByLabel('제목').fill('전원 불량')
  await form.getByLabel('접수번호').fill('AS-777')
  await form.getByRole('button', { name: '만들기' }).click()
  await expect(page.getByTestId('case-title')).toHaveText('전원 불량')
  const caseUrl = page.url()
  await changeStatus(page, '회신·입고 대기', { note: '택배 발송' })
  await addCaseRecord(page, '2026-12-16', '센터 도착 확인 전화')
  await page.getByRole('button', { name: '후속 일정 추가' }).click()
  const follow = page.getByRole('dialog', { name: '후속 일정 추가' })
  await expect(follow).toContainText('관리 건: 전원 불량')
  await follow.getByLabel('제목').fill('수리품 찾으러 가기')
  await follow.getByLabel('날짜').fill('2026-12-18')
  await follow.getByRole('button', { name: '추가' }).click()
  await expect(toast(page, '할 일을 추가했습니다')).toBeVisible()
  await expect(page.getByTestId('follow-up-list').getByTestId('deadline-item')).toContainText('수리품 찾으러 가기')

  // 대시보드: 후속 일정이 급한 일로, 관리 건 링크와 함께
  await page.goto(`${BASE_URL}/#/`)
  const urgent = page.getByTestId('urgent-tasks').getByTestId('task-row')
  await expect(urgent).toHaveCount(1)
  await expect(urgent.getByTestId('task-case')).toContainText('관리 건: 전원 불량')

  // 관리 센터: 관리 건 필터·접수번호 검색
  await page.goto(`${BASE_URL}/#/tasks`)
  await expect(page.getByTestId('open-cases').getByTestId('case-row')).toContainText('전원 불량')
  await page.getByRole('button', { name: '관리 건', exact: true }).click()
  await expect(page.getByTestId('open-tasks').getByTestId('task-row')).toHaveCount(0)
  await expect(page.getByTestId('open-cases').getByTestId('case-row')).toHaveCount(1)
  await page.getByLabel('할 일 검색').fill('AS-777')
  await expect(page.getByTestId('open-cases').getByTestId('case-row')).toHaveCount(1)
  await page.getByLabel('할 일 검색').fill('없는 번호')
  await expect(page.getByText('조건에 맞는 일이 없어요')).toBeVisible()
  await page.getByRole('button', { name: '필터 초기화' }).click()

  // 사건 기록 하나는 물건에 남긴다 (관리 건과 무관)
  await page.goto(productUrl)
  await page.getByRole('region', { name: '전체 타임라인' }).getByRole('button', { name: '사건 기록' }).click()
  const ev = page.getByRole('dialog', { name: '사건 기록 추가' })
  await ev.getByLabel('내용').fill('전원 버튼 눌림 불량 발견')
  await ev.getByRole('button', { name: '기록' }).click()
  await expect(ev).toBeHidden()

  // 관리 건 삭제: 함께 지워지는 기록·후속 일정 수를 알린다
  await page.goto(caseUrl)
  await page.getByRole('button', { name: '삭제' }).first().click()
  const confirm = page.getByRole('dialog', { name: '관리 건을 삭제할까요?' })
  await expect(confirm).toContainText('이 건의 기록 4개') // 시작·상태 변경·상담 기록·후속 일정 등록
  await expect(confirm).toContainText('후속 일정 1개')
  await confirm.getByRole('button', { name: '삭제' }).click()
  await expect(toast(page, '관리 건을 삭제했습니다')).toBeVisible()
  await expect(page.getByTestId('product-name')).toHaveText('27인치 모니터')
  await expect(page.getByTestId('repair-cases').getByTestId('case-row')).toHaveCount(0)
  expect(await timelineTypes(page)).toEqual(['PURCHASE_REGISTERED', 'PRODUCT_CREATED', 'DEADLINE_CREATED', 'USER_EVENT'])
  await page.goto(caseUrl)
  await expect(page.getByText('이 관리 건을 찾을 수 없습니다')).toBeVisible()

  // 물건 삭제: 관리 건까지 함께 지운다고 안내
  await page.goto(productUrl)
  await page.getByRole('region', { name: '보증 및 수리' }).getByRole('button', { name: '문의 기록' }).click()
  form = page.getByRole('dialog', { name: '문의 기록' })
  await form.getByLabel('제목').fill('설정 문의')
  await form.getByRole('button', { name: '만들기' }).click()
  await expect(page.getByTestId('case-title')).toHaveText('설정 문의')
  const inquiryUrl = page.url()
  await page.goto(productUrl)
  await page.getByRole('button', { name: '삭제' }).first().click()
  const del = page.getByRole('dialog', { name: '물건을 삭제할까요?' })
  await expect(del).toContainText('수리·교환 기록 1개')
  await del.getByRole('button', { name: '삭제' }).click()
  await expect(page).toHaveURL(`${BASE_URL}/#/products`)
  await page.goto(inquiryUrl)
  await expect(page.getByText('이 관리 건을 찾을 수 없습니다')).toBeVisible()
  await page.goto(`${BASE_URL}/#/tasks`)
  await expect(page.getByText('먼저 물건을 등록하세요')).toBeVisible()
})
