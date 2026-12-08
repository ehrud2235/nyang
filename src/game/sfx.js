// 아주 작은 효과음(WebAudio 합성). 외부 파일 없음.
let ctx = null
let muted = false
try {
  muted = localStorage.getItem('cheatcat-muted') === '1'
} catch {
  /* noop */
}

export const isMuted = () => muted
export const setMuted = (m) => {
  muted = m
  try {
    localStorage.setItem('cheatcat-muted', m ? '1' : '0')
  } catch {
    /* noop */
  }
}

function tone(freq, dur = 0.08, type = 'square', vol = 0.05, slide = 0) {
  if (muted) return
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)()
    if (ctx.state === 'suspended') ctx.resume().catch(() => {}) // 클릭 시점에 소리 잠금 해제
    const t = ctx.currentTime
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = type
    o.frequency.setValueAtTime(freq, t)
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur)
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(ctx.destination)
    o.start(t)
    o.stop(t + dur + 0.02)
  } catch {
    /* noop */
  }
}

export const sfx = {
  pick: () => tone(520, 0.05, 'triangle', 0.05),
  place: () => tone(180, 0.09, 'square', 0.05, -60),
  remove: () => tone(300, 0.06, 'triangle', 0.04, -120),
  click: () => tone(700, 0.03, 'square', 0.025),
  coin: () => {
    tone(880, 0.06, 'square', 0.035)
    setTimeout(() => tone(1320, 0.08, 'square', 0.035), 60)
  },
  success: () => {
    tone(440, 0.08, 'triangle', 0.05)
    setTimeout(() => tone(660, 0.1, 'triangle', 0.05), 90)
    setTimeout(() => tone(880, 0.14, 'triangle', 0.05), 190)
  },
  fail: () => {
    tone(220, 0.18, 'sawtooth', 0.04, -140)
  },
  stamp: () => tone(90, 0.12, 'square', 0.07, -40),
  tick: () => tone(1000, 0.02, 'square', 0.02),
}
