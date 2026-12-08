// 공통 UI 조각: 부품 타일, 레이더 차트, 스탯 막대, 패널 껍데기
import { PART_MAP } from '../data/parts.js'
import { CATEGORIES, STATS } from '../data/categories.js'
import { CatGlyph, Icon } from './Icons.jsx'

export function PartTile({ id, count, size = 'md', dim = false, selected = false, ghost = false, className = '', ...rest }) {
  const p = PART_MAP[id]
  if (!p) return null
  return (
    <div
      className={`part-tile size-${size} ${dim ? 'dim' : ''} ${selected ? 'selected' : ''} ${ghost ? 'ghost' : ''} ${p.rarity === 'rare' ? 'rare' : ''} ${className}`}
      style={{ '--pc': p.color }}
      {...rest}
    >
      <div className="pt-glyph">
        <CatGlyph cat={p.cat} size={size === 'sm' ? 18 : size === 'lg' ? 34 : 26} color="#23252b" />
      </div>
      {size !== 'sm' && <div className="pt-name">{p.short}</div>}
      {count != null && <div className="pt-count">×{count}</div>}
    </div>
  )
}

export function CatChip({ cat }) {
  const c = CATEGORIES[cat]
  return (
    <span className="cat-chip" style={{ '--pc': c.color }}>
      {c.short}
    </span>
  )
}

export function StatLine({ stats, compact = false }) {
  return (
    <div className={`stat-line ${compact ? 'compact' : ''}`}>
      {STATS.map((s) =>
        stats[s.key] ? (
          <span key={s.key} className={stats[s.key] < 0 ? 'neg' : ''}>
            {s.code} {stats[s.key] > 0 ? '+' : ''}
            {stats[s.key]}
          </span>
        ) : null,
      )}
    </div>
  )
}

// 오각형 레이더 차트. targets 가 있으면 점선으로 겹쳐 그린다.
export function Radar({ stats, targets, size = 160, max, ghost }) {
  const keys = STATS.map((s) => s.key)
  const m = max || Math.max(10, ...keys.map((k) => stats?.[k] || 0), ...(targets ? keys.map((k) => targets[k] || 0) : []), ...(ghost ? keys.map((k) => ghost[k] || 0) : [])) * 1.1
  const c = size / 2
  const r = size / 2 - 22
  const pt = (i, v) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5
    const rr = (Math.min(v, m) / m) * r
    return [c + Math.cos(a) * rr, c + Math.sin(a) * rr]
  }
  const poly = (vals) => vals.map((v, i) => pt(i, v).join(',')).join(' ')
  return (
    <svg className="radar" width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <polygon key={f} points={poly(keys.map(() => m * f))} fill="none" stroke="#23252b" strokeOpacity={f === 1 ? 0.5 : 0.15} strokeWidth="1" />
      ))}
      {keys.map((_, i) => {
        const [x, y] = pt(i, m)
        return <line key={i} x1={c} y1={c} x2={x} y2={y} stroke="#23252b" strokeOpacity="0.15" />
      })}
      {ghost && <polygon points={poly(keys.map((k) => ghost[k] || 0))} fill="#23252b" fillOpacity="0.06" stroke="#23252b" strokeOpacity="0.35" strokeDasharray="2 3" />}
      {stats && <polygon points={poly(keys.map((k) => stats[k] || 0))} fill="#d6a33e" fillOpacity="0.45" stroke="#23252b" strokeWidth="2" strokeLinejoin="round" />}
      {targets && <polygon points={poly(keys.map((k) => targets[k] || 0))} fill="none" stroke="#c4513f" strokeWidth="1.6" strokeDasharray="4 3" />}
      {STATS.map((s, i) => {
        const [x, y] = pt(i, m * 1.2)
        return (
          <text key={s.key} x={x} y={y + 3} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#23252b" fontFamily="var(--mono)">
            {s.code}
          </text>
        )
      })}
    </svg>
  )
}

export function StatBars({ stats, targets, hidden }) {
  const m = Math.max(10, ...STATS.map((s) => Math.max(stats[s.key] || 0, targets?.[s.key] || 0)))
  return (
    <div className="stat-bars">
      {STATS.map((s) => {
        const v = stats[s.key] || 0
        const t = targets?.[s.key]
        return (
          <div key={s.key} className="sb-row">
            <span className="sb-name">{s.name}</span>
            <div className="sb-track">
              <div className="sb-fill" style={{ width: `${(v / m) * 100}%` }} />
              {t ? <div className="sb-target" style={{ left: `${(t / m) * 100}%` }} title={`목표 ${t}`} /> : null}
            </div>
            <span className="sb-val">
              {v}
              {hidden ? <em>+?</em> : null}
            </span>
          </div>
        )
      })}
    </div>
  )
}

export function Panel({ title, code, onClose, children, tabs, tab, onTab, className = '', footer }) {
  return (
    <section className={`panel ${className}`}>
      <header className="panel-head">
        <div className="ph-title">
          <span className="ph-code">{code}</span>
          <h2>{title}</h2>
        </div>
        {tabs && (
          <div className="ph-tabs">
            {tabs.map((t) => (
              <button key={t.id} className={`tab ${tab === t.id ? 'on' : ''}`} onClick={() => onTab(t.id)}>
                {t.label}
              </button>
            ))}
          </div>
        )}
        {onClose && (
          <button className="icon-btn" onClick={onClose} aria-label="닫기">
            <Icon.close size={20} />
          </button>
        )}
      </header>
      <div className="panel-body">{children}</div>
      {footer && <footer className="panel-foot">{footer}</footer>}
    </section>
  )
}

export function Empty({ children }) {
  return <div className="empty">{children}</div>
}
