// TC-11 유지보수 작업 등록·완료, 시나리오 D(공기청정기 필터 교체), 반복 제안·완료 이력·되돌리기 (Phase 4)
import { expect, test, type Page } from '@playwright/test'
import { BASE_URL, registerProduct, startFresh, timelineTypes, toast } from './helpers'

const PURIFIER = { name: '공기청정기', category: '가전제품', purchaseDate: '2026-06-10', purchasePlace: '가전 매장' }

async function addMaintenance(page: Page, v: { title: string; due: string; every?: string; unit?: string }) {
  await page.getByRole('button', { name: '유지보수 추가' }).click()
  const dialog = page.getByRole('dialog', { name: '유지보수 일정 추가' })
  await dialog.getByLabel('제목').fill(v.title)
  await dialog.getByLabel('예정일').fill(v.due)
  if (v.every !== undefined) await dialog.getByRole('textbox', { name: '반복 주기' }).fill(v.every)
  if (v.unit) await dialog.getByLabel('반복 단위').selectOption({ label: v.unit })
  await dialog.getByRole('button', { name: '추가' }).click()
  return dialog
}

test('시나리오 D · TC-11: 필터 교체를 6개월마다로 등록하고, 완료하면 다음 예정일을 제안해 만들고 이력에 남긴다', async ({ page }) => {
  await startFresh(page)
  await registerProduct(page, PURIFIER)

  // 등록: 제목·예정일·반복 주기
  const dialog = await addMaintenance(page, { title: '필터 교체', due: '2026-12-20', every: '6', unit: '개월' })
  await expect(dialog).toBeHidden()
  await expect(toast(page, '유지보수 일정을 추가했습니다')).toBeVisible()
  const list = page.getByTestId('maintenance-list')
  await expect(list.getByTestId('deadline-item')).toHaveCount(1)
  await expect(list).toContainText('필터 교체')
  await expect(list).toContainText('2026.12.20')
  await expect(list).toContainText('D-4')
  await expect(list.getByTestId('repeat-label')).toHaveText('· 6개월마다')
  await expect(page.getByTestId('next-tasks')).toContainText('필터 교체')

  // 대시보드: 7일 안이라 '지금 처리할 일'에 반복 주기와 함께 나온다
  await page.goto(`${BASE_URL}/#/`)
  const urgent = page.getByTestId('urgent-tasks')
  await expect(urgent.getByTestId('task-row')).toHaveCount(1)
  await expect(urgent).toContainText('필터 교체')
  await expect(urgent.getByTestId('task-repeat')).toHaveText('· 6개월마다')
  // 관리 센터: 유지보수 종류 필터
  await page.goto(`${BASE_URL}/#/tasks`)
  await page.getByRole('group', { name: '종류' }).getByRole('button', { name: '유지보수' }).click()
  await expect(page.getByTestId('task-row')).toHaveCount(1)

  // 완료: 처리한 날짜 + 6개월을 다음 예정일로 제안하고, 날짜를 바꾸면 제안도 바뀐다
  await page.getByTestId('task-product').click()
  await page.getByTestId('maintenance-list').getByRole('button', { name: '완료', exact: true }).click()
  const done = page.getByRole('dialog', { name: '필터 교체 · 완료' })
  await expect(done.getByTestId('maintenance-context')).toHaveText('예정일 2026.12.20 · 6개월마다')
  await expect(done.getByLabel('처리한 날짜')).toHaveValue('2026-12-16')
  await expect(done.getByLabel('다음 예정일')).toHaveValue('2027-06-16')
  await done.getByLabel('처리한 날짜').fill('2026-12-15')
  await expect(done.getByLabel('다음 예정일')).toHaveValue('2027-06-15')
  await done.getByLabel('비용').fill('32000')
  await done.getByLabel('메모').fill('정품 필터로 교체')
  await done.getByRole('button', { name: '완료', exact: true }).click()
  await expect(toast(page, '완료로 표시했습니다 · 다음 예정일 2027.06.15')).toBeVisible()

  // 다음 일정과 지난번 완료, 완료 이력(비용·메모·다음 예정일)
  await expect(list.getByTestId('deadline-item')).toHaveCount(1)
  await expect(list).toContainText('2027.06.15')
  await expect(list.getByTestId('repeat-label')).toHaveText('· 6개월마다')
  await expect(list.getByTestId('last-done')).toHaveText('· 지난번 완료 2026.12.15')
  const history = page.getByTestId('maintenance-history')
  await expect(history.getByTestId('maintenance-record')).toHaveCount(1)
  await expect(history).toContainText('완료 2026.12.15')
  await expect(history).toContainText('비용 32,000원')
  await expect(history).toContainText('메모: 정품 필터로 교체')
  await expect(history).toContainText('다음 예정일 2027.06.15')
  // 타임라인: 처리한 날짜(12.15)에 완료 기록, 오늘 날짜에 일정 등록 기록 둘(처음 일정, 다음 일정)
  expect(await timelineTypes(page)).toEqual(['PURCHASE_REGISTERED', 'MAINTENANCE_COMPLETED', 'PRODUCT_CREATED', 'DEADLINE_CREATED', 'DEADLINE_CREATED'])
  await expect(page.getByTestId('timeline').locator('li[data-type="DEADLINE_CREATED"]').last()).toContainText('2027.06.15')
  const completed = page.getByTestId('timeline').locator('li[data-type="MAINTENANCE_COMPLETED"]')
  await expect(completed).toContainText('필터 교체 완료')
  await expect(completed).toContainText('비용 32,000원')
  await expect(completed).toContainText('다음 예정일 2027.06.15')

  // 앱을 다시 열어도 그대로
  await page.reload()
  await expect(page.getByTestId('maintenance-list')).toContainText('2027.06.15')
  await expect(page.getByTestId('maintenance-history').getByTestId('maintenance-record')).toHaveCount(1)

  // 되돌리기: 함께 만든 다음 일정은 확인을 받고 지운다
  await page.getByTestId('maintenance-history').getByRole('button', { name: '되돌리기' }).click()
  const confirm = page.getByRole('dialog', { name: '처리를 되돌릴까요?' })
  await expect(confirm).toContainText('함께 만든 다음 일정(2027.06.15)')
  await confirm.getByRole('button', { name: '취소' }).click()
  await expect(page.getByTestId('maintenance-history')).toBeVisible()
  await page.getByTestId('maintenance-history').getByRole('button', { name: '되돌리기' }).click()
  await confirm.getByRole('button', { name: '되돌리기' }).click()
  await expect(toast(page, '할 일로 되돌렸습니다 · 다음 일정(2027.06.15)도 지웠습니다')).toBeVisible()
  await expect(list.getByTestId('deadline-item')).toHaveCount(1)
  await expect(list).toContainText('2026.12.20')
  await expect(page.getByTestId('maintenance-history')).toHaveCount(0)

  // 건너뛰기: 원래 주기의 다음 날짜(12.20 + 6개월)를 제안하고, 비우면 다음 일정을 만들지 않는다
  await list.getByRole('button', { name: '건너뛰기' }).click()
  const skip = page.getByRole('dialog', { name: '필터 교체 · 건너뜀' })
  await expect(skip.getByLabel('다음 예정일')).toHaveValue('2027-06-20')
  await expect(skip.getByLabel('비용')).toHaveCount(0)
  await skip.getByLabel('다음 예정일').fill('')
  await skip.getByRole('button', { name: '건너뜀' }).click()
  await expect(toast(page, '건너뜀으로 표시했습니다')).toBeVisible()
  await expect(page.getByTestId('maintenance-list')).toHaveCount(0)
  await expect(page.getByRole('region', { name: '유지보수 및 할 일' })).toContainText('예정된 유지보수가 없습니다')
  await expect(page.getByTestId('maintenance-history')).toContainText('건너뜀 2026.12.16')
})

