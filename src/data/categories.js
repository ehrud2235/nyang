// 부품 계열 정의. 새 계열을 추가하려면 여기에 항목을 추가하고 ui/PartIcon.jsx 에 아이콘을 추가한다.
export const CATEGORIES = {
  memory: { id: 'memory', name: '기억 모듈', short: '기억', color: '#c99a92', code: 'MEM' },
  power: { id: 'power', name: '전력 모듈', short: '전력', color: '#d6a33e', code: 'PWR' },
  stabilizer: { id: 'stabilizer', name: '안정화 모듈', short: '안정', color: '#8aa595', code: 'STB' },
  interface: { id: 'interface', name: '인터페이스', short: '인터', color: '#7d99b3', code: 'I/O' },
  compute: { id: 'compute', name: '연산 모듈', short: '연산', color: '#988db5', code: 'CPU' },
  core: { id: 'core', name: '특수 코어', short: '코어', color: '#c4664b', code: 'CORE' },
  shell: { id: 'shell', name: '외장 모듈', short: '외장', color: '#a7a196', code: 'SHL' },
  software: { id: 'software', name: '소프트웨어', short: '소프트', color: '#6f9c9a', code: 'SW' },
}

export const CATEGORY_ORDER = ['memory', 'power', 'stabilizer', 'interface', 'compute', 'core', 'shell', 'software']

// 장치 성능 5종
export const STATS = [
  { key: 'sta', name: '안정성', code: 'STA' },
  { key: 'cmp', name: '호환성', code: 'CMP' },
  { key: 'pow', name: '처리능력', code: 'PWR' },
  { key: 'dur', name: '지속성', code: 'DUR' },
  { key: 'cre', name: '창의성', code: 'CRE' },
]

export const STAT_KEYS = STATS.map((s) => s.key)
export const STAT_NAME = Object.fromEntries(STATS.map((s) => [s.key, s.name]))

// 태그 → 장치 이름 생성용 형용사
export const TAG_ADJ = {
  sweet: '달콤한', sticky: '끈적한', metal: '금속성', paper: '종이로 된', warm: '따끈한',
  shiny: '반짝이는', lucky: '운 좋은', soft: '말랑한', spark: '찌릿한', plastic: '플라스틱',
  wood: '원목', graphite: '흑연', string: '실로 엮은', spring: '튕기는', gear: '톱니형',
  magnet: '끌리는', mirror: '비추는', spin: '빙글도는', circuit: '배선된', light: '깜빡이는',
  code: '컴파일된', ai: '생각하는', legend: '전설적인', time: '시간을 잊은',
}

// 계열 → 장치 유형
export const TYPE_BY_CAT = {
  memory: { name: '기억 증폭형', noun: '기억 보조기' },
  power: { name: '폭주 발전형', noun: '발전기' },
  stabilizer: { name: '철벽 안정형', noun: '안정 장치' },
  interface: { name: '만능 연결형', noun: '연결 단자' },
  compute: { name: '연산 가속형', noun: '계산기' },
  core: { name: '불가사의형', noun: '코어 장치' },
  shell: { name: '중무장형', noun: '요새' },
  software: { name: '알고리즘형', noun: '프로그램' },
}
