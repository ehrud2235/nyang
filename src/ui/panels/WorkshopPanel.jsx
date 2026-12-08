import { useEffect, useMemo, useRef, useState } from 'react'
import * as E from '../../game/engine.js'
import { heatState } from '../../game/device.js'
import { PART_MAP } from '../../data/parts.js'
import { CATEGORIES, CATEGORY_ORDER, STAT_NAME } from '../../data/categories.js'
import { getStage } from '../../data/stages.js'
import { Panel, PartTile, Radar, StatBars, StatLine, CatChip, Empty } from '../common.jsx'
import { sfx } from '../../game/sfx.js'
import { askConfirm, askText } from '../dialogs.jsx'

const GAP = 10

export default function WorkshopPanel({ game, act, onClose, mobile }) {
  const [tab, setTab] = useState('bench')
  const st = getStage(game.stage)
  return (
    <Panel
      title="공방"
      code="WKS-01"
      onClose={onClose}
      className="panel-wide"
      tabs={[
        { id: 'bench', label: '작업대' },
        { id: 'store', label: `보관함 ${game.devices.length}/${st.maxDevices}` },
      ]}
      tab={tab}
      onTab={setTab}
    >
      {tab === 'bench' ? <Bench game={game} act={act} mobile={mobile} /> : <Storage game={game} act={act} onLoad={() => setTab('bench')} />}
    </Panel>
  )
}

