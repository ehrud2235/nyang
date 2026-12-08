import { useEffect, useState } from 'react'
import * as E from '../game/engine.js'
import { JOB_MAP } from '../data/jobs.js'
import { EVENTS } from '../data/events.js'
import { EXAM_MAP } from '../data/exams.js'
import { PART_MAP } from '../data/parts.js'
import { SYNERGY_MAP } from '../data/synergies.js'
import { RECIPE_MAP } from '../data/recipes.js'
import { getStage } from '../data/stages.js'
import { PartTile, Radar, StatLine } from './common.jsx'
import { won } from '../game/util.js'
import { sfx } from '../game/sfx.js'
import { drawShareCard } from './shareCard.js'
import { askText } from './dialogs.jsx'

function Dialog({ children, onClose, className = '', code }) {
  return (
    <div className="dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`dialog ${className}`}>
        {code && <div className="dlg-code mono">{code}</div>}
        {children}
      </div>
    </div>
  )
}

export function StoryModal({ game, onClose }) {
  const [page, setPage] = useState(0)
  const name = game.player.name
  const pages = [
    {
      t: '받아쓰기 0점.',
      b: `초등학교 3학년 ${name}은(는) 받아쓰기에서 0점을 받았다. 반 친구들은 웃었다. ${name}의 표정은 변하지 않았다.`,
    },
    {
      t: '공부 대신, 공학.',
      b: `그날 밤 ${name}은(는) 결심했다. "공부를 하는 장치를 만들면 된다." 이것이 훗날 "${getStage(1).name}"라 불리게 될 인간의 첫 번째 잘못된 결론이었다.`,
    },
    {
      t: '조작법은 간단하다.',
      b: '아르바이트로 돈을 벌고 → 상점에서 부품을 사고 → 공방에서 부품을 끌어다 맞붙여 장치를 조립하고 → 시험에서 성능을 평가받는다. 하단의 "다음 할 일"을 따라가면 된다.',
      note: '※ 이 게임의 모든 장치와 부품은 현실에 존재하지 않는 가상의 발명품입니다. 실제 시험은 공부로 보세요.',
    },
  ]
  const p = pages[page]
  return (
    <Dialog className="story" code={`STORY ${page + 1}/${pages.length}`}>
      <h2>{p.t}</h2>
      <p>{p.b}</p>
      {p.note && <p className="note">{p.note}</p>}
      <div className="dlg-actions">
        {page < pages.length - 1 ? (
          <>
            <button className="btn ghost" onClick={onClose}>
              건너뛰기
            </button>
            <button className="btn primary" onClick={() => setPage(page + 1)}>
              다음
            </button>
          </>
        ) : (
          <button className="btn accent big" onClick={onClose}>
            시작하기
          </button>
        )}
      </div>
    </Dialog>
  )
}

export function JobModal({ m, onClose }) {
  const job = JOB_MAP[m.jobId]
  useEffect(() => sfx.coin(), [])
  return (
    <Dialog onClose={onClose} code="JOB REPORT">
      <h3>{job.name}</h3>
      <p className="quote">{m.line}</p>
      <div className="reward-row">
        <span className="big-num mono">+{won(m.pay)}</span>
        <span className="mono">XP +{m.xp}</span>
        {m.doubled && <span className="sale">특근 ×2</span>}
        {m.mood === 'great' && <span className="badge good">보너스</span>}
      </div>
      {m.found && (
        <div className="found">
          <PartTile id={m.found} size="sm" /> 일하다가 <b>{PART_MAP[m.found].name}</b>을(를) 주웠다.
        </div>
      )}
      <div className="dlg-actions">
        <button className="btn primary" onClick={onClose} autoFocus>
          확인
        </button>
      </div>
    </Dialog>
  )
}

const FAIL_TEXT = {
  overheat: { t: '과열!', b: '장치가 "푸슉" 소리를 내며 연기를 뿜었다. 학생은 표정 변화 없이 창문을 열었다.' },
  explode: { t: '대분해!', b: '조립하는 순간 부품이 사방으로 튀었다. 일부는 침대 밑으로 들어가 영영 돌아오지 않았다.' },
  glitch: { t: '오작동', b: '장치는 완성되었지만, 어딘가 이상하다.' },
  surprise: { t: '예상치 못한 기능', b: '설계에 없던 기능이 생겼다. 아무도 원하지 않았지만, 나쁘지 않다.' },
}

