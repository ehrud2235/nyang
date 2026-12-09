import { useCallback, useEffect, useRef, useState } from 'react'
import Title from './ui/Title.jsx'
import Lobby from './ui/Lobby.jsx'
import GameScreen from './ui/GameScreen.jsx'
import { LocalSession, RemoteSession } from './net/session.js'
import { createClient, serverUrl } from './net/client.js'
import { unlockAudio } from './ui/sfx.js'
import Gallery from './scene/Gallery.jsx'

const NAME_KEY = 'turing-exam-name'

export default function App() {
  if (new URLSearchParams(location.search).has('gallery')) return <Gallery />
  return <Main />
}

function Main() {
  const [screen, setScreen] = useState(() => (new URLSearchParams(location.search).get('room') ? 'lobby' : 'title'))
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
    const client = url ? createClient(url) : null
    const base = { client, status: client ? 'connecting' : 'closed', myId: null, room: null, error: null }
    setOnline(base)
    setScreen('lobby')
    if (!client) return
    client.on((m) => {
      switch (m.type) {
        case '_open':
          setOnline((o) => o && { ...o, status: 'open' })
          break
        case '_close':
          setOnline((o) => o && { ...o, status: 'closed', room: null, error: '서버와 연결이 끊겼습니다.' })
          if (screenRef.current === 'online') {
            sessionRef.current?.dispose()
            setSession(null)
            setScreen('lobby')
          }
          break
        case 'welcome':
          setOnline((o) => o && { ...o, myId: m.id })
          break
        case 'room':
          setOnline((o) => o && { ...o, room: m.room, error: null })
          if (screenRef.current === 'online' && m.room.state === 'lobby') {
            sessionRef.current?.dispose()
            setSession(null)
            setScreen('lobby')
          }
          break
        case 'left':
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
    if (online?.client) {
      online.client.send({ type: 'leave' })
      online.client.close()
    }
    setOnline(null)
    setScreen('title')
    if (location.search) history.replaceState(null, '', location.pathname)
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
      />
    )
  }

  if (screen === 'lobby' && online) {
    return <Lobby online={online} onBack={leaveOnline} name={name} setName={setName} />
  }

  return <Title settings={settings} setSettings={setSettings} onSolo={startSolo} onOnline={openOnline} />
}
