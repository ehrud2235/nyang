// UT-SRCH-02~08: 내 물건 통합 검색·필터·정렬·주소 (R-11, NFR-06). 기초 검색은 timeline-search.test.ts(UT-SRCH-01)
import { describe, expect, it } from 'vitest'
import {
  NO_FILTERS,
  activeFilterCount,
  buildSearchIndex,
  listStateFromParams,
  listStateToParams,
  purchasePlaces,
  searchProducts,
  snippetAround,
  type ProductFilters,
  type ProductSearchResult,
} from '../../src/domain/search'
import type { Product } from '../../src/domain/types'
import { TODAY, attachment, deadline, event, product, serviceCase, snapshotOf } from './helpers'

const names = (rs: ProductSearchResult[]) => rs.map((r) => r.product.name)
const marked = (r: ProductSearchResult | undefined) => {
  const h = r?.historyMatch
  return h ? h.snippet.slice(h.matchStart, h.matchStart + h.matchLength) : null
}

describe('UT-SRCH-02 이력까지 찾기', () => {
  const earphone = product({ name: '무선 이어폰', brand: 'Sony', createdAt: '2026-12-08T00:00:00.000Z' })
  const monitor = product({ name: '모니터', purchasePlace: '전자랜드', createdAt: '2026-12-05T00:00:00.000Z' })
  const cleaner = product({ name: '공기청정기', category: 'APPLIANCE', purchasePlace: '', createdAt: '2026-12-01T00:00:00.000Z' })
  const repair = serviceCase(monitor.id, { title: '화면 깜빡임 수리', counterparty: '서비스센터 강남점', referenceNumber: 'AS-2026-1234' })
  const filter = deadline(cleaner.id, { type: 'MAINTENANCE', title: '필터 교체', note: '헤파 필터 H13', dueDate: '2027-06-01' })
  const warranty = deadline(earphone.id, { type: 'WARRANTY_END', title: '제조사 보증', provider: '소니코리아', dueDate: '2027-12-07' })
  const snap = snapshotOf({
    products: [earphone, monitor, cleaner],
    cases: [repair],
    deadlines: [filter, warranty],
    events: [
      event(monitor.id, { type: 'CASE_NOTE', caseId: repair.id, title: '상담 전화', description: '패널 교체가 필요하다고 안내받음\n다음 주 입고' }),
      event(earphone.id, { type: 'USER_EVENT', title: '왼쪽 유닛 소리 끊김 발견' }),
      event(monitor.id, {
        type: 'CASE_STATUS_CHANGED',
        origin: 'SYSTEM',
        caseId: repair.id,
        title: '접수 → 진행 중',
        description: '부품 주문함',
        data: { from: 'SUBMITTED', to: 'IN_PROGRESS', note: '부품 주문함', cost: null },
      }),
      event(cleaner.id, { type: 'PRODUCT_CREATED', origin: 'SYSTEM', title: '제품 등록' }),
      event(cleaner.id, {
        type: 'MAINTENANCE_COMPLETED',
        origin: 'SYSTEM',
        deadlineId: filter.id,
        title: '필터 교체 완료',
        description: '유지보수 2026.12.01\n탈취 필터도 같이 교체',
        data: { status: 'DONE', note: '탈취 필터도 같이 교체', cost: 32000, nextDueDate: null, nextDeadlineId: null },
      }),
    ],
    attachments: [attachment(earphone.id, 'f1', { fileName: '쿠팡_영수증_1208.png', note: '카드 할부 3개월' })],
  })
  const find = (text: string) => searchProducts(snap, { text }, TODAY)

  it('상담 기록·관리 건·상태 변경 메모·처리 메모·일정·첨부 이름과 메모에서 찾고, 어디서 찾았는지 알려 준다', () => {
    const cases: [string, string, string, string][] = [
      ['패널', '모니터', '상담·처리 기록', '패널'],
      ['as-2026', '모니터', '수리 건', 'AS-2026'],
      ['강남점', '모니터', '수리 건', '강남점'],
      ['부품', '모니터', '상태 변경 메모', '부품'],
      ['탈취', '공기청정기', '처리 메모', '탈취'],
      ['헤파', '공기청정기', '유지보수', '헤파'],
      ['소니코리아', '무선 이어폰', '보증', '소니코리아'],
      ['쿠팡', '무선 이어폰', '첨부 파일', '쿠팡'],
      ['할부', '무선 이어폰', '첨부 파일', '할부'],
      ['끊김', '무선 이어폰', '사건 기록', '끊김'],
    ]
    for (const [text, name, source, mark] of cases) {
      const rs = find(text)
      expect(names(rs), text).toEqual([name])
      expect(rs[0]!.historyMatch?.source, text).toBe(source)
      expect(marked(rs[0]), text).toBe(mark)
    }
  })

  it('물건 정보에서 찾으면 이력 표시가 없고, 자동 기록 문구("제품 등록")로는 찾지 않는다', () => {
    expect(find('SONY').map((r) => [r.product.name, r.historyMatch])).toEqual([['무선 이어폰', null]])
    expect(find('전자랜드')[0]!.historyMatch).toBeNull()
    expect(find('등록')).toEqual([])
    expect(find('진행 중')).toEqual([])
  })

  it('여러 단어는 물건 정보와 이력에 나뉘어 있어도 되지만, 모두 같은 물건에 있어야 한다', () => {
    const rs = find('모니터 패널')
    expect(names(rs)).toEqual(['모니터'])
    expect(marked(rs[0])).toBe('패널')
    expect(find('이어폰 패널')).toEqual([])
    // 이력 단어 두 개: 둘 다 들어 있는 기록을 보여 준다
    expect(find('패널 입고')[0]!.historyMatch?.source).toBe('상담·처리 기록')
  })

  it('띄어쓰기를 무시하고 찾으며, 찾은 곳 표시는 원래 띄어쓰기대로 칠한다', () => {
    expect(names(find('무선이어폰'))).toEqual(['무선 이어폰'])
    const rs = find('소리끊김')
    expect(names(rs)).toEqual(['무선 이어폰'])
    expect(marked(rs[0])).toBe('소리 끊김')
  })

  it('조합형으로 입력한 한글(NFD)·대소문자 섞인 검색어도 같게 찾는다', () => {
    expect(names(find('패널'.normalize('NFD')))).toEqual(['모니터'])
    expect(names(find('As-2026-1234'))).toEqual(['모니터'])
  })
})

