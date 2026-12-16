// 워크스페이스 선택: 실제(afterbuy) / 체험(afterbuy-demo)을 물리적으로 다른 DB로 분리한다 (DEC-16).
export type WorkspaceMode = 'real' | 'demo'

export const REAL_DB_NAME = 'afterbuy'
export const DEMO_DB_NAME = 'afterbuy-demo'
const MODE_KEY = 'afterbuy.mode'

export function getWorkspaceMode(): WorkspaceMode {
  try {
    return sessionStorage.getItem(MODE_KEY) === 'demo' ? 'demo' : 'real'
  } catch {
    return 'real'
  }
}

export function setWorkspaceMode(mode: WorkspaceMode): void {
  try {
    if (mode === 'demo') sessionStorage.setItem(MODE_KEY, 'demo')
    else sessionStorage.removeItem(MODE_KEY)
  } catch {
    /* sessionStorage를 못 쓰면 항상 실제 모드 */
  }
}

export function activeDatabaseName(mode: WorkspaceMode): string {
  return mode === 'demo' ? DEMO_DB_NAME : REAL_DB_NAME
}