export function CraftModal({ m, onClose, act }) {
  const d = m.device
  const ok = m.outcome === 'success'
  useEffect(() => {
    if (d) sfx.success()
    else sfx.fail()
  }, [d])
  const ft = FAIL_TEXT[m.outcome]
  return (
    <Dialog onClose={onClose} className={`craft ${d ? '' : 'failed'}`} code="ASSEMBLY REPORT">
      {d ? (
        <>
          <div className="craft-head">
            <span className={`stamp ${ok ? 'ok' : 'odd'}`}>{ok ? '조립 성공' : ft.t}</span>
            {m.newRecipe && <span className="badge gold">★ 새 발명품</span>}
          </div>
          <h2 className="dev-name">{d.name}</h2>
          <div className="muted">
            {d.type} · {d.grade} · 총합 {d.score}
          </div>
          {m.newRecipe && <p className="quote">{RECIPE_MAP[m.newRecipe].flavor}</p>}
          {!ok && <p className="quote">{ft.b}</p>}
          <div className="craft-body">
            <Radar stats={d.stats} size={150} />
            <div>
              {Object.entries(d.stats).map(([k, v]) => (
                <div key={k} className="mono small">
                  {({ sta: '안정성', cmp: '호환성', pow: '처리능력', dur: '지속성', cre: '창의성' })[k]} {v}
                </div>
              ))}
              <div className="mono small muted">발열 {d.heat}</div>
              {m.trait && (
                <div className="trait">
                  ⚙ 특성: {m.trait.name} <StatLine stats={m.trait.effect} compact />
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="craft-head">
            <span className="stamp bad">{ft.t}</span>
          </div>
          <p className="quote">{ft.b}</p>
          <div className="lost">
            잃은 부품:{' '}
            {m.lost.map((id, i) => (
              <PartTile key={i} id={id} size="sm" />
            ))}
            <span className="muted small">나머지 부품은 부품함으로 돌아왔다.</span>
          </div>
        </>
      )}
      {m.newSyn.length > 0 && (
        <div className="discoveries">
          {m.newSyn.map((id) => (
            <div key={id} className="disc">
              <b>시너지 발견</b> {SYNERGY_MAP[id].name} <StatLine stats={SYNERGY_MAP[id].effect} compact />
            </div>
          ))}
        </div>
      )}
      <div className="reward-row small mono">
        RP +{m.rp} · XP +{m.xp} {m.newCombo && <span className="muted">(새로운 조합)</span>}
      </div>
      <div className="dlg-actions">
        {d && (
          <button
            className="btn"
            onClick={async () => {
              const n = await askText('장치 이름을 지어 주세요', d.name)
              if (n) act(E.renameDevice, d.id, n)
            }}
          >
            이름 짓기
          </button>
        )}
        <button className="btn primary" onClick={onClose} autoFocus>
          확인
        </button>
      </div>
    </Dialog>
  )
}

export function EventModal({ m, onClose }) {
  const ev = EVENTS.find((e) => e.id === m.eventId)
  const f = ev.effect
  return (
    <Dialog onClose={onClose} className="event" code="MORNING EVENT">
      <div className="ev-icon">{ev.icon}</div>
      <h3>{ev.title}</h3>
      <p className="quote">{ev.text}</p>
      <div className="reward-row mono small">
        {f.money ? <span>+{won(f.money * m.mult)}</span> : null}
        {f.rp ? <span>RP +{f.rp * m.mult}</span> : null}
        {f.xp ? <span>XP +{f.xp * m.mult}</span> : null}
        {f.hours ? <span>오늘 시간 {f.hours > 0 ? '+' : ''}{f.hours}h</span> : null}
      </div>
      {m.extra?.part && (
        <div className="found">
          <PartTile id={m.extra.part} size="sm" /> 상점에 <b>{PART_MAP[m.extra.part].name}</b> 입고 (오늘만)
        </div>
      )}
      {m.extra?.parts && (
        <div className="found">
          {m.extra.parts.map((id, i) => (
            <PartTile key={i} id={id} size="sm" />
          ))}{' '}
          획득!
        </div>
      )}
      {m.extra?.lost !== undefined && (
        <div className="found">{m.extra.lost ? <>사라진 부품: <PartTile id={m.extra.lost} size="sm" /></> : '버릴 게 없어서 아무 일도 없었다.'}</div>
      )}
      <div className="dlg-actions">
        <button className="btn primary" onClick={onClose} autoFocus>
          확인
        </button>
      </div>
    </Dialog>
  )
}

// 시험 시뮬레이션 (패널 영역에 답안지처럼 표시)
export function ExamSheet({ m, onClose, onPhase }) {
  const exam = EXAM_MAP[m.examId]
  const n = m.sim.rounds.length
  const [step, setStep] = useState(0)
  const done = step > n
  useEffect(() => {
    onPhase?.(done ? 'done' : 'run')
  }, [done, onPhase])
  useEffect(() => {
    if (step > n) return
    const t = setTimeout(
      () => {
        setStep((s) => s + 1)
        if (step < n) sfx.tick()
        else sfx.stamp()
      },
      step === 0 ? 700 : 1050,
    )
    return () => clearTimeout(t)
  }, [step, n])
  useEffect(() => {
    if (done) {
      if (['S', 'A', 'B'].includes(m.sim.grade)) setTimeout(() => sfx.success(), 200)
      else setTimeout(() => sfx.fail(), 200)
    }
  }, [done, m.sim.grade])
  return (
    <section className="panel exam-sheet">
      <header className="panel-head">
        <div className="ph-title">
          <span className="ph-code">EXAM SIM</span>
          <h2>{exam.name}</h2>
        </div>
        {!done && (
          <button className="btn sm ghost" onClick={() => setStep(n + 1)}>
            건너뛰기
          </button>
        )}
      </header>
      <div className="panel-body">
        <div className="exam-paper">
          <div className="sheet-top">
            <span>
              성명: <b>{m.studentName}</b>
            </span>
            <span>
              사용 장치: <b>{m.deviceName}</b>
            </span>
          </div>
          {m.sim.overheated && <div className="callout warn small">장치 발열이 안정성보다 높다. 과열 위험.</div>}
          <ol className="sheet-rounds">
            {m.sim.rounds.map((r, i) => {
              const shown = step > i
              return (
                <li key={i} className={`sr ${shown ? 'shown ' + r.outcome : 'pending'}`}>
                  <div className="sr-head">
                    <span className="sr-label">{r.label}</span>
                    <span className="sr-stat mono">
                      {r.statName} {r.value}/{r.target}
                    </span>
                    <span className="sr-mark">{shown ? (r.outcome === 'success' ? '○' : r.outcome === 'partial' ? '△' : '✕') : step === i ? '…' : ''}</span>
                  </div>
                  {shown && (
                    <div className="sr-line">
                      {r.event && <span className="neg">{r.event} </span>}
                      {r.line}
                    </div>
                  )}
                  {step === i && <div className="sr-line muted">장치 작동 중…</div>}
                </li>
              )
            })}
          </ol>
          {done && (
            <div className="sheet-result">
              <div className={`grade-stamp g-${m.sim.grade}`}>
                <span className="gs-grade">{m.sim.grade}</span>
                <span className="gs-score mono">{m.sim.score}점</span>
              </div>
              <div className="sr-rewards">
                <div className="mono">
                  +{won(m.reward.money)} · XP +{m.reward.xp} · RP +{m.reward.rp}
                </div>
                {m.firstPass && <div className="badge gold">첫 통과 보너스 ×1.5</div>}
                {m.repeat && <div className="small muted">최고 등급을 갱신하지 못해 보상이 줄었다.</div>}
                <div className="muted small">
                  {m.sim.grade === 'S'
                    ? '선생님이 안경을 고쳐 썼다. 이유는 말하지 않았다.'
                    : m.sim.grade === 'A'
                      ? '훌륭하다. 표정은 변하지 않았다.'
                      : m.sim.grade === 'B'
                        ? '합격선이다. 장치가 미세하게 안도했다.'
                        : m.sim.grade === 'C'
                          ? '아슬아슬하다. 다음에는 장치를 개량해 보자.'
                          : '장치가 시험지를 먹었다. 공방으로 돌아가자.'}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      <footer className="panel-foot">
        <button className="btn primary big" disabled={!done} onClick={onClose}>
          {done ? '확인' : '채점 중…'}
        </button>
      </footer>
    </section>
  )
}

// 다른 페이지 안(iframe)에 들어가 있으면 다운로드·공유가 막혀 있는 경우가 많다.
const EMBEDDED = (() => {
  try {
    return window.self !== window.top
  } catch {
    return true
  }
})()

export function ResultModal({ m, onClose }) {
  const r = m.result
  const [img, setImg] = useState(null)
  const [note, setNote] = useState('')
  useEffect(() => {
    const url = drawShareCard(r)
    setImg(url)
  }, [r])
  const shareText = `[CHEAT CAT : 냥이의 탄생] ${r.name}의 성장 결과는 「${r.title.name}」! ${r.stageName} · DAY ${r.day} · 발명품 ${r.recipes}종`
  const download = () => {
    const a = document.createElement('a')
    a.href = img
    a.download = `cheatcat-${r.title.id}.png`
    a.click()
  }
  const share = async () => {
    try {
      if (navigator.share && navigator.canShare) {
        const blob = await (await fetch(img)).blob()
        const file = new File([blob], `cheatcat-${r.title.id}.png`, { type: 'image/png' })
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], text: shareText })
          return
        }
      }
      if (navigator.share) {
        await navigator.share({ text: shareText })
        return
      }
      await copy()
    } catch (e) {
      if (e?.name === 'AbortError') return // 사용자가 공유 창을 닫음
      await copy()
    }
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareText)
      setNote('결과 문구를 복사했습니다. SNS에 붙여 넣으세요.')
    } catch {
      setNote('복사할 수 없는 환경입니다. 카드 이미지를 길게 눌러(또는 우클릭) 저장하세요.')
    }
  }
  return (
    <Dialog className="result" code={m.preview ? 'REPORT CARD (중간)' : m.graduated === 5 ? 'ENDING' : `GRADUATION · STAGE ${m.graduated}`}>
      <div className="result-wrap">
        <div className="result-card-img">{img ? <img src={img} alt="성장 결과 카드" /> : <div className="muted">카드 인쇄 중…</div>}</div>
        <div className="result-info">
          {!m.preview && <div className="muted small">{m.graduated === 5 ? '모든 단계를 마쳤다.' : `${getStage(m.graduated).name} 졸업!`}</div>}
          <h2 style={{ color: r.title.color }}>{r.title.name}</h2>
          <p className="quote">{r.title.quote}</p>
          <p>{r.title.desc}</p>
          <div className="mono small result-stats">
            <span>DAY {r.day}</span>
            <span>Lv.{r.level}</span>
            <span>총 수입 {won(r.earned)}</span>
            <span>조립 {r.built} / 실패 {r.failed}</span>
            <span>발명품 {r.recipes}종</span>
            <span>시너지 {r.synergies}종</span>
          </div>
          {!m.preview && m.graduated < 5 && (
            <div className="callout">
              <b>{getStage(m.graduated + 1).name}</b> 단계가 열렸다. 새로운 부품, 연구, 시험, 아르바이트를 확인하자.
            </div>
          )}
          {note && <div className="small muted">{note}</div>}
          <div className="small muted">
            {EMBEDDED ? '카드 이미지를 길게 누르거나 우클릭해서 저장하세요.' : '카드 이미지를 길게 누르거나 우클릭해서 저장할 수도 있습니다.'}
          </div>
          <div className="dlg-actions wrap">
            {!EMBEDDED && (
              <button className="btn" onClick={download} disabled={!img}>
                이미지 저장
              </button>
            )}
            {!EMBEDDED && (
              <button className="btn" onClick={share} disabled={!img}>
                공유하기
              </button>
            )}
            <button className="btn" onClick={copy}>
              문구 복사
            </button>
            <button className="btn primary" onClick={onClose}>
              {m.preview ? '닫기' : '계속하기'}
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  )
}
