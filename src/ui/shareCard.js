// SNS 공유용 결과 카드(PNG)를 Canvas 2D로 직접 그린다.
import { OUTFITS } from '../scene/Character.jsx'
import { STATS } from '../data/categories.js'
import { won } from '../game/util.js'

const FONT = '"Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif'
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace'
const INK = '#23252b'

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function wrap(ctx, text, x, y, maxW, lh) {
  let line = ''
  for (const ch of text) {
    const test = line + ch
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, y)
      line = ch
      y += lh
    } else line = test
  }
  if (line) ctx.fillText(line, x, y)
  return y + lh
}

function drawPerson(ctx, cx, top, stage) {
  const o = OUTFITS[stage] || OUTFITS[1]
  ctx.lineWidth = 6
  ctx.strokeStyle = INK
  // 몸
  ctx.fillStyle = o.shirt
  rr(ctx, cx - 95, top + 300, 190, 210, 40)
  ctx.fill()
  ctx.stroke()
  // 목
  ctx.fillStyle = '#e6cdb0'
  ctx.fillRect(cx - 18, top + 270, 36, 40)
  ctx.strokeRect(cx - 18, top + 270, 36, 40)
  // 머리 (길쭉한 마네킹형)
  rr(ctx, cx - 82, top, 164, 290, 80)
  ctx.fill()
  ctx.stroke()
  // 머리카락
  ctx.save()
  rr(ctx, cx - 82, top, 164, 290, 80)
  ctx.clip()
  ctx.fillStyle = o.hair
  ctx.beginPath()
  ctx.ellipse(cx, top + 40, 110, 95, 0, Math.PI, 0)
  ctx.lineTo(cx + 110, top + 60)
  ctx.lineTo(cx - 110, top + 60)
  ctx.fill()
  ctx.restore()
  rr(ctx, cx - 82, top, 164, 290, 80)
  ctx.stroke()
  // 1단계 모자
  if (stage === 1) {
    ctx.fillStyle = '#e2b84a'
    ctx.beginPath()
    ctx.ellipse(cx, top + 44, 98, 70, 0, Math.PI, 0)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.fillRect(cx - 120, top + 38, 240, 16)
    ctx.strokeRect(cx - 120, top + 38, 240, 16)
  }
  // 얼굴: 점 눈, 일자 눈썹, 일자 입
  ctx.fillStyle = INK
  ctx.fillRect(cx - 44, top + 140, 12, 28)
  ctx.fillRect(cx + 32, top + 140, 12, 28)
  ctx.fillRect(cx - 58, top + 118, 40, 7)
  ctx.fillRect(cx + 18, top + 118, 40, 7)
  ctx.fillRect(cx - 20, top + 220, 40, 6)
  if (o.glasses) {
    ctx.lineWidth = 5
    ctx.strokeRect(cx - 64, top + 132, 50, 42)
    ctx.strokeRect(cx + 14, top + 132, 50, 42)
    ctx.beginPath()
    ctx.moveTo(cx - 14, top + 150)
    ctx.lineTo(cx + 14, top + 150)
    ctx.stroke()
  }
  if (o.tie) {
    ctx.fillStyle = o.tie
    ctx.fillRect(cx - 12, top + 315, 24, 110)
  }
}

function drawRadar(ctx, cx, cy, r, stats) {
  const keys = STATS.map((s) => s.key)
  const m = Math.max(10, ...keys.map((k) => stats[k] || 0)) * 1.1
  const pt = (i, v) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5
    return [cx + Math.cos(a) * r * (v / m), cy + Math.sin(a) * r * (v / m)]
  }
  ctx.lineWidth = 2
  ctx.strokeStyle = 'rgba(35,37,43,.25)'
  for (const f of [0.5, 1]) {
    ctx.beginPath()
    keys.forEach((_, i) => {
      const [x, y] = pt(i, m * f)
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)
    })
    ctx.closePath()
    ctx.stroke()
  }
  ctx.beginPath()
  keys.forEach((k, i) => {
    const [x, y] = pt(i, stats[k] || 0)
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)
  })
  ctx.closePath()
  ctx.fillStyle = 'rgba(214,163,62,.55)'
  ctx.fill()
  ctx.strokeStyle = INK
  ctx.lineWidth = 4
  ctx.stroke()
  ctx.fillStyle = INK
  ctx.font = `700 22px ${MONO}`
  ctx.textAlign = 'center'
  STATS.forEach((s, i) => {
    const [x, y] = pt(i, m * 1.28)
    ctx.fillText(s.code, x, y + 8)
  })
  ctx.textAlign = 'left'
}

