import * as E from '../../game/engine.js'
import { RESEARCH, RESEARCH_MAP } from '../../data/research.js'
import { PART_MAP } from '../../data/parts.js'
import { STAGES } from '../../data/stages.js'
import { Panel } from '../common.jsx'
import { won } from '../../game/util.js'
import { Icon } from '../Icons.jsx'
import { sfx } from '../../game/sfx.js'

function effectText(r) {
  const f = r.effects
  const out = []
  if (f.unlockParts) out.push(`부품 개방: ${f.unlockParts.map((p) => PART_MAP[p]?.short).join(', ')}`)
  if (f.bench) out.push(`작업대 ${f.bench.w ? `가로 +${f.bench.w}` : ''}${f.bench.h ? `세로 +${f.bench.h}` : ''}`)
  if (f.failReduce) out.push(`실패 확률 −${Math.round(f.failReduce * 100)}%p`)
  if (f.discount) out.push(`상점 할인 ${Math.round(f.discount * 100)}%`)
  if (f.sense) out.push('미발견 시너지 미리보기')
  if (f.capacity) out.push(`부피 한도 +${f.capacity}`)
  return out.join(' · ')
}

export default function ResearchPanel({ game, act, onClose, onFocus }) {
  const active = game.research.active
  const ar = active && RESEARCH_MAP[active.id]
  const speed = 1 + E.effects(game).researchSpeed
  return (
    <Panel title="연구" code="RSC-07" onClose={onClose}>
      <div className="rs-status">
        {ar ? (
          <>
            <div className="rs-now">
              <span className="muted small">진행 중</span>
              <b>{ar.name}</b>
              <span className="mono small">
                {active.progress.toFixed(1)} / {active.hours}h
              </span>
            </div>
            <div className="bar">
              <i style={{ width: `${(active.progress / active.hours) * 100}%` }} />
            </div>
            <div className="rs-focus">
              <span className="muted small">
                다른 일을 하는 동안 ½ 속도 · 밤사이 +{E.RESEARCH_RATE.night}h · 몰두하면 2배{speed > 1 ? ` · 도구 보너스 ×${speed.toFixed(2)}` : ''}
              </span>
              <button className="btn sm primary" disabled={!E.canFocus(game).ok} onClick={onFocus}>
                {E.canFocus(game).ok ? '연구에 몰두 · 2시간' : E.canFocus(game).why}
              </button>
            </div>
          </>
        ) : (
          <div className="muted">진행 중인 연구가 없습니다. 연구는 한 번에 하나씩, 시간이 흐르면 진행됩니다.</div>
        )}
        <div className="rs-wallet mono">
          보유 {won(game.money)} · RP {game.rp}
        </div>
      </div>
      {STAGES.map((stg) => {
        const list = RESEARCH.filter((r) => r.stage === stg.id)
        if (!list.length) return null
        const stageLocked = stg.id > game.stage
        if (stg.id > game.stage + 1) return null
        return (
          <div key={stg.id} className={`rs-stage ${stageLocked ? 'locked' : ''}`}>
            <div className="rs-stage-head">
              <span className="mono">STAGE {stg.id}</span> <b>{stg.name}</b> <span className="muted small">· {stg.place}</span>
              {stageLocked && (
                <span className="muted small">
                  {' '}
                  <Icon.lock size={12} /> 진학 후 개방
                </span>
              )}
            </div>
            <div className="rs-grid">
              {list.map((r) => {
                const status = E.researchStatus(game, r)
                const afford = game.money >= r.cost.money && game.rp >= r.cost.rp
                return (
                  <div key={r.id} className={`rs-node ${status}`}>
                    <div className="rn-head">
                      <b>{stageLocked ? '???' : r.name}</b>
                      {status === 'done' && <span className="badge good">완료</span>}
                      {status === 'active' && <span className="badge">진행 중</span>}
                    </div>
                    {!stageLocked && (
                      <>
                        <div className="rn-desc">{r.desc}</div>
                        <div className="rn-eff">{effectText(r)}</div>
                        {r.requires.length > 0 && (
                          <div className="rn-req small">
                            선행: {r.requires.map((q) => (
                              <span key={q} className={game.research.done.includes(q) ? 'ok' : 'no'}>
                                {RESEARCH_MAP[q].name}
                              </span>
                            ))}
                          </div>
                        )}
                        {status === 'available' && (
                          <div className="rn-foot">
                            <span className="mono small">
                              {won(r.cost.money)} · RP {r.cost.rp} · {r.hours}h
                            </span>
                            <button
                              className="btn sm primary"
                              disabled={!afford || !!active}
                              onClick={() => {
                                act(E.startResearch, r.id)
                                sfx.click()
                              }}
                            >
                              {active ? '다른 연구 중' : afford ? '연구 시작' : '자금 부족'}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )
      })}
    </Panel>
  )
}
