import { useId, type ReactNode } from 'react'

export type Tone = 'neutral' | 'brand' | 'red' | 'amber' | 'green' | 'blue' | 'gray'
const TONE: Record<Tone, string> = {
  neutral: 'bg-stone-100 text-stone-700',
  brand: 'bg-brand-50 text-brand-700',
  red: 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-200',
  amber: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200',
  green: 'bg-emerald-50 text-emerald-700',
  blue: 'bg-sky-50 text-sky-700',
  gray: 'bg-stone-100 text-stone-500',
}

export function Badge({ tone = 'neutral', children, className = '' }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[tone]} ${className}`}>
      {children}
    </span>
  )
}

export function Card({ children, className = '', id, labelledBy }: { children: ReactNode; className?: string; id?: string; labelledBy?: string }) {
  return (
    <section id={id} aria-labelledby={labelledBy} className={`min-w-0 rounded-2xl border border-line bg-white ${className}`}>
      {children}
    </section>
  )
}

export function SectionCard({
  title,
  icon,
  actions,
  children,
  id,
  description,
  className = '',
}: {
  title: string
  icon?: ReactNode
  actions?: ReactNode
  children: ReactNode
  id?: string
  description?: ReactNode
  className?: string
}) {
  // 제목으로 이름 붙인 구역: 화면 낭독기에서 구역 단위로 이동할 수 있다
  const headingId = useId()
  return (
    <Card id={id} className={`scroll-mt-24 ${className}`} labelledBy={headingId}>
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4">
        <div className="min-w-0">
          <h2 id={headingId} className="flex items-center gap-2 text-base font-bold">
            {icon}
            {title}
          </h2>
          {description && <p className="mt-0.5 text-[13px] text-stone-500">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      <div className="px-5 pb-5 pt-3">{children}</div>
    </Card>
  )
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-balance sm:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1 text-[15px] text-stone-600">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function EmptyState({ icon, title, children, actions }: { icon?: ReactNode; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-stone-300 bg-white/60 px-6 py-10 text-center">
      {icon && <div className="mb-3 rounded-2xl bg-brand-50 p-3 text-brand-700">{icon}</div>}
      <h3 className="text-base font-bold">{title}</h3>
      {children && <div className="mt-1.5 max-w-md text-sm leading-relaxed text-stone-600">{children}</div>}
      {actions && <div className="mt-5 flex flex-wrap justify-center gap-2">{actions}</div>}
    </div>
  )
}

/** 정의 목록 한 줄: 라벨 — 값 */
export function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_1fr] gap-3 py-2 text-[15px] sm:grid-cols-[9rem_1fr]">
      <dt className="text-stone-500">{label}</dt>
      <dd className="min-w-0 break-words font-medium">{children}</dd>
    </div>
  )
}