describe('UT-SRCH-03 찾은 곳 주변 글', () => {
  it('긴 글은 앞뒤를 줄임표로 자르고 찾은 위치를 맞게 알려 준다', () => {
    const text = `${'가'.repeat(50)}패널${'나'.repeat(50)}`
    const s = snippetAround(text, '패널', 10)
    expect(s.snippet).toBe(`…${'가'.repeat(10)}패널${'나'.repeat(10)}…`)
    expect(s.snippet.slice(s.matchStart, s.matchStart + s.matchLength)).toBe('패널')
  })
  it('줄바꿈·여러 칸 띄어쓰기는 한 칸으로 보이고, 이모지를 반으로 자르지 않는다', () => {
    const s = snippetAround('첫 줄\n\n  둘째   줄 끝', '둘째')
    expect(s.snippet).toBe('첫 줄 둘째 줄 끝')
    const emoji = snippetAround(`${'😀'.repeat(20)}패널${'😀'.repeat(20)}`, '패널', 5)
    expect(emoji.snippet).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/)
    expect(emoji.snippet.slice(emoji.matchStart, emoji.matchStart + emoji.matchLength)).toBe('패널')
  })
  it('찾지 못하면 앞부분만 보여 주고 칠하지 않는다', () => {
    const s = snippetAround('x'.repeat(100), '패널', 10)
    expect(s).toEqual({ snippet: `${'x'.repeat(20)}…`, matchStart: -1, matchLength: 0 })
  })
})

