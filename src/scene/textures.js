import * as THREE from 'three'

const cache = new Map()

function canvasTex(key, w, h, draw, opts = {}) {
  if (cache.has(key)) return cache.get(key)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  draw(ctx, w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  if (opts.repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(...opts.repeat)
  }
  cache.set(key, t)
  return t
}

export function woodFloor() {
  return canvasTex(
    'floor',
    512,
    512,
    (ctx, w, h) => {
      const rows = 8
      const rh = h / rows
      for (let r = 0; r < rows; r++) {
        let x = (r % 2) * -120
        while (x < w) {
          const len = 180 + ((r * 37 + x) % 90)
          const l = 66 + ((r * 13 + Math.floor(x)) % 7) * 1.6
          ctx.fillStyle = `hsl(32, 38%, ${l}%)`
          ctx.fillRect(x, r * rh, len, rh)
          ctx.strokeStyle = 'rgba(90,60,30,0.25)'
          ctx.lineWidth = 2
          ctx.strokeRect(x + 1, r * rh + 1, len - 2, rh - 2)
          // 나뭇결
          ctx.strokeStyle = 'rgba(120,80,40,0.08)'
          ctx.lineWidth = 1
          for (let k = 0; k < 3; k++) {
            ctx.beginPath()
            const y = r * rh + 10 + k * 18 + ((x * 7) % 9)
            ctx.moveTo(x + 6, y)
            ctx.bezierCurveTo(x + len * 0.3, y + 4, x + len * 0.6, y - 4, x + len - 6, y + 2)
            ctx.stroke()
          }
          x += len
        }
      }
    },
    { repeat: [3.2, 2.8] },
  )
}

export function radialFade() {
  return canvasTex('radial', 256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2)
    g.addColorStop(0, 'rgba(255,255,255,0.95)')
    g.addColorStop(0.55, 'rgba(255,255,255,0.55)')
    g.addColorStop(0.92, 'rgba(255,255,255,0.12)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
  })
}

export function textTex(text, opts = {}) {
  const { w = 256, h = 128, font = 'bold 64px sans-serif', color = '#222', bg = null, stroke = null, radius = 18 } = opts
  return canvasTex(`txt:${text}:${w}:${h}:${font}:${color}:${bg}:${stroke}`, w, h, (ctx) => {
    if (bg) {
      ctx.fillStyle = bg
      roundRect(ctx, 4, 4, w - 8, h - 8, radius)
      ctx.fill()
    }
    ctx.font = font
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    if (stroke) {
      ctx.lineWidth = 10
      ctx.strokeStyle = stroke
      ctx.strokeText(text, w / 2, h / 2 + 4)
    }
    ctx.fillStyle = color
    ctx.fillText(text, w / 2, h / 2 + 4)
  })
}

export function banner() {
  return canvasTex('banner', 1024, 160, (ctx, w, h) => {
    ctx.fillStyle = '#f6f1e3'
    ctx.fillRect(0, 0, w, h)
    ctx.strokeStyle = '#c0392b'
    ctx.lineWidth = 10
    ctx.strokeRect(8, 8, w - 16, h - 16)
    ctx.fillStyle = '#2b2b2b'
    ctx.font = 'bold 58px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('정숙 · 부정행위 적발 시 즉시 탈락', w / 2, h / 2 + 4)
  })
}

export function noticeBoard() {
  return canvasTex('notice', 512, 384, (ctx, w, h) => {
    ctx.fillStyle = '#b98b5b'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#c99d6c'
    ctx.fillRect(14, 14, w - 28, h - 28)
    const papers = [
      [40, 40, 150, 190, '#fdfbf3', '시험 시간표'],
      [215, 60, 130, 120, '#fff4a8', '수험번호 확인'],
      [370, 36, 110, 150, '#e8f4ff', 'AI 감독 중'],
      [230, 210, 230, 140, '#fdfbf3', '휴대폰 제출'],
      [50, 255, 150, 100, '#ffe1e1', '조용히!'],
    ]
    for (const [x, y, pw, ph, col, label] of papers) {
      ctx.fillStyle = 'rgba(0,0,0,0.18)'
      ctx.fillRect(x + 4, y + 5, pw, ph)
      ctx.fillStyle = col
      ctx.fillRect(x, y, pw, ph)
      ctx.fillStyle = '#c0392b'
      ctx.beginPath()
      ctx.arc(x + pw / 2, y + 10, 6, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#333'
      ctx.font = 'bold 20px sans-serif'
      ctx.fillText(label, x + 12, y + 42)
      ctx.fillStyle = 'rgba(0,0,0,0.25)'
      for (let k = 0; k < 5; k++) ctx.fillRect(x + 12, y + 60 + k * 16, pw - 28 - (k % 2) * 20, 5)
    }
  })
}

export function answerSheet() {
  return canvasTex('sheet', 128, 160, (ctx, w, h) => {
    ctx.fillStyle = '#fbfaf5'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#333'
    ctx.fillRect(10, 10, 70, 8)
    ctx.fillStyle = 'rgba(0,0,0,0.35)'
    for (let k = 0; k < 10; k++) {
      ctx.fillRect(12, 32 + k * 12, 8, 6)
      ctx.fillRect(26, 32 + k * 12, 80 - (k % 3) * 14, 4)
    }
  })
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}
