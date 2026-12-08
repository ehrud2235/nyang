// 시너지: 작업대에서 상하좌우로 "맞닿은" 두 부품 사이에 발생하는 반응.
// a/b 는 { cat: 계열 } 또는 { tag: 태그 } 로 지정한다. 순서는 상관없다.
// effect 는 장치 성능 보정, heat 는 발열 보정. 처음 발견하기 전까지는 ??? 로 표시된다.
const S = (id, name, a, b, effect, o = {}) => ({ id, name, a, b, effect, heat: 0, stage: 1, ...o })

export const SYNERGIES = [
  // 계열 × 계열
  S('s_pc', '전류 사고 회로', { cat: 'power' }, { cat: 'compute' }, { pow: 3 }, { heat: 1, desc: '전기가 흐르자 계산기가 생각하기 시작했다. 무엇을 생각하는지는 묻지 않기로 했다.' }),
  S('s_mi', '회상 단자', { cat: 'memory' }, { cat: 'interface' }, { cmp: 2, pow: 1 }, { desc: '기억이 단자를 타고 흘러나온다. 대부분 어제 점심 메뉴다.' }),
  S('s_sp', '절연 처리', { cat: 'stabilizer' }, { cat: 'power' }, { sta: 2 }, { heat: -1, desc: '전력 모듈이 진정되었다. 안정화 모듈이 대신 긴장한다.' }),
  S('s_shc', '봉인 구조', { cat: 'shell' }, { cat: 'core' }, { sta: 1, cre: 2 }, { desc: '코어를 가두었다. 코어가 갇힌 것을 좋아하는 것 같다.' }),
  S('s_mc', '암기-연산 직결', { cat: 'memory' }, { cat: 'compute' }, { pow: 2, dur: 1 }, { desc: '외운 것을 바로 계산한다. 외운 게 틀렸다면 틀린 걸 빠르게 계산한다.' }),
  S('s_ic', '입출력 정렬', { cat: 'interface' }, { cat: 'compute' }, { cmp: 2, pow: 1 }, { desc: '입력과 출력이 한 줄로 섰다. 새치기는 허용되지 않는다.' }),
  S('s_shs', '방진 마운트', { cat: 'shell' }, { cat: 'stabilizer' }, { dur: 2, sta: 1 }, { desc: '흔들어도 안 흔들린다. 흔드는 사람만 흔들린다.' }),
  S('s_cp', '코어 점화', { cat: 'core' }, { cat: 'power' }, { cre: 3 }, { heat: 1, desc: '코어에 불이 들어왔다. 비유적인 의미다. 아마도.' }),
  S('s_pp', '과충전', { cat: 'power' }, { cat: 'power' }, { pow: 2 }, { heat: 2, desc: '전력이 전력을 부추긴다. 책임자는 없다.' }),
  S('s_mm', '기억 혼선', { cat: 'memory' }, { cat: 'memory' }, { sta: -1, cre: 2 }, { desc: '두 기억이 섞였다. 이제 장치는 존재하지 않는 여름방학을 기억한다.' }),
  S('s_cc', '불가사의 공명', { cat: 'core' }, { cat: 'core' }, { cre: 4, sta: -2 }, { desc: '두 코어가 서로를 이해했다. 인간은 아무것도 이해하지 못했다.' }),
  S('s_shsh', '이중 하우징', { cat: 'shell' }, { cat: 'shell' }, { dur: 2 }, { desc: '껍데기 안에 껍데기. 안에 무엇이 있는지 이제 아무도 모른다.' }),
  S('s_ii', '어댑터 지옥', { cat: 'interface' }, { cat: 'interface' }, { cmp: -1, cre: 2 }, { desc: '어댑터에 어댑터를 꽂았다. 결국 처음 모양으로 돌아왔다.' }),
  S('s_sm', '기억 고정', { cat: 'stabilizer' }, { cat: 'memory' }, { sta: 1, dur: 2 }, { desc: '기억이 날아가지 않게 지우개로 눌러 두었다. 지우개인데도.' }),
  S('s_shm', '기억 보호막', { cat: 'shell' }, { cat: 'memory' }, { dur: 1, cmp: 1 }, { desc: '기억을 포장했다. 뽁뽁이는 없다.' }),
  S('s_ci', '신호 왜곡', { cat: 'core' }, { cat: 'interface' }, { cre: 2, cmp: 1 }, { desc: '모든 신호가 조금씩 이상하게 전달된다. "안녕"이 "안녕?"이 된다.' }),

  // 태그 × 태그
  S('t_sticky', '끈적 결합', { tag: 'sticky' }, { tag: 'sticky' }, { dur: 2, sta: 1 }, { desc: '두 부품이 영원히 함께하기로 했다. 떼어 낼 방법은 연구되지 않았다.' }),
  S('t_soda', '탄산 반응', { tag: 'sweet' }, { tag: 'spark' }, { cre: 2, pow: 1 }, { desc: '단 것에 전기가 닿자 톡 쏘는 반응이 일어났다. 맛은 보지 마시오.' }),
  S('t_dry', '종이 건조 효과', { tag: 'paper' }, { tag: 'warm' }, { sta: 1, dur: 1 }, { desc: '눅눅했던 종이가 바삭해졌다. 장치가 조금 자신감을 얻었다.' }),
  S('t_luck', '운빨 반사', { tag: 'shiny' }, { tag: 'lucky' }, { cre: 3 }, { desc: '반짝임이 행운을 반사한다. 행운이 실제로 있는지는 별개의 문제다.' }),
  S('t_metal', '금속 공진', { tag: 'metal' }, { tag: 'metal' }, { pow: 1 }, { heat: 1, desc: '금속끼리 웅웅거린다. 듣고 있으면 이상하게 집중이 된다.' }),
  S('t_cushion', '충격 흡수', { tag: 'soft' }, { tag: 'metal' }, { sta: 1, dur: 1 }, { desc: '딱딱한 것 옆에 말랑한 것. 장치계의 오래된 지혜다.' }),
  S('t_tune', '실-빨대 동조', { tag: 'string' }, { tag: 'plastic' }, { cmp: 2 }, { desc: '실과 빨대가 같은 주파수로 떨린다. 아무것도 수신하지 않는 주파수다.' }),
  S('t_pencil', '연필 회귀 본능', { tag: 'graphite' }, { tag: 'wood' }, { pow: 1, cre: 1 }, { desc: '샤프심과 나무가 만나 연필이 되려고 한다. 둘 다 그걸 원했던 것 같다.' }),

  // STAGE 2+
  S('t_clock', '기어-스프링 연동', { tag: 'spring' }, { tag: 'gear' }, { pow: 3, dur: 2 }, { stage: 2, desc: '째깍째깍. 장치에서 시계 소리가 난다. 시간은 알려 주지 않는다.' }),
  S('t_spinmag', '자기 회전', { tag: 'spin' }, { tag: 'magnet' }, { sta: 2, cre: 2 }, { stage: 2, desc: '자석 옆에서 팽이가 영원히 돈다. 물리 선생님이 보면 곤란하다.' }),
  S('t_mirror', '반사광 증폭', { tag: 'mirror' }, { tag: 'shiny' }, { cre: 3, cmp: 1 }, { stage: 2, desc: '반짝이를 거울에 비추자 반짝이가 두 배가 되었다. 질량 보존은 휴가 중이다.' }),
  S('t_magmetal', '자력 흡착', { tag: 'magnet' }, { tag: 'metal' }, { sta: 2 }, { stage: 2, desc: '드디어 용기를 낸 자석이 금속에 붙었다. 축하의 박수.' }),
  S('t_circuit', '직렬 연결', { tag: 'circuit' }, { tag: 'circuit' }, { pow: 2, cmp: 1 }, { stage: 3, desc: '회로와 회로가 손을 잡았다. 전류가 어색하게 지나간다.' }),
  S('t_light', '깜빡임 동기화', { tag: 'light' }, { tag: 'shiny' }, { cre: 3 }, { stage: 3, desc: '모든 불빛이 동시에 깜빡인다. 의미는 여전히 없다.' }),
  S('s_swc', '소프트웨어 탑재', { cat: 'software' }, { cat: 'compute' }, { pow: 4, cmp: 2 }, { stage: 4, desc: '하드웨어에 영혼이 깃들었다. 첫 마디는 "업데이트할까요?"였다.' }),
  S('t_ai', '자아 과잉', { tag: 'ai' }, { tag: 'legend' }, { cre: 6, sta: -2 }, { stage: 5, desc: 'AI가 자신이 전설이라고 믿기 시작했다.' }),
  S('t_legend', '전설 공명', { tag: 'legend' }, { tag: 'legend' }, { sta: 3, cmp: 3, pow: 3, dur: 3, cre: 3 }, { stage: 5, desc: '전설과 전설이 만났다. 주변 공기가 진지해졌다.' }),
]

export const SYNERGY_MAP = Object.fromEntries(SYNERGIES.map((s) => [s.id, s]))
