// 첨부 자료 올리기·정보 수정·미리 보기 대화상자와 동작 훅 (TC-09)
import { Download, Pencil, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useSnapshot, useWorkspace } from '../../app/WorkspaceContext'
import { ATTACHMENT_NOTE_MAX, totalBytes } from '../../domain/attachments'
import { formatDate, localDateOfTimestamp } from '../../domain/dates'
import { describeError } from '../../domain/errors'
import { openModeOf } from '../../domain/files'
import { ATTACHMENT_KIND_LABEL, CASE_TYPE_LABEL, formatBytes } from '../../domain/labels'
import type { Attachment, AttachmentKind } from '../../domain/types'
import type { FieldErrors } from '../../domain/validation'
import { addAttachments, deleteAttachment, loadAttachmentBlob, updateAttachment } from '../../services/attachmentService'
import { formatLabel } from '../components/attachments'
import { Button } from '../components/Button'
import { downloadBlob, releaseTabUrl, storageShortage, tabUrlFor } from '../components/fileActions'
import { FilePicker, KindField, defaultKind, selectedFiles, useDuplicates, usePendingFiles } from '../components/FilePicker'
import { SelectField, TextAreaField, focusFirstError } from '../components/fields'
import { Modal, askConfirm } from '../components/Modal'
import { toast } from '../components/toast'

export interface UploadTarget {
  /** 없으면(보관함) 대화상자에서 물건을 고른다 */
  productId?: string
  caseId?: string
}

const UPLOAD_FIELD_ORDER = ['productId', 'files', 'kind', 'note']

/** 파일 n개 저장 안내. 올리지 않은 파일이 있으면 함께 알린다 */
export function savedFilesMessage(saved: number, skipped: number): string {
  return skipped > 0 ? `파일 ${saved}개를 저장했습니다 (${skipped}개는 올리지 않음)` : `파일 ${saved}개를 저장했습니다`
}

function UploadDialog({ target, onClose }: { target: UploadTarget; onClose: () => void }) {
  const snap = useSnapshot()
  const { run } = useWorkspace()
  const pending = usePendingFiles()
  const fixedProduct = !!target.productId
  const [productId, setProductId] = useState(target.productId ?? '')
  const [caseId, setCaseId] = useState(target.caseId ?? '')
  const serviceCase = caseId ? snap.cases.find((c) => c.id === caseId) : undefined
  const [kind, setKind] = useState<AttachmentKind>(() => defaultKind({ caseType: serviceCase?.type }))
  const [kindTouched, setKindTouched] = useState(false)
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saving, setSaving] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const duplicates = useDuplicates(pending.items, productId || null)
  const files = selectedFiles(pending.items, duplicates)
  const skipped = pending.items.length - files.length

  const products = useMemo(() => [...snap.products].sort((a, b) => a.name.localeCompare(b.name, 'ko')), [snap.products])
  const product = snap.products.find((p) => p.id === productId)
  const productCases = useMemo(() => snap.cases.filter((c) => c.productId === productId), [snap.cases, productId])

  // 파일을 고르면 '올릴 파일' 오류는 사라진다
  const fileCount = pending.items.length
  useEffect(() => {
    if (fileCount > 0) setErrors(({ files: _f, ...rest }) => rest)
  }, [fileCount])

  const show = (errs: FieldErrors) => {
    setErrors(errs)
    requestAnimationFrame(() => focusFirstError(bodyRef.current, UPLOAD_FIELD_ORDER, errs))
  }

  const submit = async () => {
    const errs: FieldErrors = {}
    if (!productId) errs.productId = '파일을 둘 물건을 고르세요'
    if (pending.busy) errs.files = '파일을 확인하고 있습니다. 잠시 뒤 다시 눌러 주세요.'
    else if (files.length === 0)
      errs.files = pending.items.length === 0 ? '올릴 파일을 고르세요' : '올릴 수 있는 파일이 없습니다. 목록의 안내를 확인해 주세요.'
    if (note.length > ATTACHMENT_NOTE_MAX) errs.note = `메모는 ${ATTACHMENT_NOTE_MAX}자 이하로 입력하세요`
    if (Object.keys(errs).length) return show(errs)
    setSaving(true)
    const shortage = await storageShortage(totalBytes(files.map((f) => ({ fileSize: f.size }))))
    if (shortage) {
      setSaving(false)
      return show({ files: shortage })
    }
    const r = await run((ctx) => addAttachments(ctx, { productId, caseId: caseId || undefined }, files, { kind, note }), {
      success: savedFilesMessage(files.length, skipped),
    })
    setSaving(false)
    if (!r.ok) return r.fields && show(r.fields)
    onClose()
  }

  return (
    <Modal
      title={serviceCase && fixedProduct ? '관리 건에 파일 추가' : '파일 추가'}
      size="lg"
      onClose={onClose}
      onSubmit={() => !saving && void submit()}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button type="submit" variant="primary" disabled={saving || pending.busy}>
            {pending.busy ? '확인 중…' : files.length > 0 ? `${files.length}개 저장` : '저장'}
          </Button>
        </>
      }
    >
      <div ref={bodyRef} className="space-y-4">
        {fixedProduct ? (
          <p className="text-sm text-stone-600">
            {serviceCase ? (
              <>
                관리 건: <strong className="text-ink">{serviceCase.title}</strong> ({product?.name})
              </>
            ) : (
              <>
                물건: <strong className="text-ink">{product?.name}</strong>
              </>
            )}
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label="물건"
              name="productId"
              required
              value={productId}
              error={errors.productId}
              onChange={(e) => {
                setProductId(e.target.value)
                setCaseId('')
                if (!kindTouched) setKind(defaultKind())
                if (errors.productId) setErrors(({ productId: _p, ...rest }) => rest)
              }}
            >
              <option value="">물건 고르기</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="관리 건 (선택)"
              name="caseId"
              value={caseId}
              disabled={productCases.length === 0}
              hint={productId && productCases.length === 0 ? '이 물건에는 관리 건이 없습니다' : undefined}
              onChange={(e) => {
                const id = e.target.value
                setCaseId(id)
                if (!kindTouched) setKind(defaultKind({ caseType: snap.cases.find((c) => c.id === id)?.type }))
              }}
            >
              <option value="">물건에만 두기</option>
              {productCases.map((c) => (
                <option key={c.id} value={c.id}>
                  {CASE_TYPE_LABEL[c.type]} · {c.title}
                </option>
              ))}
            </SelectField>
          </div>
        )}
        <FilePicker pending={pending} productId={productId || null} error={errors.files} />
        <KindField
          value={kind}
          error={errors.kind}
          onChange={(k) => {
            setKind(k)
            setKindTouched(true)
          }}
        />
        <TextAreaField
          label="메모 (선택)"
          name="note"
          rows={2}
          maxLength={ATTACHMENT_NOTE_MAX}
          value={note}
          error={errors.note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="예: 온라인 주문 영수증, 보증 기간 2년 표기"
          hint={pending.items.length > 1 ? '고른 파일 모두에 같은 종류·메모가 붙습니다.' : undefined}
        />
      </div>
    </Modal>
  )
}