describe('UT-SRCH-04 필터', () => {
  // 오늘 2026-12-16 기준 경계: 30일 전 11-16, 3개월 전 09-16, 1년 전 2025-12-16
  const a = product({ name: 'A', purchaseDate: '2026-11-16', purchasePlace: 'Coupang', category: 'ELECTRONICS' })
  const b = product({ name: 'B', purchaseDate: '2026-11-15', purchasePlace: 'coupang ', category: 'APPLIANCE' })
  const c = product({ name: 'C', purchaseDate: '2026-09-16', purchasePlace: 'Coupang', category: 'APPLIANCE' })
  const d = product({ name: 'D', purchaseDate: '2025-12-16', purchasePlace: '전자랜드', status: 'STORED' })
  const e = product({ name: 'E', purchaseDate: '2025-12-15', purchasePlace: '', status: 'RETURNED' })
  const f = product({ name: 'F', purchaseDate: null, purchasePlace: '전자 랜드', status: 'SOLD' })
  const all = [a, b, c, d, e, f]
  const snap = snapshotOf({
    products: all,
    cases: [serviceCase(a.id, { status: 'IN_PROGRESS' }), serviceCase(b.id, { status: 'COMPLETED', closedDate: '2026-12-01' })],
    deadlines: [
      // 기한 지남: 관리 중인 D와 반품 완료한 E (E는 할 일에서 빠지므로 '기한 지남' 필터에도 없다)
      deadline(d.id, { dueDate: '2026-12-10' }),
      deadline(e.id, { dueDate: '2026-12-10' }),
      deadline(a.id, { dueDate: '2026-12-20' }),
      // 보증: A 보증 중, B 30일 안에 만료, C 만료, D 시작 전, E·F 없음
      deadline(a.id, { type: 'WARRANTY_END', startDate: '2026-11-16', dueDate: '2027-11-15' }),
      deadline(b.id, { type: 'WARRANTY_END', startDate: '2026-01-10', dueDate: '2027-01-10' }),
      // 만료된 보증은 '확인함'으로 처리해 두어 기한 지난 일정이 아니다 (보증 상태는 처리 여부와 관계없이 기간으로 정한다)
      deadline(c.id, { type: 'WARRANTY_END', startDate: '2025-09-16', dueDate: '2026-09-15', status: 'DONE', completedDate: '2026-09-15' }),
      deadline(d.id, { type: 'WARRANTY_END', startDate: '2027-01-01', dueDate: '2028-01-01' }),
    ],
  })
  const only = (filters: Partial<ProductFilters>, text = '') => names(searchProducts(snap, { text, filters, sort: 'name' }, TODAY))

  it('카테고리', () => {
    expect(only({ category: 'APPLIANCE' })).toEqual(['B', 'C'])
    expect(only({ category: 'FASHION' })).toEqual([])
  })

  it('구매일: 기간 경계 날짜를 포함하고, 구매일 없는 물건은 "구매일 없음"에만', () => {
    expect(only({ period: '30d' })).toEqual(['A'])
    expect(only({ period: '3m' })).toEqual(['A', 'B', 'C'])
    expect(only({ period: '1y' })).toEqual(['A', 'B', 'C', 'D'])
    expect(only({ period: 'over1y' })).toEqual(['E'])
    expect(only({ period: 'none' })).toEqual(['F'])
  })

  it('구매일 기간 지정: 시작·끝 포함, 한쪽만 있어도 되고, 둘 다 비면 거르지 않는다', () => {
    expect(only({ period: 'custom', from: '2025-12-16', to: '2026-09-16' })).toEqual(['C', 'D'])
    expect(only({ period: 'custom', from: '2026-11-01' })).toEqual(['A', 'B'])
    expect(only({ period: 'custom', to: '2025-12-31' })).toEqual(['D', 'E'])
    expect(only({ period: 'custom' })).toEqual(['A', 'B', 'C', 'D', 'E', 'F'])
    expect(only({ period: 'custom', from: '2026-12-01', to: '2026-01-01' })).toEqual([])
  })

  it('구매처: 대소문자·띄어쓰기만 다른 이름은 같은 곳으로 본다', () => {
    expect(only({ place: 'coupang' })).toEqual(['A', 'B', 'C'])
    expect(only({ place: '전자랜드' })).toEqual(['D'])
    expect(purchasePlaces(all)).toEqual([
      { key: 'coupang', label: 'Coupang', count: 3 },
      { key: '전자 랜드', label: '전자 랜드', count: 1 },
      { key: '전자랜드', label: '전자랜드', count: 1 },
    ])
  })

  it('관리 상태: 관리 중·상태별·진행 중 관리 건·기한 지난 일정(관리 중인 물건만)', () => {
    expect(only({ status: 'ACTIVE' })).toEqual(['A', 'B', 'C', 'D'])
    expect(only({ status: 'STORED' })).toEqual(['D'])
    expect(only({ status: 'SOLD' })).toEqual(['F'])
    expect(only({ status: 'OPEN_CASE' })).toEqual(['A'])
    expect(only({ status: 'OVERDUE' })).toEqual(['D'])
  })

  it('보증: 보증 중은 30일 안에 만료를 포함한다', () => {
    expect(only({ warranty: 'COVERED' })).toEqual(['A', 'B'])
    expect(only({ warranty: 'EXPIRING' })).toEqual(['B'])
    expect(only({ warranty: 'EXPIRED' })).toEqual(['C'])
    expect(only({ warranty: 'NOT_STARTED' })).toEqual(['D'])
    expect(only({ warranty: 'NONE' })).toEqual(['E', 'F'])
  })

  it('필터와 검색어를 함께 쓰면 모두 맞는 것만', () => {
    expect(only({ place: 'coupang', warranty: 'COVERED' })).toEqual(['A', 'B'])
    expect(only({ place: 'coupang', warranty: 'COVERED', period: '30d' })).toEqual(['A'])
    expect(only({ category: 'APPLIANCE' }, 'coupang')).toEqual(['B', 'C'])
    expect(only({ category: 'ELECTRONICS' }, 'coupang')).toEqual(['A'])
  })

  it('적용한 필터 수: 기간 지정인데 날짜가 없으면 세지 않는다', () => {
    expect(activeFilterCount(NO_FILTERS)).toBe(0)
    expect(activeFilterCount({ ...NO_FILTERS, period: 'custom' })).toBe(0)
    expect(activeFilterCount({ ...NO_FILTERS, period: 'custom', to: '2026-01-01', category: 'OTHER', warranty: 'NONE' })).toBe(3)
  })
})

