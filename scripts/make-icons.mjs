// 앱 아이콘 PNG를 만든다: node scripts/make-icons.mjs
// public/favicon.svg와 같은 그림을 크기·용도별로 그려 public/icons/에 저장한다. 그림을 바꿨을 때만 다시 실행하면 된다.
// 개발용 Playwright(Chromium)로 그리므로 별도 그래픽 도구가 필요 없다.
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const BRAND = '#14715f'
const PAPER = '#f5f4f0'
// 영수증 모양 (64×64 좌표, favicon.svg와 같음)
const GLYPH = `<path d="M18 14h28v36l-4.7-3-4.6 3-4.7-3-4.7 3-4.6-3L18 50z" fill="${PAPER}"/><path d="M24 26h16M24 33h10" stroke="${BRAND}" stroke-width="3.2" stroke-linecap="round"/><path d="m33 40 3.5 3.5L44 36" stroke="${BRAND}" stroke-width="3.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`

/** 둥근 사각형 바탕 (그대로 보여 주는 아이콘) */
const rounded = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${BRAND}"/>${GLYPH}</svg>`
/** 꽉 찬 바탕 + 가운데로 줄인 그림 (기기가 원·둥근 사각형으로 잘라 쓰는 아이콘: 가운데 80% 안에 그림을 둔다) */
const fullBleed = (scale) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${BRAND}"/><g transform="translate(32 32) scale(${scale}) translate(-32 -32)">${GLYPH}</g></svg>`

const ICONS = [
  { file: 'icon-192.png', size: 192, svg: rounded },
  { file: 'icon-512.png', size: 512, svg: rounded },
  { file: 'maskable-512.png', size: 512, svg: fullBleed(0.82) },
  { file: 'apple-touch-icon.png', size: 180, svg: fullBleed(0.9) },
]

const outDir = new URL('../public/icons/', import.meta.url)
mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch()
try {
  for (const { file, size, svg } of ICONS) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 })
    await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`)
    const png = await page.locator('svg').screenshot({ omitBackground: true })
    writeFileSync(new URL(file, outDir), png)
    await page.close()
    console.log(`${file} ${size}×${size} ${png.length} bytes`)
  }
} finally {
  await browser.close()
}
