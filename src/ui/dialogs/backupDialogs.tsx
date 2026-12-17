// 백업 만들기·복구 화면 (R-12, R-13, 시나리오 F, DEC-14·15·55~)
// 복구는 파일 고르기 → 확인(쓰기 없음) → 결과 확인·방법 고르기 → 복구(트랜잭션 하나) → 결과 순서로만 진행한다.
import { AlertTriangle, ArchiveRestore, CheckCircle2, DatabaseBackup, Download, FileJson, FolderOpen, Loader2, ShieldCheck, XCircle } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useWorkspace } from '../../app/WorkspaceContext'
import type { Repository } from '../../data/repository'
import { RECORD_KEYS, STORE_LABEL, backupFileName, type BackupCounts, type BackupFatal, type BackupProblem, type BackupStatus } from '../../domain/backup'
import { formatDate, formatTimestamp, localDateOfTimestamp, nowTimestamp } from '../../domain/dates'
import { describeError } from '../../domain/errors'
import { formatBytes } from '../../domain/labels'
import type { Snapshot, WorkspaceKind } from '../../domain/types'
import {
  createBackup,
  inspectBackup,
  isAbortError,
  markBackedUp,
  restoreBackup,
  type BackupInspection,
  type InspectProgress,
  type RestoreMode,
  type RestoreSummary,
} from '../../services/backupService'
import { Button, LinkButton } from '../components/Button'
import { Badge } from '../components/display'
import { downloadBlob, storageShortage } from '../components/fileActions'
import { Modal, askConfirm } from '../components/Modal'
import { toast } from '../components/toast'

// ───────────── 백업 파일 만들기 ─────────────

export interface BackupExport {
  exportBackup(): Promise<boolean>
  busy: boolean
  /** 파일 처리 진행 (처리한 첨부 파일 수 / 전체) */
  progress: { done: number; total: number } | null
}

/** 백업 파일을 만들어 내려받게 하고 '마지막 백업'을 기록한다 */
export function useBackupExport(): BackupExport {
  const { repo, run } = useWorkspace()
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const busyRef = useRef(false)
  const exportBackup = useCallback(async () => {
    if (!repo || busyRef.current) return false
    busyRef.current = true
    // 이 시각 뒤에 바뀐 내용은 '백업 뒤 변경'으로 본다
    const startedAt = nowTimestamp()
    setProgress({ done: 0, total: 0 })
    try {
      const created = await createBackup(repo, startedAt, (done, total) => setProgress({ done, total }))
      downloadBlob(created.blob, backupFileName(new Date()))
      const marked = await run((ctx) => markBackedUp(ctx.repo, ctx.snapshot.backup, startedAt), {
        success: `백업 파일(${formatBytes(created.blob.size)})을 만들었습니다. 다운로드 목록에서 확인하고 다른 기기나 클라우드에 옮겨 보관하세요.`,
      })
      if (created.damagedFiles > 0)
        toast.error(`첨부 ${created.damagedFiles}개는 저장된 파일 내용이 처음 올릴 때와 다릅니다. 백업에는 있는 그대로 넣었고, 복구할 때 문제 항목으로 표시됩니다.`)
      return marked.ok
    } catch (e) {
      toast.error(`백업 파일을 만들지 못했습니다. ${describeError(e)}`)
      return false
    } finally {
      busyRef.current = false
      setProgress(null)
    }
  }, [repo, run])
  return { exportBackup, busy: progress !== null, progress }
}

export function exportButtonLabel(e: BackupExport, idle: string): string {
  if (!e.progress) return idle
  return e.progress.total > 0 ? `만드는 중… (${e.progress.done}/${e.progress.total})` : '만드는 중…'
}

/** 대시보드 '지금 처리할 일'의 백업 권장 줄 (관리 센터 배지에는 세지 않는다) */
export function BackupReminderRow({ status }: { status: BackupStatus }) {
  const exporter = useBackupExport()
  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4" data-testid="backup-reminder">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Badge tone="blue">
            <DatabaseBackup className="size-3.5" aria-hidden />
            백업
          </Badge>
          <span className="font-semibold">백업 파일 만들기</span>
        </div>
        <p className="mt-1 text-[13px] text-stone-500">
          {status.lastBackupAt
            ? `마지막 백업(${formatDate(localDateOfTimestamp(status.lastBackupAt))}) 뒤 ${status.daysSince}일이 지났고 바뀐 내용이 있습니다.`
            : '아직 백업 파일을 만든 적이 없습니다. 브라우저 데이터가 지워지면 되살릴 수 없어요.'}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap gap-1.5">
        <Button
          size="sm"
          variant="subtle"
          onClick={() => void exporter.exportBackup()}
          disabled={exporter.busy}
          icon={exporter.busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Download className="size-3.5" aria-hidden />}
        >
          {exporter.busy ? '만드는 중…' : '백업하기'}
        </Button>
      </div>
    </li>
  )
}

