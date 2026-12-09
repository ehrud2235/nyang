import { useCallback, useEffect, useRef, useState } from 'react'
import Title from './ui/Title.jsx'
import Lobby from './ui/Lobby.jsx'
import GameScreen from './ui/GameScreen.jsx'
import { LocalSession, RemoteSession } from './net/session.js'
import { createClient, hasSavedSession, serverUrl } from './net/client.js'
import { unlockAudio } from './ui/sfx.js'
import Gallery from './scene/Gallery.jsx'

const NAME_KEY = 'turing-exam-name'

// 주소창에 방 코드를 남겨 두면 새로고침·링크 공유 때 같은 방으로 돌아온다
function setRoomParam(code) {
  const q = new URLSearchParams(location.search)
  if (code) q.set('room', code)
  else q.delete('room')
  const qs = q.toString()
  history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash)
}

export default function App() {
  if (new URLSearchParams(location.search).has('gallery')) return <Gallery />
  return <Main />
}

function Main() {
  const [screen, setScreen] = useState(() => (new URLSearchParams(location.search).get('room') || hasSavedSession() ? 'lobby' : 'title'))
  const [settings, setSettings] = useState(() => {
    // 개발용: ?dur=30 처럼 시험 시간을 직접 지정
    const dur = Number(new URLSearchParams(location.search).get('dur'))
    return { difficulty: 'normal', duration: dur > 5 ? dur : 180, bots: 2 }
  })
  const [session, setSession] = useState(null)
  const [online, setOnline] = useState(null)
  const [name, setNameState] = useState(() => {
    try {
      return localStorage.getItem(NAME_KEY) || ''
    } catch {
      return ''
    }
  })
  const screenRef = useRef(screen)
  screenRef.current = screen
  const sessionRef = useRef(null)
  sessionRef.current = session
  const roomRef = useRef(null)
  const nameRef = useRef(name)
  nameRef.current = name

  const setName = (n) => {
    setNameState(n)
    try {
      localStorage.setItem(NAME_KEY, n)
    } catch {
      // 저장소를 못 쓰는 환경이면 이름을 기억하지 않는다
    }
  }

  useEffect(() => {
    const unlock = () => unlockAudio()
    window.addEventListener('pointerdown', unlock, { once: true })
    window.addEventListener('keydown', unlock, { once: true })
  }, [])

  const endSession = useCallback(() => {
    sessionRef.current?.dispose()
    setSession(null)
  }, [])

  const startSolo = (role) => {
    endSession()
    const s = new LocalSession({ role, ...settings })
    s.start()
    setSession(s)
    setScreen('solo')
  }

  // ----- 온라인 -----
  const openOnline = useCallback(() => {
    const url = serverUrl()
    const client = url ? createClient(url, { getName: () => nameRef.current }) : null
    setOnline({ client, status: client ? 'connecting' : 'closed', myId: null, room: null, error: null, latency: null, attempt: 0, lost: false })
    setScreen('lobby')
    if (!client) return
    const toLobby = () => {
      if (screenRef.current === 'online') {
        sessionRef.current?.dispose()
        setSession(null)
        setScreen('lobby')
      }
    }
    client.on((m) => {
      switch (m.type) {
        case '_open':
          setOnline((o) => o && { ...o, status: 'open', attempt: 0 })
          break
        case '_reconnecting':
          // 방과 게임 화면은 그대로 두고 다시 붙기를 기다린다
          setOnline((o) => o && { ...o, status: 'reconnecting', attempt: m.attempt, lost: o.lost || m.everOpen })
          break
        case '_close':
          roomRef.current = null
          setOnline((o) => o && { ...o, status: 'closed', room: null, error: m.reason || null })
          toLobby()
          break
        case '_latency':
          setOnline((o) => o && { ...o, latency: m.ms })
          break
        case 'welcome': {
          const hadRoom = !!roomRef.current
          setOnline((o) => o && { ...o, myId: m.id, ...(hadRoom && !m.resumed ? { room: null, error: '연결이 끊긴 사이 방이 사라졌어요. 다시 만들거나 참가하세요.' } : {}) })
          if (hadRoom && !m.resumed) {
            setRoomParam(null)
            roomRef.current = null
            toLobby()
          }
          break
        }
        case 'room':
          if (roomRef.current?.code !== m.room.code) setRoomParam(m.room.code)
          roomRef.current = m.room
          setOnline((o) => o && { ...o, room: m.room, error: null })
          if (m.room.state === 'lobby') toLobby()
          break
        case 'left':
          setRoomParam(null)
          roomRef.current = null
          setOnline((o) => o && { ...o, room: null })
          break
        case 'error':
          setOnline((o) => o && { ...o, error: m.message })
          break
        case 'start': {
          sessionRef.current?.dispose()
          const s = new RemoteSession(client, m)
          s.start()
          setSession(s)
          setScreen('online')
          break
        }
      }
    })
  }, [])

  useEffect(() => {
    if (screen === 'lobby' && !online) openOnline()
  }, [screen, online, openOnline])

  const leaveOnline = () => {
    endSession()
    setRoomParam(null)
    roomRef.current = null
    if (online?.client) {
      online.client.send({ type: 'leave' })
      online.client.close()
    }
    setOnline(null)
    setScreen('title')
  }

  if (screen === 'solo' && session) {
    return (
      <GameScreen
        session={session}
        onExit={() => {
          endSession()
          setScreen('title')
        }}
        onAgain={() => startSolo(session.role)}
      />
    )
  }

  if (screen === 'online' && session && online) {
    const isHost = online.room?.hostId === online.myId
    return (
      <GameScreen
        session={session}
        myId={online.myId}
        onExit={leaveOnline}
        menuLabel="방 나가기"
        onAgain={isHost ? () => online.client.send({ type: 'lobby' }) : null}
        againLabel="로비로"
        latency={online.latency}
        banner={<ConnBanner online={online} />}
      />
    )
  }

  if (screen === 'lobby' && online) {
    return (
      <>
        <Lobby online={online} onBack={leaveOnline} name={name} setName={setName} />
        <ConnBanner online={online} />
      </>
    )
  }

  return <Title settings={settings} setSettings={setSettings} onSolo={startSolo} onOnline={openOnline} />
}

function ConnBanner({ online }) {
  if (online.status !== 'reconnecting' || !online.lost) return null
  return (
    <div className="conn-banner">
      <span className="spinner" /> 연결이 끊겼어요 — 다시 연결하는 중… ({online.attempt})
    </div>
  )
}
