// 아르바이트. place 는 3D 배경(store/cafe/logistics/odd)을 결정한다.
const J = (id, o) => ({ minLevel: 1, ...o, id })

export const JOBS = [
  // STAGE 1
  J('flyer', { stage: 1, place: 'store', placeName: '편의점', name: '편의점 앞 전단지 돌리기', hours: 2, pay: [1200, 1600], xp: 8,
    desc: '"1+1 행사 중입니다." 무표정으로 말하는 것이 오히려 효과적이라는 평가.',
    lines: ['전단지 41장을 나눠 주었다. 39장은 바닥에 떨어졌다.', '한 할아버지가 전단지를 받고 고맙다며 사탕을 주었다.', '전단지를 받은 사람이 다시 전단지를 돌려주었다.'] }),
  J('recycle', { stage: 1, place: 'odd', placeName: '단기 작업', name: '아파트 분리수거 도우미', hours: 3, pay: [2000, 2600], xp: 12,
    desc: '플라스틱과 비닐의 경계에서 철학적 고민을 하게 된다.',
    lines: ['페트병 라벨을 312개 떼었다. 손끝이 단단해졌다.', '경비 아저씨가 "공학도의 눈빛"이라며 칭찬했다.', '스티로폼이 바람에 날아가 15분간 쫓아갔다.'] }),
  J('cafe_cups', { stage: 1, place: 'cafe', placeName: '카페', name: '동네 카페 컵 쌓기 보조', hours: 2, pay: [1500, 2100], xp: 10, minLevel: 2,
    desc: '종이컵을 아름답게 쌓는다. 카페 사장님은 그것을 "인테리어"라 부른다.',
    lines: ['종이컵 탑을 11층까지 쌓았다. 사장님이 사진을 찍었다.', '단골손님이 컵 쌓는 자세가 좋다고 했다.', '컵 탑이 무너졌다. 표정은 무너지지 않았다.'] }),
  J('toy_logistics', { stage: 1, place: 'logistics', placeName: '물류센터', name: '장난감 물류센터 상자 접기', hours: 4, pay: [3200, 4000], xp: 18, minLevel: 3,
    desc: '상자를 접는다. 상자를 접는다. 상자가 나를 접는 것 같은 기분이 든다.',
    lines: ['상자 200개를 접었다. 꿈에서도 접을 예정이다.', '라인 반장이 "자네 손이 공학적이야"라고 했다.', '테이프 커터에 리듬을 맞추자 작업 속도가 올랐다.'] }),

  // STAGE 2
  J('conv_stock', { stage: 2, place: 'store', placeName: '편의점', name: '편의점 재고 정리', hours: 3, pay: [3800, 4800], xp: 16,
    desc: '라면을 유통기한 순서로 줄 세운다. 라면들도 규칙을 좋아하는 것 같다.',
    lines: ['컵라면 탑의 수평을 0.5도 맞췄다.', '삼각김밥의 방향을 모두 통일했다. 아무도 몰랐다.'] }),
  J('parcel', { stage: 2, place: 'logistics', placeName: '물류센터', name: '택배 분류 보조', hours: 4, pay: [5200, 6400], xp: 22,
    desc: '지역번호를 외우다 보면 기억 모듈이 필요 없어진다(고 믿는다).',
    lines: ['택배 380개를 분류했다. 지구의 지도가 머릿속에 생겼다.', '"취급주의" 상자를 아기처럼 다뤘다.'] }),
  // STAGE 3
  J('barista', { stage: 3, place: 'cafe', placeName: '카페', name: '카페 바리스타 보조', hours: 4, pay: [8000, 10000], xp: 30,
    desc: '라떼 아트로 회로도를 그린다. 손님들은 하트라고 생각한다.',
    lines: ['라떼 위에 저항기 기호를 그렸다. 손님이 하트냐고 물었다. 그렇다고 했다.'] }),
  // STAGE 4
  J('lab_assist', { stage: 4, place: 'odd', placeName: '단기 작업', name: '연구실 조교 (단기)', hours: 4, pay: [13000, 16000], xp: 40,
    desc: '교수님의 프린터를 고친다. 대부분 용지 걸림이다.',
    lines: ['프린터를 고쳤다. 교수님이 당신을 "천재"라 불렀다. 용지 걸림이었다.'] }),
  // STAGE 5
  J('consult', { stage: 5, place: 'cafe', placeName: '카페', name: '전설의 기술 자문', hours: 3, pay: [26000, 32000], xp: 60,
    desc: '카페에서 진지한 얼굴로 "그건 시너지 문제죠"라고 말한다.',
    lines: ['"그건 시너지 문제죠." 상대방이 감탄했다.'] }),
]

export const JOB_MAP = Object.fromEntries(JOBS.map((j) => [j.id, j]))
