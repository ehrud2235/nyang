import { useEffect, useRef, useState } from 'react'

// 3D는 매 프레임 세션을 직접 읽고, React UI는 초당 몇 번만 다시 그린다
export function useSlowView(session, hz = 8) {
  const [view, setView] = useState(() => session?.getView() || null)
  useEffect(() => {
    if (!session) return
    const id = setInterval(() => setView(session.getView()), 1000 / hz)
    return () => clearInterval(id)
  }, [session, hz])
  return view
}

const HOLD_KEYS = {
  KeyA: 'lookL',
  ArrowLeft: 'lookL',
  KeyD: 'lookR',
  ArrowRight: 'lookR',
  KeyS: 'lap',
  ArrowDown: 'lap',
  KeyW: 'palm',
  ArrowUp: 'palm',
  KeyE: 'phone',
}
const EMOTE_KEYS = { Digit1: 'stretch', Digit2: 'scratch', Digit3: 'yawn', Digit4: 'chin', Digit5: 'lookUp', Numpad1: 'stretch', Numpad2: 'scratch', Numpad3: 'yawn', Numpad4: 'chin', Numpad5: 'lookUp' }

// 학생 조작: 누르고 있는 동안 치팅, 숫자키는 딴짓(위장), Q는 폰 소리/진동 전환
export function useStudentControls(session, enabled) {
  const stack = useRef([])
  const api = useRef(null)
  useEffect(() => {
    if (!session || !enabled) return
    const send = () => session.student({ hold: stack.current[stack.current.length - 1] || null })
    const press = (h) => {
      stack.current = stack.current.filter((x) => x !== h)
      stack.current.push(h)
      send()
    }
    const release = (h) => {
      stack.current = stack.current.filter((x) => x !== h)
      send()
    }
    const emote = (e) => session.student({ emote: e })
    const toggle = () => session.student({ toggle: true })
    api.current = { press, release, emote, toggle }
    const down = (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return
      const h = HOLD_KEYS[e.code]
      if (h) {
        e.preventDefault()
        if (!e.repeat) press(h)
        return
      }
      const em = EMOTE_KEYS[e.code]
      if (em && !e.repeat) emote(em)
      if (e.code === 'KeyQ' && !e.repeat) toggle()
    }
    const up = (e) => {
      const h = HOLD_KEYS[e.code]
      if (h) release(h)
    }
    const blur = () => {
      stack.current = []
      send()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
      api.current = null
    }
  }, [session, enabled])
  return api
}
