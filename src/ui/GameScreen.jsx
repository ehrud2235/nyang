import { useCallback, useEffect, useRef, useState } from 'react'
import GameView from '../scene/GameView.jsx'
import { TopBar, StudentHud, TeacherHud, SpectatorHud, Countdown, Feed, BigStamp, AlertCard } from './Hud.jsx'
import Result from './Result.jsx'
import { useSlowView, useStudentControls } from './hooks.js'
import { sfx, setMuted, isMuted } from './sfx.js'
import { seatLabel } from '../sim/constants.js'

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
        case 'alert':
          sfx.alertCard()
          push('warn', role === 'teacher' ? '📢 재난 문자 발송 — 소리가 커지는 쪽으로 가 봐라' : '📢 감독관이 재난 문자를 보냈다')
          break
        case 'phoneOff':
          push('info', '🔕 폰을 껐다')
          break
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
  }, [session, role])

  // 숨긴 폰 소리: 서버가 알려주는 '내 위치에서 들리는 크기'대로 계속 바뀐다 (위치는 모름)
  useEffect(() => {
    let cur = null // { id, phones: [handle] }
    const stop = () => {
      cur?.phones.forEach((h) => h.stop())
      cur = null
    }
    const id = setInterval(() => {
      const a = session.getView()?.alert
      if (!a) return stop()
      if (!cur || cur.id !== a.id) {
        stop()
        const left = Math.max(0.2, a.dur - a.t)
        cur = { id: a.id, phones: a.phones.map((p) => sfx.phone(p.mode, left)) }
      }
      a.phones.forEach((p, i) => cur.phones[i]?.set(p.vol))
    }, 50)
    return () => {
      clearInterval(id)
      stop()
    }
  }, [session])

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
