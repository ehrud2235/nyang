import { CheckCircle2, CircleAlert, Info, X } from 'lucide-react'
import { useSyncExternalStore } from 'react'

type Tone = 'success' | 'error' | 'info'
interface ToastItem {
  id: number
  tone: Tone
  message: string
}

let items: ToastItem[] = []
let seq = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

function push(tone: Tone, message: string) {
  const id = ++seq
  // 같은 알림이 겹치면 하나만 남기고, 화면을 가리지 않도록 최근 3개까지만 보여 준다
  items = [...items.filter((t) => !(t.tone === tone && t.message === message)).slice(-2), { id, tone, message }]
  emit()
  window.setTimeout(() => dismiss(id), tone === 'error' ? 7000 : 3500)
}

function dismiss(id: number) {
  items = items.filter((t) => t.id !== id)
  emit()
}

export const toast = {
  success: (m: string) => push('success', m),
  error: (m: string) => push('error', m),
  info: (m: string) => push('info', m),
}

const TONE: Record<Tone, { cls: string; Icon: typeof Info }> = {
  success: { cls: 'border-emerald-200 bg-emerald-50 text-emerald-900', Icon: CheckCircle2 },
  error: { cls: 'border-red-200 bg-red-50 text-red-900', Icon: CircleAlert },
  info: { cls: 'border-sky-200 bg-sky-50 text-sky-900', Icon: Info },
}

export function Toaster() {
  const list = useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => items,
  )
  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-16 z-[70] flex flex-col items-center gap-2 px-4 lg:top-auto lg:bottom-6"
      aria-live="polite"
      data-toaster=""
    >
      {list.map((t) => {
        const { cls, Icon } = TONE[t.tone]
        return (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex w-full max-w-md items-start gap-2 rounded-xl border px-4 py-3 text-sm shadow-lg ${cls}`}
          >
            <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span className="flex-1 leading-relaxed">{t.message}</span>
            <button type="button" className="-m-3.5 rounded p-3.5 opacity-60 hover:opacity-100 sm:-m-1 sm:p-1" onClick={() => dismiss(t.id)} aria-label="알림 닫기">
              <X className="size-4" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
