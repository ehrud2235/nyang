import { useEffect, useRef, useState } from 'react'
import * as E from '../game/engine.js'
import { getStage, xpToNext, DAY_START } from '../data/stages.js'
import { RESEARCH_MAP } from '../data/research.js'
import { won, fmtHour } from '../game/util.js'
import { Icon } from './Icons.jsx'

export const LEFT_MENU = [
  { id: 'growth', label: '성장', icon: Icon.growth },
  { id: 'job', label: '아르바이트', short: '알바', icon: Icon.job },
  { id: 'shop', label: '상점', icon: Icon.shop },
  { id: 'workshop', label: '공방', icon: Icon.workshop },
]
export const RIGHT_MENU = [
  { id: 'mission', label: '미션', icon: Icon.mission },
  { id: 'codex', label: '도감', icon: Icon.codex },
  { id: 'research', label: '연구', icon: Icon.research },
]

function useBump(value) {
  const [bump, setBump] = useState(false)
  const prev = useRef(value)
  useEffect(() => {
    if (prev.current !== value) {
      setBump(value > prev.current ? 'up' : 'down')
      prev.current = value
      const t = setTimeout(() => setBump(false), 600)
      return () => clearTimeout(t)
    }
  }, [value])
  return bump
}

export function TopBar({ game, onMenu }) {
  const st = getStage(game.stage)
  const need = xpToNext(game.level)
  const mb = useBump(game.money)
  const rb = useBump(game.rp)
  const lb = useBump(game.level)
  return (
    <header className="topbar">
      <div className="tb-brand" onClick={() => onMenu('growth')}>
        <span className="logo mono">CHEAT CAT</span>
        <span className="tb-stage">
          <span className="mono">S{game.stage}</span> {st.name}
        </span>
      </div>
      <div className="tb-stats">
        <div className={`tb-stat lv ${lb ? 'bump' : ''}`} title="레벨 / 경험치">
          <span className="ts-label">Lv</span>
          <span className="ts-val mono">{game.level}</span>
          <div className="xpbar">
            <i style={{ width: `${(game.xp / need) * 100}%` }} />
          </div>
          <span className="ts-sub mono">
            {game.xp}/{need}
          </span>
        </div>
        <div className={`tb-stat ${mb ? `bump ${mb}` : ''}`} title="자금">
          <span className="ts-label">자금</span>
          <span className="ts-val mono">{won(game.money)}</span>
        </div>
        <div className={`tb-stat ${rb ? `bump ${rb}` : ''}`} title="연구 포인트 (조립·시험으로 획득)">
          <span className="ts-label">RP</span>
          <span className="ts-val mono">{game.rp}</span>
        </div>
      </div>
    </header>
  )
}

export function SideNav({ items, side, panel, onMenu, badges = {} }) {
  return (
    <nav className={`sidenav ${side}`}>
      {items.map((it) => (
        <button key={it.id} className={`nav-btn ${panel === it.id ? 'on' : ''}`} onClick={() => onMenu(it.id)}>
          <it.icon size={24} />
          <span>{it.label}</span>
          {badges[it.id] ? <i className="nav-badge">{badges[it.id]}</i> : null}
        </button>
      ))}
    </nav>
  )
}

export function TabBar({ panel, onMenu, badges = {} }) {
  return (
    <nav className="tabbar">
      {[...LEFT_MENU, ...RIGHT_MENU].map((it) => (
        <button key={it.id} className={`tab-btn ${panel === it.id ? 'on' : ''}`} onClick={() => onMenu(it.id)}>
          <it.icon size={20} />
          <span>{it.short || it.label}</span>
          {badges[it.id] ? <i className="nav-badge">{badges[it.id]}</i> : null}
        </button>
      ))}
    </nav>
  )
}

export function BottomBar({ game, onSleep, onMenu, compact }) {
  const left = E.hoursLeft(game)
  const end = E.dayEnd(game)
  const total = end - DAY_START
  const ra = game.research.active
  const r = ra && RESEARCH_MAP[ra.id]
  const q = E.currentQuest(game)
  const [showLog, setShowLog] = useState(false)
  const last = game.log[0]
  return (
    <footer className={`bottombar ${compact ? 'compact' : ''}`}>
      <div className="bb-time">
        <div className="bb-clock mono">
          <span>
            DAY {game.day} · 남은 {left}h
          </span>
          <b>{fmtHour(game.hour)}</b>
        </div>
        <div className="hours" title={`남은 시간 ${left}시간`}>
          {Array.from({ length: total }).map((_, i) => (
            <i key={i} className={i < game.hour - DAY_START ? 'used' : ''} />
          ))}
        </div>
        <button className={`btn sm ${left < 1 ? 'accent pulse' : ''}`} onClick={onSleep}>
          <Icon.moon size={14} /> 잠자기
        </button>
      </div>
      <div className="bb-mid">
        {q && (
          <button className="bb-goal" onClick={() => onMenu(q.panel)}>
            <span className="goal-tag">다음 할 일</span>
            <span className="goal-text">{q.hint}</span>
            <Icon.arrow size={14} />
          </button>
        )}
        {r && (
          <div className="bb-task" onClick={() => onMenu('research')}>
            <span className="small muted">연구 중</span>
            <span className="small">{r.name}</span>
            <div className="bar thin">
              <i style={{ width: `${(ra.progress / ra.hours) * 100}%` }} />
            </div>
          </div>
        )}
      </div>
      {!compact && (
        <div className="bb-log" onClick={() => setShowLog(!showLog)}>
          <Icon.bell size={15} />
          <span className={`log-last t-${last?.type}`}>{last?.text}</span>
          {showLog && (
            <div className="log-pop" onClick={(e) => e.stopPropagation()}>
              <div className="lp-head">
                <b>알림 기록</b>
                <button className="icon-btn" onClick={() => setShowLog(false)}>
                  <Icon.close size={16} />
                </button>
              </div>
              {game.log.map((l) => (
                <div key={l.id} className={`lp-row t-${l.type}`}>
                  <span className="mono small muted">
                    D{l.day} {fmtHour(l.hour)}
                  </span>
                  <span>{l.text}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </footer>
  )
}

export function Toasts({ log, x, paused }) {
  const [items, setItems] = useState([])
  const seen = useRef(log[0]?.id || 0)
  useEffect(() => {
    if (paused) return
    const fresh = log.filter((l) => l.id > seen.current && l.toast).reverse()
    if (log[0]) seen.current = Math.max(seen.current, log[0].id)
    if (!fresh.length) return
    setItems((it) => [...it, ...fresh].slice(-3))
    for (const f of fresh) setTimeout(() => setItems((it) => it.filter((x) => x.id !== f.id)), 3600)
  }, [log, paused])
  return (
    <div className="toasts" style={x ? { left: x } : undefined}>
      {items.map((t) => (
        <div key={t.id} className={`toast t-${t.type}`}>
          {t.text}
        </div>
      ))}
    </div>
  )
}