// ───────────── 복구 ─────────────

type Step =
  | { kind: 'pick'; fatal?: BackupFatal; fileName?: string }
  | { kind: 'checking'; fileName: string; progress: InspectProgress | null }
  | { kind: 'review'; inspection: BackupInspection }
  | { kind: 'restoring'; inspection: BackupInspection }
  | { kind: 'done'; inspection: BackupInspection; summary: RestoreSummary }

const COUNT_ROWS = RECORD_KEYS.map((k) => [k, STORE_LABEL[k]] as const)

function progressText(p: InspectProgress | null): string {
  if (!p || p.total === 0) return '파일을 읽고 있습니다'
  if (p.phase === 'read') return `파일 읽는 중 ${Math.floor((p.done / p.total) * 100)}%`
  return `첨부 파일 내용 확인 중 (${p.done}/${p.total})`
}

function CountsTable({ counts, restorable }: { counts: BackupCounts; restorable?: BackupCounts }) {
  return (
    <table className="w-full text-sm" data-testid="backup-counts">
      <thead>
        <tr className="text-left text-[13px] text-stone-500">
          <th scope="col" className="py-1 font-medium">
            종류
          </th>
          <th scope="col" className="py-1 text-right font-medium">
            백업 파일
          </th>
          {restorable && (
            <th scope="col" className="py-1 text-right font-medium">
              복구할 것
            </th>
          )}
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {COUNT_ROWS.map(([key, label]) => (
          <tr key={key} data-store={key}>
            <th scope="row" className="py-1.5 text-left font-medium">
              {label}
            </th>
            <td className="py-1.5 text-right tabular-nums">{counts[key]}개</td>
            {restorable && <td className={`py-1.5 text-right tabular-nums ${restorable[key] !== counts[key] ? 'font-semibold text-red-700' : ''}`}>{restorable[key]}개</td>}
          </tr>
        ))}
        <tr>
          <th scope="row" className="py-1.5 text-left font-medium">
            첨부 파일 크기
          </th>
          <td className="py-1.5 text-right tabular-nums">{formatBytes(counts.fileBytes)}</td>
          {restorable && <td className="py-1.5 text-right tabular-nums">{formatBytes(restorable.fileBytes)}</td>}
        </tr>
      </tbody>
    </table>
  )
}

const PROBLEMS_SHOWN = 5
const PROBLEMS_MAX = 200

function ProblemBox({ problems, tone, title, children }: { problems: BackupProblem[]; tone: 'error' | 'warning'; title: string; children?: ReactNode }) {
  const [all, setAll] = useState(false)
  const shown = problems.slice(0, all ? PROBLEMS_MAX : PROBLEMS_SHOWN)
  const cls = tone === 'error' ? 'border-red-200 bg-red-50/70 text-red-950' : 'border-amber-200 bg-amber-50/70 text-amber-950'
  const Icon = tone === 'error' ? XCircle : AlertTriangle
  return (
    <div className={`rounded-xl border p-4 ${cls}`} data-testid={tone === 'error' ? 'backup-errors' : 'backup-warnings'}>
      <p className="flex items-center gap-2 text-sm font-bold">
        <Icon className="size-4 shrink-0" aria-hidden />
        {title}
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] leading-relaxed">
        {shown.map((p, i) => (
          <li key={`${p.code}-${p.store}-${p.id}-${i}`} data-code={p.code}>
            {p.message}
          </li>
        ))}
      </ul>
      {problems.length > PROBLEMS_SHOWN && (
        <button type="button" className="mt-2 text-[13px] font-semibold underline underline-offset-2" onClick={() => setAll((v) => !v)}>
          {all ? '접기' : `${Math.min(problems.length, PROBLEMS_MAX) - PROBLEMS_SHOWN}개 더 보기`}
        </button>
      )}
      {all && problems.length > PROBLEMS_MAX && <p className="mt-1 text-[13px]">외 {problems.length - PROBLEMS_MAX}개</p>}
      {children}
    </div>
  )
}

