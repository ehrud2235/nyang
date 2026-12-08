// 시험 시뮬레이션. 실제 시험 방법과 무관한 "가상 장치 성능 평가"다.
// rounds: 각 문항이 평가하는 성능(stat)과 목표치(target).
// requires: { exam, grade } 이전 시험 등급 / { level } 레벨. final: 단계 졸업 시험.
const E = (id, o) => ({ hours: 2, requires: null, final: false, ...o, id })

export const EXAMS = [
  // STAGE 1
  E('dictation', { stage: 1, name: '받아쓰기 쪽지시험', tier: 1,
    desc: '선생님이 단어를 부르면 장치가 무언가를 한다. 무엇을 하는지는 평가 기준에 없다.',
    rounds: [
      { label: '1번 · 받침 없는 단어', stat: 'pow', target: 6 },
      { label: '2번 · 받침 있는 단어', stat: 'cmp', target: 5 },
      { label: '3번 · 띄어쓰기', stat: 'sta', target: 5 },
    ], reward: { money: 900, xp: 22, rp: 4 } }),
  E('times', { stage: 1, name: '구구단 스피드 퀴즈', tier: 2, requires: { exam: 'dictation', grade: 'C' },
    desc: '7단부터는 장치도 땀을 흘린다(발열).',
    rounds: [
      { label: '2단 · 워밍업', stat: 'pow', target: 9 },
      { label: '7단 · 고비', stat: 'pow', target: 12 },
      { label: '9단 · 지구력', stat: 'dur', target: 7 },
      { label: '무작위 출제', stat: 'sta', target: 7 },
    ], reward: { money: 1400, xp: 32, rp: 6 } }),
  E('nature', { stage: 1, name: '자연 관찰 일지', tier: 2, requires: { exam: 'dictation', grade: 'C' },
    desc: '강낭콩을 2주간 관찰한다. 장치는 강낭콩을 관찰하는 당신을 관찰한다.',
    rounds: [
      { label: '1일차 · 싹 틔우기', stat: 'cre', target: 8 },
      { label: '7일차 · 꾸준함', stat: 'dur', target: 8 },
      { label: '그림 첨부 형식', stat: 'cmp', target: 7 },
      { label: '14일차 · 결론', stat: 'cre', target: 11 },
    ], reward: { money: 1400, xp: 32, rp: 8 } }),
  E('jumprope', { stage: 1, name: '줄넘기 급수 시험', tier: 3, requires: { exam: 'times', grade: 'C' },
    desc: '이 시험에 장치가 왜 필요한지는 아무도 모른다. 그래서 가져왔다.',
    rounds: [
      { label: '모둠뛰기 50회', stat: 'dur', target: 11 },
      { label: '엇갈려뛰기', stat: 'sta', target: 11 },
      { label: '이단뛰기', stat: 'pow', target: 12 },
      { label: '줄 안 걸리기', stat: 'dur', target: 13 },
    ], reward: { money: 2000, xp: 42, rp: 8 } }),
  E('art', { stage: 1, name: '미술 실기: 나의 꿈', tier: 3, requires: { exam: 'nature', grade: 'C' },
    desc: '꿈을 그리는 시험. 장치의 꿈도 함께 채점된다.',
    rounds: [
      { label: '구도 잡기', stat: 'cmp', target: 10 },
      { label: '채색', stat: 'cre', target: 14 },
      { label: '뭉개지지 않기', stat: 'sta', target: 9 },
      { label: '제목 짓기', stat: 'cre', target: 16 },
    ], reward: { money: 2000, xp: 42, rp: 10 } }),
  E('grad1', { stage: 1, name: '초등 졸업 시험', tier: 4, final: true, hours: 3, requires: { level: 4 },
    desc: 'STAGE 1 최종 시험. 6년의 공학이 이 하루에 달려 있다. 교장 선생님이 직접 감독한다(조는 중).',
    rounds: [
      { label: '국어 · 긴 지문', stat: 'dur', target: 14 },
      { label: '수학 · 분수의 나눗셈', stat: 'pow', target: 16 },
      { label: '사회 · 지도 읽기', stat: 'cmp', target: 13 },
      { label: '과학 · 실험 설계', stat: 'cre', target: 15 },
      { label: '교장 선생님 훈화 버티기', stat: 'sta', target: 14 },
    ], reward: { money: 4000, xp: 80, rp: 20 } }),

  // STAGE 2
  E('mid2', { stage: 2, name: '중1 수학 단원평가', tier: 1,
    desc: '문자와 식. x가 무엇인지 장치가 고민한다.',
    rounds: [
      { label: '일차방정식', stat: 'pow', target: 16 },
      { label: '서술형', stat: 'cmp', target: 12 },
      { label: '검산', stat: 'sta', target: 13 },
    ], reward: { money: 3500, xp: 50, rp: 15 } }),
  E('tech2', { stage: 2, name: '기술가정 목공 실습', tier: 2, requires: { exam: 'mid2', grade: 'C' },
    desc: '나무 의자를 만든다. 장치도 의자를 만든다. 의자가 두 개가 된다.',
    rounds: [
      { label: '설계도', stat: 'cre', target: 16 },
      { label: '톱질', stat: 'pow', target: 17 },
      { label: '조립', stat: 'sta', target: 16 },
      { label: '앉아 보기', stat: 'dur', target: 18 },
    ], reward: { money: 5000, xp: 70, rp: 20 } }),
  E('grad2', { stage: 2, name: '중등 졸업 시험', tier: 3, final: true, hours: 3, requires: { level: 7 },
    desc: 'STAGE 2 최종 시험. 사춘기의 모든 에너지를 장치에 쏟는다.',
    rounds: [
      { label: '국어 · 시 해석', stat: 'cre', target: 20 },
      { label: '수학 · 연립방정식', stat: 'pow', target: 22 },
      { label: '영어 · 듣기평가', stat: 'cmp', target: 18 },
      { label: '과학 · 운동 법칙', stat: 'sta', target: 19 },
      { label: '체육 · 오래달리기', stat: 'dur', target: 20 },
    ], reward: { money: 12000, xp: 150, rp: 40 } }),

  // STAGE 3
  E('mock3', { stage: 3, name: '고2 모의고사 (가상)', tier: 1,
    desc: 'OMR 카드에 장치가 무언가를 칠한다. 대부분 장치 자신의 이름이다.',
    rounds: [
      { label: '언어 영역', stat: 'cmp', target: 26 },
      { label: '수리 영역', stat: 'pow', target: 30 },
      { label: '탐구 영역', stat: 'cre', target: 26 },
      { label: '마킹 시간', stat: 'sta', target: 26 },
    ], reward: { money: 22000, xp: 120, rp: 50 } }),
  E('grad3', { stage: 3, name: '대입 최종 리허설', tier: 2, final: true, hours: 4, requires: { level: 12 },
    desc: 'STAGE 3 최종 시험. 장치도 수험생이다.',
    rounds: [
      { label: '1교시', stat: 'cmp', target: 32 },
      { label: '2교시', stat: 'pow', target: 36 },
      { label: '3교시', stat: 'dur', target: 32 },
      { label: '4교시', stat: 'cre', target: 32 },
      { label: '점심 후 졸음', stat: 'sta', target: 34 },
    ], reward: { money: 45000, xp: 260, rp: 80 } }),

  // STAGE 4
  E('major4', { stage: 4, name: '전공 기말고사', tier: 1,
    desc: 'A4 한 장 오픈북. 장치는 A4를 먹었다.',
    rounds: [
      { label: '이론', stat: 'pow', target: 44 },
      { label: '증명', stat: 'sta', target: 40 },
      { label: '응용', stat: 'cre', target: 42 },
      { label: '밤샘 후유증', stat: 'dur', target: 44 },
    ], reward: { money: 50000, xp: 260, rp: 120 } }),
  E('grad4', { stage: 4, name: '졸업 작품 심사', tier: 2, final: true, hours: 4, requires: { level: 15 },
    desc: 'STAGE 4 최종 시험. 심사위원 셋이 팔짱을 끼고 있다.',
    rounds: [
      { label: '발표', stat: 'cmp', target: 48 },
      { label: '시연', stat: 'pow', target: 52 },
      { label: '질의응답', stat: 'cre', target: 50 },
      { label: '시연 중 오류 없음', stat: 'sta', target: 50 },
      { label: '뒤풀이까지 버티기', stat: 'dur', target: 48 },
    ], reward: { money: 100000, xp: 400, rp: 160 } }),

  // STAGE 5
  E('legend_final', { stage: 5, name: '전설의 최종 시험', tier: 5, final: true, hours: 6, requires: { level: 18 },
    desc: '모든 냥이의 끝. 시험지에는 단 한 문제만 적혀 있다: "당신은 무엇을 만들었는가?"',
    rounds: [
      { label: '제1관문 · 안정', stat: 'sta', target: 62 },
      { label: '제2관문 · 호환', stat: 'cmp', target: 60 },
      { label: '제3관문 · 처리', stat: 'pow', target: 66 },
      { label: '제4관문 · 지속', stat: 'dur', target: 62 },
      { label: '제5관문 · 창의', stat: 'cre', target: 64 },
      { label: '최종관문 · 무표정 유지', stat: 'sta', target: 66 },
    ], reward: { money: 200000, xp: 800, rp: 300 } }),
]

export const EXAM_MAP = Object.fromEntries(EXAMS.map((e) => [e.id, e]))

export const GRADES = ['F', 'C', 'B', 'A', 'S']
export const gradeRank = (g) => (g ? GRADES.indexOf(g) : -1)
export const GRADE_MULT = { S: 1.5, A: 1.2, B: 1.0, C: 0.6, F: 0.2 }
