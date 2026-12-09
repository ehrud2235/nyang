// 효과음 (WebAudio로 즉석 합성, 파일 없음)
let ctx = null
let master = null
let muted = false

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return null
    ctx = new AC()
    master = ctx.createGain()
    master.gain.value = 0.5
    master.connect(ctx.destination)
  }
  if (ctx.state === 'suspended') ctx.resume()
  return ctx
}

export function unlockAudio() {
  ac()
}

export function setMuted(m) {
  muted = m
  if (master) master.gain.value = m ? 0 : 0.5
}
export const isMuted = () => muted

// 좌우 위치가 있는 소리용 출력 (pan: -1 왼쪽 ~ 1 오른쪽)
function bus(pan = 0) {
  const c = ac()
  if (!c || muted) return null
  if (!c.createStereoPanner) return master
  const p = c.createStereoPanner()
  p.pan.value = Math.max(-1, Math.min(1, pan))
  p.connect(master)
  return p
}

function tone(freq, dur, { type = 'sine', vol = 0.3, at = 0, slide = null, out = null } = {}) {
  const c = ac()
  if (!c || muted) return
  const t0 = c.currentTime + at
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, t0)
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + dur)
  g.gain.setValueAtTime(0, t0)
  g.gain.linearRampToValueAtTime(vol, t0 + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  o.connect(g)
  g.connect(out || master)
  o.start(t0)
  o.stop(t0 + dur + 0.05)
}

// 진동: 낮은 웅웅거림을 끊어서
function buzz(dur, { vol = 0.3, at = 0, out = null } = {}) {
  const c = ac()
  if (!c || muted) return
  const t0 = c.currentTime + at
  const o = c.createOscillator()
  o.type = 'sawtooth'
  o.frequency.value = 160
  const f = c.createBiquadFilter()
  f.type = 'lowpass'
  f.frequency.value = 420
  const g = c.createGain()
  g.gain.setValueAtTime(0, t0)
  g.gain.linearRampToValueAtTime(vol, t0 + 0.03)
  g.gain.setValueAtTime(vol, t0 + dur - 0.04)
  g.gain.linearRampToValueAtTime(0, t0 + dur)
  o.connect(f)
  f.connect(g)
  g.connect(out || master)
  o.start(t0)
  o.stop(t0 + dur + 0.05)
}

function noise(dur, { vol = 0.3, at = 0, freq = 1200, q = 0.8 } = {}) {
  const c = ac()
  if (!c || muted) return
  const t0 = c.currentTime + at
  const len = Math.floor(c.sampleRate * dur)
  const buf = c.createBuffer(1, len, c.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len)
  const src = c.createBufferSource()
  src.buffer = buf
  const f = c.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.value = freq
  f.Q.value = q
  const g = c.createGain()
  g.gain.value = vol
  src.connect(f)
  f.connect(g)
  g.connect(master)
  src.start(t0)
}

export const sfx = {
  bell() {
    tone(988, 0.9, { vol: 0.25 })
    tone(784, 1.2, { vol: 0.25, at: 0.35 })
  },
  stamp() {
    tone(90, 0.35, { type: 'triangle', vol: 0.6, slide: 40 })
    noise(0.18, { vol: 0.5, freq: 600 })
  },
  wrong() {
    tone(140, 0.7, { type: 'square', vol: 0.18 })
    tone(104, 0.9, { type: 'square', vol: 0.18, at: 0.25 })
  },
  win() {
    ;[523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, { type: 'triangle', vol: 0.2, at: i * 0.12 }))
  },
  lose() {
    ;[392, 330, 262].forEach((f, i) => tone(f, 0.5, { type: 'triangle', vol: 0.2, at: i * 0.2 }))
  },
  tick() {
    noise(0.03, { vol: 0.25, freq: 3500, q: 4 })
  },
  copy() {
    tone(1320, 0.08, { vol: 0.08 })
  },
  wrote() {
    noise(0.12, { vol: 0.12, freq: 5000, q: 1.5 })
  },
  beat() {
    tone(60, 0.18, { type: 'sine', vol: 0.45 })
    tone(55, 0.18, { type: 'sine', vol: 0.3, at: 0.16 })
  },
  click() {
    tone(660, 0.05, { vol: 0.08 })
  },
  // 재난 문자 카드가 뜰 때 (화면 알림)
  alertCard() {
    tone(1568, 0.12, { vol: 0.06 })
    tone(2093, 0.18, { vol: 0.06, at: 0.1 })
  },
  // 숨겨 둔 폰의 재난 문자 경보음 (소리 모드)
  ring({ pan = 0, vol = 0.2, dur = 3.4 } = {}) {
    const out = bus(pan)
    if (!out) return
    for (let t = 0, i = 0; t < dur; t += 0.22, i++) tone(i % 2 ? 1180 : 1560, 0.2, { type: 'square', vol: vol * 0.5, at: t, out })
  },
  // 진동 모드
  vibe({ pan = 0, vol = 0.4, dur = 3.4 } = {}) {
    const out = bus(pan)
    if (!out) return
    for (let t = 0; t < dur; t += 0.75) buzz(0.45, { vol, at: t, out })
  },
}