function Bench({ game, act, mobile }) {
  const size = E.benchSize(game)
  const ev = useMemo(() => E.evaluateBench(game), [game])
  const fx = E.effects(game)
  const feats = getStage(game.stage).features
  const can = E.canCraft(game)
  const [filter, setFilter] = useState('all')
  const [selected, setSelected] = useState(null)
  const [inspect, setInspect] = useState(null)
  const [drag, setDrag] = useState(null)
  const [hover, setHover] = useState(null)
  const [flash, setFlash] = useState(null)
  const dragRef = useRef(null)
  const benchRef = useRef(null)
  const [cell, setCell] = useState(76)

  // 작업대 칸 크기 계산
  useEffect(() => {
    const el = benchRef.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth
      const c = Math.floor((w - GAP * (size.w - 1)) / size.w)
      setCell(Math.max(44, Math.min(mobile ? 70 : 84, c)))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [size.w, mobile])

  const inv = Object.entries(game.inventory)
    .filter(([id, n]) => n > 0 && PART_MAP[id])
    .sort((a, b) => CATEGORY_ORDER.indexOf(PART_MAP[a[0]].cat) - CATEGORY_ORDER.indexOf(PART_MAP[b[0]].cat) || PART_MAP[a[0]].stage - PART_MAP[b[0]].stage)
  const cats = [...new Set(inv.map(([id]) => PART_MAP[id].cat))]
  const shown = inv.filter(([id]) => filter === 'all' || PART_MAP[id].cat === filter)

  const targetAt = (x, y) => document.elementFromPoint(x, y)?.closest('[data-drop]')?.dataset.drop || null

  const doPlace = (id, key) => {
    act(E.benchPlace, id, key)
    sfx.place()
    setFlash(key)
    setTimeout(() => setFlash(null), 260)
  }

  const onDown = (e, id, from) => {
    if (e.button !== undefined && e.button !== 0) return
    const d = { id, from, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, type: e.pointerType }
    dragRef.current = d
    const move = (ev2) => {
      const dd = dragRef.current
      if (!dd) return
      dd.x = ev2.clientX
      dd.y = ev2.clientY
      if (!dd.moved && Math.hypot(dd.x - dd.sx, dd.y - dd.sy) > 6) {
        dd.moved = true
        sfx.pick()
      }
      if (dd.moved) {
        setDrag({ ...dd })
        setHover(targetAt(dd.x, dd.y))
      }
    }
    const up = (ev2) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      const dd = dragRef.current
      dragRef.current = null
      setDrag(null)
      setHover(null)
      if (!dd) return
      const target = targetAt(ev2.clientX, ev2.clientY)
      if (!dd.moved) {
        // 탭(클릭) 동작
        if (dd.from === 'tray') {
          setSelected((s) => (s === dd.id ? null : dd.id))
          setInspect(dd.id)
          sfx.click()
        } else if (selected && game.inventory[selected]) {
          doPlace(selected, dd.from)
        } else {
          act(E.benchRemove, dd.from)
          sfx.remove()
        }
        return
      }
      if (target?.startsWith('cell:')) {
        const key = target.slice(5)
        if (dd.from === 'tray') doPlace(dd.id, key)
        else {
          act(E.benchMove, dd.from, key)
          sfx.place()
        }
      } else if (dd.from !== 'tray') {
        act(E.benchRemove, dd.from)
        sfx.remove()
      }
    }
    const cancel = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      dragRef.current = null
      setDrag(null)
      setHover(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
  }

  const onCellClick = (key) => {
    if (game.bench[key]) return
    if (selected && game.inventory[selected]) doPlace(selected, key)
  }

  useEffect(() => {
    if (selected && !game.inventory[selected]) setSelected(null)
  }, [game.inventory, selected])

  const cells = []
  for (let y = 0; y < size.h; y++)
    for (let x = 0; x < size.w; x++) {
      const key = `${x},${y}`
      cells.push({ key, x, y, id: game.bench[key] })
    }

  const hs = heatState(ev.previewHeat, ev.preview.sta)
  const inspectPart = PART_MAP[inspect]
  const knownSyn = ev.synergies.filter((s) => s.known || fx.sense)
  const unknownSyn = ev.synergies.filter((s) => !s.known && !fx.sense)

  return (
    <div className={`workshop ${mobile ? 'm' : ''}`}>
      <div className="ws-top">
        {/* 작업대 */}
        <div className="ws-bench-wrap">
          <div className="ws-label">
            <span>작업대 {size.w}×{size.h}</span>
            <span className="muted">부품을 끌어다 놓기 · 맞닿으면 반응</span>
          </div>
          <div className="mat" ref={benchRef}>
            <div
              className="bench-grid"
              style={{ gridTemplateColumns: `repeat(${size.w}, ${cell}px)`, gridAutoRows: `${cell}px`, gap: GAP, width: size.w * cell + (size.w - 1) * GAP }}
            >
              {cells.map((c) => (
                <div
                  key={c.key}
                  className={`cell ${hover === `cell:${c.key}` ? 'hover' : ''} ${selected && !c.id ? 'can' : ''}`}
                  data-drop={`cell:${c.key}`}
                  onClick={() => onCellClick(c.key)}
                >
                  {c.id && !(drag && drag.from === c.key) && (
                    <PartTile
                      id={c.id}
                      size={cell < 60 ? 'sm' : 'md'}
                      className={`on-bench ${flash === c.key ? 'thunk' : ''} ${ev.inactive.includes(c.key) ? 'inactive' : ''}`}
                      onPointerDown={(e) => onDown(e, c.id, c.key)}
                      onMouseEnter={() => setInspect(c.id)}
                    />
                  )}
                </div>
              ))}
              {/* 맞닿음 표시 */}
              {ev.links.map((l, i) => {
                const known = l.synergies.filter((s) => s.known || fx.sense)
                const unknown = l.synergies.length - known.length
                const has = l.synergies.length > 0
                const left = l.dir === 'h' ? l.a.x * (cell + GAP) + cell - 3 : l.a.x * (cell + GAP) + cell / 2
                const top = l.dir === 'h' ? l.a.y * (cell + GAP) + cell / 2 : l.a.y * (cell + GAP) + cell - 3
                const names = l.synergies
                  .map((s) => (s.known || fx.sense ? ev.synergies.find((x) => x.id === s.id)?.syn.name : '???'))
                  .join(', ')
                return (
                  <div
                    key={i}
                    className={`link ${l.dir} ${has ? (unknown && !known.length ? 'unknown' : 'known') : 'none'}`}
                    style={{ left, top }}
                    title={has ? names : '반응 없음'}
                  >
                    {has ? (unknown && !known.length ? '?' : known.length + unknown > 1 ? `×${known.length + unknown}` : '✓') : ''}
                  </div>
                )
              })}
            </div>
          </div>
          {!ev.count && (
            <div className="ws-hint">
              ↓ 아래 부품을 <b>끌어다</b> 작업대에 놓으세요. {mobile ? '(또는 탭해서 선택 → 칸을 탭)' : ''}
            </div>
          )}
        </div>

        {/* 분석 */}
        <div className="ws-analysis">
          <div className="ws-label">
            <span>실시간 분석</span>
            <span className="muted mono">ANALYZER v0.{game.stage}</span>
          </div>
          <div className={`detect ${ev.recipe ? (ev.recipeKnown ? 'recipe' : 'tease') : ''}`}>
            {ev.count < 2 ? (
              <span className="muted">부품 2개 이상을 올리면 장치가 됩니다.</span>
            ) : ev.recipe && ev.recipeKnown ? (
              <>
                <b>★ 발명품 감지</b> {ev.recipe.name}
              </>
            ) : ev.recipe ? (
              <>
                <b>✦ 새로운 발명의 기운이 느껴진다…</b>
              </>
            ) : (
              <>
                <span className="muted">예상 장치</span> <b>{ev.autoName}</b> <span className="muted">· {ev.type?.name}</span>
              </>
            )}
          </div>
          <div className="ws-stats">
            {!mobile && <Radar stats={ev.preview} size={150} />}
            <StatBars stats={ev.preview} hidden={ev.hiddenBonus} />
          </div>
          <div className="meters">
            <Meter label="발열" value={`${ev.previewHeat} / 안정 ${ev.preview.sta}`} level={hs.level} note={hs.label} />
            <Meter label="실패 확률" value={`${Math.round(ev.fail * 100)}%`} level={ev.fail > 0.35 ? 3 : ev.fail > 0.2 ? 2 : 1} />
            {feats.includes('size') && <Meter label="부피" value={`${ev.volume} / ${ev.capacity}`} level={ev.over ? 3 : 1} note={ev.over ? '초과! 안정성↓' : '여유'} />}
            {feats.includes('power') && (
              <Meter label="전력" value={`공급 ${ev.supply} / 소모 ${ev.demand}`} level={ev.powerOk ? 1 : 3} note={ev.powerOk ? '정상' : '부족! 처리능력 ½'} />
            )}
          </div>
          <div className="syn-list">
            {knownSyn.map((s) => (
              <div key={s.id} className="syn known">
                <span className="syn-name">
                  {s.syn.name}
                  {s.times > 1 ? ` ×${s.times}` : ''}
                  {!s.known && <em className="new"> 미발견</em>}
                </span>
                <StatLine stats={s.syn.effect} compact />
              </div>
            ))}
            {unknownSyn.length > 0 && (
              <div className="syn unknown">
                <span className="syn-name">??? 미지의 반응 ×{unknownSyn.reduce((a, s) => a + s.times, 0)}</span>
                <span className="muted">조립하면 밝혀진다</span>
              </div>
            )}
            {ev.diversity > 0 && (
              <div className="syn bonus">
                <span className="syn-name">계열 다양성</span>
                <span className="mono">CRE +{ev.diversity}</span>
              </div>
            )}
            {ev.novel && (
              <div className="syn bonus">
                <span className="syn-name">첫 시도 조합</span>
                <span className="mono">CRE +2</span>
              </div>
            )}
            {ev.inactive.length > 0 && <div className="syn warn">소프트웨어 {ev.inactive.length}개가 연산 모듈과 닿지 않아 작동하지 않음</div>}
          </div>
        </div>
      </div>

      {/* 부품함 */}
      <div className="tray-wrap" data-drop="tray">
        <div className="tray-head">
          <div className="filters">
            <button className={`chip ${filter === 'all' ? 'on' : ''}`} onClick={() => setFilter('all')}>
              전체
            </button>
            {cats.map((c) => (
              <button key={c} className={`chip ${filter === c ? 'on' : ''}`} style={{ '--pc': CATEGORIES[c].color }} onClick={() => setFilter(c)}>
                <i className="dot" />
                {CATEGORIES[c].short}
              </button>
            ))}
          </div>
          <span className="muted small">부품함 (작업대 부품을 여기로 끌면 회수)</span>
        </div>
        <div className="tray">
          {shown.length === 0 && <Empty>보유한 부품이 없습니다. 상점에서 사 오세요.</Empty>}
          {shown.map(([id, n]) => (
            <PartTile
              key={id}
              id={id}
              count={n}
              selected={selected === id}
              dim={drag?.from === 'tray' && drag.id === id && n === 1}
              onPointerDown={(e) => onDown(e, id, 'tray')}
              onMouseEnter={() => setInspect(id)}
            />
          ))}
        </div>
        <div className="inspector">
          {inspectPart ? (
            <>
              <div className="in-head">
                <CatChip cat={inspectPart.cat} />
                <b>{inspectPart.name}</b>
                {inspectPart.rarity === 'rare' && <span className="rare-tag">희귀</span>}
              </div>
              <div className="in-stats">
                <StatLine stats={inspectPart.stats} compact />
                {inspectPart.heat ? <span className="mono">발열 {inspectPart.heat > 0 ? '+' : ''}{inspectPart.heat}</span> : null}
                {feats.includes('power') && inspectPart.power ? <span className="mono">전력 {inspectPart.power > 0 ? '+' : ''}{inspectPart.power}</span> : null}
                {feats.includes('size') && <span className="mono">부피 {inspectPart.size}</span>}
              </div>
              <p className="in-desc">{inspectPart.desc}</p>
            </>
          ) : (
            <span className="muted">부품에 마우스를 올리거나 탭하면 사양서가 표시됩니다.</span>
          )}
        </div>
      </div>

      <div className="ws-foot">
        <button className="btn" onClick={() => act(E.benchClear)} disabled={!ev.count}>
          비우기
        </button>
        <div className="ws-foot-info">
          {ev.count >= 2 ? (
            <>
              부품 {ev.count}개 · 실패 {Math.round(ev.fail * 100)}%
            </>
          ) : (
            <span className="muted">조립은 1시간이 걸립니다</span>
          )}
        </div>
        <button
          className="btn accent big"
          disabled={!can.ok}
          onClick={() => {
            sfx.click()
            act(E.craft)
          }}
          title={can.why}
        >
          {can.ok ? '조립하기 · 1시간' : can.why}
        </button>
      </div>

      {drag && drag.moved && (
        <div className="drag-ghost" style={{ left: drag.x, top: drag.y }}>
          <PartTile id={drag.id} />
        </div>
      )}
    </div>
  )
}

function Meter({ label, value, level = 1, note }) {
  return (
    <div className={`meter lv${level}`}>
      <span className="m-label">{label}</span>
      <span className="m-val mono">{value}</span>
      {note && <span className="m-note">{note}</span>}
    </div>
  )
}

function Storage({ game, act, onLoad }) {
  if (!game.devices.length) return <Empty>아직 만든 장치가 없습니다. 작업대에서 첫 발명을 시작하세요.</Empty>
  return (
    <div className="storage">
      {game.devices.map((d) => (
        <div key={d.id} className={`dev-card ${game.equipped === d.id ? 'equipped' : ''}`}>
          <div className="dc-head">
            <div>
              <div className="dc-name">{d.name}</div>
              <div className="muted small">
                {d.type} · {d.grade} · 총합 {d.score}
              </div>
            </div>
            {game.equipped === d.id && <span className="badge">장착 중</span>}
          </div>
          <div className="dc-body">
            <Radar stats={d.stats} size={110} />
            <div className="dc-side">
              <div className="mini-layout">
                {Object.values(d.layout).map((pid, i) => (
                  <PartTile key={i} id={pid} size="sm" />
                ))}
              </div>
              {d.traits.map((t) => (
                <div key={t.name} className="trait">
                  ⚙ {t.name} <StatLine stats={t.effect} compact />
                </div>
              ))}
              <div className="muted small">
                발열 {d.heat} · {Object.entries(d.stats)
                  .map(([k, v]) => `${STAT_NAME[k]} ${v}`)
                  .join(' / ')}
              </div>
            </div>
          </div>
          <div className="dc-actions">
            <button className="btn sm" disabled={game.equipped === d.id} onClick={() => act(E.equipDevice, d.id)}>
              장착
            </button>
            <button
              className="btn sm"
              onClick={async () => {
                const n = await askText('장치 이름을 지어 주세요', d.name)
                if (n) act(E.renameDevice, d.id, n)
              }}
            >
              이름
            </button>
            <button
              className="btn sm"
              onClick={async () => {
                if (await askConfirm(`${d.name}을(를) 분해할까요? 부품은 모두 부품함으로 돌아옵니다.`, { ok: '분해' })) act(E.disassemble, d.id)
              }}
            >
              분해
            </button>
            <button
              className="btn sm"
              title="같은 배치를 작업대에 다시 올립니다(분해 후 사용)"
              onClick={() => {
                act(E.benchLoadLayout, d.layout)
                onLoad()
              }}
            >
              배치 복사
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}
