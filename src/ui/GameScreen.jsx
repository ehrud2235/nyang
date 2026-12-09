import { useCallback, useEffect, useRef, useState } from 'react'
import GameView from '../scene/GameView.jsx'
import { TopBar, StudentHud, TeacherHud, SpectatorHud, Countdown, Feed, BigStamp, AlertCard } from './Hud.jsx'
import Result from './Result.jsx'
import { useSlowView, useStudentControls } from './hooks.js'
import { sfx, setMuted, isMuted } from './sfx.js'
import { seatLabel, seatPos } from '../sim/constants.js'

export default function GameScreen({ session, onExit, onAgain, againLabel, menuLabel, myId, latency, banner }) {
  const view = useSlowView(session, 10)
  const role = session.role
  const [notes, setNotes] = useState({})
  const [feed, setFeed] = useState([])
  const [stamp, setStamp] = useState(null)
  const [muted, setMutedState] = useState(isMuted())
  const teacherLocal = useRef({ ready: false, x: 0, z: 0, angle: 0, walking: 0, hover: null, canAccuse: false })
  const controls = useStudentControls(session, role === 'student')

  useEffect(() => {
    setNotes({})
    setFeed([])
    setStamp(null)
    teacherLocal.current = { ready: false, x: 0, z: 0, angle: 0, walking: 0, hover: null, canAccuse: false }
  }, [session])

  const onNote = useCallback((seat) => {
    setNotes((n) => {
      const cur = n[seat]
      const next = cur === undefined ? '?' : cur === '?' ? '!' : undefined
      const out = { ...n }
      if (next) out[seat] = next
      else delete out[seat]
      return out
    })
  }, [])

  // 소리를 듣는 위치: 감독관은 자기 위치, 학생은 자기 자리
  const listenerPos = useCallback(() => {
    if (role === 'teacher') {
      const L = teacherLocal.current
      if (L.ready) return L
      const v = session.getView()
      return v ? v.teacher : { x: 0, z: 0 }
    }
    if (role === 'student' && session.seat != null) return seatPos(session.seat)
    return { x: 0, z: -2 }
  }, [role, session])

  // 이벤트 → 알림/효과음
  useEffect(() => {
    let sid = 0
    const push = (kind, text) => setFeed((f) => [{ id: Math.random(), kind, text }, ...f].slice(0, 6))
    const big = (kind, main, sub) => {
      const id = ++sid
      setStamp({ id: Math.random(), kind, main, sub })
      setTimeout(() => setStamp((s) => (sid === id ? null : s)), 2200)
    }
    return session.on((e) => {
      switch (e.type) {
        case 'start':
          sfx.bell()
          big('info', '시험 시작', role === 'teacher' ? 'AI인 척하는 인간을 찾아라' : role === 'student' ? '들키지 말고 베껴라' : '')
          push('info', '시험이 시작되었습니다')
          break
        case 'caught':
          sfx.stamp()
          big('caught', '적발!', `${seatLabel(e.seat)}은(는) 인간이었다 — ${e.name}`)
          push('bad', `${seatLabel(e.seat)} ${e.name} 적발 → 탈락 (남은 인간 ${e.left})`)
          break
        case 'wrong':
          sfx.wrong()
          big('wrong', '오판!', `${seatLabel(e.seat)}은(는) 진짜 AI였다 — 감독관 사망`)
          push('bad', `감독관이 무고한 AI(${seatLabel(e.seat)})를 잡았다`)
          break
        case 'failed':
          push('bad', `${seatLabel(e.seat)} ${e.name} 불합격 → 탈락`)
          break
        case 'end':
          sfx.bell()
          setTimeout(() => {
            const v = session.getView()
            const r = v?.result
            if (!r) return
            let good = r.winner === (role === 'teacher' ? 'teacher' : 'students')
            if (role === 'student' && v.me) good = v.me.outcome === 'passed' || v.me.outcome === 'survived'
            good ? sfx.win() : sfx.lose()
          }, 700)
          break
        case 'alert': {
          sfx.alertCard()
          // 숨겨 둔 폰들이 울린다: 내 위치 기준으로 좌우·거리감
          const L = listenerPos()
          for (const p of e.pings || []) {
            const d = Math.hypot(p.x - L.x, p.z - L.z)
            const pan = Math.max(-1, Math.min(1, -(p.x - L.x) / 7))
            if (p.mode === 'ring') sfx.ring({ pan, vol: 0.22 * Math.max(0.4, Math.min(1, 1 - d / 20)) })
            else if (d < 7) sfx.vibe({ pan, vol: 0.45 * (1 - d / 7) })
          }
          const rings = (e.pings || []).filter((p) => p.mode === 'ring').length
          const vibes = (e.pings || []).length - rings
          push('warn', `📢 감독관이 재난 문자를 보냈다 — 따르릉 ${rings} · 드르륵 ${vibes}`)
          break
        }
        case 'phoneMode':
          sfx.click()
          push('info', e.mode === 'vibe' ? '📳 폰을 진동으로 바꿨다' : '🔔 폰을 소리로 바꿨다')
          break
        case 'copied':
          sfx.copy()
          break
        case 'wrote':
          sfx.wrote()
          break
      }
    })
  }, [session, role, listenerPos])

  // 마지막 10초 째깍
  const lastTick = useRef(null)
  useEffect(() => {
    if (!view || view.phase !== 'exam') return
    const s = Math.ceil(view.timeLeft)
    if (s <= 10 && s !== lastTick.current) {
      lastTick.current = s
      sfx.tick()
    }
  }, [view])

  // 학생: 선생님이 가까이서 보고 있으면 심장 소리
  useEffect(() => {
    if (role !== 'student') return
    const id = setInterval(() => {
      const v = session.getView()
      if (v?.phase === 'exam' && v.me?.alive && v.me.near && v.me.seen) sfx.beat()
    }, 900)
    return () => clearInterval(id)
  }, [session, role])

  const ended = view?.phase === 'ended'
  // 마지막 장면(적발 도장, 쓰러지는 선생님)을 잠깐 보여준 뒤 결과창
  const [showResult, setShowResult] = useState(false)
  useEffect(() => {
    if (!ended) {
      setShowResult(false)
      return
    }
    const id = setTimeout(() => setShowResult(true), 2300)
    return () => clearTimeout(id)
  }, [ended])
  return (
    <div className={`game role-${role}`}>
      <GameView session={session} slow={view} notes={role === 'teacher' ? notes : null} onNote={onNote} teacherLocal={teacherLocal} />
      <TopBar
        view={view}
        role={role}
        onExit={onExit}
        latency={session.kind === 'remote' ? latency : undefined}
        muted={muted}
        onMute={() => {
          setMuted(!muted)
          setMutedState(!muted)
        }}
      />
      {!ended && role === 'student' && <StudentHud view={view} controls={controls} />}
      {!ended && role === 'teacher' && <TeacherHud view={view} local={teacherLocal} onAlert={() => session.teacher({ alert: true })} />}
      {!ended && role === 'spectator' && <SpectatorHud />}
      {!ended && view?.alert && <div className="alert-flash" key={view.alert.id} />}
      {!ended && <AlertCard view={view} role={role} />}
      <Feed items={feed} />
      <BigStamp stamp={stamp} />
      <Countdown view={view} />
      {banner}
      {ended && showResult && (
        <Result
          view={view}
          role={role}
          mySeat={session.seat}
          myId={myId}
          onAgain={onAgain}
          againLabel={againLabel}
          onMenu={onExit}
          menuLabel={menuLabel}
          note={session.kind === 'remote' && !onAgain ? '방장이 로비로 돌아가면 자동으로 이동합니다' : null}
        />
      )}
    </div>
  )
}
