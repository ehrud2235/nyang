// 일정 추가·수정·처리 대화상자와, 화면들이 함께 쓰는 동작 훅
import { Trash2 } from 'lucide-react'
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { useSnapshot, useWorkspace } from '../../app/WorkspaceContext'
import { isActiveProduct } from '../../domain/deadlines'
import { formatDate } from '../../domain/dates'
import { withJosa } from '../../domain/korean'
import { DEADLINE_SOURCE_LABEL, DEADLINE_TYPE_LABEL } from '../../domain/labels'
import type { Deadline, DeadlineType } from '../../domain/types'
import { DUE_DATE_LABEL, deadlineToForm, emptyDeadlineForm, validateDeadline, type DeadlineFormValues, type FieldErrors } from '../../domain/validation'
import {
  countDeadlineEvents,
  createDeadline,
  deleteDeadline,
  reopenDeadline,
  resolutionLabel,
  resolveDeadline,
  updateDeadline,
} from '../../services/deadlineService'
import { Button } from '../components/Button'
import type { DeadlineActionHandlers } from '../components/deadlines'
import { DateField, SelectField, TextAreaField, TextField, focusFirstError } from '../components/fields'
import { Modal, askConfirm } from '../components/Modal'
import { toast } from '../components/toast'

/** 입력란 아래 안내: 날짜의 출처를 분명히 하고, 계산·판단하지 않음을 알린다 (POL-01~03) */
const POLICY_HINT: Record<DeadlineType, string> = {
  RETURN_DEADLINE: '판매처의 반품·교환 정책에서 확인한 마감일을 입력하세요. 날짜를 계산하거나 반품 가능 여부를 판단하지 않습니다.',
  WARRANTY_END: '보증서나 제조사·판매처 안내에서 확인한 기간을 입력하세요. 보증 조건은 제공처 안내를 따릅니다.',
  MAINTENANCE: '직접 정한 관리 일정입니다.',
  CUSTOM_REMINDER: '판매자 문의, 서류 챙기기처럼 직접 챙길 일을 적어 두세요.',
}

const ADDED_MESSAGE: Record<DeadlineType, string> = {
  RETURN_DEADLINE: '반품 마감일을 추가했습니다',
  WARRANTY_END: '보증 기간을 추가했습니다',
  MAINTENANCE: '유지보수 일정을 추가했습니다',
  CUSTOM_REMINDER: '할 일을 추가했습니다',
}

const ADD_TITLE: Record<DeadlineType, string> = {
  RETURN_DEADLINE: '반품 마감일 추가',
  WARRANTY_END: '보증 기간 추가',
  MAINTENANCE: '유지보수 일정 추가',
  CUSTOM_REMINDER: '할 일 추가',
}

const FIELD_ORDER = ['productId', 'title', 'startDate', 'dueDate', 'provider', 'note']

