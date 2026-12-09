import { useState } from 'react'

const DIFFS = [
  ['easy', '쉬움'],
  ['normal', '보통'],
  ['hard', '어려움'],
]
const DURS = [
  [120, '2분'],
  [180, '3분'],
  [240, '4분'],
]

export default function Title({ settings, setSettings, onSolo, onOnline }) {
  const [rules, setRules] = useState(false)
  const set = (k, v) => setSettings((s) => ({ ...s, [k]: v }))
  return (
    <div className="title-screen">
      <div className="title-card">
        <div className="logo">
          <div className="logo-kicker">2026학년도 · 인간 판별 능력 평가</div>
          <h1>튜링 고사</h1>
          <div className="logo-en">TURING EXAM</div>
          <p className="tagline">
            시험장의 학생들은 전부 <b>AI</b>다. 단, 몇 명만 빼고.
            <br />
            AI인 척하는 <b>인간</b>은 치팅해서 시험을 통과해야 하고, 감독관은 그들을 찾아내야 한다.
          </p>
        </div>

        <div className="mode-grid">
          <button className="mode student" onClick={() => onSolo('student')}>
            <span className="mode-tag">혼자 하기</span>
            <span className="mode-name">학생으로</span>
            <span className="mode-desc">AI인 척 앉아서 몰래 치팅. 합격선을 못 넘기거나 들키면 탈락.</span>
          </button>
          <button className="mode teacher" onClick={() => onSolo('teacher')}>
            <span className="mode-tag">혼자 하기</span>
            <span className="mode-name">감독관으로</span>
            <span className="mode-desc">AI 학생들 사이에 숨은 치터를 찾아라. AI를 잡으면 당신이 죽는다.</span>
          </button>
          <button className="mode online" onClick={onOnline}>
            <span className="mode-tag">여럿이</span>
            <span className="mode-name">온라인 방</span>
            <span className="mode-desc">친구들과 방 코드로 접속. 1명은 감독관, 나머지는 숨은 학생.</span>
          </button>
        </div>

        <div className="settings">
          <div className="set">
            <span>난이도</span>
            <div className="seg">
              {DIFFS.map(([k, l]) => (
                <button key={k} className={settings.difficulty === k ? 'on' : ''} onClick={() => set('difficulty', k)}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          <div className="set">
            <span>시험 시간</span>
            <div className="seg">
              {DURS.map(([k, l]) => (
                <button key={k} className={settings.duration === k ? 'on' : ''} onClick={() => set('duration', k)}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          <div className="set">
            <span>숨은 치터 (감독관 모드)</span>
            <div className="seg">
              {[1, 2, 3].map((n) => (
                <button key={n} className={settings.bots === n ? 'on' : ''} onClick={() => set('bots', n)}>
                  {n}명
                </button>
              ))}
            </div>
          </div>
        </div>

        <button className="link-btn" onClick={() => setRules(!rules)}>
          {rules ? '규칙 접기 ▲' : '규칙 보기 ▼'}
        </button>
        {rules && <Rules />}
      </div>
    </div>
  )
}

export function Rules() {
  return (
    <div className="rules-box">
      <div>
        <h3>학생 (AI인 척하는 인간)</h3>
        <ul>
          <li>
            <b>A / D</b> 꾹: 양옆 자리 훔쳐보기. 옆 사람이 나보다 많이 푼 경우에만 베낄 수 있다.
          </li>
          <li>
            <b>S</b> 꾹: 커닝페이퍼 (빠름, 8문항). 고개를 푹 숙이게 된다.
          </li>
          <li>
            <b>W</b> 꾹: 손바닥 (느림, 4문항, 턱 괴기처럼 보여 덜 티 난다). <b>E</b> 꾹: 숨겨 온 폰으로 검색 (개수 제한 없음).
          </li>
          <li>베낀 답은 머릿속에 최대 2개. 아무 키도 안 누르면 필기하면서 답안지에 옮겨 적는다.</li>
          <li>
            <b>AI는 절대 치팅하지 않는다.</b> 치팅하는 모습이 감독관 시야에 걸리면 끝이다.
          </li>
          <li>
            <b>1~5</b>: 기지개·머리 긁기·하품·턱 괴기·시계 보기. AI들도 똑같이 하는 딴짓이니 섞어서 AI처럼 보이자.
          </li>
          <li>
            감독관이 <b>재난 문자</b>를 보내면 숨긴 폰이 울린다. 감독관이 가까이 올수록 크게 들린다. <b>Q</b>: 평소엔 진동으로 바꾸기(바로 옆에서만 들림), 울리는 중엔 끄기. 그동안 폰을 꺼내야 한다.
          </li>
          <li>시험이 끝날 때 합격선을 못 넘기면 탈락. 들켜도 탈락.</li>
        </ul>
      </div>
      <div>
        <h3>감독관</h3>
        <ul>
          <li>
            <b>WASD</b>로 걷고 <b>마우스</b>로 시선을 돌린다. 시야 밖 학생의 행동은 보이지 않는다.
          </li>
          <li>AI 학생은 필기하고 딴짓만 한다. 옆을 훔쳐보거나 무릎·손바닥·폰을 보는 학생은 인간이다.</li>
          <li>
            <b>스페이스</b>: 기습 재난 문자 (2회). AI는 폰이 없다 — 숨긴 폰이 어딘가에서 울린다. 위치는 안 알려준다. 소리가 커지는 쪽으로 직접 걸어가 찾아라.
          </li>
          <li>
            가까이에서 학생을 <b>좌클릭으로 꾹</b> 누르면 적발. 인간이면 탈락시키고, <b>AI면 감독관이 죽는다.</b>
          </li>
          <li>
            <b>우클릭</b>으로 의심 메모(? / !)를 달 수 있다.
          </li>
        </ul>
      </div>
    </div>
  )
}
