import { useState } from 'react'
import * as E from '../../game/engine.js'
import { EXAMS } from '../../data/exams.js'
import { QUESTS } from '../../data/quests.js'
import { STAT_NAME, STAT_KEYS } from '../../data/categories.js'
import { Panel, Radar, Empty } from '../common.jsx'
import { successChance } from '../../game/exam.js'
import { won } from '../../game/util.js'
import { Icon } from '../Icons.jsx'

export default function MissionPanel({ game, onExam, onClose, onGo }) {
  const [tab, setTab] = useState('exam')
  return (
    <Panel
      title="미션"
      code="MSN-05"
      onClose={onClose}
      tabs={[
        { id: 'exam', label: '시험' },
        { id: 'quest', label: '목표' },
      ]}
      tab={tab}
      onTab={setTab}
    >
      {tab === 'exam' ? <Exams game={game} onExam={onExam} /> : <Quests game={game} onGo={onGo} />}
    </Panel>
  )
}

function Exams({ game, onExam }) {
  const list = EXAMS.filter((e) => e.stage === game.stage)
  const firstOpen = list.find((e) => !E.examStatus(game, e).locked && !game.exams[e.id]?.best) || list[0]
  const [sel, setSel] = useState(firstOpen?.id)
  const [devId, setDevId] = useState(game.equipped)
  const exam = list.find((e) => e.id === sel) || list[0]
  const device = game.devices.find((d) => d.id === devId) || game.devices.find((d) => d.id === game.equipped) || game.devices[0]
  const targets = {}
  if (exam) for (const r of exam.rounds) targets[r.stat] = Math.max(targets[r.stat] || 0, r.target)
  const status = exam && E.examStatus(game, exam)
  const expect = exam && device ? Math.round(exam.rounds.reduce((s, r) => s + successChance(device.stats[r.stat] || 0, r.target), 0) / exam.rounds.length * 100) : 0

  return (
    <div className="exams">
      <div className="exam-list">
        {list.map((e) => {
          const st = E.examStatus(game, e)
          const rec = game.exams[e.id]
          return (
            <button key={e.id} className={`exam-item ${sel === e.id ? 'on' : ''} ${st.locked ? 'locked' : ''} ${e.final ? 'final' : ''}`} onClick={() => setSel(e.id)}>
              <span className="ei-name">
                {e.final && <span className="final-tag">FINAL</span>}
                {st.locked ? <Icon.lock size={12} /> : null} {e.name}
              </span>
              <span className={`grade g-${rec?.best || 'none'}`}>{rec?.best || '—'}</span>
            </button>
          )
        })}
      </div>
      {exam && (
        <div className="exam-detail">
          <div className="ed-head">
            <h3>{exam.name}</h3>
            <span className="muted small mono">
              {exam.hours}시간 · S등급 보상 {won(exam.reward.money * 1.5)} · XP {Math.round(exam.reward.xp * 1.5)} · RP {Math.round(exam.reward.rp * 1.5)} (최고 등급 갱신 시)
            </span>
          </div>
          <p className="muted ed-desc">{exam.desc}</p>
          <div className="ed-body">
            <div className="ed-rounds">
              {exam.rounds.map((r, i) => {
                const v = device?.stats[r.stat] || 0
                const p = successChance(v, r.target)
                return (
                  <div key={i} className="round-row">
                    <span className="rr-label">{r.label}</span>
                    <span className="rr-stat">{STAT_NAME[r.stat]}</span>
                    <span className={`rr-cmp mono ${v >= r.target ? 'ok' : 'low'}`}>
                      {device ? v : '–'} / {r.target}
                    </span>
                    <span className="rr-p mono">{device ? `${Math.round(p * 100)}%` : ''}</span>
                  </div>
                )
              })}
              <div className="muted small">빨간 점선 = 시험 요구치 · 노란 영역 = 장치 성능</div>
            </div>
            <Radar stats={device?.stats} targets={targets} size={170} />
          </div>
          <div className="ed-foot">
            {game.devices.length ? (
              <label className="dev-select">
                <span className="small muted">사용 장치</span>
                <select value={device?.id} onChange={(e) => setDevId(e.target.value)}>
                  {game.devices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} (총합 {d.score}{d.heat > d.stats.sta ? ', 과열 위험' : ''})
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <span className="muted">공방에서 장치를 먼저 만드세요.</span>
            )}
            <div className="ed-go">
              {device && <span className="small mono">예상 성공률 {expect}%</span>}
              <button className="btn accent big" disabled={!status.ok} onClick={() => onExam(exam.id, device.id)}>
                {status.ok ? `응시하기 · ${exam.hours}시간` : status.why}
              </button>
            </div>
          </div>
          {device && device.heat > device.stats.sta && <div className="callout warn">이 장치는 발열({device.heat})이 안정성({device.stats.sta})보다 높아 시험 중 과열될 수 있습니다.</div>}
        </div>
      )}
      {!list.length && <Empty>이 단계의 시험이 준비 중입니다.</Empty>}
    </div>
  )
}

function Quests({ game, onGo }) {
  const list = QUESTS.filter((q) => q.stage <= game.stage)
  const cur = E.currentQuest(game)
  return (
    <div className="quests">
      {list.map((q) => {
        const done = game.quests.done.includes(q.id)
        const isCur = cur?.id === q.id
        return (
          <div key={q.id} className={`quest ${done ? 'done' : ''} ${isCur ? 'cur' : ''}`}>
            <span className="q-check">{done ? <Icon.check size={16} /> : isCur ? '▶' : ''}</span>
            <div className="q-info">
              <b>{q.title}</b>
              <div className="small muted">{q.desc}</div>
              {q.reward && (q.reward.money || q.reward.rp || q.reward.xp) ? (
                <div className="small mono q-rew">
                  보상 {q.reward.money ? `${won(q.reward.money)} ` : ''}
                  {q.reward.rp ? `RP+${q.reward.rp} ` : ''}
                  {q.reward.xp ? `XP+${q.reward.xp}` : ''}
                </div>
              ) : null}
            </div>
            {isCur && (
              <button className="btn sm" onClick={() => onGo(q.panel)}>
                이동
              </button>
            )}
          </div>
        )
      })}
      <div className="muted small" style={{ marginTop: 10 }}>
        각 단계의 진학 조건은 [성장] 메뉴에서 확인할 수 있습니다. 성능 5종: {STAT_KEYS.map((k) => STAT_NAME[k]).join(' · ')}
      </div>
    </div>
  )
}
