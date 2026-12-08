import { useState } from 'react'
import { askConfirm } from './dialogs.jsx'

export default function TitleScreen({ hasSave, onNew, onContinue, saveInfo }) {
  const [name, setName] = useState('')
  const [mode, setMode] = useState(hasSave ? 'menu' : 'new')
  return (
    <div className="title-screen">
      <div className="ts-box">
        <div className="ts-kicker mono">AN ABSURD ENGINEERING SIMULATOR</div>
        <h1>
          <span className="mono">CHEAT CAT</span>
          <small>냥이의 탄생</small>
        </h1>
        <p className="ts-sub">
          평범한 초등학생이 진지한 표정으로
          <br />
          말도 안 되는 가상 발명품을 만든다.
        </p>
        {mode === 'menu' ? (
          <div className="ts-actions">
            <button className="btn accent big" onClick={onContinue}>
              이어하기
            </button>
            {saveInfo && <div className="muted small mono">{saveInfo}</div>}
            <button className="btn ghost" onClick={() => setMode('new')}>
              새로 시작
            </button>
          </div>
        ) : (
          <form
            className="ts-actions"
            onSubmit={async (e) => {
              e.preventDefault()
              if (hasSave && !(await askConfirm('기존 저장 데이터가 사라집니다. 새로 시작할까요?', { ok: '새로 시작', danger: true }))) return
              onNew(name || '민준')
            }}
          >
            <label className="ts-name">
              <span className="small">주인공의 이름</span>
              <input value={name} maxLength={8} placeholder="민준" onChange={(e) => setName(e.target.value)} autoFocus />
            </label>
            <button className="btn accent big" type="submit">
              입학하기
            </button>
            {hasSave && (
              <button type="button" className="btn ghost" onClick={() => setMode('menu')}>
                뒤로
              </button>
            )}
          </form>
        )}
        <p className="ts-note small">※ 이 게임의 모든 장치·부품·기술은 현실에 존재하지 않는 가상의 것입니다. 주인공은 고양이가 아니라 인간입니다.</p>
      </div>
    </div>
  )
}
