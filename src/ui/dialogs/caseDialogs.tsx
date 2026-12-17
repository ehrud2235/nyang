// 관리 건 만들기·정보 수정·상태 변경·삭제, 사건·상담 기록 대화상자와 동작 훅
import { Paperclip, Trash2, X } from 'lucide-react'
import { useCallback, useRef, useState, type ReactNode } from 'react'
import { navigate } from '../../app/router'
import { useSnapshot, useWorkspace } from '../../app/WorkspaceContext'
import { CREATABLE_STATUSES, isClosedStatus } from '../../domain/cases'
import { formatDate } from '../../domain/dates'
import { withJosa } from '../../domain/korean'
import { CASE_STATUS_LABEL, CASE_TYPE_LABEL } from '../../domain/labels'
import { CASE_STATUSES, CASE_TYPES, type AttachmentKind, type CaseStatus, type CaseType, type ServiceCase, type TimelineEvent } from '../../domain/types'
import {
  caseToForm,
  emptyCaseForm,
  validateCase,
  validateRecord,
  type CaseFormValues,
  type FieldErrors,
  type RecordValues,
  type StatusChangeValues,
} from '../../domain/validation'
import {
  canResolveReturnDeadlines,
  changeCaseStatus,
  createCase,
  deleteCase,
  lastStatusChangeDate,
  openReturnDeadlines,
  summarizeCaseDeletion,
  updateCase,
} from '../../services/caseService'
import { addRecord, deleteRecord, recordToValues, updateRecord, type RecordTarget } from '../../services/recordService'
import { Button } from '../components/Button'
import { AttachFilesField, attachProblem, defaultKind, selectedFiles, skippedNote, useDuplicates, usePendingFiles } from '../components/FilePicker'
import { DateField, MoneyField, SelectField, TextAreaField, TextField, focusFirstError } from '../components/fields'
import { Modal, askConfirm } from '../components/Modal'
import { toast } from '../components/toast'

const CREATE_TITLE: Record<CaseType, string> = {
  RETURN: '반품 신청 기록',
  EXCHANGE: '교환 신청 기록',
  REPAIR: '수리 접수',
  INQUIRY: '문의 기록',
  OTHER: '관리 건 만들기',
}

const TITLE_PLACEHOLDER: Record<CaseType, string> = {
  RETURN: '예: 색상 불량으로 반품',
  EXCHANGE: '예: 불량 화소로 교환',
  REPAIR: '예: 화면 깜빡임 수리',
  INQUIRY: '예: 설정 방법 문의',
  OTHER: '예: 부품 주문',
}

/** 반품·교환 가능 여부는 판매처 정책에 따른다는 안내 (POL-01) */
const TYPE_NOTE: Partial<Record<CaseType, string>> = {
  RETURN: '반품 가능 여부와 비용은 판매처 정책을 따릅니다. 이 기록은 진행 상황을 정리하는 용도입니다.',
  EXCHANGE: '교환 가능 여부와 비용은 판매처 정책을 따릅니다. 이 기록은 진행 상황을 정리하는 용도입니다.',
}

const CASE_FIELD_ORDER = ['type', 'title', 'status', 'openedDate', 'counterparty', 'referenceNumber', 'cost', 'description']

function CheckOption({ checked, onChange, title, help, testId }: { checked: boolean; onChange: (v: boolean) => void; title: ReactNode; help: ReactNode; testId?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-stone-50 px-3 py-3 text-[15px]" data-testid={testId}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-1 size-4 shrink-0 accent-brand-600" />
      <span>
        <span className="font-semibold">{title}</span>
        <span className="mt-0.5 block text-[13px] leading-relaxed text-stone-600">{help}</span>
      </span>
    </label>
  )
}

/** 반품 마감일 처리 선택지의 제목: "반품 마감일(12.20)을 '처리 완료'로 표시" */
function returnDeadlineLabel(dueDates: string[]): string {
  const dates = dueDates.map((d) => formatDate(d, false)).join(', ')
  return `반품 마감일(${dates})을 '처리 완료'로 표시`
}

