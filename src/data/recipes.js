// 발명품 레시피. parts 의 부품이 작업대에 모두 올라가 있으면 발명품으로 인식된다.
// link: [A, B] 가 있으면 A 와 B 가 맞닿아 있어야 한다. allCats: 해당 계열이 모두 포함되어야 한다.
// 레시피는 "정답"이 아니라 숨겨진 보너스다. 레시피가 없어도 모든 조합은 장치가 된다.
const R = (id, o) => ({ stage: 1, bonus: {}, ...o, id })

export const RECIPES = [
  R('electric_gum', {
    name: '찌릿찌릿 기억 껌', parts: { gum: 1, aa: 1 }, link: ['gum', 'aa'], bonus: { pow: 2, cre: 2 },
    hint: '단 것과 번뜩임을 맞닿게 해 보자.',
    flavor: '씹으면 기억이 찌릿하게 떠오른다(는 기분이 든다). 치과의사 협회가 공식적으로 우려를 표했다.',
  }),
  R('auto_abacus', {
    name: '필통형 자동 주판', parts: { abacus: 1, pencilcase: 1, aa: 1 }, bonus: { pow: 3, sta: 2 },
    hint: '주판을 튼튼한 집에 넣고 전기를 주자.',
    flavor: '필통을 열면 주판알이 혼자 움직인다. 결과는 항상 42다.',
  }),
  R('postit_tower', {
    name: '포스트잇 기억 탑', parts: { postit: 3 }, bonus: { dur: 3, cmp: 2 },
    hint: '같은 종이 메모를 높이 쌓아 보자.',
    flavor: '300장의 빈 메모가 탑을 이뤘다. 탑 꼭대기에는 아무것도 적혀 있지 않다. 그것이 핵심이다.',
  }),
  R('luck_reactor', {
    name: '운빨 증폭로', parts: { coin: 1, sticker: 1 }, link: ['coin', 'sticker'], bonus: { cre: 4, sta: 1 },
    hint: '할머니의 행운에 반짝임을 더하면?',
    flavor: '행운을 증폭한다. 증폭된 행운은 주로 자판기에서 음료가 두 개 나오는 데 쓰인다.',
  }),
  R('warm_server', {
    name: '따끈한 우유팩 서버', parts: { milkcarton: 1, handwarmer: 1 }, bonus: { dur: 3, cre: 1 },
    hint: '우유팩 안을 따뜻하게 데워 보자.',
    flavor: '24시간 따뜻하게 돌아가는 서버. 아무 데이터도 저장하지 않지만 겨울에 손 녹이기 좋다.',
  }),
  R('string_network', {
    name: '실 전화 네트워크', parts: { cupphone: 2, straw: 1 }, bonus: { cmp: 4 },
    hint: '종이컵 둘과 빨대 하나로 네트워크를 구축하자.',
    flavor: '세계 최초의 실 기반 네트워크. 대역폭은 "실 한 가닥"이다.',
  }),
  R('eraser_fortress', {
    name: '지우개 요새', parts: { eraser: 3, tape: 1 }, bonus: { sta: 4, dur: 2 },
    hint: '말랑한 것을 잔뜩 모아 테이프로 묶자.',
    flavor: '어떤 충격에도 흔들리지 않는다. 다만 요새 주변이 항상 지우개 가루로 덮여 있다.',
  }),
  R('lead_super', {
    name: '샤프심 슈퍼컴퓨터', parts: { lead: 2, abacus: 1, aa: 1 }, bonus: { pow: 5 },
    hint: '연산 소자를 셋 이상 모으고 전기를 주자.',
    flavor: '초당 1.2회 연산. 동네 기준 슈퍼컴퓨터다. 냉각은 입김으로 한다.',
  }),
  R('sticky_unity', {
    name: '만능 접착 장치', parts: { gum: 1, tape: 1, postit: 1 }, bonus: { dur: 3, sta: 2 },
    hint: '끈적한 것 세 종류를 한자리에.',
    flavor: '모든 것을 붙인다. 지금 이 장치는 작업대에 붙어서 떨어지지 않는다.',
  }),
  R('sparkle_antenna', {
    name: '반짝 안테나 탑', parts: { straw: 1, sticker: 1, aa: 1 }, bonus: { cre: 3, cmp: 2 },
    hint: '수신 불가 안테나를 반짝이게 하고 전기를 주자.',
    flavor: '여전히 아무것도 수신하지 않지만, 이제 아무것도 수신하지 않는 모습이 아름답다.',
  }),
  R('paper_robot', {
    name: '종이 로봇 (움직이지 않음)', parts: { milkcarton: 1, cupphone: 1, postit: 1 }, bonus: { cmp: 2, cre: 3 },
    hint: '종이로 된 것 세 가지로 몸체를 만들자.',
    flavor: '팔과 다리가 있다. 움직이지 않는다. 그러나 눈빛이 진지하다.',
  }),
  R('triple_battery', {
    name: '삼단 건전지 폭주기관', parts: { aa: 3 }, bonus: { pow: 4 }, heat: 2,
    hint: '같은 전력 모듈을 세 개 이어 보자. (주의: 뜨거움)',
    flavor: '건전지 셋이 서로를 부추긴다. 작업대가 미세하게 따뜻해졌다.',
  }),
  R('mystery_engine', {
    name: '정체불명의 나사 기관', parts: { mystery_screw: 1, aa: 1, eraser: 1 }, bonus: { sta: 2, cmp: 2, pow: 2, dur: 2, cre: 2 },
    hint: '희귀한 나사를 전기와 지우개 사이에 끼워 보자.',
    flavor: '나사 하나가 들어갔을 뿐인데 장치 전체가 무언가를 아는 표정이 되었다.',
  }),
  R('junk_unity', {
    name: '잡동사니 대통합 장치', parts: {}, allCats: ['memory', 'power', 'stabilizer', 'interface', 'compute', 'core', 'shell'],
    bonus: { sta: 3, cmp: 3, pow: 3, dur: 3, cre: 3 },
    hint: '일곱 가지 계열을 하나씩 모두 사용하자.',
    flavor: '모든 계열이 한 장치에 모였다. 장치는 자신이 무엇인지 모른다. 우리도 모른다.',
  }),

  // STAGE 2
  R('clockwork_brain', {
    stage: 2, name: '태엽 두뇌', parts: { windup: 1, gear: 1, spring: 1 }, bonus: { pow: 5, dur: 3 },
    hint: '감고, 돌리고, 튕기는 것.', flavor: '태엽을 감으면 30초간 생각한다. 주로 저녁 메뉴를.',
  }),
  R('gyro_fortress', {
    stage: 2, name: '회전 철갑 요새', parts: { gyro: 1, tin: 2 }, bonus: { sta: 6, dur: 3 },
    hint: '팽이를 캔으로 둘러싸자.', flavor: '안에서 팽이가 돈다. 밖에서는 아무 소리도 안 들린다. 그래서 더 무섭다.',
  }),
  R('periscope_eye', {
    stage: 2, name: '용기 있는 잠망경', parts: { periscope: 1, magnet: 1 }, link: ['periscope', 'magnet'], bonus: { cmp: 4, cre: 4 },
    hint: '소심한 자석에게 세상을 보여 주자.', flavor: '자석이 잠망경으로 세상을 보고 용기를 얻었다. 여전히 2cm 앞에서 멈춘다.',
  }),
  R('golden_clock', {
    stage: 2, name: '황금 시계태엽 기관', parts: { golden_gear: 1, windup: 1 }, bonus: { pow: 6, cre: 4 },
    hint: '황금 톱니를 태엽으로 돌려 보자.', flavor: '반짝이며 돈다. 시간은 틀린다. 아름답다.',
  }),

  // STAGE 3
  R('blink_brain', {
    stage: 3, name: '깜빡이는 두뇌 회로', parts: { led: 1, chip8: 1, solar: 1 }, bonus: { pow: 6, cmp: 4 },
    hint: '고민 칩에 빛과 전기를.', flavor: '고민할 때마다 LED가 깜빡인다. 고민이 끝나지 않아서 계속 깜빡인다.',
  }),
  R('rebel_circuit', {
    stage: 3, name: '반항 회로망', parts: { resistor: 2, cap: 1 }, bonus: { sta: 6, dur: 4 },
    hint: '저항 둘 사이에 감정을.', flavor: '모든 입력에 "왜요?"라고 응답한다.',
  }),

  // STAGE 4
  R('thinking_board', {
    stage: 4, name: '자칭 인공지능 기판', parts: { ai_intuition: 1, gpu: 1 }, link: ['ai_intuition', 'gpu'], bonus: { pow: 10, cre: 6 },
    hint: '직감에 연산력을 붙여 보자.', flavor: '"저는 생각합니다, 고로 과열됩니다."',
  }),
  R('zip_mind', {
    stage: 4, name: '초압축 사고 모듈', parts: { compress: 1, powerbank: 1, cap: 1 }, bonus: { dur: 8, cmp: 4 },
    hint: '압축된 고민을 오래 유지하려면?', flavor: '평생의 고민을 보조배터리 하나에 담았다. 잔량은 2칸.',
  }),

  // STAGE 5
  R('legend_set', {
    stage: 5, name: '전설의 필기구 세트', parts: { legend_pencil: 1, timeless_eraser: 1 }, link: ['legend_pencil', 'timeless_eraser'],
    bonus: { sta: 8, cmp: 8, pow: 8, dur: 8, cre: 8 },
    hint: '전설의 쓰기와 전설의 지우기.', flavor: '쓰고 지우고 쓰고 지운다. 결국 백지가 가장 완벽하다는 결론에 도달했다.',
  }),
  R('motivation_core', {
    stage: 5, name: '무한 의욕 기관', parts: { reactor: 1, quantum_gum: 1 }, bonus: { pow: 12, dur: 10 },
    hint: '의욕 원자로에 양자 껌을 넣으면?', flavor: '의욕이 무한히 생산된다. 그런데 하고 싶은 일이 없다.',
  }),
]

export const RECIPE_MAP = Object.fromEntries(RECIPES.map((r) => [r.id, r]))
