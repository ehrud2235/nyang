// 온라인 서버와의 WebSocket 연결.
// 끊기면 자동으로 다시 붙고, 토큰으로 원래 방·자리로 돌아간다 (새로고침해도 이 탭에서는 유지).
const TOKEN_KEY = 'turing-exam-token'

function loadToken() {
  try {
    return sessionStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}
function saveToken(t) {
  try {
    if (t) sessionStorage.setItem(TOKEN_KEY, t)
    else sessionStorage.removeItem(TOKEN_KEY)
  } catch {
    // 저장소를 못 쓰면 새로고침 시 이어하기만 안 된다
  }
}

/** 이 탭에서 온라인 게임 중이었는지 (새로고침 후 자동으로 다시 붙을지) */
export function hasSavedSession() {
  return !!loadToken()
}

export function serverUrl() {
  const q = new URLSearchParams(location.search).get('server')
  if (q) return q
  if (location.protocol !== 'http:' && location.protocol !== 'https:') return null
  return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'
}

/**
 * 내보내는 내부 이벤트: _open, _reconnecting {attempt}, _close {reason}, _latency {ms}
 * 그 외에는 서버 메시지를 그대로 전달한다.
 */
export function createClient(url, { getName = () => '' } = {}) {
  const listeners = new Set()
  let ws = null
  let status = 'connecting'
  let everOpen = false
  let attempt = 0
  let stopped = false
  let retryTimer = null
  let pingTimer = null
  let latency = null
  const emit = (m) => {
    for (const cb of listeners) cb(m)
  }

  function connect() {
    clearTimeout(retryTimer)
    try {
      ws = new WebSocket(url)
    } catch {
      return fail()
    }
    const my = ws
    my.onopen = () => {
      if (my !== ws) return
      everOpen = true
      attempt = 0
      status = 'open'
      my.send(JSON.stringify({ type: 'hello', token: loadToken(), name: getName() }))
      emit({ type: '_open' })
      clearInterval(pingTimer)
      pingTimer = setInterval(() => {
        if (my.readyState === 1) my.send(JSON.stringify({ type: 'ping', t: performance.now() }))
      }, 3000)
    }
    my.onmessage = (ev) => {
      if (my !== ws) return
      let m
      try {
        m = JSON.parse(ev.data)
      } catch {
        return
      }
      if (m.type === 'pong') {
        latency = Math.round(performance.now() - m.t)
        emit({ type: '_latency', ms: latency })
        return
      }
      if (m.type === 'welcome') saveToken(m.token)
      if (m.type === 'kicked') {
        // 같은 계정이 다른 창에서 들어옴: 서로 뺏지 않도록 이 창은 멈춘다
        stopped = true
        saveToken(null)
        status = 'closed'
        emit({ type: '_close', reason: m.message })
        my.close()
        return
      }
      emit(m)
    }
    my.onclose = () => {
      if (my !== ws) return
      clearInterval(pingTimer)
      if (!stopped) fail()
    }
    my.onerror = () => {}
  }

  function fail() {
    const max = everOpen ? 15 : 2
    if (attempt >= max) {
      status = 'closed'
      emit({ type: '_close', reason: everOpen ? '서버와 연결이 끊겼습니다.' : null })
      return
    }
    status = 'reconnecting'
    emit({ type: '_reconnecting', attempt: attempt + 1, everOpen })
    const delay = Math.min(4000, 500 * 2 ** attempt)
    attempt++
    retryTimer = setTimeout(connect, delay)
  }

  connect()

  return {
    send(obj) {
      if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj))
    },
    on(cb) {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    // 수동 재연결 (끊긴 뒤 '다시 연결' 버튼)
    reconnect() {
      stopped = false
      attempt = 0
      status = 'connecting'
      connect()
    },
    // 방을 완전히 떠날 때: 이어하기 토큰도 버린다
    close() {
      stopped = true
      clearTimeout(retryTimer)
      clearInterval(pingTimer)
      saveToken(null)
      if (ws) ws.close()
    },
    get status() {
      return status
    },
    get latency() {
      return latency
    },
  }
}
