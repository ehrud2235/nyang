// 게임 안에서 그리는 확인/입력 대화상자. (브라우저 기본 confirm/prompt 대신)
import { useEffect, useRef, useState } from 'react'

let push = null
const cancelValue = (d) => (d.type === 'text' ? null : false)

export function askConfirm(message, { ok = '확인', cancel = '취소', danger = false, title } = {}) {
  return new Promise((resolve) => {
    if (!push) return resolve(true)
    push({ type: 'confirm', message, ok, cancel, danger, title, resolve })
  })
}

export function askText(message, initial = '', { ok = '확인', cancel = '취소', max = 24 } = {}) {
  return new Promise((resolve) => {
    if (!push) return resolve(null)
    push({ type: 'text', message, initial, ok, cancel, max, resolve })
  })
}

export function DialogHost() {
  const [d, setD] = useState(null)
  const [val, setVal] = useState('')
  const inputRef = useRef(null)
  useEffect(() => {
    push = (x) => {
      setVal(x.initial || '')
      setD((prev) => {
        if (prev) prev.resolve(cancelValue(prev)) // 겹쳐 열리면 이전 것은 취소로 처리
        return x
      })
    }
    return () => {
      push = null
    }
  }, [])
  useEffect(() => {
    if (!d) return
    if (d.type === 'text') setTimeout(() => inputRef.current?.select(), 30)
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      d.resolve(cancelValue(d))
      setD(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [d])
  if (!d) return null
  const close = (v) => {
    d.resolve(v)
    setD(null)
  }
  return (
    <div className="dialog-backdrop top" onPointerDown={(e) => e.target === e.currentTarget && close(cancelValue(d))}>
      <form
        className="dialog small-dialog"
        onSubmit={(e) => {
          e.preventDefault()
          close(d.type === 'text' ? val.trim() || null : true)
        }}
      >
        {d.title && <h3>{d.title}</h3>}
        <p className="dlg-msg">{d.message}</p>
        {d.type === 'text' && (
          <input ref={inputRef} className="dlg-input" value={val} maxLength={d.max} onChange={(e) => setVal(e.target.value)} autoFocus />
        )}
        <div className="dlg-actions">
          <button type="button" className="btn" onClick={() => close(cancelValue(d))} autoFocus={d.type !== 'text' && d.danger}>
            {d.cancel}
          </button>
          <button type="submit" className={`btn ${d.danger ? 'accent' : 'primary'}`} autoFocus={d.type !== 'text' && !d.danger}>
            {d.ok}
          </button>
        </div>
      </form>
    </div>
  )
}
