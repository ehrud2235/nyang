// 앱 전역 상태: 저장소 연결, 스냅샷, 오늘 날짜, 서비스 실행 래퍼.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { openIdbRepository } from '../data/idbRepository'
import type { Repository } from '../data/repository'
import { activeDatabaseName, type WorkspaceMode, getWorkspaceMode } from '../data/workspaces'
import { nowTimestamp, todayLocal } from '../domain/dates'
import { ValidationError, describeError } from '../domain/errors'
import type { LocalDate, Snapshot } from '../domain/types'
import type { FieldErrors } from '../domain/validation'
import type { ServiceContext } from '../services/context'
import { toast } from '../ui/components/toast'

export type LoadState =
  | { kind: 'loading' }
  | { kind: 'onboarding' }
  | { kind: 'ready' }
  | { kind: 'error'; message: string }

export type RunResult<T> = { ok: true; value: T } | { ok: false; message: string; fields?: FieldErrors }

interface WorkspaceApi {
  state: LoadState
  mode: WorkspaceMode
  snapshot: Snapshot | null
  today: LocalDate
  repo: Repository | null
  createWorkspace(name: string): Promise<boolean>
  run<T>(fn: (ctx: ServiceContext) => Promise<T> | T, options?: { success?: string }): Promise<RunResult<T>>
  refresh(): Promise<void>
  /** 저장소를 다시 연다 (체험 모드 전환, 복구 후 등) */
  reopen(): Promise<void>
}

const Ctx = createContext<WorkspaceApi | null>(null)

function useToday(): LocalDate {
  const [today, setToday] = useState(() => todayLocal())
  useEffect(() => {
    const tick = () => {
      const t = todayLocal()
      setToday((prev) => (prev === t ? prev : t))
    }
    const timer = window.setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('focus', tick)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('focus', tick)
    }
  }, [])
  return today
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' })
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [repo, setRepo] = useState<Repository | null>(null)
  const [mode, setMode] = useState<WorkspaceMode>(() => getWorkspaceMode())
  const repoRef = useRef<Repository | null>(null)
  const snapshotRef = useRef<Snapshot | null>(null)
  const today = useToday()

  const load = useCallback(async () => {
    setState({ kind: 'loading' })
    repoRef.current?.close()
    repoRef.current = null
    try {
      if (typeof indexedDB === 'undefined') throw new Error('이 브라우저는 IndexedDB를 지원하지 않아 데이터를 저장할 수 없습니다.')
      const currentMode = getWorkspaceMode()
      setMode(currentMode)
      const r = await openIdbRepository(activeDatabaseName(currentMode), {
        onVersionChange: () =>
          setState({ kind: 'error', message: '다른 탭에서 새 버전의 앱이 열렸습니다. 이 페이지를 새로고침해 주세요.' }),
      })
      repoRef.current = r
      setRepo(r)
      const ws = await r.getWorkspace()
      if (!ws) {
        snapshotRef.current = null
        setSnapshot(null)
        setState({ kind: 'onboarding' })
        return
      }
      const snap = await r.loadSnapshot()
      snapshotRef.current = snap
      setSnapshot(snap)
      setState({ kind: 'ready' })
    } catch (e) {
      setState({ kind: 'error', message: describeError(e) })
    }
  }, [])

  useEffect(() => {
    void load()
    return () => repoRef.current?.close()
  }, [load])

  const refresh = useCallback(async () => {
    const r = repoRef.current
    if (!r) return
    const snap = await r.loadSnapshot()
    snapshotRef.current = snap
    setSnapshot(snap)
  }, [])

  // 다른 탭에서 바뀐 내용을 탭 복귀 시 반영 (RISK-08)
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && snapshotRef.current) void refresh().catch(() => undefined)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [refresh])

  const createWorkspace = useCallback(
    async (name: string) => {
      const r = repoRef.current
      if (!r) return false
      try {
        await r.createWorkspace({ name: name.trim() || '내 물건', kind: getWorkspaceMode() === 'demo' ? 'DEMO' : 'PERSONAL' }, nowTimestamp())
        // 브라우저가 저장소를 임의로 비우지 않도록 요청 (RISK-01). 결과는 설정 화면에서 확인.
        void navigator.storage?.persist?.().catch(() => false)
        await load()
        return true
      } catch (e) {
        toast.error(describeError(e))
        return false
      }
    },
    [load],
  )

  const run = useCallback(
    async <T,>(fn: (ctx: ServiceContext) => Promise<T> | T, options: { success?: string } = {}): Promise<RunResult<T>> => {
      const r = repoRef.current
      const snap = snapshotRef.current
      if (!r || !snap) return { ok: false, message: '저장소가 준비되지 않았습니다.' }
      const ctx: ServiceContext = { repo: r, snapshot: snap, today: todayLocal(), now: nowTimestamp() }
      try {
        const value = await fn(ctx)
        await refresh()
        if (options.success) toast.success(options.success)
        return { ok: true, value }
      } catch (e) {
        if (e instanceof ValidationError) return { ok: false, message: e.message, fields: e.fields }
        const message = describeError(e)
        toast.error(message)
        await refresh().catch(() => undefined)
        return { ok: false, message }
      }
    },
    [refresh],
  )

  const api = useMemo<WorkspaceApi>(
    () => ({ state, mode, snapshot, today, repo, createWorkspace, run, refresh, reopen: load }),
    [state, mode, snapshot, today, repo, createWorkspace, run, refresh, load],
  )
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

export function useWorkspace(): WorkspaceApi {
  const v = useContext(Ctx)
  if (!v) throw new Error('WorkspaceProvider가 필요합니다')
  return v
}

/** ready 상태에서만 쓰는 화면용: 스냅샷이 항상 있다 */
export function useSnapshot(): Snapshot {
  const { snapshot } = useWorkspace()
  if (!snapshot) throw new Error('스냅샷이 없습니다')
  return snapshot
}
