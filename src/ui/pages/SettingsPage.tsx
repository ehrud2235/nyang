import { ArchiveRestore, Database, DatabaseBackup, Download, HardDrive, Info, Loader2, Pencil, ShieldCheck } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { FEATURES } from '../../app/features'
import { useSnapshot, useWorkspace } from '../../app/WorkspaceContext'
import { backupStatus, estimateBackupBytes } from '../../domain/backup'
import { formatTimestamp } from '../../domain/dates'
import { formatBytes } from '../../domain/labels'
import { WORKSPACE_NAME_MAX, renameWorkspace, validateWorkspaceName } from '../../services/workspaceService'
import { Button } from '../components/Button'
import { Badge, InfoRow, PageHeader, SectionCard } from '../components/display'
import { TextField } from '../components/fields'
import { releaseAllTabUrls } from '../components/fileActions'
import { Modal } from '../components/Modal'
import { RestoreDialog, exportButtonLabel, useBackupExport } from '../dialogs/backupDialogs'

interface StorageInfo {
  usage: number | null
  quota: number | null
  persisted: boolean | null
}

function useStorageInfo(): StorageInfo | null {
  const [info, setInfo] = useState<StorageInfo | null>(null)
  useEffect(() => {
    let alive = true
    const s = navigator.storage
    void Promise.all([s?.estimate?.().catch(() => null) ?? null, s?.persisted?.().catch(() => null) ?? null]).then(([est, persisted]) => {
      if (alive) setInfo({ usage: est?.usage ?? null, quota: est?.quota ?? null, persisted })
    })
    return () => {
      alive = false
    }
  }, [])
  return info
}

function RenameDialog({ current, onClose }: { current: string; onClose: () => void }) {
  const { run } = useWorkspace()
  const [name, setName] = useState(current)
  const [error, setError] = useState<string>()
  const [saving, setSaving] = useState(false)
  const submit = async () => {
    const check = validateWorkspaceName(name)
    if (!check.ok) return setError(check.error)
    setSaving(true)
    const r = await run((ctx) => renameWorkspace(ctx, name), { success: '이름을 바꿨습니다' })
    setSaving(false)
    if (r.ok) onClose()
    else if (r.fields?.name) setError(r.fields.name)
  }
  return (
    <Modal
      title="관리 공간 이름 바꾸기"
      size="sm"
      onClose={onClose}
      onSubmit={() => void submit()}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button type="submit" variant="primary" disabled={saving}>
            저장
          </Button>
        </>
      }
    >
      <TextField
        label="공간 이름"
        name="workspaceName"
        required
        maxLength={WORKSPACE_NAME_MAX}
        value={name}
        error={error}
        onChange={(e) => {
          setName(e.target.value)
          setError(undefined)
        }}
      />
    </Modal>
  )
}

/** 백업·복구 (R-12): 마지막 백업, 백업 뒤 변경, 예상 크기, 만들기·복구 */
function BackupCard() {
  const snap = useSnapshot()
  const { today, repo, refresh } = useWorkspace()
  const status = backupStatus(snap, today)
  const estimate = useMemo(() => estimateBackupBytes(snap), [snap])
  const exporter = useBackupExport()
  const [restoring, setRestoring] = useState(false)
  return (
    <SectionCard
      title="백업·복구"
      icon={<DatabaseBackup className="size-5 text-brand-600" aria-hidden />}
      description="모든 기록과 첨부 파일을 JSON 파일 하나로 내려받고, 그 파일로 되살립니다."
    >
      <dl className="divide-y divide-line">
        <InfoRow label="마지막 백업">
          <span className="flex flex-wrap items-center gap-2" data-testid="last-backup">
            {status.lastBackupAt ? formatTimestamp(status.lastBackupAt) : '아직 없음'}
            {status.changedSinceBackup && <Badge tone="amber">{status.lastBackupAt ? '백업 뒤 바뀐 내용 있음' : '백업 필요'}</Badge>}
          </span>
        </InfoRow>
        {status.lastRestoreAt && <InfoRow label="마지막 복구">{formatTimestamp(status.lastRestoreAt)}</InfoRow>}
        <InfoRow label="예상 크기">
          <span data-testid="backup-estimate">
            약 {formatBytes(estimate)}
            <span className="font-normal text-stone-500"> · 첨부 {snap.attachments.length}개 포함</span>
          </span>
        </InfoRow>
      </dl>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          variant="primary"
          onClick={() => void exporter.exportBackup()}
          disabled={exporter.busy}
          icon={exporter.busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}
        >
          {exportButtonLabel(exporter, '백업 파일 만들기')}
        </Button>
        <Button onClick={() => setRestoring(true)} icon={<ArchiveRestore className="size-4" aria-hidden />}>
          백업 파일로 복구
        </Button>
      </div>
      <p className="mt-3 text-[13px] leading-relaxed text-stone-500">
        백업 파일은 암호화되지 않습니다. 영수증·보증서 같은 첨부가 그대로 들어 있으니 믿을 수 있는 곳에만 보관하세요.
      </p>
      {restoring && repo && (
        <RestoreDialog
          current={snap}
          repo={repo}
          kind={snap.workspace.kind}
          onClose={() => setRestoring(false)}
          onRestored={async () => {
            releaseAllTabUrls()
            await refresh()
          }}
        />
      )}
    </SectionCard>
  )
}

