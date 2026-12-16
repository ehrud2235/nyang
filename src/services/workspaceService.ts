// 워크스페이스 정보 변경
import { ValidationError } from '../domain/errors'
import type { Workspace } from '../domain/types'
import type { ServiceContext } from './context'

export const WORKSPACE_NAME_MAX = 40

export function validateWorkspaceName(raw: string): { ok: true; value: string } | { ok: false; error: string } {
  const name = raw.trim()
  if (!name) return { ok: false, error: '이름을 입력하세요' }
  if (name.length > WORKSPACE_NAME_MAX) return { ok: false, error: `이름은 ${WORKSPACE_NAME_MAX}자 이하로 입력하세요` }
  return { ok: true, value: name }
}

export async function renameWorkspace(ctx: ServiceContext, raw: string): Promise<Workspace> {
  const r = validateWorkspaceName(raw)
  if (!r.ok) throw new ValidationError({ name: r.error })
  const workspace: Workspace = { ...ctx.snapshot.workspace, name: r.value }
  if (workspace.name !== ctx.snapshot.workspace.name) await ctx.repo.commit({ meta: { workspace } }, ctx.now)
  return workspace
}