function EditAttachmentDialog({ attachment, onClose, onDelete }: { attachment: Attachment; onClose: () => void; onDelete: (a: Attachment) => void }) {
  const { run } = useWorkspace()
  const [kind, setKind] = useState<AttachmentKind>(attachment.kind)
  const [note, setNote] = useState(attachment.note)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saving, setSaving] = useState(false)

  const submit = async () => {
    setSaving(true)
    const r = await run((ctx) => updateAttachment(ctx, attachment.id, { kind, note }))
    setSaving(false)
    if (!r.ok) return r.fields && setErrors(r.fields)
    toast.success(r.value.changed ? '첨부 정보를 수정했습니다' : '변경된 내용이 없습니다')
    onClose()
  }

  return (
    <Modal
      title="첨부 정보 수정"
      onClose={onClose}
      onSubmit={() => !saving && void submit()}
      footer={
        <>
          <Button variant="danger" className="mr-auto" onClick={() => onDelete(attachment)} icon={<Trash2 className="size-4" aria-hidden />}>
            삭제
          </Button>
          <Button onClick={onClose}>취소</Button>
          <Button type="submit" variant="primary" disabled={saving}>
            저장
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="break-all text-sm text-stone-600">
          <strong className="text-ink">{attachment.fileName}</strong> · {formatLabel(attachment)} · {formatBytes(attachment.fileSize)}
        </p>
        <KindField value={kind} error={errors.kind} onChange={setKind} />
        <TextAreaField
          label="메모"
          name="note"
          rows={3}
          maxLength={ATTACHMENT_NOTE_MAX}
          value={note}
          error={errors.note}
          onChange={(e) => setNote(e.target.value)}
          hint="파일 이름과 내용은 바꿀 수 없습니다. 다른 파일이 필요하면 새로 올리세요."
        />
      </div>
    </Modal>
  )
}

function PreviewDialog({
  attachment,
  url,
  onClose,
  onDownload,
  onEdit,
}: {
  attachment: Attachment
  url: string
  onClose: () => void
  onDownload: () => void
  onEdit: () => void
}) {
  const [broken, setBroken] = useState(false)
  return (
    <Modal
      title={attachment.fileName}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <Button className="mr-auto" onClick={onEdit} icon={<Pencil className="size-4" aria-hidden />}>
            정보 수정
          </Button>
          <Button variant="primary" onClick={onDownload} icon={<Download className="size-4" aria-hidden />}>
            내려받기
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {broken ? (
          <p className="rounded-xl bg-amber-50 px-4 py-6 text-center text-sm text-amber-900">
            이 브라우저에서 그림을 표시하지 못했습니다. 내려받아서 확인해 주세요.
          </p>
        ) : (
          <img
            src={url}
            alt={`${attachment.fileName} 미리 보기`}
            className="mx-auto max-h-[60dvh] w-auto max-w-full rounded-lg bg-stone-100 object-contain"
            data-testid="attachment-preview"
            onError={() => setBroken(true)}
          />
        )}
        <p className="text-[13px] text-stone-500">
          {ATTACHMENT_KIND_LABEL[attachment.kind]} · {formatLabel(attachment)} · {formatBytes(attachment.fileSize)} ·{' '}
          {formatDate(localDateOfTimestamp(attachment.createdAt), false)} 추가
        </p>
        {attachment.note && <p className="whitespace-pre-line text-sm text-stone-700">{attachment.note}</p>}
      </div>
    </Modal>
  )
}

