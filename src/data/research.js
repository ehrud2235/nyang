// 연구 트리. 연구는 하나씩만 진행할 수 있고, 게임 시간이 흐르면(행동/수면) 진행된다.
// effects:
//   unlockParts: 상점에 부품 입고 / bench: 작업대 확장 { w, h } (해당 단계에서만)
//   failReduce: 조립 실패 확률 감소(%p) / discount: 상점 할인율 / sense: 미발견 시너지 미리보기
//   jobBonus: 알바 수입 배율 증가 / capacity: 부피 한도 증가(STAGE 2+)
const RS = (id, o) => ({ requires: [], effects: {}, ...o, id })

export const RESEARCH = [
  // STAGE 1
  RS('r_tape', { stage: 1, name: '테이프 공학 개론', cost: { money: 800, rp: 0 }, hours: 4, effects: { unlockParts: ['tape'] },
    desc: '투명 테이프의 끝을 찾는 방법을 연구한다. 결론: 손톱이 필요하다.' }),
  RS('r_memo', { stage: 1, name: '메모 과학', cost: { money: 1000, rp: 3 }, hours: 4, effects: { unlockParts: ['postit'] },
    desc: '포스트잇이 왜 붙는지, 그리고 왜 하필 중요할 때 떨어지는지 연구한다.' }),
  RS('r_thermo', { stage: 1, name: '열역학 입문 (손난로 편)', cost: { money: 1200, rp: 5 }, hours: 6, effects: { unlockParts: ['handwarmer'] },
    desc: '흔들면 왜 따뜻해지는가. 그리고 왜 따뜻하면 졸린가.' }),
  RS('r_negotiate', { stage: 1, name: '문방구 협상술', cost: { money: 1200, rp: 4 }, hours: 4, effects: { discount: 0.1 },
    desc: '"아저씨 이거 원래 얼마예요?"의 억양을 연구한다. 상점 가격 10% 할인.' }),
  RS('r_lead', { stage: 1, name: '연필심 물리학', cost: { money: 1500, rp: 8 }, hours: 6, requires: ['r_tape'], effects: { unlockParts: ['lead'] },
    desc: '0.5mm 샤프심이 0.7mm보다 똑똑한지 검증한다.' }),
  RS('r_case', { stage: 1, name: '필통 구조학', cost: { money: 1800, rp: 8 }, hours: 6, requires: ['r_tape'], effects: { unlockParts: ['pencilcase'] },
    desc: '떨어뜨렸을 때 가장 큰 소리가 나는 필통 구조를 연구한다.' }),
  RS('r_failure', { stage: 1, name: '실패학 개론', cost: { money: 1500, rp: 10 }, hours: 6, requires: ['r_memo'], effects: { failReduce: 0.08 },
    desc: '실패를 체계적으로 분류한다. 조립 실패 확률 -8%p. 분류만 해도 덜 실패한다.' }),
  RS('r_luck', { stage: 1, name: '행운학 개론', cost: { money: 2200, rp: 12 }, hours: 8, requires: ['r_negotiate'], effects: { unlockParts: ['coin'] },
    desc: '할머니의 말씀을 과학적으로 검증한다. 검증하지 않기로 결론 내렸다.' }),
  RS('r_sense', { stage: 1, name: '시너지 감지학', cost: { money: 2000, rp: 12 }, hours: 8, requires: ['r_thermo'], effects: { sense: true },
    desc: '부품끼리 맞닿을 때의 미세한 "기운"을 감지한다. 미발견 시너지의 계열과 효과를 미리 볼 수 있다.' }),
  RS('r_bench1', { stage: 1, name: '작업대 확장 I', cost: { money: 2500, rp: 15 }, hours: 10, requires: ['r_case'], effects: { bench: { w: 1 } },
    desc: '책상 옆에 의자를 붙여 작업대를 넓힌다. 작업대 가로 +1칸.' }),

  // STAGE 2
  RS('r_mech', { stage: 2, name: '기계공학 기초', cost: { money: 5000, rp: 20 }, hours: 8, effects: { unlockParts: ['spring', 'windup'] },
    desc: '돌아가는 것과 튕기는 것의 차이를 배운다.' }),
  RS('r_gear', { stage: 2, name: '기어 이론', cost: { money: 6000, rp: 25 }, hours: 10, requires: ['r_mech'], effects: { unlockParts: ['gear'] },
    desc: '이빨이 빠진 기어도 기어인가에 대한 철학적 연구.' }),
  RS('r_gyro', { stage: 2, name: '회전 안정학', cost: { money: 6000, rp: 25 }, hours: 10, requires: ['r_mech'], effects: { unlockParts: ['gyro'] },
    desc: '팽이가 쓰러지지 않는 이유를 3일 밤낮 관찰한다.' }),
  RS('r_optics', { stage: 2, name: '잠망 광학', cost: { money: 5500, rp: 22 }, hours: 8, effects: { unlockParts: ['periscope'] },
    desc: '거울 두 장으로 세상을 다른 각도에서 본다.' }),
  RS('r_magnet', { stage: 2, name: '소심 자기학', cost: { money: 7000, rp: 30 }, hours: 10, requires: ['r_optics'], effects: { unlockParts: ['magnet'] },
    desc: '자석의 내면을 연구한다. 상담이 필요해 보인다.' }),
  RS('r_mini', { stage: 2, name: '소형화 공학', cost: { money: 8000, rp: 30 }, hours: 10, requires: ['r_mech'], effects: { capacity: 2 },
    desc: '모든 것을 조금씩 작게 만든다. 부피 한도 +2.' }),
  RS('r_bench2', { stage: 2, name: '작업대 확장 II', cost: { money: 10000, rp: 40 }, hours: 12, requires: ['r_gear'], effects: { bench: { h: 1 } },
    desc: '방바닥까지 작업대로 쓴다. 작업대 세로 +1칸.' }),

  // STAGE 3
  RS('r_circuit', { stage: 3, name: '가상 회로 기초', cost: { money: 15000, rp: 50 }, hours: 10, effects: { unlockParts: ['led', 'resistor'] },
    desc: '선을 이으면 불이 들어온다. 이유는 다음 학기에 배운다.' }),
  RS('r_power', { stage: 3, name: '전력 관리학', cost: { money: 18000, rp: 60 }, hours: 12, effects: { unlockParts: ['solar', 'cap'] },
    desc: '전력 공급과 소모의 균형을 배운다. 용돈 관리와 원리가 같다.' }),
  RS('r_chip', { stage: 3, name: '고민 칩 설계', cost: { money: 22000, rp: 70 }, hours: 14, requires: ['r_circuit'], effects: { unlockParts: ['chip8'] },
    desc: '고민하는 칩을 설계한다. 설계자도 고민에 빠진다.' }),

  // STAGE 4
  RS('r_soft', { stage: 4, name: '소프트웨어 공학', cost: { money: 30000, rp: 90 }, hours: 12, effects: { unlockParts: ['compress'] },
    desc: '버그는 기능이다. 기능도 버그다.' }),
  RS('r_ai', { stage: 4, name: '직감 AI 개론', cost: { money: 40000, rp: 110 }, hours: 14, requires: ['r_soft'], effects: { unlockParts: ['ai_intuition'] },
    desc: '근거 없는 확신을 수학적으로 구현한다.' }),
  RS('r_hw', { stage: 4, name: '하드웨어 통합', cost: { money: 35000, rp: 100 }, hours: 12, effects: { unlockParts: ['gpu', 'powerbank'] },
    desc: '중고 기판과 보조배터리로 세상을 바꾼다(고 발표했다).' }),

  // STAGE 5
  RS('r_legend', { stage: 5, name: '전설 공학', cost: { money: 80000, rp: 200 }, hours: 16, effects: { unlockParts: ['legend_pencil', 'quantum_gum'] },
    desc: '전설은 만들어지는 것이 아니라 연구되는 것이다.' }),
  RS('r_time', { stage: 5, name: '시공간 문방구학', cost: { money: 90000, rp: 220 }, hours: 16, requires: ['r_legend'], effects: { unlockParts: ['timeless_eraser', 'reactor'] },
    desc: '시간을 거슬러 문방구 영업시간 전에 입장하는 법.' }),
]

export const RESEARCH_MAP = Object.fromEntries(RESEARCH.map((r) => [r.id, r]))
