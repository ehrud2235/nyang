import { useState } from 'react'
import { Rules } from './Title.jsx'

const DURS = [
  [120, '2분'],
  [180, '3분'],
  [240, '4분'],
]
const DIFFS = [
  ['easy', '쉬움'],
  ['normal', '보통'],
  ['hard', '어려움'],
]

export default function Lobby({ online, onBack, name, setName }) {
  const { client, status, myId, room, error } = online
  const [code, setCode] = useState(() => new URLSearchParams(location.search).get('room') || '')
  const isHost = room && room.hostId === myId

  if (status === 'closed' && !room && online.lost) {
    return (
      <div className="title-screen">
        <div className="title-card narrow">
          <h2>서버와 연결이 끊겼어요</h2>
          <p className="muted">{error || '네트워크 상태를 확인하고 다시 연결해 보세요.'}</p>
          <div className="lobby-actions row">
            <button className="btn primary" onClick={() => client.reconnect()}>
              다시 연결
            </button>
            <button className="btn" onClick={onBack}>
              ← 메뉴로
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (status === 'closed' && !room) {
    return (
      <div className="title-screen">
        <div className="title-card narrow">
          <h2>온라인 서버에 연결할 수 없어요</h2>
          <p className="muted">
            온라인 방은 게임 서버가 필요합니다. 터미널에서 <code>npm run dev</code>(개발) 또는 <code>npm run build && npm start</code>로 서버를 켜고 그 주소로
            접속하세요. 다른 서버를 쓰려면 주소 뒤에 <code>?server=wss://서버주소/ws</code>를 붙이면 됩니다.
          </p>
          <button className="btn" onClick={onBack}>
            ← 메뉴로
          </button>
        </div>
      </div>
    )
  }

  if (!room) {
    return (
      <div className="title-screen">
        <div className="title-card narrow">
          <h2>온라인 방</h2>
          <p className="muted">{status === 'open' ? '서버에 연결됨' : status === 'reconnecting' && online.lost ? '다시 연결하는 중…' : '서버에 연결하는 중…'}</p>
          <label className="field">
            <span>내 이름</span>
            <input value={name} maxLength={12} onChange={(e) => setName(e.target.value)} placeholder="닉네임" />
          </label>
          <div className="lobby-actions">
            <button className="btn primary" disabled={status !== 'open'} onClick={() => client.send({ type: 'create', name })}>
              방 만들기
            </button>
            <div className="join-row">
              <input
                value={code}
                maxLength={4}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="방 코드"
                onKeyDown={(e) => e.key === 'Enter' && client.send({ type: 'join', code, name })}
              />
              <button className="btn" disabled={status !== 'open' || code.length < 4} onClick={() => client.send({ type: 'join', code, name })}>
                참가
              </button>
            </div>
          </div>
          {error && <div className="error">{error}</div>}
          <button className="link-btn" onClick={onBack}>
            ← 메뉴로
          </button>
        </div>
      </div>
    )
  }

  const st = room.settings
  const set = (patch) => client.send({ type: 'settings', settings: { ...st, ...patch } })
  const link = `${location.origin}${location.pathname}?room=${room.code}${new URLSearchParams(location.search).get('server') ? `&server=${encodeURIComponent(new URLSearchParams(location.search).get('server'))}` : ''}`
  const playing = room.state === 'playing'
  return (
    <div className="title-screen">
      <div className="title-card lobby">
        <div className="lobby-head">
          <div>
            <div className="logo-kicker">방 코드</div>
            <div className="room-code">{room.code}</div>
          </div>
          <button className="btn small" onClick={() => navigator.clipboard?.writeText(link)} title={link}>
            초대 링크 복사
          </button>
        </div>
        <div className="lobby-body">
          <div>
            <h3>참가자 {room.players.length}명</h3>
            <ul className="player-list">
              {room.players.map((p) => (
                <li key={p.id} className={p.connected ? '' : 'off'}>
                  <span>{p.name}</span>
                  {!p.connected && <span className="tag off">재접속 대기</span>}
                  {p.id === room.hostId && <span className="tag">방장</span>}
                  {p.id === myId && <span className="tag me">나</span>}
                  {st.teacher === p.id && <span className="tag teacher">감독관</span>}
                </li>
              ))}
            </ul>
            <p className="muted small">감독관 1명을 뺀 나머지가 전부 'AI인 척하는 학생'이 됩니다. 서로 누가 어디 앉았는지 모릅니다.</p>
          </div>
          <div>
            <h3>설정 {isHost ? '' : '(방장만 변경)'}</h3>
            <div className="settings col">
              <div className="set">
                <span>감독관</span>
                <select disabled={!isHost} value={st.teacher} onChange={(e) => set({ teacher: e.target.value })}>
                  <option value="random">무작위</option>
                  {room.players.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                  <option value="bot">봇 (전원 학생)</option>
                </select>
              </div>
              <div className="set">
                <span>시험 시간</span>
                <div className="seg">
                  {DURS.map(([k, l]) => (
                    <button key={k} disabled={!isHost} className={st.duration === k ? 'on' : ''} onClick={() => set({ duration: k })}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>
              <div className="set">
                <span>봇 난이도</span>
                <div className="seg">
                  {DIFFS.map(([k, l]) => (
                    <button key={k} disabled={!isHost} className={st.difficulty === k ? 'on' : ''} onClick={() => set({ difficulty: k })}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>
              <div className="set">
                <span>추가 봇 치터</span>
                <div className="seg">
                  {[0, 1, 2, 3].map((n) => (
                    <button key={n} disabled={!isHost} className={st.extraBots === n ? 'on' : ''} onClick={() => set({ extraBots: n })}>
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
        {error && <div className="error">{error}</div>}
        <div className="lobby-actions row">
          {isHost ? (
            <button className="btn primary big" disabled={playing} onClick={() => client.send({ type: 'start' })}>
              {playing ? '진행 중…' : '시험 시작'}
            </button>
          ) : (
            <div className="muted">{playing ? '게임 진행 중' : '방장이 시작하길 기다리는 중…'}</div>
          )}
          <button className="btn" onClick={onBack}>
            나가기
          </button>
        </div>
        <details className="rules-details">
          <summary>규칙</summary>
          <Rules />
        </details>
      </div>
    </div>
  )
}
