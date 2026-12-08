import * as E from '../../game/engine.js'
import { STAGES, xpToNext } from '../../data/stages.js'
import { Panel } from '../common.jsx'
import { won } from '../../game/util.js'
import { Icon } from '../Icons.jsx'
import { isMuted, setMuted } from '../../game/sfx.js'
import { useState } from 'react'

export default function GrowthPanel({ game, act, onClose, onReset }) {
  const adv = E.advanceStatus(game)
  const [muted, setM] = useState(isMuted())
  const st = game.stats
  return (
    <Panel title="성장" code="GRW-00" onClose={onClose}>
      <div className="profile">
        <div className="pf-id">
          <div className="pf-photo">
            <div className="pf-head">
              <i />
              <i />
              <b />
            </div>
          </div>
          <div>
            <div className="pf-name">{game.player.name}</div>
            <div className="muted small">별명: {STAGES[game.stage - 1].name}</div>
            <div className="mono small">
              Lv.{game.level} · XP {game.xp}/{xpToNext(game.level)} · DAY {game.day}
            </div>
          </div>
        </div>
        <div className="pf-stats mono small">
          <span>총 수입 {won(st.earned)}</span>
          <span>알바 {st.jobs}회</span>
          <span>조립 {st.built}회</span>
          <span>실패 {st.failed}회</span>
          <span>시험 {st.exams}회</span>
          <span>발명품 {game.discovered.recipes.length}종</span>
        </div>
      </div>

      <div className="roadmap">
        {STAGES.map((s) => {
          const state = s.id < game.stage ? 'done' : s.id === game.stage ? 'cur' : 'locked'
          return (
            <div key={s.id} className={`rm-stage ${state}`}>
              <div className="rm-dot">{state === 'done' ? <Icon.check size={14} /> : state === 'locked' ? <Icon.lock size={12} /> : s.id}</div>
              <div className="rm-info">
                <b>
                  STAGE {s.id} · {s.name}
                </b>
                <div className="small muted">{s.desc}</div>
                <div className="small mono muted">
                  작업대 {s.bench.w}×{s.bench.h} · 제작 변수: {s.features.map((f) => ({ heat: '발열', size: '부피', power: '전력', software: '소프트웨어' })[f]).join(', ')}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {adv ? (
        <div className="advance">
          <div className="adv-head">
            <b>
              {adv.next.name}(으)로 진학하기
            </b>
            <span className="muted small">모든 조건을 채우면 진학할 수 있습니다. 준비금은 소모됩니다.</span>
          </div>
          {adv.items.map((i) => (
            <div key={i.label} className={`adv-item ${i.ok ? 'ok' : ''}`}>
              <span className="ai-check">{i.ok ? <Icon.check size={14} /> : ''}</span>
              <span>{i.label}</span>
              <span className="mono small muted">현재 {i.cur}</span>
            </div>
          ))}
          <button className="btn accent big" disabled={!adv.ok} onClick={() => act(E.advanceStage)}>
            {adv.ok ? `졸업하고 ${adv.next.name} 되기` : '조건 미달'}
          </button>
        </div>
      ) : (
        <div className="advance">
          <b>최종 단계입니다.</b> <span className="muted">전설의 최종 시험에서 B 이상을 받으면 엔딩.</span>
        </div>
      )}

      <div className="settings">
        <button className="btn sm" onClick={() => act(E.showResult)}>
          현재 성적표 보기
        </button>
        <button
          className="btn sm"
          onClick={() => {
            setMuted(!muted)
            setM(!muted)
          }}
        >
          {muted ? <Icon.mute size={14} /> : <Icon.sound size={14} />} 효과음 {muted ? '꺼짐' : '켜짐'}
        </button>
        <button className="btn sm danger" onClick={onReset}>
          처음부터 다시
        </button>
        <span className="muted small">진행 상황은 이 브라우저에 자동 저장됩니다.</span>
      </div>
    </Panel>
  )
}
