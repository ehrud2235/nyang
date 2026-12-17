import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'

const INPUT =
  'w-full rounded-xl border bg-white px-3 text-base text-ink outline-none transition placeholder:text-stone-400 focus:ring-4 disabled:bg-stone-100'
const OK = 'border-line focus:border-brand-500 focus:ring-brand-100'
const BAD = 'border-red-400 focus:border-red-500 focus:ring-red-100'

interface FieldProps {
  label: string
  name: string
  required?: boolean
  hint?: ReactNode
  error?: string
  className?: string
  children: (props: { id: string; 'aria-invalid': boolean; 'aria-required'?: boolean; 'aria-describedby'?: string; className: string }) => ReactNode
}

/** 레이블·도움말·오류를 묶는 공통 필드. 오류는 텍스트로 표시하고 aria로 연결한다. */
export function Field({ label, name, required, hint, error, className = '', children }: FieldProps) {
  const id = `${name}-${useId()}`
  const hintId = hint ? `${id}-hint` : undefined
  const errId = error ? `${id}-err` : undefined
  const describedBy = [errId, hintId].filter(Boolean).join(' ') || undefined
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className}`} data-field={name}>
      <label htmlFor={id} className="text-sm font-semibold text-stone-700">
        {label}
        {required && (
          <span className="ml-1 text-red-600" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children({ id, 'aria-invalid': !!error, 'aria-required': required || undefined, 'aria-describedby': describedBy, className: `${INPUT} ${error ? BAD : OK}` })}
      {error && (
        <p id={errId} className="text-sm text-red-700">
          {error}
        </p>
      )}
      {hint && !error && (
        <p id={hintId} className="text-[13px] leading-relaxed text-stone-500">
          {hint}
        </p>
      )}
    </div>
  )
}

/** 여러 칸을 한 줄에 놓는 복합 입력용 공통 모양 */
export function inputClass(invalid: boolean): string {
  return `${INPUT} ${invalid ? BAD : OK}`
}

type Base = { label: string; name: string; required?: boolean; hint?: ReactNode; error?: string; className?: string }

export function TextField({ label, name, required, hint, error, className, ...input }: Base & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Field label={label} name={name} required={required} hint={hint} error={error} className={className}>
      {(p) => <input name={name} {...input} {...p} className={`${p.className} h-11`} />}
    </Field>
  )
}

export function DateField(props: Base & InputHTMLAttributes<HTMLInputElement>) {
  return <TextField type="date" {...props} />
}

/** 금액: 숫자 키패드, 입력 후 천 단위 쉼표 */
export function MoneyField({ onChange, value, ...props }: Base & Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & { value: string; onChange: (v: string) => void }) {
  return (
    <TextField
      inputMode="numeric"
      autoComplete="off"
      placeholder="예: 159,000"
      {...props}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={() => {
        const digits = value.replace(/[,\s원]/g, '')
        if (/^\d+$/.test(digits) && digits.length <= 13) onChange(Number(digits).toLocaleString('ko-KR'))
      }}
    />
  )
}

export function SelectField({ label, name, required, hint, error, className, children, ...select }: Base & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Field label={label} name={name} required={required} hint={hint} error={error} className={className}>
      {(p) => (
        <select name={name} {...select} {...p} className={`${p.className} h-11 pr-8`}>
          {children}
        </select>
      )}
    </Field>
  )
}

export function TextAreaField({ label, name, required, hint, error, className, rows = 3, ...ta }: Base & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <Field label={label} name={name} required={required} hint={hint} error={error} className={className}>
      {(p) => <textarea name={name} rows={rows} {...ta} {...p} className={`${p.className} py-2.5 leading-relaxed`} />}
    </Field>
  )
}

/** 첫 번째 오류 필드로 이동해 포커스 */
export function focusFirstError(container: HTMLElement | null, fieldOrder: string[], errors: Record<string, string>) {
  const first = fieldOrder.find((f) => errors[f]) ?? Object.keys(errors)[0]
  if (!first || !container) return
  const el = container.querySelector<HTMLElement>(`[data-field="${first}"] input, [data-field="${first}"] select, [data-field="${first}"] textarea`)
  el?.focus()
  el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
}
