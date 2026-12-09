// 온라인 서버와의 WebSocket 연결
export function serverUrl() {
  const q = new URLSearchParams(location.search).get('server')
  if (q) return q
  if (location.protocol !== 'http:' && location.protocol !== 'https:') return null
  return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'
}

export function createClient(url) {
  const listeners = new Set()
  let ws
  let status = 'connecting'
  const emit = (m) => {
    for (const cb of listeners) cb(m)
  }
  try {
    ws = new WebSocket(url)
  } catch (e) {
    status = 'closed'
    setTimeout(() => emit({ type: '_close', error: String(e) }), 0)
    return { send() {}, on: (cb) => (listeners.add(cb), () => listeners.delete(cb)), close() {}, get status() { return status } }
  }
  ws.onopen = () => {
    status = 'open'
    emit({ type: '_open' })
  }
  ws.onclose = () => {
    status = 'closed'
    emit({ type: '_close' })
  }
  ws.onerror = () => {}
  ws.onmessage = (ev) => {
    let m
    try {
      m = JSON.parse(ev.data)
    } catch {
      return
    }
    emit(m)
  }
  return {
    send(obj) {
      if (ws.readyState === 1) ws.send(JSON.stringify(obj))
    },
    on(cb) {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    close() {
      ws.close()
    },
    get status() {
      return status
    },
  }
}