function CaseFormDialog({ productId, type, existing, onClose }: { productId: string; type: CaseType; existing?: ServiceCase; onClose: () => void }) {
  const snap = useSnapshot()
  const { run, today } = useWorkspace()
  const [values, setValues] = useState<CaseFormValues>(() => (existing ? caseToForm(existing) : emptyCaseForm(type, today)))
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saving, setSaving] = useState(false)
  const [resolveReturns, setResolveReturns] = useState(true)
  const bodyRef = useRef<HTMLDivElement>(null)
  const product = snap.products.find((p) => p.id === productId)
  const currentType = (CASE_TYPES as readonly string[]).includes(values.type) ? (values.type as CaseType) : type
  const openReturns = existing ? [] : openReturnDeadlines(snap, productId)
  const offerResolve = openReturns.length > 0 && canResolveReturnDeadlines(currentType, values.status as CaseStatus)

  const setValue = (key: keyof CaseFormValues, value: string) => {
    setValues((v) => ({ ...v, [key]: value }))
    if (errors[key]) setErrors(({ [key]: _x, ...rest }) => rest)
  }
  const set = (key: keyof CaseFormValues) => (e: { target: { value: string } }) => setValue(key, e.target.value)
  const show = (errs: FieldErrors) => {
    setErrors(errs)
    requestAnimationFrame(() => focusFirstError(bodyRef.current, CASE_FIELD_ORDER, errs))
  }

  const submit = async () => {
    const check = existing ? validateCase({ ...values, status: existing.status }, today, [existing.status]) : validateCase(values, today, CREATABLE_STATUSES)
    if (!check.ok) return show(check.errors)
    setSaving(true)
    if (existing) {
      const r = await run((ctx) => updateCase(ctx, existing.id, values))
      setSaving(false)
      if (!r.ok) return r.fields && show(r.fields)
      toast.success(r.value.changed.length ? '관리 건 정보를 수정했습니다' : '변경된 내용이 없습니다')
      onClose()
    } else {
      const resolving = offerResolve && resolveReturns
      const r = await run((ctx) => createCase(ctx, productId, values, { resolveReturnDeadlines: resolving }), {
        success: `${CASE_TYPE_LABEL[currentType]} 건을 만들었습니다${resolving ? ' · 반품 마감일을 처리 완료로 표시했습니다' : ''}`,
      })
      setSaving(false)
      if (!r.ok) return r.fields && show(r.fields)
      onClose()
      navigate({ name: 'case', id: r.value.id })
    }
  }

  return (
    <Modal
      title={existing ? '관리 건 정보 수정' : CREATE_TITLE[currentType]}
      onClose={onClose}
      onSubmit={() => !saving && void submit()}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {existing ? '저장' : '만들기'}
          </Button>
        </>
      }
    >
      <div ref={bodyRef} className="space-y-4">
        {product && (
          <p className="text-sm text-stone-600">
            물건: <strong className="text-ink">{product.name}</strong>
          </p>
        )}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <SelectField label="종류" name="type" required value={values.type} error={errors.type} onChange={set('type')}>
            {CASE_TYPES.map((t) => (
              <option key={t} value={t}>
                {CASE_TYPE_LABEL[t]}
              </option>
            ))}
          </SelectField>
          {existing ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold text-stone-700">상태</span>
              <p className="flex h-11 items-center text-[15px] text-stone-600">
                {CASE_STATUS_LABEL[existing.status]} <span className="ml-1.5 text-[13px] text-stone-500">(상태 변경에서 바꿉니다)</span>
              </p>
            </div>
          ) : (
            <SelectField label="현재 상태" name="status" required value={values.status} error={errors.status} onChange={set('status')}>
              {CREATABLE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {CASE_STATUS_LABEL[s]}
                </option>
              ))}
            </SelectField>
          )}
        </div>
        <TextField
          label="제목"
          name="title"
          required
          maxLength={80}
          value={values.title}
          error={errors.title}
          onChange={set('title')}
          placeholder={TITLE_PLACEHOLDER[currentType]}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <DateField
            label="시작일"
            name="openedDate"
            required
            max={today}
            value={values.openedDate}
            error={errors.openedDate}
            onChange={set('openedDate')}
            hint="접수했거나 준비를 시작한 날짜"
          />
          <TextField
            label="접수처·상대방"
            name="counterparty"
            maxLength={60}
            value={values.counterparty}
            error={errors.counterparty}
            onChange={set('counterparty')}
            placeholder="예: 서비스센터, 판매자"
          />
        </div>
        {offerResolve && (
          <CheckOption
            testId="resolve-returns"
            checked={resolveReturns}
            onChange={setResolveReturns}
            title={returnDeadlineLabel(openReturns.map((d) => d.dueDate))}
            help="신청을 마쳤으면 마감 알림을 멈춥니다. 시작일 날짜로 처리 기록이 남습니다."
          />
        )}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label="접수번호"
            name="referenceNumber"
            maxLength={60}
            autoComplete="off"
            value={values.referenceNumber}
            error={errors.referenceNumber}
            onChange={set('referenceNumber')}
          />
          <MoneyField
            label="비용"
            name="cost"
            value={values.cost}
            error={errors.cost}
            onChange={(v) => setValue('cost', v)}
            placeholder="예: 45,000"
            hint="정해진 비용이 있으면 입력하세요. 완료할 때 기록해도 됩니다."
          />
        </div>
        <TextAreaField
          label="설명"
          name="description"
          rows={3}
          maxLength={2000}
          value={values.description}
          error={errors.description}
          onChange={set('description')}
          placeholder="증상, 요청한 내용 등"
        />
        {TYPE_NOTE[currentType] && <p className="rounded-xl bg-stone-50 px-3 py-2.5 text-[13px] leading-relaxed text-stone-600">{TYPE_NOTE[currentType]}</p>}
      </div>
    </Modal>
  )
}

