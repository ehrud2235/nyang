// 일정 추가·수정·처리 대화상자와, 화면들이 함께 쓰는 동작 훅
import { Trash2 } from 'lucide-react'
import { useCallback, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { useSnapshot, useWorkspace } from '../../app/WorkspaceContext'
import { isActiveProduct, lastDoneOf, repeatLabel, suggestNextDue } from '../../domain/deadlines'
import { formatDate } from '../../domain/dates'
import { josa, withJosa } from '../../domain/korean'
import { DEADLINE_SOURCE_LABEL, DEADLINE_TYPE_LABEL, REPEAT_UNIT_LABEL } from '../../domain/labels'
import { REPEAT_UNITS, type Deadline, type DeadlineType } from '../../domain/types'
import { DUE_DATE_LABEL, REPEAT_MAX, deadlineToForm, emptyDeadlineForm, validateDeadline, type DeadlineFormValues, type FieldErrors } from '../../domain/validation'
import {
  autoNextDeadline,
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
import { DateField, MoneyField, SelectField, TextAreaField, TextField, focusFirstError, inputClass } from '../components/fields'
import { Modal, askConfirm } from '../components/Modal'
import { toast } from '../components/toast'

/** 입력란 아래 안내: 날짜의 출처를 분명히 하고, 계산·판단하지 않음을 알린다 (POL-01~03) */
const POLICY_HINT: Record<DeadlineType, string> = {
  RETURN_DEADLINE: '판매처의 반품·교환 정책에서 확인한 마감일을 입력하세요. 날짜를 계산하거나 반품 가능 여부를 판단하지 않습니다.',
  WARRANTY_END: '보증서나 제조사·판매처 안내에서 확인한 기간을 입력하세요. 보증 조건은 제공처 안내를 따릅니다.',
  MAINTENANCE: '필터 교체·점검처럼 직접 정한 관리 일정입니다. 반복 주기를 정해 두면 완료할 때 다음 예정일을 제안합니다(정한 날짜로만 만듭니다).',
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

const FIELD_ORDER = ['productId', 'title', 'startDate', 'dueDate', 'repeatEvery', 'provider', 'note']

/** 유지보수 반복: [6] [개월] 마다. 비우면 한 번만 하는 일정 */
function RepeatField({ values, error, onChange }: { values: DeadlineFormValues; error?: string; onChange: (patch: Partial<DeadlineFormValues>) => void }) {
  const id = useId()
  const noteId = `${id}-note`
  return (
    <div className="flex min-w-0 flex-col gap-1.5" data-field="repeatEvery">
      <label htmlFor={`${id}-every`} className="text-sm font-semibold text-stone-700">
        반복 주기
      </label>
      <div className="flex items-center gap-2">
        <input
          id={`${id}-every`}
          name="repeatEvery"
          inputMode="numeric"
          autoComplete="off"
          maxLength={3}
          placeholder="예: 6"
          value={values.repeatEvery ?? ''}
          onChange={(e) => onChange({ repeatEvery: e.target.value })}
          aria-invalid={!!error}
          aria-describedby={noteId}
          className={`${inputClass(!!error)} h-11 w-24`}
        />
        <select
          name="repeatUnit"
          aria-label="반복 단위"
          value={values.repeatUnit ?? 'MONTH'}
          onChange={(e) => onChange({ repeatUnit: e.target.value })}
          className={`${inputClass(false)} h-11 w-28 pr-8`}
        >
          {REPEAT_UNITS.map((u) => (
            <option key={u} value={u}>
              {REPEAT_UNIT_LABEL[u]}
            </option>
          ))}
        </select>
        <span className="text-[15px] text-stone-700">마다</span>
      </div>
      {error ? (
        <p id={noteId} className="text-sm text-red-700">
          {error}
        </p>
      ) : (
        <p id={noteId} className="text-[13px] leading-relaxed text-stone-500">
          비워 두면 한 번만 하는 일정입니다. 1~{REPEAT_MAX} 사이 숫자로 적으세요.
        </p>
      )}
    </div>
  )
}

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
            placeholder={type === 'MAINTENANCE' ? '예: 필터 교체' : type !== 'CUSTOM_REMINDER' ? undefined : linkedCase ? '예: 수리품 찾으러 가기' : '예: 판매자 답변 확인'}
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
        {type === 'MAINTENANCE' && (
          <RepeatField
            values={values}
            error={errors.repeatEvery}
            onChange={(patch) => {
              setValues((v) => ({ ...v, ...patch }))
              if (errors.repeatEvery) setErrors(({ repeatEvery: _r, ...rest }) => rest)
            }}
          />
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
  const snap = useSnapshot()
  const { run, today } = useWorkspace()
  const maintenance = deadline.type === 'MAINTENANCE'
  // 다음 예정일 제안: 반복 주기가 있으면 처리한 날짜로 계산한다(DEC-08). 사용자가 고치면 더 바꾸지 않는다
  const suggest = (on: string) => (maintenance && /^\d{4}-\d{2}-\d{2}$/.test(on) ? (suggestNextDue(deadline, status, on) ?? '') : '')
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')
  const [cost, setCost] = useState('')
  const [nextDue, setNextDue] = useState(() => suggest(today))
  const [nextTouched, setNextTouched] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saving, setSaving] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const label = resolutionLabel(deadline.type, status)
  const lastDone = maintenance ? lastDoneOf(snap, deadline) : null
  const clear = (key: string) => errors[key] && setErrors(({ [key]: _x, ...rest }) => rest)

  const submit = async () => {
    setSaving(true)
    const base = deadline.type === 'RETURN_DEADLINE' && status === 'SKIPPED' ? '반품 안 함으로 표시했습니다' : `${withJosa(label, '으로/로')} 표시했습니다`
    const next = maintenance ? nextDue.trim() : ''
    const r = await run(
      (ctx) => resolveDeadline(ctx, deadline.id, { status, date, note, ...(maintenance ? { cost: status === 'DONE' ? cost : '', nextDueDate: next } : {}) }),
      { success: next ? `${base} · 다음 예정일 ${formatDate(next, false)}` : base },
    )
    setSaving(false)
    if (r.ok) onClose()
    else if (r.fields) {
      const fields = r.fields
      setErrors(fields)
      requestAnimationFrame(() => focusFirstError(bodyRef.current, ['date', 'cost', 'nextDueDate', 'note'], fields))
    } else onClose()
  }
  return (
    <Modal
      title={deadline.type === 'RETURN_DEADLINE' && status === 'SKIPPED' ? '반품 안 함으로 표시' : `${deadline.title} · ${label}`}
      size={maintenance ? 'md' : 'sm'}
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
      <div ref={bodyRef} className="space-y-4">
        <p className="text-[15px] leading-relaxed text-stone-700">{RESOLVE_HELP[deadline.type][status]}</p>
        {maintenance && (
          <p className="text-sm text-stone-600" data-testid="maintenance-context">
            예정일 {formatDate(deadline.dueDate, false)}
            {deadline.repeat && ` · ${repeatLabel(deadline.repeat)}`}
            {lastDone && ` · 지난번 완료 ${formatDate(lastDone, false)}`}
          </p>
        )}
        <DateField
          label="처리한 날짜"
          name="date"
          required
          max={today}
          value={date}
          error={errors.date}
          onChange={(e) => {
            setDate(e.target.value)
            clear('date')
            if (!nextTouched) setNextDue(suggest(e.target.value))
          }}
        />
        {maintenance && status === 'DONE' && (
          <MoneyField
            label="비용 (선택)"
            name="cost"
            value={cost}
            error={errors.cost}
            onChange={(v) => {
              setCost(v)
              clear('cost')
            }}
            placeholder="예: 32,000"
            hint="부품·소모품·출장비 등 든 비용. 없으면 비워 두세요."
          />
        )}
        {maintenance && (
          <DateField
            label="다음 예정일"
            name="nextDueDate"
            min={date || undefined}
            value={nextDue}
            error={errors.nextDueDate}
            onChange={(e) => {
              setNextDue(e.target.value)
              setNextTouched(true)
              clear('nextDueDate')
            }}
            hint={
              deadline.repeat
                ? `반복 주기(${repeatLabel(deadline.repeat)})로 계산한 날짜입니다. 필요하면 바꾸고, 비워 두면 다음 일정을 만들지 않습니다.`
                : '정해 두면 같은 이름의 다음 일정을 만듭니다. 비워 두면 만들지 않습니다.'
            }
          />
        )}
        <TextAreaField
          label="메모"
          name="note"
          rows={2}
          maxLength={1000}
          value={note}
          error={errors.note}
          onChange={(e) => {
            setNote(e.target.value)
            clear('note')
          }}
          placeholder={deadline.type === 'RETURN_DEADLINE' ? '예: 판매자 답변 후 계속 사용하기로 함' : maintenance ? '예: 정품 필터로 교체, 다음엔 2개 묶음 구매' : undefined}
        />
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
    async (deadline: Deadline) => {
      // 유지보수 완료와 함께 만든 다음 일정은 되돌리면 지운다: 미리 알리고 확인받는다
      const next = snapshot ? autoNextDeadline(snapshot, deadline.id) : null
      if (next) {
        const ok = await askConfirm({
          title: '처리를 되돌릴까요?',
          confirmLabel: '되돌리기',
          message: (
            <p>
              <strong>{deadline.title}</strong>
              {josa(deadline.title, '을/를')} 다시 할 일로 돌립니다. 처리할 때 함께 만든 다음 일정({formatDate(next.dueDate, false)})은 아직 손대지 않았으므로 함께
              지웁니다.
            </p>
          ),
        })
        if (!ok) return
      }
      await run((ctx) => reopenDeadline(ctx, deadline.id), {
        success: next ? `할 일로 되돌렸습니다 · 다음 일정(${formatDate(next.dueDate, false)})도 지웠습니다` : '할 일로 되돌렸습니다',
      })
    },
    [run, snapshot],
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
    reopen: (deadline) => void reopen(deadline),
    remove,
    dialogs,
  }
}
