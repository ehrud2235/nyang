import * as E from '../../game/engine.js'
import { JOBS } from '../../data/jobs.js'
import { Panel } from '../common.jsx'
import { won } from '../../game/util.js'
import { Icon } from '../Icons.jsx'

const PLACE_ICON = { store: '편', cafe: '카', logistics: '물', odd: '단' }

export default function JobPanel({ game, onWork, onClose, onPreview }) {
  const list = JOBS.filter((j) => j.stage <= game.stage + 1).sort((a, b) => a.stage - b.stage || a.minLevel - b.minLevel)
  const left = E.hoursLeft(game)
  return (
    <Panel title="아르바이트" code="JOB-03" onClose={onClose}>
      <div className="job-top">
        <div>
          남은 시간 <b className="mono">{left}시간</b>
          {game.flags.doublePay && <span className="sale"> 오늘 수입 ×2</span>}
        </div>
        <span className="muted small">일하면 시간이 흐르고, 진행 중인 연구도 함께 진행됩니다.</span>
      </div>
      <div className="job-list">
        {list.map((j) => {
          const st = E.canDoJob(game, j)
          const locked = j.stage > game.stage
          return (
            <div key={j.id} className={`job-card ${locked ? 'locked' : ''}`} onMouseEnter={() => onPreview(j.place)} onFocus={() => onPreview(j.place)}>
              <div className="jc-place">
                <span className="jc-ico">{PLACE_ICON[j.place]}</span>
                <span className="small">{j.placeName}</span>
              </div>
              <div className="jc-info">
                <b>{locked ? '???' : j.name}</b>
                <div className="muted small">{locked ? `STAGE ${j.stage}에서 개방` : j.desc}</div>
                <div className="jc-meta mono">
                  <span>
                    <Icon.clock size={13} /> {j.hours}h
                  </span>
                  <span>
                    {won(j.pay[0])}~{won(j.pay[1])}
                  </span>
                  <span>XP +{j.xp}</span>
                  {j.minLevel > 1 && <span className={game.level < j.minLevel ? 'neg' : ''}>Lv.{j.minLevel}+</span>}
                </div>
              </div>
              <button className="btn primary" disabled={!st.ok} onClick={() => onWork(j)}>
                {st.ok ? '일하기' : st.why}
              </button>
            </div>
          )
        })}
      </div>
      {left < 2 && (
        <div className="callout">
          오늘은 시간이 거의 없습니다. 하단의 <b>잠자기</b>로 하루를 마치세요. 자는 동안에도 연구는 진행됩니다.
        </div>
      )}
    </Panel>
  )
}