describe('UT-SRCH-05 정렬', () => {
  const p = (name: string, extra: Partial<Product> = {}) => product({ name, ...extra })
  const soon = p('곧 만료', { createdAt: '2026-12-01T00:00:00.000Z' })
  const long = p('오래 남음', { createdAt: '2026-12-02T00:00:00.000Z' })
  const later = p('시작 전', { createdAt: '2026-12-03T00:00:00.000Z' })
  const expiredRecent = p('최근 만료', { createdAt: '2026-12-04T00:00:00.000Z' })
  const expiredOld = p('오래전 만료', { createdAt: '2026-12-05T00:00:00.000Z' })
  const none = p('보증 없음', { createdAt: '2026-12-06T00:00:00.000Z' })
  const snap = snapshotOf({
    products: [none, expiredOld, expiredRecent, later, long, soon],
    deadlines: [
      deadline(soon.id, { type: 'WARRANTY_END', dueDate: '2027-01-05' }),
      deadline(long.id, { type: 'WARRANTY_END', dueDate: '2028-01-05' }),
      deadline(later.id, { type: 'WARRANTY_END', startDate: '2027-02-01', dueDate: '2027-03-01' }),
      deadline(expiredRecent.id, { type: 'WARRANTY_END', dueDate: '2026-12-01' }),
      deadline(expiredOld.id, { type: 'WARRANTY_END', dueDate: '2026-01-01' }),
    ],
  })
  it('보증 만료 임박순: 보증 중(끝나는 날 가까운 순) → 시작 전 → 만료(최근 만료부터) → 정보 없음', () => {
    expect(names(searchProducts(snap, { sort: 'warranty' }, TODAY))).toEqual(['곧 만료', '오래 남음', '시작 전', '최근 만료', '오래전 만료', '보증 없음'])
  })
  it('최근 등록순이 기본이고, 이름순은 한글 가나다순', () => {
    expect(names(searchProducts(snap, {}, TODAY))).toEqual(['보증 없음', '오래전 만료', '최근 만료', '시작 전', '오래 남음', '곧 만료'])
    expect(names(searchProducts(snap, { sort: 'name' }, TODAY))).toEqual(['곧 만료', '보증 없음', '시작 전', '오래 남음', '오래전 만료', '최근 만료'])
  })
})