export function drawShareCard(r) {
  const W = 1080
  const H = 1350
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')
  // 배경
  ctx.fillStyle = '#e7e1d4'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#f3efe6'
  rr(ctx, 50, 50, W - 100, H - 100, 24)
  ctx.fill()
  ctx.lineWidth = 6
  ctx.strokeStyle = INK
  ctx.stroke()

  // 헤더
  ctx.fillStyle = INK
  ctx.font = `800 34px ${MONO}`
  ctx.fillText('CHEAT CAT', 100, 135)
  ctx.font = `600 28px ${FONT}`
  ctx.fillText(': 냥이의 탄생', 300, 135)
  ctx.font = `600 24px ${MONO}`
  ctx.textAlign = 'right'
  ctx.fillText(`REPORT · DAY ${r.day}`, W - 100, 135)
  ctx.textAlign = 'left'
  ctx.fillRect(100, 160, W - 200, 4)

  // 인물
  ctx.fillStyle = '#e6cdb0'
  drawPerson(ctx, 300, 230, r.stage)

  // 칭호
  ctx.fillStyle = INK
  ctx.font = `600 30px ${FONT}`
  ctx.fillText(`${r.name} · ${r.stageName}`, 520, 270)
  ctx.font = `600 26px ${FONT}`
  ctx.fillStyle = '#6b6d72'
  ctx.fillText('최종 등급', 520, 330)
  ctx.fillStyle = r.title.color
  ctx.font = `900 76px ${FONT}`
  ctx.fillText(r.title.name, 515, 415)
  ctx.fillStyle = INK
  ctx.font = `italic 600 28px ${FONT}`
  wrap(ctx, r.title.quote, 520, 475, 460, 40)
  ctx.font = `500 25px ${FONT}`
  ctx.fillStyle = '#4a4c52'
  wrap(ctx, r.title.desc, 520, 560, 460, 38)

  // 통계 표
  const rows = [
    ['도달 레벨', `Lv.${r.level}`],
    ['총 수입', won(r.earned)],
    ['조립 / 실패', `${r.built} / ${r.failed}`],
    ['발견한 발명품', `${r.recipes}종`],
    ['발견한 시너지', `${r.synergies}종`],
    ['완료한 연구', `${r.research}개`],
  ]
  let y = 830
  ctx.font = `600 28px ${FONT}`
  rows.forEach(([k, v], i) => {
    const x = 100 + (i % 2) * 300
    const yy = y + Math.floor(i / 2) * 78
    ctx.fillStyle = '#6b6d72'
    ctx.font = `500 22px ${FONT}`
    ctx.fillText(k, x, yy)
    ctx.fillStyle = INK
    ctx.font = `800 32px ${MONO}`
    ctx.fillText(v, x, yy + 38)
  })

  // 최고 장치
  if (r.bestDevice) {
    ctx.fillStyle = INK
    ctx.font = `600 22px ${FONT}`
    ctx.fillText('대표 발명품', 720, 800)
    ctx.font = `800 28px ${FONT}`
    wrap(ctx, r.bestDevice.name, 720, 840, 280, 34)
    drawRadar(ctx, 850, 1000, 110, r.bestDevice.stats)
  }

  ctx.fillRect(100, 1150, W - 200, 3)
  ctx.font = `500 22px ${FONT}`
  ctx.fillStyle = '#6b6d72'
  ctx.fillText('※ 모든 장치는 현실에 존재하지 않는 가상의 발명품입니다.', 100, 1200)
  ctx.fillText('실제 시험은 공부로 봅시다. 표정은 진지하게.', 100, 1238)
  ctx.font = `800 26px ${MONO}`
  ctx.fillStyle = INK
  ctx.textAlign = 'right'
  ctx.fillText('#냥이의탄생', W - 100, 1238)
  ctx.textAlign = 'left'
  return c.toDataURL('image/png')
}
