// 부품 데이터. 모든 부품은 현실에 존재하지 않는 가상의 모듈이다.
// stats: sta 안정성 / cmp 호환성 / pow 처리능력 / dur 지속성 / cre 창의성
// heat: 발열(음수면 냉각) / power: 전력 공급(+) 또는 소모(-) (STAGE 3+) / size: 부피 (STAGE 2+)
// unlock: 'start' = 처음부터 상점 판매, 'research' = 연구로 개방, 'rare' = 이벤트 한정
const P = (id, o) => ({ id, size: 1, heat: 0, power: 0, tags: [], rarity: 'common', unlock: 'start', ...o })

export const PARTS = [
  // ───────── STAGE 1 · 초등냥이 : 문방구 공학 ─────────
  P('gum', {
    name: '기억 껌 (딸기맛)', short: '기억 껌', cat: 'memory', stage: 1, price: 400, color: '#d79aa3',
    stats: { sta: 0, cmp: 1, pow: 2, dur: 1, cre: 1 }, tags: ['sweet', 'sticky'],
    desc: '씹는 동안 약 3초간 무언가를 기억한 듯한 기분이 든다. 단물이 빠지면 기억도 빠진다.',
  }),
  P('postit', {
    name: '포스트잇 메모리 뱅크', short: '포스트잇', cat: 'memory', stage: 1, price: 600, color: '#e3c66a', unlock: 'research',
    stats: { sta: 1, cmp: 2, pow: 1, dur: 2, cre: 0 }, tags: ['paper', 'sticky'],
    desc: '100장 적층 구조. 각 장에 아무것도 적혀 있지 않으나 엔지니어들은 이를 "대기 상태"라 부른다.',
  }),
  P('aa', {
    name: '번뜩임 AA 건전지', short: 'AA 건전지', cat: 'power', stage: 1, price: 500, color: '#d6a33e',
    stats: { sta: 0, cmp: 0, pow: 3, dur: 1, cre: 0 }, heat: 2, tags: ['metal', 'spark'],
    desc: '1.5볼트 상당의 "번뜩임"을 공급한다. 혀에 대 보면 아이디어가 떠오르는 것 같지만 대지 마시오.',
  }),
  P('handwarmer', {
    name: '손난로 발전기', short: '손난로', cat: 'power', stage: 1, price: 700, color: '#c98a5a', unlock: 'research',
    stats: { sta: 0, cmp: 0, pow: 2, dur: 3, cre: 1 }, heat: 2, tags: ['warm'],
    desc: '흔들면 따뜻해지고, 따뜻해지면 의욕이 생긴다. 의욕을 전기로 바꾸는 원리는 아직 밝혀지지 않았다.',
  }),
  P('eraser', {
    name: '지우개 완충재', short: '지우개', cat: 'stabilizer', stage: 1, price: 300, color: '#e9e3d6',
    stats: { sta: 3, cmp: 0, pow: 0, dur: 1, cre: 0 }, heat: -1, tags: ['soft'],
    desc: '모든 진동과 실수를 흡수한다. 단, 흡수한 실수는 가루가 되어 책상에 남는다.',
  }),
  P('tape', {
    name: '투명 테이프 안정화 링', short: '테이프 링', cat: 'stabilizer', stage: 1, price: 450, color: '#b9cfc6', unlock: 'research',
    stats: { sta: 2, cmp: 1, pow: 0, dur: 2, cre: 0 }, tags: ['sticky'],
    desc: '끝을 찾을 수 없도록 설계된 무한 루프 구조. 한번 감기면 아무도 풀 수 없다.',
  }),
  P('cupphone', {
    name: '종이컵 실 전화 단자', short: '실 전화', cat: 'interface', stage: 1, price: 400, color: '#f0ebe0',
    stats: { sta: 0, cmp: 3, pow: 0, dur: 0, cre: 1 }, tags: ['paper', 'string'],
    desc: '어떤 장치와도 연결된다고 주장하는 범용 단자. 실의 반대편에는 아무도 없다.',
  }),
  P('straw', {
    name: '빨대 안테나 (수신 불가)', short: '빨대 안테나', cat: 'interface', stage: 1, price: 350, color: '#9bb6c9',
    stats: { sta: 0, cmp: 2, pow: 0, dur: 0, cre: 2 }, tags: ['plastic'],
    desc: '아무것도 수신하지 않는다는 점에서 매우 안정적인 안테나. 주름 부분이 핵심 기술이다.',
  }),
  P('abacus', {
    name: '구구단 주판 칩', short: '주판 칩', cat: 'compute', stage: 1, price: 800, color: '#a07f5f',
    stats: { sta: 1, cmp: 0, pow: 4, dur: 0, cre: 0 }, heat: 1, tags: ['wood'],
    desc: '초당 0.3회 연산. 7단 이후로는 연산 결과를 보장하지 않는다.',
  }),
  P('lead', {
    name: '샤프심 연산 막대', short: '샤프심', cat: 'compute', stage: 1, price: 650, color: '#5e6168', unlock: 'research',
    stats: { sta: 0, cmp: 1, pow: 4, dur: 0, cre: 1 }, heat: 1, tags: ['graphite'],
    desc: '0.5mm 초박형 연산 소자. 힘을 주면 부러지고, 부러지면 두 개가 된다(성능은 그대로다).',
  }),
  P('sticker', {
    name: '반짝이 스티커 코어', short: '반짝이 코어', cat: 'core', stage: 1, price: 900, color: '#c4664b',
    stats: { sta: 0, cmp: 1, pow: 0, dur: 0, cre: 4 }, tags: ['shiny'],
    desc: '보는 각도에 따라 성능이 달라 보인다. 실제 성능은 달라지지 않는다.',
  }),
  P('coin', {
    name: '할머니의 행운 동전', short: '행운 동전', cat: 'core', stage: 1, price: 1200, color: '#b8924a', unlock: 'research',
    stats: { sta: 2, cmp: 0, pow: 0, dur: 1, cre: 3 }, tags: ['lucky', 'metal'],
    desc: '1987년산 100원. 할머니가 "이거 쓰면 잘된다"고 했다. 근거는 할머니다.',
  }),
  P('pencilcase', {
    name: '철제 필통 케이스', short: '철제 필통', cat: 'shell', stage: 1, price: 1000, color: '#8d9aa3', unlock: 'research',
    stats: { sta: 2, cmp: 0, pow: 0, dur: 3, cre: 0 }, heat: -1, tags: ['metal'],
    desc: '떨어뜨리면 반 전체가 쳐다본다. 이 소음은 의도된 기능이다.',
  }),
  P('milkcarton', {
    name: '우유팩 하우징', short: '우유팩', cat: 'shell', stage: 1, price: 500, color: '#dfe6ea',
    stats: { sta: 0, cmp: 1, pow: 0, dur: 2, cre: 1 }, tags: ['paper'],
    desc: '깨끗이 씻어서 말렸다. 그래도 가끔 우유 냄새가 난다. 냄새는 성능에 영향을 주지 않는다(고 한다).',
  }),
  P('mystery_screw', {
    name: '미지의 반짝 나사', short: '반짝 나사', cat: 'core', stage: 1, price: 3000, color: '#e0b84f', rarity: 'rare', unlock: 'rare',
    stats: { sta: 2, cmp: 2, pow: 2, dur: 2, cre: 5 }, heat: 1, tags: ['shiny', 'metal', 'lucky'],
    desc: '어디서 빠진 나사인지 아무도 모른다. 이 나사가 빠진 무언가는 지금도 어딘가에서 덜컹거리고 있을 것이다.',
  }),

  // ───────── STAGE 2 · 중딩냥이 : 기계공학 ─────────
  P('spring', {
    name: '스프링 기억 코일', short: '스프링 코일', cat: 'memory', stage: 2, price: 1800, color: '#b98f8a', unlock: 'research',
    stats: { sta: 1, cmp: 1, pow: 4, dur: 4, cre: 1 }, tags: ['metal', 'spring'],
    desc: '눌린 만큼 기억한다. 오래 누르면 원래 무엇을 기억하려 했는지 잊는다.',
  }),
  P('windup', {
    name: '태엽 발전기', short: '태엽', cat: 'power', stage: 2, price: 2200, color: '#c49a3a', unlock: 'research',
    stats: { sta: 1, cmp: 0, pow: 5, dur: 3, cre: 0 }, heat: 1, tags: ['metal', 'spring'],
    desc: '감은 만큼 움직인다. 감는 사람의 팔 힘이 곧 전력망이다.',
  }),
  P('gear', {
    name: '이빨 빠진 기어 연산기', short: '빠진 기어', cat: 'compute', stage: 2, price: 2600, color: '#8b83a8', unlock: 'research',
    stats: { sta: -1, cmp: 1, pow: 8, dur: 1, cre: 1 }, heat: 2, tags: ['metal', 'gear'],
    desc: '이빨이 하나 빠져서 12번에 한 번 연산을 건너뛴다. 이를 "휴식 기능"이라 홍보 중.',
  }),
  P('gyro', {
    name: '자이로 팽이 안정기', short: '팽이 안정기', cat: 'stabilizer', stage: 2, price: 2400, color: '#7f9e8d', unlock: 'research',
    stats: { sta: 6, cmp: 0, pow: 0, dur: 2, cre: 1 }, heat: -1, tags: ['spin'],
    desc: '돌고 있는 동안에는 무엇이든 안정적이다. 멈추면 그냥 팽이다.',
  }),
  P('periscope', {
    name: '잠망경 인터페이스', short: '잠망경', cat: 'interface', stage: 2, price: 2000, color: '#7690a8', unlock: 'research',
    stats: { sta: 0, cmp: 5, pow: 1, dur: 0, cre: 2 }, tags: ['mirror'],
    desc: '위를 보면 앞이 보이는 장치. 실제로는 천장만 보인다.',
  }),
  P('tin', {
    name: '통조림 캔 장갑', short: '캔 장갑', cat: 'shell', stage: 2, price: 1500, color: '#a3a7a8',
    stats: { sta: 3, cmp: 0, pow: 0, dur: 4, cre: 0 }, heat: -1, size: 0, tags: ['metal'],
    desc: '복숭아 통조림을 비우고 만든 장갑판. 내부 공간을 넓혀 준다(부피 0).',
  }),
  P('magnet', {
    name: '소심한 자석 코어', short: '소심 자석', cat: 'core', stage: 2, price: 3000, color: '#b6574a', unlock: 'research',
    stats: { sta: 0, cmp: 1, pow: 2, dur: 0, cre: 6 }, tags: ['magnet', 'metal'],
    desc: '다른 금속에 붙고 싶어 하지만 용기가 없다. 2cm 앞에서 멈춘다.',
  }),
  P('golden_gear', {
    name: '황금 톱니 (희귀)', short: '황금 톱니', cat: 'compute', stage: 2, price: 8000, color: '#d9b54a', rarity: 'rare', unlock: 'rare',
    stats: { sta: 3, cmp: 3, pow: 9, dur: 3, cre: 5 }, heat: 1, tags: ['metal', 'gear', 'shiny'],
    desc: '금도금이다. 금도금이라서 1.4배 빠르게 도는 것 같다.',
  }),

  // ───────── STAGE 3 · 고딩냥이 : 가상 전자공학 ─────────
  P('led', {
    name: '의미 없는 LED 회로', short: '무의미 LED', cat: 'interface', stage: 3, price: 4500, color: '#86a3b8', unlock: 'research',
    stats: { sta: 1, cmp: 7, pow: 2, dur: 1, cre: 4 }, power: -1, tags: ['circuit', 'light'],
    desc: '깜빡인다. 왜 깜빡이는지는 회로를 설계한 본인도 모른다.',
  }),
  P('cap', {
    name: '감정 콘덴서', short: '감정 콘덴서', cat: 'memory', stage: 3, price: 5000, color: '#c08e98', unlock: 'research',
    stats: { sta: 1, cmp: 2, pow: 7, dur: 4, cre: 2 }, power: -1, heat: 1, tags: ['circuit'],
    desc: '서운함을 충전해 두었다가 한 번에 방전한다. 방전 시 장치가 약간 삐진다.',
  }),
  P('solar', {
    name: '형광등 태양전지', short: '형광등 전지', cat: 'power', stage: 3, price: 4000, color: '#d3b04f', unlock: 'research',
    stats: { sta: 2, cmp: 1, pow: 3, dur: 5, cre: 0 }, power: 3, tags: ['circuit', 'light'],
    desc: '교실 형광등 빛으로 발전한다. 태양은 사용하지 않는다.',
  }),
  P('resistor', {
    name: '저항하는 저항기', short: '반항 저항', cat: 'stabilizer', stage: 3, price: 3800, color: '#8fae9a', unlock: 'research',
    stats: { sta: 9, cmp: 1, pow: 0, dur: 3, cre: 1 }, heat: -2, tags: ['circuit'],
    desc: '전류뿐 아니라 모든 지시에 저항한다. 사춘기 소자.',
  }),
  P('chip8', {
    name: '8비트 고민 칩', short: '고민 칩', cat: 'compute', stage: 3, price: 6500, color: '#8a7fb0', unlock: 'research',
    stats: { sta: 0, cmp: 2, pow: 12, dur: 1, cre: 2 }, power: -2, heat: 3, tags: ['circuit'],
    desc: '모든 연산 전에 256단계로 고민한다. 결론은 항상 "글쎄".',
  }),

  // ───────── STAGE 4 · 대학냥이 : 소프트웨어 & AI ─────────
  P('ai_intuition', {
    name: '직감 추론 AI (베타)', short: '직감 AI', cat: 'software', stage: 4, price: 12000, color: '#6f9c9a', unlock: 'research',
    stats: { sta: 0, cmp: 4, pow: 10, dur: 2, cre: 10 }, power: -1, tags: ['code', 'ai'],
    desc: '근거 없이 확신한다. 정확도는 동전 던지기와 통계적으로 구분되지 않는다.',
  }),
  P('compress', {
    name: '고민 압축 프로그램', short: '고민 압축', cat: 'software', stage: 4, price: 9000, color: '#7aa6a0', unlock: 'research',
    stats: { sta: 4, cmp: 6, pow: 2, dur: 8, cre: 1 }, tags: ['code'],
    desc: '세 시간짜리 고민을 0.2초로 압축한다. 압축을 풀면 다시 세 시간이 된다.',
  }),
  P('gpu', {
    name: '중고 연산 기판', short: '중고 기판', cat: 'compute', stage: 4, price: 15000, color: '#7d74a3', unlock: 'research',
    stats: { sta: 1, cmp: 3, pow: 18, dur: 2, cre: 2 }, power: -3, heat: 5, tags: ['circuit'],
    desc: '전 주인이 "그냥 됩니다"라고 했다. 팬이 돌 때 비행기 소리가 난다.',
  }),
  P('powerbank', {
    name: '보조배터리 팩', short: '보조배터리', cat: 'power', stage: 4, price: 10000, color: '#c9a64a', unlock: 'research',
    stats: { sta: 3, cmp: 2, pow: 4, dur: 9, cre: 0 }, power: 5, tags: ['circuit'],
    desc: '잔량 표시가 항상 2칸이다. 꽉 차 있어도, 비어 있어도.',
  }),

  // ───────── STAGE 5 · 전설의 냥이 : 최고급 가상 기술 ─────────
  P('legend_pencil', {
    name: '전설의 연필', short: '전설 연필', cat: 'core', stage: 5, price: 40000, color: '#b84f3f', unlock: 'research', rarity: 'rare',
    stats: { sta: 8, cmp: 8, pow: 8, dur: 8, cre: 14 }, power: 0, heat: 1, tags: ['legend'],
    desc: 'HB. 깎아도 줄어들지 않는다. 사용자에 따라 2B가 되기도 한다.',
  }),
  P('timeless_eraser', {
    name: '시공간 지우개', short: '시공 지우개', cat: 'stabilizer', stage: 5, price: 35000, color: '#e6dfd0', unlock: 'research', rarity: 'rare',
    stats: { sta: 20, cmp: 4, pow: 0, dur: 8, cre: 6 }, heat: -4, tags: ['legend', 'time', 'soft'],
    desc: '지난 실수를 지운다는 전설이 있다. 실제로는 이번 실수만 지운다.',
  }),
  P('quantum_gum', {
    name: '양자 껌', short: '양자 껌', cat: 'memory', stage: 5, price: 32000, color: '#d38fa0', unlock: 'research', rarity: 'rare',
    stats: { sta: 2, cmp: 6, pow: 16, dur: 6, cre: 12 }, power: -1, tags: ['legend', 'sweet', 'sticky'],
    desc: '씹기 전까지는 딸기맛이면서 동시에 포도맛이다.',
  }),
  P('reactor', {
    name: '소형 의욕 원자로', short: '의욕 원자로', cat: 'power', stage: 5, price: 45000, color: '#c79a3b', unlock: 'research', rarity: 'rare',
    stats: { sta: 4, cmp: 4, pow: 14, dur: 14, cre: 4 }, power: 10, heat: 6, tags: ['legend'],
    desc: '월요일 아침의 의욕을 연료로 쓴다. 연료 효율이 매우 낮다.',
  }),
]

export const PART_MAP = Object.fromEntries(PARTS.map((p) => [p.id, p]))
export const getPart = (id) => PART_MAP[id]
