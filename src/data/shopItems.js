// 상점의 비(非)부품 상품: 연구 도구(영구 효과)와 제작 설계도(레시피 공개).
// tool effects: researchSpeed(연구 진행 배율 +) / failReduce / extraHours(하루 활동시간 +) / rpPerCraft
export const TOOLS = [
  { id: 't_magnifier', stage: 1, name: '문방구 돋보기', price: 2500, effects: { researchSpeed: 0.25 },
    desc: '작은 것을 크게 본다. 연구 진행 속도 +25%. 개미가 싫어한다.' },
  { id: 't_apron', stage: 1, name: '작업용 앞치마', price: 1800, effects: { failReduce: 0.05 },
    desc: '입으면 장인이 된 기분이다. 조립 실패 확률 -5%p.' },
  { id: 't_alarm', stage: 1, name: '두 개짜리 알람 시계', price: 3500, effects: { extraHours: 1 },
    desc: '하나는 끄고 하나는 못 끈다. 하루 활동 시간 +1시간.' },
  { id: 't_notebook', stage: 1, name: '모눈 실험 노트', price: 1500, effects: { rpPerCraft: 1 },
    desc: '칸이 많아서 뭐든 적고 싶어진다. 조립할 때마다 연구 포인트 +1.' },
  { id: 't_toolbox', stage: 2, name: '중고 공구 상자', price: 9000, effects: { failReduce: 0.07 },
    desc: '드라이버가 전부 같은 사이즈다. 조립 실패 확률 -7%p.' },
  { id: 't_lamp', stage: 2, name: '집중 스탠드', price: 12000, effects: { researchSpeed: 0.3 },
    desc: '빛이 너무 집중되어 책상 한 점만 밝다. 연구 속도 +30%.' },
  { id: 't_multimeter', stage: 3, name: '아무거나 재는 측정기', price: 30000, effects: { failReduce: 0.08, rpPerCraft: 2 },
    desc: '무엇을 재든 "3.14"가 나온다. 실패 -8%p, 조립 시 RP +2.' },
]

// 설계도: 구매하면 도감에서 해당 발명품의 필요 부품이 공개된다.
export const BLUEPRINTS = [
  { id: 'bp_auto_abacus', stage: 1, recipe: 'auto_abacus', price: 1200 },
  { id: 'bp_string_network', stage: 1, recipe: 'string_network', price: 1000 },
  { id: 'bp_lead_super', stage: 1, recipe: 'lead_super', price: 1800 },
  { id: 'bp_junk_unity', stage: 1, recipe: 'junk_unity', price: 2500 },
  { id: 'bp_clockwork_brain', stage: 2, recipe: 'clockwork_brain', price: 5000 },
  { id: 'bp_gyro_fortress', stage: 2, recipe: 'gyro_fortress', price: 5000 },
  { id: 'bp_blink_brain', stage: 3, recipe: 'blink_brain', price: 15000 },
  { id: 'bp_thinking_board', stage: 4, recipe: 'thinking_board', price: 30000 },
]