type DialogState =
  | { kind: 'upload'; target: UploadTarget }
  | { kind: 'edit'; attachment: Attachment }
  | { kind: 'preview'; attachment: Attachment; url: string }

export interface AttachmentActions {
  upload(target?: UploadTarget): void
  open(attachment: Attachment): void
  download(attachment: Attachment): void
  edit(attachment: Attachment): void
  /** 확인 후 삭제. 지웠으면 true */
  remove(attachment: Attachment): Promise<boolean>
  dialogs: ReactNode
}

/** 첨부 동작. 물건 상세·관리 건·보관함·타임라인이 같은 동작을 쓴다 */
export function useAttachmentActions(): AttachmentActions {
  const { run, repo, snapshot } = useWorkspace()
  const [state, setState] = useState<DialogState | null>(null)
  const close = useCallback(() => setState(null), [])

  // 미리 보기 URL은 대화상자를 닫거나 다른 파일을 열면 정리한다
  const previewUrl = state?.kind === 'preview' ? state.url : null
  useEffect(() => {
    if (!previewUrl) return
    return () => URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  const load = useCallback(
    async (a: Attachment): Promise<Blob | null> => {
      if (!repo) return null
      try {
        return await loadAttachmentBlob(repo, a)
      } catch (e) {
        toast.error(describeError(e))
        return null
      }
    },
    [repo],
  )

  const download = useCallback(
    async (a: Attachment) => {
      const blob = await load(a)
      if (blob) downloadBlob(blob, a.fileName)
    },
    [load],
  )

  const open = useCallback(
    async (a: Attachment) => {
      const mode = openModeOf(a.fileType)
      if (mode === 'DOWNLOAD') return download(a)
      if (mode === 'PREVIEW') {
        const blob = await load(a)
        if (blob) setState({ kind: 'preview', attachment: a, url: URL.createObjectURL(blob) })
        return
      }
      // PDF를 화면에 띄울 수 없는 브라우저(휴대폰, 'PDF 바로 내려받기' 설정)에서는 원래 이름으로 내려받는다
      if (navigator.pdfViewerEnabled === false) return download(a)
      // 팝업 차단을 피하려고 누른 즉시 빈 탭을 열고, 파일을 읽은 뒤 그 탭에 띄운다
      const win = window.open('', '_blank')
      const blob = await load(a)
      if (!blob) {
        win?.close()
        return
      }
      const url = tabUrlFor(a.fileRef, blob)
      if (win && !win.closed) {
        win.opener = null
        win.location.href = url
      } else {
        downloadBlob(blob, a.fileName)
        toast.info('새 탭을 열 수 없어 파일을 내려받았습니다. 팝업 차단 설정을 확인해 주세요.')
      }
    },
    [download, load],
  )

  const remove = useCallback(
    async (a: Attachment) => {
      setState(null)
      const records = snapshot ? snapshot.events.filter((e) => e.type !== 'ATTACHMENT_ADDED' && e.attachmentIds.includes(a.id)).length : 0
      const ok = await askConfirm({
        title: '첨부 파일을 삭제할까요?',
        danger: true,
        confirmLabel: '삭제',
        message: (
          <>
            <p>
              <strong className="break-all">{a.fileName}</strong>({formatBytes(a.fileSize)}) 파일을 삭제합니다. 삭제한 뒤에는 되돌릴 수 없으니, 필요하면 먼저 내려받아
              두세요.
            </p>
            {records > 0 && <p className="text-sm text-stone-600">이 파일이 붙은 기록 {records}개에서도 빠집니다. 기록 내용은 그대로 남습니다.</p>}
          </>
        ),
      })
      if (!ok) return false
      const r = await run((ctx) => deleteAttachment(ctx, a.id), { success: '첨부 파일을 삭제했습니다' })
      if (r.ok) releaseTabUrl(a.fileRef)
      return r.ok
    },
    [run, snapshot],
  )

  let dialogs: ReactNode = null
  if (state?.kind === 'upload') dialogs = <UploadDialog target={state.target} onClose={close} />
  else if (state?.kind === 'edit') dialogs = <EditAttachmentDialog attachment={state.attachment} onClose={close} onDelete={(a) => void remove(a)} />
  else if (state?.kind === 'preview')
    dialogs = (
      <PreviewDialog
        attachment={state.attachment}
        url={state.url}
        onClose={close}
        onDownload={() => void download(state.attachment)}
        onEdit={() => setState({ kind: 'edit', attachment: state.attachment })}
      />
    )

  return {
    upload: (target = {}) => setState({ kind: 'upload', target }),
    open: (a) => void open(a),
    download: (a) => void download(a),
    edit: (a) => setState({ kind: 'edit', attachment: a }),
    remove,
    dialogs,
  }
}
