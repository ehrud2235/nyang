// 워크스페이스 선택: 실제(afterbuy) / 체험(afterbuy-demo)을 물리적으로 다른 DB로 분리한다 (DEC-16).
import { deleteDatabaseSafely } from './idbRepository'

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

/** 체험 저장소만 지운다. 실제 저장소(afterbuy)는 이름으로도 닿지 않게 따로 둔다 */
export function deleteDemoDatabase(blockedTimeoutMs?: number): Promise<'deleted' | 'blocked'> {
  return deleteDatabaseSafely(DEMO_DB_NAME, blockedTimeoutMs)
}

/** 설정 › 위험 구역 › 모든 데이터 삭제: 실제 저장소를 지운다. 남아 있는 체험 저장소도 함께 지운다(막혀도 실패로 보지 않음) */
export async function deleteAllDatabases(blockedTimeoutMs?: number): Promise<'deleted' | 'blocked'> {
  const [real] = await Promise.all([
    deleteDatabaseSafely(REAL_DB_NAME, blockedTimeoutMs),
    deleteDatabaseSafely(DEMO_DB_NAME, blockedTimeoutMs).catch(() => 'blocked' as const),
  ])
  return real
}
