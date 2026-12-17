// 앱 전역 상태: 저장소 연결, 스냅샷, 오늘 날짜, 서비스 실행 래퍼.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { openIdbRepository } from '../data/idbRepository'
import type { Repository } from '../data/repository'
import { DEMO_DB_NAME, activeDatabaseName, deleteAllDatabases, deleteDemoDatabase, getWorkspaceMode, setWorkspaceMode, type WorkspaceMode } from '../data/workspaces'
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
  /** 샘플 체험 공간을 새로 만들어 이 탭에서 연다. 실제 저장소는 건드리지 않는다 */
  startDemo(): Promise<boolean>
  /** 체험 저장소를 지우고 이 탭을 실제 저장소로 되돌린다 */
  endDemo(): Promise<void>
  /** 실제 저장소(와 남은 체험 저장소)를 지우고 시작 화면으로 간다. 설정 › 위험 구역 */
  deleteAllData(): Promise<boolean>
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

  const load = useCallback(async function loadWorkspace(): Promise<void> {
    setState({ kind: 'loading' })
    repoRef.current?.close()
    repoRef.current = null
    try {
      if (typeof indexedDB === 'undefined') throw new Error('이 브라우저는 IndexedDB를 지원하지 않아 데이터를 저장할 수 없습니다.')
      const currentMode = getWorkspaceMode()
      setMode(currentMode)
      const r = await openIdbRepository(activeDatabaseName(currentMode), {
        onVersionChange: (reason) =>
          setState({
            kind: 'error',
            message:
              reason === 'delete'
                ? '다른 탭에서 이 저장 공간을 지웠습니다(체험 시작·끝내기, 모든 데이터 삭제 등). 새로고침하면 지금 상태로 다시 엽니다.'
                : '다른 탭에서 새 버전의 앱이 열렸습니다. 이 페이지를 새로고침해 주세요.',
          }),
      })
      const ws = await r.getWorkspace()
      if (!ws && currentMode === 'demo') {
        // 체험 저장소가 비었다(다른 탭에서 체험을 끝냄 등): 빈 체험 DB를 지우고 실제 저장소로 돌아간다
        r.close()
        setWorkspaceMode('real')
        await deleteDemoDatabase().catch(() => 'blocked')
        return loadWorkspace()
      }
      repoRef.current = r
      setRepo(r)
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

  /** 이 탭의 연결을 먼저 닫는다(닫지 않으면 지우기가 이 탭 자신에게 막힌다) */
  const closeCurrent = useCallback(() => {
    // 스냅샷을 비우기 전에 화면을 '불러오는 중'으로 바꿔, 스냅샷 없이 화면을 그리는 순간이 없게 한다
    setState({ kind: 'loading' })
    repoRef.current?.close()
    repoRef.current = null
    snapshotRef.current = null
    setRepo(null)
    setSnapshot(null)
  }, [])

  const startDemo = useCallback(async (): Promise<boolean> => {
    // 체험 중인 탭에서는 열지 않는다(자기 연결이 체험 저장소 지우기를 막는다). 화면에서도 버튼을 보이지 않는다
    if (getWorkspaceMode() === 'demo') return false
    try {
      // 남아 있던 체험 저장소(탭을 그냥 닫은 경우 등)는 지우고 새로 만든다
      if ((await deleteDemoDatabase()) === 'blocked') {
        toast.error('다른 탭에서 체험 공간을 쓰고 있어 새로 준비하지 못했습니다. 그 탭을 닫고 다시 시도해 주세요.')
        return false
      }
      const { seedDemoWorkspace, drawSampleReceipt } = await import('../services/demoService')
      const demo = await openIdbRepository(DEMO_DB_NAME)
      try {
        await seedDemoWorkspace(demo, { today: todayLocal(), now: new Date(), drawReceipt: drawSampleReceipt })
      } finally {
        demo.close()
      }
    } catch (e) {
      await deleteDemoDatabase().catch(() => 'blocked')
      toast.error(`샘플 체험 공간을 준비하지 못했습니다. ${describeError(e)}`)
      return false
    }
    closeCurrent()
    setWorkspaceMode('demo')
    if (window.location.hash !== '#/') window.location.hash = '#/'
    await load()
    return true
  }, [closeCurrent, load])

  const endDemo = useCallback(async () => {
    closeCurrent()
    setWorkspaceMode('real')
    const removed = await deleteDemoDatabase().catch(() => 'blocked' as const)
    if (window.location.hash !== '#/') window.location.hash = '#/'
    await load()
    if (removed === 'blocked') toast.info('체험 공간을 연 다른 탭이 있어, 그 탭을 닫으면 샘플 데이터가 지워집니다.')
  }, [closeCurrent, load])

  const deleteAllData = useCallback(async (): Promise<boolean> => {
    closeCurrent()
    try {
      if ((await deleteAllDatabases()) === 'blocked') {
        setState({
          kind: 'error',
          message: '이 앱을 연 다른 탭이나 창이 있어 아직 지우지 못했습니다. 다른 탭을 모두 닫으면 삭제가 끝납니다. 그 뒤 새로고침해 주세요.',
        })
        return false
      }
    } catch (e) {
      toast.error(`데이터를 지우지 못했습니다. ${describeError(e)}`)
      await load()
      return false
    }
    setWorkspaceMode('real')
    if (window.location.hash !== '#/') window.location.hash = '#/'
    await load()
    return true
  }, [closeCurrent, load])

  const api = useMemo<WorkspaceApi>(
    () => ({ state, mode, snapshot, today, repo, createWorkspace, run, refresh, reopen: load, startDemo, endDemo, deleteAllData }),
    [state, mode, snapshot, today, repo, createWorkspace, run, refresh, load, startDemo, endDemo, deleteAllData],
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