/** 상태 변경에서 고를 수 있는 상태 (준비 중으로 되돌리지는 않는다) */
const TARGET_STATUSES = CASE_STATUSES.filter((s) => s !== 'DRAFT')

function suggestedNext(status: CaseStatus): CaseStatus {
  switch (status) {
    case 'DRAFT':
      return 'SUBMITTED'
    case 'SUBMITTED':
    case 'WAITING':
      return 'IN_PROGRESS'
    case 'IN_PROGRESS':
      return 'COMPLETED'
    default:
      return 'IN_PROGRESS'
  }
}

const NOTE_PLACEHOLDER: Record<CaseStatus, string> = {
  DRAFT: '',
  SUBMITTED: '예: 서비스센터 방문 접수',
  WAITING: '예: 부품 입고 대기, 판매자 회신 대기',
  IN_PROGRESS: '예: 수리 시작 안내 받음',
  COMPLETED: '예: 메인보드 교체, 무상 처리',
  REJECTED: '예: 보증 대상 아님 안내 받음',
  CANCELLED: '예: 증상이 사라져 접수 취소',
}

function StatusDialog({ serviceCase, onClose }: { serviceCase: ServiceCase; onClose: () => void }) {
  const snap = useSnapshot()
  const { run, today } = useWorkspace()
  const [values, setValues] = useState<StatusChangeValues>({ status: suggestedNext(serviceCase.status), date: today, note: '', cost: '' })
  const [markReturned, setMarkReturned] = useState(true)
  const [resolveReturns, setResolveReturns] = useState(true)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saving, setSaving] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const pending = usePendingFiles()
  const [kind, setKind] = useState<AttachmentKind>(() => defaultKind({ caseType: serviceCase.type }))
  const files = selectedFiles(pending.items, useDuplicates(pending.items, serviceCase.productId))
  const product = snap.products.find((p) => p.id === serviceCase.productId)
  const lastChange = lastStatusChangeDate(snap, serviceCase.id)
  const minDate = lastChange && lastChange > serviceCase.openedDate ? lastChange : serviceCase.openedDate
  const target = values.status as CaseStatus
  const offerReturned = serviceCase.type === 'RETURN' && target === 'COMPLETED' && !!product && product.status !== 'RETURNED'
  const openReturns = openReturnDeadlines(snap, serviceCase.productId)
  const offerResolve = openReturns.length > 0 && canResolveReturnDeadlines(serviceCase.type, target)
  const reopening = isClosedStatus(serviceCase.status) && !isClosedStatus(target)

  const set = (key: keyof StatusChangeValues, value: string) => {
    setValues((v) => ({ ...v, [key]: value }))
    if (errors[key]) setErrors(({ [key]: _x, ...rest }) => rest)
  }

  const submit = async () => {
    setSaving(true)
    const problem = await attachProblem(pending, files)
    if (problem) {
      setSaving(false)
      return setErrors({ files: problem })
    }
    const label = CASE_STATUS_LABEL[target] ?? ''
    const options = {
      markProductReturned: offerReturned && markReturned,
      resolveReturnDeadlines: offerResolve && resolveReturns,
      ...(files.length > 0 ? { attach: { files, kind } } : {}),
    }
    const extra = [
      options.resolveReturnDeadlines && '반품 마감일 처리 완료',
      options.markProductReturned && "물건 '반품 완료'",
      files.length > 0 && `파일 ${files.length}개 첨부`,
    ]
      .filter(Boolean)
      .join(', ')
    const r = await run((ctx) => changeCaseStatus(ctx, serviceCase.id, values, options), {
      success: `상태를 ${withJosa(`'${label}'`, '으로/로')} 바꿨습니다${extra ? ` · ${extra}` : ''}${skippedNote(pending, files)}`,
    })
    setSaving(false)
    if (r.ok) return onClose()
    if (r.fields) {
      setErrors(r.fields)
      requestAnimationFrame(() => focusFirstError(bodyRef.current, ['status', 'date', 'note', 'cost', 'files'], r.fields ?? {}))
    }
  }

  return (
    <Modal
      title="상태 변경"
      onClose={onClose}
      onSubmit={() => !saving && void submit()}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button type="submit" variant="primary" disabled={saving || pending.busy}>
            {reopening ? '다시 열기' : '변경'}
          </Button>
        </>
      }
    >
      <div ref={bodyRef} className="space-y-4">
        <p className="text-sm text-stone-600">
          <strong className="text-ink">{serviceCase.title}</strong> · 지금 상태: <strong className="text-ink">{CASE_STATUS_LABEL[serviceCase.status]}</strong>
        </p>
        <fieldset data-field="status" aria-describedby={errors.status ? 'status-err' : undefined}>
          <legend className="text-sm font-semibold text-stone-700">
            바꿀 상태
            <span className="ml-1 text-red-600" aria-hidden="true">
              *
            </span>
          </legend>
          <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {TARGET_STATUSES.filter((s) => s !== serviceCase.status).map((s) => (
              <label
                key={s}
                className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-[15px] transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand-100 ${
                  values.status === s ? 'border-brand-500 bg-brand-50 font-semibold text-brand-800' : 'border-line bg-white hover:bg-stone-50'
                }`}
              >
                <input type="radio" name="status" value={s} checked={values.status === s} onChange={() => set('status', s)} className="size-4 accent-brand-600" />
                {CASE_STATUS_LABEL[s]}
              </label>
            ))}
          </div>
          {errors.status && (
            <p id="status-err" className="mt-1.5 text-sm text-red-700">
              {errors.status}
            </p>
          )}
        </fieldset>
        <DateField
          label={isClosedStatus(target) ? '종료한 날짜' : '날짜'}
          name="date"
          required
          min={minDate}
          max={today}
          value={values.date}
          error={errors.date}
          onChange={(e) => set('date', e.target.value)}
        />
        <TextAreaField
          label="메모"
          name="note"
          rows={2}
          maxLength={1000}
          value={values.note}
          error={errors.note}
          onChange={(e) => set('note', e.target.value)}
          placeholder={NOTE_PLACEHOLDER[target] || undefined}
        />
        {target === 'COMPLETED' && (
          <MoneyField
            label="최종 비용"
            name="cost"
            value={values.cost}
            error={errors.cost}
            onChange={(v) => set('cost', v)}
            hint={serviceCase.cost !== null ? '비워 두면 기존 비용을 그대로 둡니다. 무상이면 0을 입력하세요.' : '무상이면 0을 입력하세요. 모르면 비워 두세요.'}
          />
        )}
        {offerResolve && (
          <CheckOption
            testId="resolve-returns"
            checked={resolveReturns}
            onChange={setResolveReturns}
            title={returnDeadlineLabel(openReturns.map((d) => d.dueDate))}
            help="신청을 마쳤으면 마감 알림을 멈춥니다. 위 날짜로 처리 기록이 남습니다."
          />
        )}
        {offerReturned && (
          <CheckOption
            testId="mark-returned"
            checked={markReturned}
            onChange={setMarkReturned}
            title="물건 상태를 '반품 완료'로 바꾸기"
            help="바꾸면 이 물건의 일정은 대시보드·관리 센터에 표시하지 않습니다. 기록은 그대로 남습니다."
          />
        )}
        <AttachFilesField
          pending={pending}
          productId={serviceCase.productId}
          kind={kind}
          onKind={setKind}
          error={errors.files}
        />
      </div>
    </Modal>
  )
}

function RecordDialog({
  target,
  existing,
  onClose,
  onDelete,
}: {
  target: RecordTarget
  existing?: TimelineEvent
  onClose: () => void
  onDelete?: (e: TimelineEvent) => void
}) {
  const snap = useSnapshot()
  const { run, today } = useWorkspace()
  const [values, setValues] = useState<RecordValues>(() => (existing ? recordToValues(existing) : { date: today, text: '' }))
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saving, setSaving] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const serviceCase = target.caseId ? snap.cases.find((c) => c.id === target.caseId) : undefined
  const product = snap.products.find((p) => p.id === target.productId)
  const pending = usePendingFiles()
  const [kind, setKind] = useState<AttachmentKind>(() => defaultKind({ caseType: serviceCase?.type, record: true }))
  const files = selectedFiles(pending.items, useDuplicates(pending.items, target.productId))
  // 고칠 때: 이미 붙은 파일과, 이 기록에서만 뺄 파일
  const [unlink, setUnlink] = useState<string[]>([])
  const linked = existing ? existing.attachmentIds.map((id) => snap.attachments.find((a) => a.id === id)).filter((a) => a !== undefined) : []

  const set = (key: keyof RecordValues) => (e: { target: { value: string } }) => {
    setValues((v) => ({ ...v, [key]: e.target.value }))
    if (errors[key]) setErrors(({ [key]: _x, ...rest }) => rest)
  }
  const show = (errs: FieldErrors) => {
    setErrors(errs)
    requestAnimationFrame(() => focusFirstError(bodyRef.current, ['date', 'text', 'files'], errs))
  }

  const submit = async () => {
    const check = validateRecord(values, today, serviceCase?.openedDate)
    if (!check.ok) return show(check.errors)
    setSaving(true)
    const problem = await attachProblem(pending, files)
    if (problem) {
      setSaving(false)
      return show({ files: problem })
    }
    const batch = files.length > 0 ? { files, kind } : undefined
    const note = `${files.length > 0 ? ` · 파일 ${files.length}개 첨부` : ''}${skippedNote(pending, files)}`
    if (existing) {
      const r = await run((ctx) => updateRecord(ctx, existing.id, values, { add: batch, unlink }))
      setSaving(false)
      if (!r.ok) return r.fields && show(r.fields)
      toast.success(r.value.changed ? `기록을 수정했습니다${note}` : '변경된 내용이 없습니다')
    } else {
      const r = await run((ctx) => addRecord(ctx, target, values, batch), { success: `기록을 남겼습니다${note}` })
      setSaving(false)
      if (!r.ok) return r.fields && show(r.fields)
    }
    onClose()
  }

  return (
    <Modal
      title={existing ? '기록 수정' : serviceCase ? '상담·처리 기록 추가' : '사건 기록 추가'}
      onClose={onClose}
      onSubmit={() => !saving && void submit()}
      footer={
        <>
          {existing && onDelete && (
            <Button variant="danger" className="mr-auto" onClick={() => onDelete(existing)} icon={<Trash2 className="size-4" aria-hidden />}>
              삭제
            </Button>
          )}
          <Button onClick={onClose}>취소</Button>
          <Button type="submit" variant="primary" disabled={saving || pending.busy}>
            {existing ? '저장' : '기록'}
          </Button>
        </>
      }
    >
      <div ref={bodyRef} className="space-y-4">
        <p className="text-sm text-stone-600">
          {serviceCase ? (
            <>
              관리 건: <strong className="text-ink">{serviceCase.title}</strong>
            </>
          ) : (
            product && (
              <>
                물건: <strong className="text-ink">{product.name}</strong>
              </>
            )
          )}
        </p>
        <DateField
          label="날짜"
          name="date"
          required
          min={serviceCase?.openedDate}
          max={today}
          value={values.date}
          error={errors.date}
          onChange={set('date')}
        />
        <TextAreaField
          label="내용"
          name="text"
          required
          rows={4}
          maxLength={2000}
          value={values.text}
          error={errors.text}
          onChange={set('text')}
          placeholder={serviceCase ? '예: 서비스센터 통화 — 부품 입고까지 3일 걸린다고 안내받음' : '예: 화면 깜빡임 처음 발견'}
          hint="첫 줄이 제목으로 보입니다. 앞으로 할 일은 '할 일'로 등록하세요."
        />
        {linked.length > 0 && (
          <div data-testid="record-attachments">
            <p className="text-sm font-semibold text-stone-700">붙은 파일</p>
            <ul className="mt-1.5 flex flex-wrap gap-1.5">
              {linked
                .filter((a) => !unlink.includes(a.id))
                .map((a) => (
                  <li key={a.id} className="inline-flex max-w-full items-center gap-1 rounded-full bg-stone-100 pl-2.5 text-xs font-semibold text-stone-700">
                    <Paperclip className="size-3.5 shrink-0" aria-hidden />
                    <span className="truncate">{a.fileName}</span>
                    <button
                      type="button"
                      onClick={() => setUnlink((u) => [...u, a.id])}
                      className="grid size-11 shrink-0 place-items-center rounded-full text-stone-500 hover:bg-stone-200 hover:text-ink sm:size-8"
                      aria-label={`${a.fileName} 기록에서 빼기`}
                    >
                      <X className="size-3.5" aria-hidden />
                    </button>
                  </li>
                ))}
            </ul>
            {unlink.length > 0 && (
              <p className="mt-1.5 text-[13px] text-stone-500">
                뺀 파일 {unlink.length}개는 이 기록에서만 빠지고 첨부 자료에는 남습니다.{' '}
                <button type="button" className="font-semibold text-brand-700 hover:underline" onClick={() => setUnlink([])}>
                  되돌리기
                </button>
              </p>
            )}
          </div>
        )}
        <AttachFilesField pending={pending} productId={target.productId} kind={kind} onKind={setKind} error={errors.files} />
      </div>
    </Modal>
  )
}

type DialogState =
  | { kind: 'create'; productId: string; type: CaseType }
  | { kind: 'edit'; serviceCase: ServiceCase }
  | { kind: 'status'; serviceCase: ServiceCase }
  | { kind: 'record'; target: RecordTarget; existing?: TimelineEvent }

export interface CaseActions {
  create(productId: string, type: CaseType): void
  edit(serviceCase: ServiceCase): void
  changeStatus(serviceCase: ServiceCase): void
  /** 확인 후 삭제. 지웠으면 true */
  remove(serviceCase: ServiceCase): Promise<boolean>
  addRecord(target: RecordTarget): void
  editRecord(event: TimelineEvent): void
  removeRecord(event: TimelineEvent): Promise<void>
  dialogs: ReactNode
}

/** 관리 건과 기록 동작. 제품 상세·관리 건·대시보드·관리 센터가 같은 동작을 쓴다 */
export function useCaseActions(): CaseActions {
  const { run, snapshot } = useWorkspace()
  const [state, setState] = useState<DialogState | null>(null)
  const close = useCallback(() => setState(null), [])

  const remove = useCallback(
    async (serviceCase: ServiceCase) => {
      setState(null)
      const s = snapshot ? summarizeCaseDeletion(snapshot, serviceCase.id) : { records: 0, followUps: 0, attachments: 0 }
      const ok = await askConfirm({
        title: '관리 건을 삭제할까요?',
        danger: true,
        confirmLabel: '삭제',
        message: (
          <>
            <p>
              <strong>{serviceCase.title}</strong> 건을 삭제합니다. 삭제한 뒤에는 되돌릴 수 없습니다.
            </p>
            <ul className="list-disc rounded-xl bg-red-50 py-2 pl-8 pr-3 text-sm text-red-800">
              <li>이 건의 기록 {s.records}개 (시작·상태 변경·상담 기록)</li>
              {s.followUps > 0 && <li>후속 일정 {s.followUps}개</li>}
            </ul>
            {s.attachments > 0 && <p className="text-sm text-stone-600">첨부 파일 {s.attachments}개는 지우지 않고 물건에 남겨 둡니다.</p>}
          </>
        ),
      })
      if (!ok) return false
      const r = await run((ctx) => deleteCase(ctx, serviceCase.id), { success: '관리 건을 삭제했습니다' })
      return r.ok
    },
    [run, snapshot],
  )

  const removeRecord = useCallback(
    async (event: TimelineEvent) => {
      setState(null)
      const ok = await askConfirm({
        title: '기록을 삭제할까요?',
        danger: true,
        confirmLabel: '삭제',
        message: (
          <p>
            <strong>{formatDate(event.date)}</strong> &lsquo;{event.title}&rsquo; 기록을 삭제합니다. 삭제한 뒤에는 되돌릴 수 없습니다.
          </p>
        ),
      })
      if (ok) await run((ctx) => deleteRecord(ctx, event.id), { success: '기록을 삭제했습니다' })
    },
    [run],
  )

  let dialogs: ReactNode = null
  if (state?.kind === 'create') dialogs = <CaseFormDialog productId={state.productId} type={state.type} onClose={close} />
  else if (state?.kind === 'edit')
    dialogs = <CaseFormDialog productId={state.serviceCase.productId} type={state.serviceCase.type} existing={state.serviceCase} onClose={close} />
  else if (state?.kind === 'status') dialogs = <StatusDialog serviceCase={state.serviceCase} onClose={close} />
  else if (state?.kind === 'record')
    dialogs = <RecordDialog target={state.target} existing={state.existing} onClose={close} onDelete={(e) => void removeRecord(e)} />

  return {
    create: (productId, type) => setState({ kind: 'create', productId, type }),
    edit: (serviceCase) => setState({ kind: 'edit', serviceCase }),
    changeStatus: (serviceCase) => setState({ kind: 'status', serviceCase }),
    remove,
    addRecord: (target) => setState({ kind: 'record', target }),
    editRecord: (event) => setState({ kind: 'record', target: { productId: event.productId, caseId: event.caseId }, existing: event }),
    removeRecord,
    dialogs,
  }
}