function DeadlineFormDialog({
  type,
  productId: fixedProductId,
  caseId,
  existing,
  onClose,
  onDelete,
}: {
  type: DeadlineType
  productId?: string
  /** 관리 건의 후속 일정으로 만들 때 */
  caseId?: string
  existing?: Deadline
  onClose: () => void
  onDelete?: (d: Deadline) => void
}) {
  const snap = useSnapshot()
  const { run } = useWorkspace()
  const [values, setValues] = useState<DeadlineFormValues>(() => (existing ? deadlineToForm(existing) : emptyDeadlineForm(type)))
  const [productId, setProductId] = useState(fixedProductId ?? existing?.productId ?? '')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saving, setSaving] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const products = useMemo(
    () => [...snap.products].sort((a, b) => Number(isActiveProduct(b)) - Number(isActiveProduct(a)) || a.name.localeCompare(b.name, 'ko')),
    [snap.products],
  )
  const product = snap.products.find((p) => p.id === productId)
  const linkedCase = snap.cases.find((c) => c.id === (caseId ?? existing?.caseId))
  const showTitle = type === 'CUSTOM_REMINDER' || type === 'MAINTENANCE'

  const set = (key: keyof DeadlineFormValues) => (e: { target: { value: string } }) => {
    setValues((v) => ({ ...v, [key]: e.target.value }))
    if (errors[key]) setErrors(({ [key]: _x, ...rest }) => rest)
  }
  const show = (errs: FieldErrors) => {
    setErrors(errs)
    requestAnimationFrame(() => focusFirstError(bodyRef.current, FIELD_ORDER, errs))
  }

  const submit = async () => {
    if (!product) return show({ productId: '물건을 선택하세요' })
    const check = validateDeadline(values, { purchaseDate: product.purchaseDate })
    if (!check.ok) return show(check.errors)
    setSaving(true)
    const r = existing
      ? await run((ctx) => updateDeadline(ctx, existing.id, values))
      : await run((ctx) => createDeadline(ctx, product.id, values, { caseId }), { success: ADDED_MESSAGE[type] })
    setSaving(false)
    if (!r.ok) return r.fields && show(r.fields)
    if (existing) toast.success((r.value as { changed: string[] }).changed.length ? '일정을 수정했습니다' : '변경된 내용이 없습니다')
    onClose()
  }

  return (
    <Modal
      title={existing ? `${existing.title} 수정` : caseId ? '후속 일정 추가' : ADD_TITLE[type]}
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
          <Button type="submit" variant="primary" disabled={saving}>
            {existing ? '저장' : '추가'}
          </Button>
        </>
      }
    >
      <div ref={bodyRef} className="space-y-4">
        {!fixedProductId && !existing ? (
          <SelectField label="물건" name="productId" required value={productId} error={errors.productId} onChange={(e) => setProductId(e.target.value)}>
            <option value="">물건을 선택하세요</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {isActiveProduct(p) ? '' : ' (사용 안 함)'}
              </option>
            ))}
          </SelectField>
        ) : (
          product && (
            <p className="text-sm text-stone-600">
              물건: <strong className="text-ink">{product.name}</strong>
              {product.purchaseDate && <span className="text-stone-500"> · 구매일 {formatDate(product.purchaseDate, false)}</span>}
              {linkedCase && (
                <>
                  <br />
                  관리 건: <strong className="text-ink">{linkedCase.title}</strong>
                </>
              )}
            </p>
          )
        )}
        {showTitle && (
          <TextField
            label="제목"
            name="title"
            required
            maxLength={60}
            value={values.title}
            error={errors.title}
            onChange={set('title')}
            placeholder={type !== 'CUSTOM_REMINDER' ? undefined : linkedCase ? '예: 수리품 찾으러 가기' : '예: 판매자 답변 확인'}
          />
        )}
        {type === 'WARRANTY_END' ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <DateField label="보증 시작일" name="startDate" value={values.startDate} error={errors.startDate} onChange={set('startDate')} hint="모르면 비워 두세요." />
            <DateField label="보증 종료일" name="dueDate" required value={values.dueDate} error={errors.dueDate} onChange={set('dueDate')} />
          </div>
        ) : (
          <DateField label={DUE_DATE_LABEL[type]} name="dueDate" required value={values.dueDate} error={errors.dueDate} onChange={set('dueDate')} />
        )}
        {type === 'WARRANTY_END' && (
          <TextField label="보증 제공" name="provider" maxLength={60} value={values.provider} error={errors.provider} onChange={set('provider')} placeholder="예: 제조사, 판매처, 카드사 연장 보증" />
        )}
        <TextAreaField label="메모" name="note" maxLength={1000} rows={2} value={values.note} error={errors.note} onChange={set('note')} />
        <p className="rounded-xl bg-stone-50 px-3 py-2.5 text-[13px] leading-relaxed text-stone-600">
          <strong className="font-semibold text-stone-700">{DEADLINE_SOURCE_LABEL[type]}</strong> — {POLICY_HINT[type]}
        </p>
      </div>
    </Modal>
  )
}

const RESOLVE_HELP: Record<DeadlineType, { DONE: string; SKIPPED: string }> = {
  RETURN_DEADLINE: {
    DONE: '반품·교환 신청을 마쳤거나 처리를 끝냈다면 표시하세요. 할 일 목록에서 빠지고 타임라인에 기록됩니다.',
    SKIPPED: '반품하지 않고 계속 쓰기로 했다면 표시하세요. 할 일 목록에서 빠지고 타임라인에 기록됩니다.',
  },
  WARRANTY_END: {
    DONE: '보증 만료를 확인했다면 표시하세요. 할 일 목록에서 빠지며 보증 기간 정보는 그대로 남습니다.',
    SKIPPED: '이 보증의 알림을 끕니다. 보증 기간 정보는 그대로 남습니다.',
  },
  MAINTENANCE: { DONE: '완료한 날짜를 기록합니다.', SKIPPED: '이번 일정을 건너뜁니다.' },
  CUSTOM_REMINDER: { DONE: '완료한 날짜를 기록합니다.', SKIPPED: '하지 않기로 한 일을 목록에서 뺍니다.' },
}