describe('UT-SRCH-06 주소에 담는 검색 조건', () => {
  it('주소 → 조건 → 주소가 같다 (구매처는 소문자로)', () => {
    const params = new URLSearchParams('q=무선 이어폰&sort=warranty&cat=ELECTRONICS&period=custom&from=2026-01-01&to=2026-06-30&place=Coupang&status=OPEN_CASE&warranty=EXPIRING')
    const state = listStateFromParams(params)
    expect(state).toEqual({
      text: '무선 이어폰',
      sort: 'warranty',
      filters: { category: 'ELECTRONICS', period: 'custom', from: '2026-01-01', to: '2026-06-30', place: 'coupang', status: 'OPEN_CASE', warranty: 'EXPIRING' },
    })
    expect(listStateFromParams(listStateToParams(state))).toEqual(state)
    expect(listStateToParams({ text: '', sort: 'recent', filters: NO_FILTERS }).toString()).toBe('')
  })
  it('알 수 없는 값·잘못된 날짜는 버리고, 기간 지정이 아니면 시작·끝을 쓰지 않는다', () => {
    const s = listStateFromParams(new URLSearchParams('sort=price&cat=FOOD&period=2y&status=X&warranty=Y&from=2026-13-01'))
    expect(s).toEqual({ text: '', sort: 'recent', filters: NO_FILTERS })
    expect(listStateFromParams(new URLSearchParams('period=3m&from=2026-01-01')).filters).toMatchObject({ period: '3m', from: null })
    expect(listStateFromParams(new URLSearchParams(`q=${'가'.repeat(150)}`)).text).toHaveLength(100)
  })
})

describe('UT-SRCH-07 많은 데이터 (NFR-06)', () => {
  it('물건 500개·기록 5,000개에서 색인은 한 번, 검색은 매번 빠르게 끝난다', () => {
    const products: Product[] = []
    const events = []
    const cases = []
    for (let i = 0; i < 500; i++) {
      const p = product({ name: `물건 ${i}`, purchasePlace: i % 3 ? '쿠팡' : '전자랜드', createdAt: `2026-01-01T00:00:${String(i % 60).padStart(2, '0')}.000Z` })
      products.push(p)
      cases.push(serviceCase(p.id, { title: `수리 ${i}` }))
      for (let j = 0; j < 10; j++) events.push(event(p.id, { type: 'CASE_NOTE', title: `상담 ${i}-${j}`, description: `패널 교체 문의 ${j}번째 통화 내용` }))
    }
    events.push(event(products[124]!.id, { type: 'USER_EVENT', title: '고유한 단어 찾기용 기록 zxq' }))
    const snap = snapshotOf({ products, events, cases })
    const t0 = performance.now()
    const index = buildSearchIndex(snap)
    const built = performance.now() - t0
    const times: number[] = []
    let found: ProductSearchResult[] = []
    for (const text of ['zxq', '패널 교체', '물건 4', '없는 단어', '']) {
      const s = performance.now()
      found = searchProducts(snap, { text, sort: 'name', filters: { place: '쿠팡' } }, TODAY, { index })
      times.push(performance.now() - s)
      if (text === 'zxq') expect(names(found)).toEqual(['물건 124'])
    }
    expect(found).toHaveLength(333)
    expect(built).toBeLessThan(1000)
    expect(Math.max(...times)).toBeLessThan(200)
  })
})