function exclusionText(ins: BackupInspection): string {
  const { excluded, unlinked, byStore } = ins.exclusions
  const stores = Object.entries(byStore)
    .map(([k, n]) => `${STORE_LABEL[k as keyof typeof STORE_LABEL]} ${n}개`)
    .join(', ')
  const parts = [excluded > 0 && `항목 ${excluded}개(${stores})는 빼고`, unlinked > 0 && `끊긴 연결 ${unlinked}개는 풀어서`].filter(Boolean)
  return `${parts.join(', ')} 복구합니다. 나머지는 그대로 복구됩니다.`
}

function MergeTable({ summary }: { summary: RestoreSummary }) {
  if (!summary.merge) return null
  return (
    <table className="w-full text-sm" data-testid="merge-summary">
      <thead>
        <tr className="text-left text-[13px] text-stone-500">
          <th scope="col" className="py-1 font-medium">
            종류
          </th>
          <th scope="col" className="py-1 text-right font-medium">
            추가
          </th>
          <th scope="col" className="py-1 text-right font-medium">
            백업으로 바뀜
          </th>
          <th scope="col" className="py-1 text-right font-medium">
            지금 것 유지
          </th>
          <th scope="col" className="py-1 text-right font-medium">
            같음
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {COUNT_ROWS.map(([key, label]) => {
          const m = summary.merge![key]
          return (
            <tr key={key} data-store={key}>
              <th scope="row" className="py-1.5 text-left font-medium">
                {label}
              </th>
              <td className="py-1.5 text-right tabular-nums">{m.added}</td>
              <td className="py-1.5 text-right tabular-nums">{m.updated}</td>
              <td className="py-1.5 text-right tabular-nums">{m.keptLocal}</td>
              <td className="py-1.5 text-right tabular-nums text-stone-500">{m.same}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

export interface RestoreDialogProps {
  /** 지금 데이터. 시작 화면(관리 공간 없음)에서는 null: 백업 파일 내용으로 새로 만든다 */
  current: Snapshot | null
  repo: Repository
  /** 복구할 관리 공간의 종류 (실제 / 체험) */
  kind: WorkspaceKind
  onClose: () => void
  /** 복구를 마친 뒤: 화면 데이터 다시 읽기 */
  onRestored: (summary: RestoreSummary) => Promise<void>
}

export function RestoreDialog({ current, repo, kind, onClose, onRestored }: RestoreDialogProps) {
  const hasData = !!current && current.products.length > 0
  const [step, setStep] = useState<Step>({ kind: 'pick' })
  const [mode, setMode] = useState<RestoreMode>(hasData ? 'MERGE' : 'REPLACE')
  const [allowExclusions, setAllowExclusions] = useState(false)
  const [shortage, setShortage] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const exporter = useBackupExport()
  const inputRef = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const confirmingRef = useRef(false)
  const stepRef = useRef(step)
  stepRef.current = step
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => () => abortRef.current?.abort(), [])

  // Modal은 onClose가 바뀌면 포커스를 다시 잡으므로 같은 함수를 유지한다
  const close = useCallback(() => {
    if (stepRef.current.kind === 'restoring' || confirmingRef.current) return
    abortRef.current?.abort()
    onCloseRef.current()
  }, [])

  const check = async (file: File) => {
    abortRef.current?.abort()
    const ac = new AbortController()
    abortRef.current = ac
    setAllowExclusions(false)
    setShortage(null)
    setStep({ kind: 'checking', fileName: file.name, progress: null })
    let last = 0
    try {
      const r = await inspectBackup(file, {
        signal: ac.signal,
        onProgress: (p) => {
          const t = performance.now()
          if (t - last < 100 && p.done !== p.total) return
          last = t
          setStep((s) => (s.kind === 'checking' ? { ...s, progress: p } : s))
        },
      })
      if (ac.signal.aborted) return
      if (!r.ok) return setStep({ kind: 'pick', fatal: r.fatal, fileName: file.name })
      setStep({ kind: 'review', inspection: r.inspection })
      const need = r.inspection.restorableCounts.fileBytes + r.inspection.recordBytes
      const warn = await storageShortage(need, 'restore')
      if (!ac.signal.aborted) setShortage(warn)
    } catch (e) {
      if (isAbortError(e)) return
      setStep({ kind: 'pick', fatal: { code: 'READ_ERROR', message: describeError(e) }, fileName: file.name })
    }
  }

  const restore = async (ins: BackupInspection) => {
    const replacing = mode === 'REPLACE' || !current
    if (replacing && hasData && current) {
      confirmingRef.current = true
      const ok = await askConfirm({
        title: '지금 데이터를 모두 바꿀까요?',
        message: (
          <>
            <p>
              지금 있는 물건 {current.products.length}개와 그 일정·기록·첨부 파일을 모두 지우고, 백업 파일({formatTimestamp(ins.header.exportedAt)}에 만든 것)의
              내용으로 바꿉니다.
            </p>
            <p>되돌릴 수 없습니다. 지금 데이터를 남기려면 취소한 뒤 [지금 데이터 백업하기]를 먼저 하세요.</p>
          </>
        ),
        confirmLabel: '지우고 복구',
        danger: true,
        typeToConfirm: '교체',
      })
      // 확인 창을 Esc로 닫을 때 이 창까지 닫히지 않도록, 키 처리가 끝난 뒤에 푼다
      window.setTimeout(() => (confirmingRef.current = false), 0)
      if (!ok) return
    }
    setStep({ kind: 'restoring', inspection: ins })
    try {
      const summary = await restoreBackup(repo, current, ins, { mode: replacing ? 'REPLACE' : 'MERGE', allowExclusions, now: nowTimestamp(), kind })
      await onRestored(summary)
      setStep({ kind: 'done', inspection: ins, summary })
    } catch (e) {
      toast.error(`복구하지 못했습니다. 지금 데이터는 바뀌지 않았습니다. ${describeError(e)}`)
      setStep({ kind: 'review', inspection: ins })
    }
  }

  const pickFile = (files: FileList | null) => {
    const file = files?.[0]
    if (file) void check(file)
  }

  let body: ReactNode
  let footer: ReactNode
  if (step.kind === 'pick') {
    body = (
      <div className="space-y-4">
        <p className="text-[15px] leading-relaxed text-stone-700">
          [백업 파일 만들기]로 받아 둔 파일(afterbuy-backup-….json)을 고르세요. 먼저 파일 내용을 확인하고, 복구는 확인 결과를 본 뒤에 시작합니다.
        </p>
        <div
          className={`flex flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center ${dragging ? 'border-brand-500 bg-brand-50' : 'border-stone-300 bg-stone-50'}`}
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes('Files')) return
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            if (e.dataTransfer.files.length === 0) return
            e.preventDefault()
            setDragging(false)
            pickFile(e.dataTransfer.files)
          }}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            tabIndex={-1}
            aria-label="백업 파일 선택"
            data-testid="backup-file-input"
            onChange={(e) => {
              pickFile(e.target.files)
              e.target.value = ''
            }}
          />
          <Button variant="primary" onClick={() => inputRef.current?.click()} data-autofocus="" icon={<FolderOpen className="size-4" aria-hidden />}>
            백업 파일 고르기
          </Button>
          <span className="text-[13px] text-stone-500">또는 파일을 여기로 끌어다 놓으세요 · JSON, 1GB까지</span>
        </div>
        {step.fatal && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-950" role="alert" data-testid="restore-fatal" data-code={step.fatal.code}>
            <p className="flex items-center gap-2 font-bold">
              <XCircle className="size-4 shrink-0" aria-hidden />
              {step.fileName ? `‘${step.fileName}’은(는) 복구할 수 없습니다` : '복구할 수 없는 파일입니다'}
            </p>
            <p className="mt-1.5 leading-relaxed">{step.fatal.message}</p>
            <p className="mt-1.5 text-red-900/80">지금 데이터는 바뀌지 않았습니다.</p>
          </div>
        )}
      </div>
    )
    footer = <Button onClick={close}>닫기</Button>
  } else if (step.kind === 'checking') {
    const p = step.progress
    body = (
      <div className="space-y-3 py-2" role="status" aria-live="polite">
        <p className="flex items-center gap-2 font-semibold">
          <Loader2 className="size-5 animate-spin text-brand-600" aria-hidden />‘{step.fileName}’ 확인 중…
        </p>
        <progress className="h-2 w-full overflow-hidden rounded-full accent-brand-600" value={p && p.total > 0 ? p.done : undefined} max={p && p.total > 0 ? p.total : undefined} />
        <p className="text-sm text-stone-500">{progressText(p)}. 아직 아무것도 저장하지 않았습니다.</p>
      </div>
    )
    footer = (
      <Button
        onClick={() => {
          abortRef.current?.abort()
          setStep({ kind: 'pick' })
        }}
      >
        확인 취소
      </Button>
    )
  } else if (step.kind === 'review' || step.kind === 'restoring') {
    const ins = step.inspection
    const errors = ins.problems.filter((p) => p.severity === 'error')
    const warnings = ins.problems.filter((p) => p.severity === 'warning')
    const replacing = mode === 'REPLACE' || !current
    const busy = step.kind === 'restoring'
    body = (
      <div className="space-y-4" data-testid="restore-review">
        <div className="rounded-xl bg-stone-50 p-4 text-sm">
          <p className="flex flex-wrap items-center gap-x-2 font-semibold">
            <FileJson className="size-4 text-stone-500" aria-hidden />
            <span className="break-all">{ins.fileName || '백업 파일'}</span>
            <span className="font-normal text-stone-500">· {formatBytes(ins.fileSize)}</span>
          </p>
          <p className="mt-1 text-stone-600">
            ‘{ins.header.workspace.name}’ 관리 공간 · {formatTimestamp(ins.header.exportedAt)}에 만듦
          </p>
        </div>
        <p className={`flex items-start gap-2 text-sm ${ins.damagedFiles > 0 ? 'text-red-800' : 'text-emerald-800'}`} data-testid="backup-integrity">
          {ins.damagedFiles > 0 ? <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> : <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />}
          <span>
            무결성 확인: 체크섬 일치 · 첨부 파일 {ins.verifiedFiles}개 내용(SHA-256) 일치
            {ins.damagedFiles > 0 && ` · ${ins.damagedFiles}개 손상`}
          </span>
        </p>
        <CountsTable counts={ins.counts} restorable={ins.hasErrors ? ins.restorableCounts : undefined} />

        {errors.length > 0 && (
          <ProblemBox problems={errors} tone="error" title={`문제 항목 ${errors.length}개 — 그대로는 복구하지 않습니다`}>
            <label className="mt-3 flex items-start gap-2 rounded-lg bg-white/80 p-3 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-brand-600" checked={allowExclusions} onChange={(e) => setAllowExclusions(e.target.checked)} disabled={busy} />
              <span>
                <span className="font-semibold">문제 항목을 빼고 복구합니다</span>
                <span className="block text-[13px] text-stone-600">{exclusionText(ins)}</span>
              </span>
            </label>
          </ProblemBox>
        )}
        {warnings.length > 0 && <ProblemBox problems={warnings} tone="warning" title={`참고 ${warnings.length}개 — 복구에는 지장이 없습니다`} />}

        {hasData ? (
          <fieldset className="space-y-2" disabled={busy}>
            <legend className="mb-1 text-sm font-semibold">복구 방법</legend>
            <label className={`flex items-start gap-3 rounded-xl border p-3 ${mode === 'MERGE' ? 'border-brand-400 bg-brand-50/50' : 'border-line'}`}>
              <input type="radio" name="restoreMode" value="MERGE" className="mt-1 size-4 accent-brand-600" checked={mode === 'MERGE'} onChange={() => setMode('MERGE')} />
              <span>
                <span className="font-semibold">합치기</span> <Badge tone="brand">권장</Badge>
                <span className="mt-0.5 block text-[13px] leading-relaxed text-stone-600">
                  지금 데이터는 그대로 두고 백업에만 있는 항목을 더합니다. 같은 물건·일정·관리 건이 양쪽에 있으면 더 최근에 고친 쪽을 남깁니다.
                </span>
              </span>
            </label>
            <label className={`flex items-start gap-3 rounded-xl border p-3 ${mode === 'REPLACE' ? 'border-red-300 bg-red-50/40' : 'border-line'}`}>
              <input type="radio" name="restoreMode" value="REPLACE" className="mt-1 size-4 accent-red-600" checked={mode === 'REPLACE'} onChange={() => setMode('REPLACE')} />
              <span>
                <span className="font-semibold">전체 교체</span>
                <span className="mt-0.5 block text-[13px] leading-relaxed text-stone-600">
                  지금 데이터를 모두 지우고 백업 파일 내용으로 바꿉니다. 백업을 만든 뒤에 추가하거나 고친 내용은 사라집니다.
                </span>
              </span>
            </label>
            {mode === 'REPLACE' && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 p-3 text-[13px] text-amber-950">
                <span className="min-w-0 flex-1">교체하기 전에 지금 데이터를 백업 파일로 남겨 두세요.</span>
                <Button size="sm" onClick={() => void exporter.exportBackup()} disabled={exporter.busy} icon={<Download className="size-3.5" aria-hidden />}>
                  {exportButtonLabel(exporter, '지금 데이터 백업하기')}
                </Button>
              </div>
            )}
          </fieldset>
        ) : (
          <p className="text-sm leading-relaxed text-stone-600">
            {current
              ? `지금 관리 공간에 물건이 없어 백업 파일 내용으로 바꿉니다. 관리 공간 이름도 백업의 ‘${ins.header.workspace.name}’(으)로 바뀝니다.`
              : '백업 파일의 관리 공간을 이 브라우저에 그대로 만듭니다.'}
          </p>
        )}
        {shortage && (
          <p className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-[13px] leading-relaxed text-amber-950" role="status">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            {shortage}
          </p>
        )}
        {busy && (
          <p className="flex items-center gap-2 text-sm font-semibold text-brand-700" role="status">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            복구하는 중입니다… 창을 닫지 마세요.
          </p>
        )}
      </div>
    )
    footer = (
      <>
        <Button variant="ghost" onClick={() => setStep({ kind: 'pick' })} disabled={busy} className="mr-auto">
          다른 파일 고르기
        </Button>
        <Button onClick={close} disabled={busy}>
          취소
        </Button>
        <Button
          variant={replacing && hasData ? 'danger' : 'primary'}
          onClick={() => void restore(ins)}
          disabled={busy || (ins.hasErrors && !allowExclusions)}
          icon={busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ArchiveRestore className="size-4" aria-hidden />}
        >
          {replacing ? (hasData ? '지우고 복구하기' : '복구하기') : '합치기'}
        </Button>
      </>
    )
  } else {
    const { summary } = step
    const excluded = summary.excluded.excluded + summary.excluded.unlinked > 0
    body = (
      <div className="space-y-4" data-testid="restore-done">
        <p className="flex items-center gap-2 text-base font-bold text-emerald-800">
          <CheckCircle2 className="size-5" aria-hidden />
          {summary.mode === 'MERGE' ? '합치기를 마쳤습니다' : '복구를 마쳤습니다'}
        </p>
        {summary.mode === 'MERGE' ? (
          <MergeTable summary={summary} />
        ) : (
          <p className="text-[15px] text-stone-700">
            물건 {summary.counts.products}개, 일정 {summary.counts.deadlines}개, 관리 건 {summary.counts.cases}개, 기록 {summary.counts.events}개, 첨부{' '}
            {summary.counts.attachments}개({formatBytes(summary.counts.fileBytes)})를 복구했습니다.
          </p>
        )}
        {excluded && (
          <p className="text-sm text-stone-600">
            문제 항목 {summary.excluded.excluded}개는 빼고{summary.excluded.unlinked > 0 && `, 끊긴 연결 ${summary.excluded.unlinked}개는 풀고`} 복구했습니다.
          </p>
        )}
        {summary.similarProducts.length > 0 && (
          <p className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-[13px] leading-relaxed text-amber-950" data-testid="similar-products">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            이름과 구매일이 같은 물건이 따로 추가되었습니다: {summary.similarProducts.join(', ')}. 같은 물건이라면 한쪽을 정리해 주세요.
          </p>
        )}
      </div>
    )
    footer = (
      <>
        <Button onClick={close}>닫기</Button>
        <LinkButton href="#/" variant="primary" onClick={close}>
          대시보드 보기
        </LinkButton>
      </>
    )
  }

  return (
    <Modal title="백업 파일로 복구" size="lg" onClose={close} footer={footer}>
      {body}
    </Modal>
  )
}