export function SettingsPage() {
  const snap = useSnapshot()
  const storage = useStorageInfo()
  const [renaming, setRenaming] = useState(false)
  const counts = [
    ['물건', snap.products.length],
    ['일정', snap.deadlines.length],
    ['수리·교환 기록', snap.cases.length],
    ['첨부 파일', snap.attachments.length],
  ] as const

  return (
    <>
      <PageHeader title="설정·데이터" subtitle="백업 파일을 만들거나 복구하고, 데이터가 어디에 어떻게 저장되는지 확인합니다." />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {FEATURES.backup && <BackupCard />}
        <SectionCard title="내 저장 공간" icon={<Database className="size-5 text-brand-600" aria-hidden />}>
          <dl className="divide-y divide-line">
            <InfoRow label="이름">
              <span className="flex flex-wrap items-center gap-2">
                <span data-testid="workspace-name">{snap.workspace.name}</span>
                <Button size="sm" variant="ghost" onClick={() => setRenaming(true)} icon={<Pencil className="size-3.5" aria-hidden />}>
                  이름 바꾸기
                </Button>
              </span>
            </InfoRow>
            <InfoRow label="만든 날">{formatTimestamp(snap.workspace.createdAt)}</InfoRow>
            <InfoRow label="마지막 변경">{snap.activity.lastModifiedAt ? formatTimestamp(snap.activity.lastModifiedAt) : '변경 없음'}</InfoRow>
            {counts.map(([label, n]) => (
              <InfoRow key={label} label={label}>
                {n}개
              </InfoRow>
            ))}
          </dl>
        </SectionCard>

        <SectionCard title="브라우저 저장소" icon={<HardDrive className="size-5 text-brand-600" aria-hidden />}>
          <dl className="divide-y divide-line">
            <InfoRow label="사용량">
              {storage?.usage != null ? `${formatBytes(storage.usage)}${storage.quota ? ` / 최대 약 ${formatBytes(storage.quota)}` : ''}` : '확인할 수 없음'}
            </InfoRow>
            <InfoRow label="자동 삭제 방지">
              {storage?.persisted === true ? (
                <Badge tone="green">
                  <ShieldCheck className="size-3.5" aria-hidden />
                  설정됨
                </Badge>
              ) : storage?.persisted === false ? (
                <Badge tone="amber">브라우저가 허용하지 않음</Badge>
              ) : (
                '확인할 수 없음'
              )}
            </InfoRow>
          </dl>
          <p className="mt-3 text-[13px] leading-relaxed text-stone-500">
            저장 공간이 부족하면 브라우저가 사이트 데이터를 지울 수 있습니다. ‘자동 삭제 방지’가 설정되지 않았다면 백업을 자주 만들어 두세요.
          </p>
        </SectionCard>

        <SectionCard title="데이터 저장 안내" icon={<Info className="size-5 text-brand-600" aria-hidden />}>
          <ul className="list-disc space-y-1.5 pl-5 text-[15px] leading-relaxed text-stone-700">
            <li>모든 기록과 첨부 파일은 이 기기의 이 브라우저 안에만 저장됩니다. 서버로 전송하지 않습니다.</li>
            <li>다른 브라우저나 다른 PC에서는 보이지 않습니다. 옮기려면 백업 파일을 사용합니다.</li>
            <li>브라우저의 ‘인터넷 사용 기록 삭제’에서 쿠키 및 사이트 데이터를 지우면 함께 삭제됩니다.</li>
            <li>시크릿(InPrivate) 창에서는 창을 닫으면 데이터가 사라집니다.</li>
          </ul>
        </SectionCard>
      </div>
      {renaming && <RenameDialog current={snap.workspace.name} onClose={() => setRenaming(false)} />}
    </>
  )
}
