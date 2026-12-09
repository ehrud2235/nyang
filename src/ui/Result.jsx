import { seatLabel, EXAM } from '../sim/constants.js'

const OUTCOME = {
  passed: ['합격', 'good'],
  survived: ['생존 (시험 무효)', 'good'],
  caught: ['적발 → 탈락', 'bad'],
  failed: ['불합격 → 탈락', 'bad'],
}

const REASON = {
  time: '시험 종료',
  allCaught: '숨어 있던 인간을 모두 찾아냈다',
  teacherDied: '감독관이 무고한 AI를 잡았다',
}

export default function Result({ view, role, mySeat, myId, onAgain, againLabel = '다시 하기', onMenu, menuLabel = '메뉴로', note }) {
  const r = view?.result
  if (!r) return null
  let headline
  let good
  if (role === 'teacher') {
    good = r.winner === 'teacher'
    headline = good ? '감독 성공' : !r.teacher.alive ? '감독관 사망' : '감독 실패'
  } else if (role === 'student' || role === 'spectator') {
    const me = r.humans.find((h) => (mySeat != null && h.seat === mySeat) || (myId != null && h.id === myId))
    good = me ? me.outcome === 'passed' || me.outcome === 'survived' : r.winner === 'students'
    headline = me ? (good ? '살아남았다' : '탈락') : r.winner === 'students' ? '학생 승리' : '감독관 승리'
  }
  return (
    <div className="result-wrap">
      <div className={`result ${good ? 'good' : 'bad'}`}>
        <div className="r-kicker">{REASON[r.reason]}</div>
        <h2>{headline}</h2>
        <div className="r-winner">{r.winner === 'teacher' ? '감독관 승리' : '학생 승리'}</div>
        <div className="r-list">
          <div className="r-row teacher">
            <span className="r-who">감독관 · {r.teacher.name}</span>
            <span className={`r-out ${r.teacher.alive ? 'good' : 'bad'}`}>
              {r.teacher.alive ? `생존 · 적발 ${r.teacher.catches}명` : `사망 (${seatLabel(r.wrongSeat)} AI를 잡음)`}
            </span>
          </div>
          {r.humans.map((h) => {
            const [label, cls] = OUTCOME[h.outcome] || ['?', '']
            const isMe = (mySeat != null && h.seat === mySeat) || (myId != null && h.id === myId)
            return (
              <div key={h.seat} className={`r-row ${isMe ? 'me' : ''}`}>
                <span className="r-who">
                  {seatLabel(h.seat)} · {h.name}
                  {h.kind === 'bot' ? ' (봇)' : ''}
                  {isMe ? ' (나)' : ''}
                </span>
                <span className="r-score">
                  {h.answered}/{EXAM.questions}
                </span>
                <span className={`r-out ${cls}`}>{label}</span>
              </div>
            )
          })}
        </div>
        {note && <div className="r-note">{note}</div>}
        <div className="r-actions">
          {onAgain && (
            <button className="btn primary" onClick={onAgain}>
              {againLabel}
            </button>
          )}
          {onMenu && (
            <button className="btn" onClick={onMenu}>
              {menuLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
