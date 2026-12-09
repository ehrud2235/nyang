import { EXAM, PHONE, ALERT, ALERT_MSGS, seatLabel } from '../sim/constants.js'

export function fmtTime(s) {
  s = Math.max(0, Math.ceil(s))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

export function TopBar({ view, role, onExit, muted, onMute, latency }) {
  if (!view) return null
  const urgent = view.phase === 'exam' && view.timeLeft <= 20
  return (
    <div className="topbar">
      <div className="tb-left">
        <span className="tb-title">튜링 고사</span>
        <span className="tb-sub">3교시 · 수학</span>
      </div>
      <div className={`tb-clock ${urgent ? 'urgent' : ''}`}>
        <span className="tb-clock-label">남은 시간</span>
        {fmtTime(view.phase === 'countdown' ? view.duration : view.timeLeft)}
      </div>
      <div className="tb-right">
        {latency !== undefined && (
          <span className={`ping ${latency == null ? '' : latency < 120 ? 'good' : latency < 250 ? 'mid' : 'bad'}`} title="서버 왕복 지연">
            {latency == null ? '…' : `${latency}ms`}
          </span>
        )}
        <span className={`role-chip ${role}`}>{role === 'teacher' ? '감독관' : role === 'student' ? '학생 (인간)' : '관전'}</span>
        <span className="tb-humans" title="아직 살아있는 인간 학생 수">
          숨은 인간 <b>{view.humansLeft}</b>/{view.humansTotal}
        </span>
        <button className="icon-btn" onClick={onMute} title="소리">
          {muted ? '🔇' : '🔊'}
        </button>
        <button className="icon-btn" onClick={onExit} title="나가기">
          ✕
        </button>
      </div>
    </div>
  )
}

const CHEAT_LABEL = { lookL: '옆자리 훔쳐보는 중', lookR: '옆자리 훔쳐보는 중', lap: '커닝페이퍼 보는 중', palm: '손바닥 보는 중', phone: '폰으로 검색 중' }

export function StudentHud({ view, controls }) {
  const me = view?.me
  if (!me) return null
  const pass = view.passScore
  const cells = []
  for (let i = 0; i < EXAM.questions; i++) {
    const cls = i < me.answered ? 'done' : i < me.answered + me.memory ? 'mem' : ''
    cells.push(<span key={i} className={`cell ${cls} ${i === pass - 1 ? 'passline' : ''}`} />)
  }
  const cheating = me.hold && CHEAT_LABEL[me.hold]
  let prog = null
  if (me.alive && view.phase === 'exam') {
    if (me.toggleT > 0 && me.toggleAct === 'off') {
      prog = { label: '울리는 폰 끄는 중 — 지금 보이면 끝', p: 1 - me.toggleT / ALERT.silenceTime, kind: 'cheat' }
    } else if (me.toggleT > 0) {
      const next = me.phoneMode === 'ring' ? '진동' : '소리'
      prog = { label: `폰을 ${next}으로 바꾸는 중 — 지금 보이면 끝`, p: 1 - me.toggleT / PHONE.toggleTime, kind: 'cheat' }
    } else if (cheating) {
      const ok =
        me.memory < me.memoryMax &&
        ((me.hold === 'lookL' && me.canL) ||
          (me.hold === 'lookR' && me.canR) ||
          (me.hold === 'lap' && me.sheetLeft > 0) ||
          (me.hold === 'palm' && me.palmLeft > 0) ||
          me.hold === 'phone')
      prog = { label: ok ? cheating : me.memory >= me.memoryMax ? '머리가 꽉 찼다 — 필기로 옮겨 적자' : '여기선 베낄 게 없다', p: ok ? me.cheatAcc : 0, kind: ok ? 'cheat' : 'none' }
    } else if (me.memory > 0 && me.pose === 'write') prog = { label: '외운 답 옮겨 적는 중', p: me.writeAcc, kind: 'write' }
  }
  const btn = (hold, key, label, sub, ok) => (
    <button
      className={`key-btn ${me.hold === hold ? 'on' : ''} ${ok ? '' : 'dim'}`}
      onPointerDown={(e) => {
        e.preventDefault()
        controls.current?.press(hold)
      }}
      onPointerUp={() => controls.current?.release(hold)}
      onPointerLeave={() => controls.current?.release(hold)}
    >
      <kbd>{key}</kbd>
      <span className="kb-label">{label}</span>
      <span className="kb-sub">{sub}</span>
    </button>
  )
  const emote = (e, key, label) => (
    <button className="emote-btn" onClick={() => controls.current?.emote(e)}>
      <kbd>{key}</kbd> {label}
    </button>
  )
  return (
    <>
      <div className="panel sheet-panel">
        <div className="panel-head">
          <span>내 답안지 · {me.label}</span>
          <b className={me.answered >= pass ? 'ok' : ''}>
            {me.answered}/{EXAM.questions}
          </b>
        </div>
        <div className="cells">{cells}</div>
        <div className="sheet-meta">
          <span>
            합격선 <b>{pass}</b>문항
          </span>
          <span>
            외운 답{' '}
            {Array.from({ length: me.memoryMax }, (_, i) => (
              <i key={i} className={`dot ${i < me.memory ? 'on' : ''}`} />
            ))}
          </span>
        </div>
        <div className={`prog ${prog ? prog.kind : 'idle'}`}>
          <div className="prog-bar" style={{ width: `${Math.round((prog?.p || 0) * 100)}%` }} />
          <span>{prog ? prog.label : me.memory > 0 ? '아무 키도 안 누르면 필기 = 옮겨 적기' : '필기하는 척 중…'}</span>
        </div>
        <div className="alerts">
          {me.seen && <span className="alert red">👁 선생님 시야 안</span>}
          {me.near && <span className="alert orange">⚠ 선생님이 가까이 있다</span>}
          {!me.seen && !me.near && view.phase === 'exam' && <span className="alert green">지금은 안 보고 있다</span>}
        </div>
      </div>
      <div className="panel keys-panel">
        <div className="panel-head">
          <span>치팅 (꾹 누르기)</span>
        </div>
        <div className="key-grid">
          {btn('lookL', 'A', '◀ 왼쪽 훔쳐보기', me.hasL ? (me.canL ? '베낄 답 있음' : '더 앞선 답 없음') : '창문뿐', me.canL)}
          {btn('lookR', 'D', '오른쪽 훔쳐보기 ▶', me.hasR ? (me.canR ? '베낄 답 있음' : '더 앞선 답 없음') : '벽뿐', me.canR)}
          {btn('lap', 'S', '커닝페이퍼', `남은 답 ${me.sheetLeft} · 빠름 · 고개 푹`, me.sheetLeft > 0)}
          {btn('palm', 'W', '손바닥', `남은 답 ${me.palmLeft} · 느림 · 덜 티 남`, me.palmLeft > 0)}
          {btn('phone', 'E', '숨긴 폰 검색', '제한 없음 · 보통 속도', true)}
          <button className={`key-btn phone-mode ${me.phoneMode}`} onClick={() => controls.current?.toggle()} disabled={me.toggleT > 0}>
            <kbd>Q</kbd>
            <span className="kb-label">{me.phoneRinging ? '🔕 울리는 폰 끄기' : me.phoneMode === 'ring' ? '🔔 폰: 소리' : '📳 폰: 진동'}</span>
            <span className="kb-sub">
              {me.toggleT > 0 ? '만지는 중…' : me.phoneRinging ? '1.2초 동안 폰을 꺼낸다' : me.phoneMode === 'ring' ? '진동으로 바꾸기 (1.5초)' : '소리로 바꾸기 (1.5초)'}
            </span>
          </button>
        </div>
        <p className="hint">
          감독관이 <b>재난 문자</b>를 보내면 숨긴 폰이 울린다. 감독관이 가까이 올수록 크게 들린다 (진동은 바로 옆에서만). 감독관 남은 문자{' '}
          <b>{view.teacher.skill.uses}</b>회
        </p>
        <div className="panel-head small">
          <span>위장 (AI처럼 딴짓)</span>
        </div>
        <div className="emote-row">
          {emote('stretch', '1', '기지개')}
          {emote('scratch', '2', '머리 긁기')}
          {emote('yawn', '3', '하품')}
          {emote('chin', '4', '턱 괴기')}
          {emote('lookUp', '5', '시계 보기')}
        </div>
      </div>
    </>
  )
}

function SkillButton({ view, onAlert }) {
  const sk = view.teacher.skill
  const active = !!view.alert
  let sub = '숨겨 둔 폰을 울려라'
  if (view.phase !== 'exam') sub = '시험 중에만'
  else if (active) sub = '울리는 중 — 소리를 따라가라'
  else if (sk.uses <= 0) sub = '다 썼다'
  else if (sk.lockT > 0) sub = `${Math.ceil(sk.lockT)}초 뒤 사용 가능`
  else if (sk.cd > 0) sub = `${Math.ceil(sk.cd)}초 뒤 다시 사용 가능`
  return (
    <button className={`skill-btn ${sk.ready ? 'ready' : ''} ${active ? 'active' : ''}`} disabled={!sk.ready} onClick={onAlert}>
      <kbd>Space</kbd>
      <span className="sk-main">📢 기습 재난 문자</span>
      <span className="sk-uses">{sk.uses}회</span>
      <span className="sk-sub">{sub}</span>
    </button>
  )
}

// 재난 문자 카드: 모든 화면에 뜬다
export function AlertCard({ view, role }) {
  const a = view?.alert
  if (!a) return null
  const left = Math.max(0, 1 - a.t / a.dur)
  const me = view.me
  let foot = null
  if (role === 'teacher' || role === 'spectator') {
    // 들리는 소리 크기만 (어디서 나는지는 직접 걸어 다니며 찾는다)
    const level = Math.min(1, a.phones.reduce((v, p) => v + p.vol, 0))
    const bars = Math.round(level * 10)
    foot = (
      <div className="ac-meter">
        <span>🔊 들리는 소리</span>
        <span className="bars">
          {Array.from({ length: 10 }, (_, i) => (
            <i key={i} className={i < bars ? 'on' : ''} />
          ))}
        </span>
        <span className="hint">가까이 갈수록 커진다</span>
      </div>
    )
  } else if (role === 'student' && me?.alive) {
    if (me.phoneRinging) foot = me.phoneMode === 'ring' ? '🔔 내 폰이 울린다! 감독관이 가까이 오면 크게 들린다 — Q로 끄기' : '📳 내 폰이 진동한다… 감독관이 바로 옆까지 오면 들린다 — Q로 끄기'
    else foot = '🔕 내 폰은 조용하다'
  }
  return (
    <div className="alert-card" key={a.id}>
      <div className="ac-head">
        <span className="ac-badge">긴급재난문자</span>
        <span className="ac-time">지금</span>
      </div>
      <div className="ac-msg">{ALERT_MSGS[a.msg]}</div>
      {foot && <div className="ac-foot">{foot}</div>}
      <div className="ac-bar">
        <i style={{ width: `${left * 100}%` }} />
      </div>
    </div>
  )
}

export function TeacherHud({ view, local, onAlert }) {
  if (!view) return null
  const L = local.current
  let hoverMsg = '학생에게 마우스를 올려 보세요'
  if (L.hover != null) {
    hoverMsg = L.canAccuse ? `${seatLabel(L.hover)} — 좌클릭을 꾹 누르면 적발` : `${seatLabel(L.hover)} — 더 가까이, 시야 안에서만 적발 가능`
  }
  return (
    <>
      <div className="panel teacher-panel">
        <div className="panel-head">
          <span>감독관 수칙</span>
        </div>
        <ul className="rules">
          <li>
            <kbd>W</kbd>
            <kbd>A</kbd>
            <kbd>S</kbd>
            <kbd>D</kbd> 이동 · <b>마우스</b>로 시선
          </li>
          <li>
            시야(노란 부채꼴) <b>밖 학생은 보이지 않는다</b>
          </li>
          <li>
            <b>좌클릭 꾹</b> = 적발 (빨간 원 안, 가까이서만)
          </li>
          <li>
            <b>우클릭</b> = 메모 표시 (? → ! → 지우기)
          </li>
          <li>
            AI는 <b>절대 치팅하지 않는다</b> — 치팅하는 모습을 봤다면 인간
          </li>
          <li className="warn">AI 학생을 잡으면 당신이 죽는다</li>
        </ul>
        <SkillButton view={view} onAlert={onAlert} />
      </div>
      <div className={`hover-tip ${L.hover != null ? (L.canAccuse ? 'ok' : 'far') : ''}`}>{hoverMsg}</div>
    </>
  )
}

export function SpectatorHud() {
  return <div className="hover-tip far">관전 중 — 주황색 '인간' 표시가 숨어 있는 진짜 플레이어</div>
}

export function Countdown({ view }) {
  if (!view || view.phase !== 'countdown') return null
  const n = Math.ceil(view.countdown)
  return (
    <div className="countdown">
      <div className="cd-num">{n > 0 ? n : '시작'}</div>
      <div className="cd-sub">곧 시험이 시작됩니다</div>
    </div>
  )
}

export function Feed({ items }) {
  return (
    <div className="feed">
      {items.map((it) => (
        <div key={it.id} className={`feed-item ${it.kind}`}>
          {it.text}
        </div>
      ))}
    </div>
  )
}

export function BigStamp({ stamp }) {
  if (!stamp) return null
  return (
    <div className={`bigstamp ${stamp.kind}`} key={stamp.id}>
      <div className="bs-main">{stamp.main}</div>
      {stamp.sub && <div className="bs-sub">{stamp.sub}</div>}
    </div>
  )
}