function ResolveDialog({ deadline, status, onClose }: { deadline: Deadline; status: 'DONE' | 'SKIPPED'; onClose: () => void }) {
  const { run, today } = useWorkspace()
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saving, setSaving] = useState(false)
  const label = resolutionLabel(deadline.type, status)
  const submit = async () => {
    setSaving(true)
    const r = await run((ctx) => resolveDeadline(ctx, deadline.id, { status, date, note }), {
      success: deadline.type === 'RETURN_DEADLINE' && status === 'SKIPPED' ? '반품 안 함으로 표시했습니다' : `${withJosa(label, '으로/로')} 표시했습니다`,
    })
    setSaving(false)
    if (r.ok) onClose()
    else if (r.fields) setErrors(r.fields)
    else onClose()
  }
  return (
    <Modal
      title={deadline.type === 'RETURN_DEADLINE' && status === 'SKIPPED' ? '반품 안 함으로 표시' : `${deadline.title} · ${label}`}
      size="sm"
      onClose={onClose}
      onSubmit={() => !saving && void submit()}
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {label}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-[15px] leading-relaxed text-stone-700">{RESOLVE_HELP[deadline.type][status]}</p>
        <DateField label="처리한 날짜" name="date" required max={today} value={date} error={errors.date} onChange={(e) => setDate(e.target.value)} />
        <TextAreaField label="메모" name="note" rows={2} maxLength={1000} value={note} error={errors.note} onChange={(e) => setNote(e.target.value)} placeholder={deadline.type === 'RETURN_DEADLINE' ? '예: 판매자 답변 후 계속 사용하기로 함' : undefined} />
      </div>
    </Modal>
  )
}

type DialogState =
  | { kind: 'create'; type: DeadlineType; productId?: string; caseId?: string }
  | { kind: 'edit'; deadline: Deadline }
  | { kind: 'resolve'; deadline: Deadline; status: 'DONE' | 'SKIPPED' }

export interface DeadlineActions extends DeadlineActionHandlers {
  /** caseId를 주면 그 관리 건의 후속 일정으로 만든다 */
  create(type: DeadlineType, productId?: string, caseId?: string): void
  remove(deadline: Deadline): Promise<void>
  /** 화면에 한 번 넣어 둘 대화상자 */
  dialogs: ReactNode
}

/** 일정 추가·수정·처리·되돌리기·삭제. 대시보드·관리 센터·제품 상세가 같은 동작을 쓴다 */
export function useDeadlineActions(): DeadlineActions {
  const { run, snapshot } = useWorkspace()
  const [state, setState] = useState<DialogState | null>(null)
  const close = useCallback(() => setState(null), [])

  const remove = useCallback(
    async (deadline: Deadline) => {
      setState(null)
      const records = snapshot ? countDeadlineEvents(snapshot, deadline.id) : 0
      const ok = await askConfirm({
        title: '일정을 삭제할까요?',
        danger: true,
        confirmLabel: '삭제',
        message: (
          <>
            <p>
              <strong>
                {DEADLINE_TYPE_LABEL[deadline.type]} · {formatDate(deadline.dueDate)}
              </strong>{' '}
              일정을 삭제합니다.
            </p>
            {records > 0 && <p className="text-sm text-stone-600">이 일정의 타임라인 기록 {records}개도 함께 삭제되며 되돌릴 수 없습니다.</p>}
          </>
        ),
      })
      if (ok) await run((ctx) => deleteDeadline(ctx, deadline.id), { success: '일정을 삭제했습니다' })
    },
    [run, snapshot],
  )

  const reopen = useCallback(
    (deadline: Deadline) => {
      void run((ctx) => reopenDeadline(ctx, deadline.id), { success: '할 일로 되돌렸습니다' })
    },
    [run],
  )

  let dialogs: ReactNode = null
  if (state?.kind === 'create') dialogs = <DeadlineFormDialog type={state.type} productId={state.productId} caseId={state.caseId} onClose={close} />
  else if (state?.kind === 'edit')
    dialogs = <DeadlineFormDialog type={state.deadline.type} existing={state.deadline} onClose={close} onDelete={(d) => void remove(d)} />
  else if (state?.kind === 'resolve') dialogs = <ResolveDialog deadline={state.deadline} status={state.status} onClose={close} />

  return {
    create: (type, productId, caseId) => setState({ kind: 'create', type, productId, caseId }),
    edit: (deadline) => setState({ kind: 'edit', deadline }),
    resolve: (deadline, status) => setState({ kind: 'resolve', deadline, status }),
    reopen,
    remove,
    dialogs,
  }
}
