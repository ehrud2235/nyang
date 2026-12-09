// 게임 전역 상수. 서버와 브라우저가 같이 쓴다.

export const COLS = 5
export const ROWS = 4
export const SEATS = COLS * ROWS
export const SEAT_DX = 2.4
export const SEAT_DZ = 2.5
export const ROW_Z0 = -2.4

// 좌표계: x+ 가 화면 왼쪽, z+ 가 교실 뒤쪽(카메라에서 멀어지는 쪽).
// 학생은 -z(칠판/카메라 쪽)를 바라본다. col 0 이 화면 왼쪽.
export function seatPos(i) {
  const col = i % COLS
  const row = Math.floor(i / COLS)
  return { col, row, x: ((COLS - 1) / 2 - col) * SEAT_DX, z: ROW_Z0 + row * SEAT_DZ }
}

export const HALL = { minX: -7.4, maxX: 7.4, minZ: -6.2, maxZ: 7.2 }
export const DESK = { w: 1.25, d: 0.72, h: 0.74, offZ: -0.6 }
// 학생+책상+의자를 막는 충돌 상자 (좌석 기준)
export const SEAT_BOX = { hx: 0.66, z0: -0.98, z1: 0.52 }
export const PODIUM = { x: 5.6, z: -5.5, hx: 0.6, hz: 0.32 }

export const TEACHER = {
  radius: 0.3,
  speed: 3.1,
  turnRate: 6.5, // rad/s — 시선은 순간이동하지 않는다
  coneHalf: 0.62, // 약 35도
  coneRange: 8.2,
  catchRange: 3.3,
  accuseHold: 0.8,
  paperRange: 3.2,
  spawn: { x: 1.2, z: -4.4, angle: 0 },
}

export const EXAM = {
  questions: 20,
  passScore: 12,
  duration: 180,
  countdown: 3.5,
  memory: 2, // 한 번에 기억할 수 있는 답 수
  writeTime: 1.0, // 기억한 답 1개를 옮겨 적는 시간
}

export const CHEAT = {
  peekTime: 1.35, // 옆자리 1문항 베끼는 시간
  sheetTime: 0.85,
  sheetAnswers: 8,
  palmTime: 1.5,
  palmAnswers: 4,
  phoneTime: 1.1, // 숨겨 온 폰으로 검색 (개수 제한 없음)
}

// 인간 학생은 전부 치팅용 폰을 몰래 갖고 있다 (AI는 폰이 없다)
export const PHONE = {
  toggleTime: 1.5, // 소리 ↔ 진동 전환: 그동안 폰을 꺼내 보는 자세가 된다
}

// 감독관 스킬: 기습 재난 문자 → 숨겨 둔 폰이 울린다. 위치는 안 보이고, 가까이 갈수록 소리가 커진다.
export const ALERT = {
  uses: 2, // 시험당 사용 횟수
  cooldown: 30, // 문자가 끝난 뒤 다음 사용까지
  firstAt: 10, // 시험 시작 후 이 시간이 지나야 사용 가능
  dur: 6, // 울리는 시간 (그동안 소리를 따라 걸어가야 한다)
  ringRange: 10, // 소리 모드: 이 거리 안에서 가까울수록 커진다 (멀어도 아주 작게는 들림)
  vibeRange: 4.5, // 진동 모드: 이만큼 가까이 와야 들린다
  silenceTime: 1.2, // 울리는 폰 끄기: 그동안 폰을 꺼내 보는 자세가 된다
  startle: 2.6, // 울리는 폰 바로 옆 AI는 놀라서 고개를 들기도 한다
}

export const ALERT_MSGS = [
  '[튜링시청] 오늘 15시 호우경보 발령. 하천변·지하차도 이용을 자제하시기 바랍니다.',
  '[튜링기상대] 튜링시 북서쪽 12km 지역 규모 3.1 지진 발생. 여진에 유의하시기 바랍니다.',
  '[튜링시청] 폭염경보 발령. 야외활동을 자제하고 물을 자주 드시기 바랍니다.',
  '[튜링시청] 강풍경보 발령. 간판·공사장 낙하물에 주의하시기 바랍니다.',
  '[튜링시청] 미세먼지 경보 발령. 외출 시 마스크를 꼭 착용하시기 바랍니다.',
]

// 학생 동작. 치팅 동작(HOLD_POSES)은 인간만 한다 — AI는 절대 치팅하지 않는다.
// 딴짓(EMOTES)은 AI와 인간이 똑같이 한다.
export const HOLD_POSES = ['lookL', 'lookR', 'lap', 'palm', 'phone']
export const EMOTES = ['stretch', 'scratch', 'yawn', 'chin', 'lookUp']
export const SUS_POSES = new Set(HOLD_POSES)

export const POSE_LABEL = {
  write: '필기',
  lookL: '옆 보기',
  lookR: '옆 보기',
  lap: '무릎 보기',
  palm: '손 보기',
  phone: '폰 보기',
  stretch: '기지개',
  scratch: '머리 긁기',
  yawn: '하품',
  chin: '턱 괴기',
  lookUp: '시계 보기',
}

export function seatLabel(i) {
  return `${i + 1}번`
}