test('TC-11 입력 오류: 반복 주기·비용·다음 예정일을 검사하고, 반복 없는 일정은 다음 날짜를 비워 둔다', async ({ page }) => {
  await startFresh(page)
  await registerProduct(page, PURIFIER)

  const dialog = await addMaintenance(page, { title: '필터 점검', due: '2026-12-18', every: '0' })
  await expect(dialog.getByText('반복 주기는 1~999 사이 정수로 입력하세요')).toBeVisible()
  await expect(dialog.getByRole('textbox', { name: '반복 주기' })).toBeFocused()
  await dialog.getByRole('textbox', { name: '반복 주기' }).fill('두 달')
  await dialog.getByRole('button', { name: '추가' }).click()
  await expect(dialog.getByText('반복 주기는 1~999 사이 정수로 입력하세요')).toBeVisible()
  // 비우면 한 번만 하는 일정
  await dialog.getByRole('textbox', { name: '반복 주기' }).fill('')
  await dialog.getByRole('button', { name: '추가' }).click()
  await expect(toast(page, '유지보수 일정을 추가했습니다')).toBeVisible()
  await expect(page.getByTestId('maintenance-list').getByTestId('repeat-label')).toHaveText('· 반복 안 함')

  await page.getByTestId('maintenance-list').getByRole('button', { name: '완료', exact: true }).click()
  const done = page.getByRole('dialog', { name: '필터 점검 · 완료' })
  await expect(done.getByLabel('다음 예정일')).toHaveValue('')
  await done.getByLabel('비용').fill('삼만원')
  await done.getByLabel('다음 예정일').fill('2026-12-10')
  await done.getByRole('button', { name: '완료', exact: true }).click()
  await expect(done.getByText('숫자만 입력하세요')).toBeVisible()
  await expect(done.getByText('다음 예정일은 처리한 날짜(2026.12.16) 이후여야 합니다')).toBeVisible()
  await expect(done.getByLabel('비용')).toBeFocused()
  // 고쳐서 저장: 반복이 없어도 직접 정한 다음 날짜로 일정을 만든다
  await done.getByLabel('비용').fill('0')
  await done.getByLabel('다음 예정일').fill('2027-03-01')
  await done.getByRole('button', { name: '완료', exact: true }).click()
  await expect(toast(page, '완료로 표시했습니다 · 다음 예정일 2027.03.01')).toBeVisible()
  await expect(page.getByTestId('maintenance-list')).toContainText('2027.03.01')
  await expect(page.getByTestId('maintenance-history')).toContainText('비용 0원')

  // 수정: 반복 주기를 나중에 정한다
  await page.getByTestId('maintenance-list').getByRole('button', { name: '필터 점검 수정' }).click()
  const edit = page.getByRole('dialog', { name: '필터 점검 수정' })
  await edit.getByRole('textbox', { name: '반복 주기' }).fill('1')
  await edit.getByLabel('반복 단위').selectOption({ label: '년' })
  await edit.getByRole('button', { name: '저장' }).click()
  await expect(toast(page, '일정을 수정했습니다')).toBeVisible()
  await expect(page.getByTestId('maintenance-list').getByTestId('repeat-label')).toHaveText('· 매년')
  await expect(page.getByTestId('timeline').locator('li[data-type="DEADLINE_UPDATED"]').last()).toContainText('반복: 반복 안 함 → 매년')
})
