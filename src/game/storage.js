import { SAVE_VERSION } from './engine.js'

const KEY = 'cheatcat-save-v1'

export function loadGame() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const s = JSON.parse(raw)
    if (s.version !== SAVE_VERSION) return null
    s.modal = null
    return s
  } catch {
    return null
  }
}

export function saveGame(state) {
  try {
    const { modal, ...rest } = state
    localStorage.setItem(KEY, JSON.stringify(rest))
    return true
  } catch {
    return false
  }
}

export function clearGame() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* 저장소를 쓸 수 없는 환경 */
  }
}
