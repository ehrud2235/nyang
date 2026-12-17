import { X } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Button } from './Button'

interface ModalProps {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg'
  /** 폼 제출 핸들러를 주면 패널 전체가 form이 된다 */
  onSubmit?: () => void
  labelledBy?: string
}

const WIDTH = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-2xl' }

/** 모바일에서는 아래에서 올라오는 시트, PC에서는 가운데 대화상자 */
export function Modal({ title, onClose, children, footer, size = 'md', onSubmit }: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    const first = panelRef.current?.querySelector<HTMLElement>('input:not([type=file]), select, textarea, [data-autofocus]')
    ;(first ?? panelRef.current)?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
      prev?.focus?.()
    }
  }, [onClose])

  const body = (
    <>
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <h2 className="text-lg font-bold">{title}</h2>
        <button type="button" onClick={onClose} className="-mr-2 grid size-11 place-items-center rounded-lg text-stone-500 hover:bg-stone-100 sm:size-9" aria-label="닫기">
          <X className="size-5" />
        </button>
      </div>
      <div className="max-h-[70dvh] overflow-y-auto px-5 py-4">{children}</div>
      {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line bg-stone-50/60 px-5 py-3">{footer}</div>}
    </>
  )

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/40 p-0 sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={`w-full ${WIDTH[size]} overflow-hidden rounded-t-2xl bg-white shadow-2xl outline-none sm:rounded-2xl`}
      >
        {onSubmit ? (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault()
              onSubmit()
            }}
          >
            {body}
          </form>
        ) : (
          body
        )}
      </div>
    </div>
  )
}

// ───────────── 확인 대화상자 (브라우저 confirm 대신) ─────────────

interface ConfirmRequest {
  title: string
  message: ReactNode
  confirmLabel: string
  cancelLabel: string
  danger: boolean
  /** 입력해야 실행되는 확인 문구 (예: '삭제') */
  typeToConfirm?: string
  resolve: (ok: boolean) => void
}

let current: ConfirmRequest | null = null
const subs = new Set<() => void>()
const notify = () => subs.forEach((s) => s())

export function askConfirm(options: {
  title: string
  message: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  typeToConfirm?: string
}): Promise<boolean> {
  return new Promise((resolve) => {
    current?.resolve(false)
    current = {
      title: options.title,
      message: options.message,
      confirmLabel: options.confirmLabel ?? '확인',
      cancelLabel: options.cancelLabel ?? '취소',
      danger: options.danger ?? false,
      typeToConfirm: options.typeToConfirm,
      resolve,
    }
    notify()
  })
}

export function ConfirmHost() {
  const req = useSyncExternalStore(
    (cb) => {
      subs.add(cb)
      return () => subs.delete(cb)
    },
    () => current,
  )
  const [typed, setTyped] = useState('')
  useEffect(() => setTyped(''), [req])
  if (!req) return null
  const close = (ok: boolean) => {
    req.resolve(ok)
    current = null
    notify()
  }
  const blocked = !!req.typeToConfirm && typed.trim() !== req.typeToConfirm
  return (
    <Modal
      title={req.title}
      size="sm"
      onClose={() => close(false)}
      onSubmit={() => !blocked && close(true)}
      footer={
        <>
          <Button onClick={() => close(false)} data-autofocus={req.danger ? '' : undefined}>
            {req.cancelLabel}
          </Button>
          <Button type="submit" variant={req.danger ? 'danger' : 'primary'} disabled={blocked}>
            {req.confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-[15px] leading-relaxed text-stone-700">{req.message}</div>
      {req.typeToConfirm && (
        <label className="mt-4 block text-sm">
          <span className="font-semibold">확인을 위해 &lsquo;{req.typeToConfirm}&rsquo;를 입력하세요</span>
          <input
            className="mt-1.5 h-11 w-full rounded-xl border border-line px-3 text-base outline-none focus:border-red-400 focus:ring-4 focus:ring-red-100"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            aria-label="확인 문구"
          />
        </label>
      )}
    </Modal>
  )
}
