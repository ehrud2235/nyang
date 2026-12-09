// 게임 세션: 화면은 세션만 본다. 혼자 하기(LocalSession)와 온라인(RemoteSession)이 같은 모양.
import { createGame, stepGame, viewFor, publicEvents, applyStudentInput, applyTeacherInput, findSeatByOwner } from '../sim/game.js'

class Emitter {
  constructor() {
    this.listeners = new Set()
  }
  on(cb) {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }
  emit(e) {
    for (const cb of this.listeners) cb(e)
  }
}

export class LocalSession extends Emitter {
  /**
   * role: 'student' — 나는 AI인 척하는 학생, 선생님은 봇
   * role: 'teacher' — 나는 선생님, 봇 치터 N명이 숨어 있다
   */
  constructor({ role, difficulty = 'normal', duration = 180, bots = 2 }) {
    super()
    this.kind = 'local'
    this.role = role
    this.opts = { difficulty, duration, bots }
    this.reset()
  }

  reset() {
    const { difficulty, duration, bots } = this.opts
    const humans =
      this.role === 'student'
        ? [{ id: 'me', name: '나', kind: 'player' }]
        : Array.from({ length: bots }, (_, i) => ({ id: 'bot' + i, name: `치터 ${i + 1}`, kind: 'bot', difficulty }))
    const teacher = this.role === 'teacher' ? { id: 'me', name: '나', kind: 'player' } : { kind: 'bot', name: '봇 감독관' }
    this.g = createGame({ humans, teacher, difficulty, duration })
    this.seat = this.role === 'student' ? findSeatByOwner(this.g, 'me').seat : null
    this.lastEv = 0
    this.lastTI = performance.now()
    this._view = null
    this._viewT = -1
  }

  get viewer() {
    return this.role === 'student' ? { role: 'student', seat: this.seat } : { role: 'teacher' }
  }

  start() {
    let last = performance.now()
    const loop = (now) => {
      // 렌더링이 느려도 시험 시간은 실제 시간대로 흐르도록 잘게 나눠 진행
      let dt = Math.min(0.5, (now - last) / 1000)
      last = now
      while (dt > 0) {
        const step = Math.min(dt, 1 / 30)
        stepGame(this.g, step)
        dt -= step
      }
      const evs = publicEvents(this.g, this.lastEv, this.viewer)
      if (evs.length) {
        this.lastEv = evs[evs.length - 1].id
        for (const e of evs) this.emit(e)
      }
      this.raf = requestAnimationFrame(loop)
    }
    this.raf = requestAnimationFrame(loop)
  }

  getView() {
    if (this._viewT !== this.g.t) {
      this._view = viewFor(this.g, this.viewer)
      this._viewT = this.g.t
    }
    return this._view
  }

  student(input) {
    if (this.seat != null) applyStudentInput(this.g, this.seat, input)
  }

  teacher(input) {
    const now = performance.now()
    applyTeacherInput(this.g, input, (now - this.lastTI) / 1000)
    this.lastTI = now
  }

  restart() {
    cancelAnimationFrame(this.raf)
    this.reset()
    this.start()
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.listeners.clear()
  }
}

// 온라인: 서버가 시뮬레이션을 돌리고, 나에게 보이는 정보만 보내준다
export class RemoteSession extends Emitter {
  constructor(client, start) {
    super()
    this.kind = 'remote'
    this.client = client
    this.role = start.role
    this.seat = start.seat
    this._view = start.view || null
    this.lastSend = 0
    this.pendingTeacher = null
    this.off = client.on((msg) => {
      if (msg.type === 'snap') {
        this._view = msg.view
        if (msg.view.role) this.role = msg.view.role
        for (const e of msg.events || []) this.emit(e)
      }
    })
  }
  start() {
    // 선생님 입력은 20Hz로 묶어서 보낸다
    this.timer = setInterval(() => {
      if (this.pendingTeacher) {
        this.client.send({ type: 'input', teacher: this.pendingTeacher })
        this.pendingTeacher = null
      }
    }, 50)
  }
  getView() {
    return this._view
  }
  student(input) {
    this.client.send({ type: 'input', student: input })
  }
  teacher(input) {
    this.pendingTeacher = { ...(this.pendingTeacher || {}), ...input }
  }
  dispose() {
    clearInterval(this.timer)
    this.off()
    this.listeners.clear()
  }
}
