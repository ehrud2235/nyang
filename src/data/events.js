// 랜덤 이벤트. 잠자고 일어날 때(아침) 일정 확률로 발생한다.
// effect: money / rp / xp / hours(오늘 시간 증감) / giveParts(무작위 부품 n개) / losePart / flag
const EV = (id, o) => ({ weight: 10, minStage: 1, effect: {}, ...o, id })

export const EVENTS = [
  EV('allowance', { title: '할머니 방문', icon: '₩', text: '할머니가 오셔서 용돈을 주셨다. "공부 열심히 해라." 학생은 진지하게 고개를 끄덕였다.', effect: { money: 2000 }, weight: 12 }),
  EV('sale', { title: '문방구 폐업 정리 세일', icon: '%', text: '"진짜 마지막 폐업 세일" 현수막이 붙었다. 3년째 붙어 있는 현수막이다. 오늘 상점 30% 할인.', effect: { flag: 'sale' }, weight: 10 }),
  EV('rare', { title: '희귀 부품 입고', icon: '✦', text: '상점 구석에서 출처를 알 수 없는 부품이 발견되었다. 오늘만 판매한다.', effect: { flag: 'rare' }, weight: 9 }),
  EV('grant', { title: '과학 꿈나무 장려금', icon: 'R', text: '"과학 꿈나무" 상장을 받았다. 무엇을 했는지는 기억나지 않는다. 연구 포인트 +10.', effect: { rp: 10 }, weight: 9 }),
  EV('box', { title: '옆집 형의 상자', icon: '□', text: '대학에 간 옆집 형이 상자를 두고 갔다. "필요하면 써." 안에서 부품이 나왔다.', effect: { giveParts: 2 }, weight: 9 }),
  EV('overtime', { title: '아르바이트 특근 수당', icon: '×2', text: '사장님이 기분이 좋다. 오늘 아르바이트 수입 2배.', effect: { flag: 'doublePay' }, weight: 8 }),
  EV('nightmare', { title: '장치 폭발 악몽', icon: '!', text: '꿈에서 장치가 폭발했다. 일어나 보니 아무 일도 없었다. 학생은 이 사실을 아무에게도 말하지 않았다.', effect: { xp: 5 }, weight: 6 }),
  EV('cold', { title: '감기 기운', icon: '~', text: '콧물이 난다. 오늘은 2시간 일찍 자야 한다. 표정은 평소와 같다.', effect: { hours: -2 }, weight: 6 }),
  EV('holiday', { title: '개교기념일', icon: '+', text: '학교가 쉰다. 오늘은 활동 시간이 3시간 더 많다. 학생은 기념하지 않는다.', effect: { hours: 3 }, weight: 6 }),
  EV('cleanup', { title: '엄마의 대청소', icon: '−', text: '"이 잡동사니 다 버린다?" 대답하기 전에 부품 하나가 사라졌다.', effect: { losePart: true }, weight: 5 }),
  EV('election', { title: '반장 선거 낙선', icon: '·', text: '득표수 1표. 본인의 표였다. 사람은 원래 혼자다. 경험치 +10.', effect: { xp: 10 }, weight: 5 }),
  EV('inspire', { title: '번뜩이는 아침', icon: '*', text: '양치하다가 새로운 공학 원리가 떠올랐다. 거품과 함께 뱉었다. 연구 포인트 +5.', effect: { rp: 5 }, weight: 8 }),
]
