// 성장 단계. advance 는 "다음 단계로 진학하기 위한 조건"이다.
// features: 이 단계부터 적용되는 제작 변수
//   heat 발열 / size 부피 / power 전력 수지 / software 소프트웨어 설치
export const STAGES = [
  { id: 1, name: '초등냥이', school: '초등학생', place: '동네 문방구 공학', bench: { w: 3, h: 3 }, maxDevices: 6,
    features: ['heat'],
    desc: '자본 없음. 기술 없음. 진지함만 있음. 문방구 재료로 첫 장치를 만든다.',
    advance: { level: 5, money: 8000, research: 4, exam: 'grad1', grade: 'B' } },
  { id: 2, name: '중딩냥이', school: '중학생', place: '기계공학 공방', bench: { w: 4, h: 4 }, maxDevices: 8,
    features: ['heat', 'size'],
    desc: '기계공학 연구 개방. 장치의 크기(부피)와 안정성이 중요해진다. 창고 공방 개방.',
    advance: { level: 8, money: 30000, research: 4, exam: 'grad2', grade: 'B' } },
  { id: 3, name: '고딩냥이', school: '고등학생', place: '가상 회로 연구실', bench: { w: 5, h: 4 }, maxDevices: 8,
    features: ['heat', 'size', 'power'],
    desc: '가상 전자공학 개방. 전력 공급과 소모의 균형을 맞춰야 한다.',
    advance: { level: 13, money: 60000, research: 3, exam: 'grad3', grade: 'B' } },
  { id: 4, name: '대학냥이', school: '대학생', place: '대학 창업 동아리실', bench: { w: 5, h: 5 }, maxDevices: 10,
    features: ['heat', 'size', 'power', 'software'],
    desc: '소프트웨어와 AI 개방. 소프트웨어는 연산 모듈과 맞닿아야 작동한다.',
    advance: { level: 16, money: 120000, research: 3, exam: 'grad4', grade: 'B' } },
  { id: 5, name: '전설의 냥이', school: '전설', place: '아무도 모르는 지하 연구소', bench: { w: 6, h: 5 }, maxDevices: 12,
    features: ['heat', 'size', 'power', 'software'],
    desc: '최고급 가상 기술과 희귀 부품. 전설의 최종 시험이 기다린다.',
    advance: null },
]

export const getStage = (id) => STAGES[id - 1]

// 하루 활동 시간: 방과 후 14시 ~ 22시
export const DAY_START = 14
export const DAY_END = 22

// 레벨업에 필요한 경험치
export const xpToNext = (level) => 60 + 50 * level + 10 * level * level
