// E2E용 실제 파일: 브라우저가 열 수 있는 PNG·PDF를 만들고, 내려받은 파일과 원본을 해시로 비교한다
import { createHash } from 'node:crypto'
import { crc32, deflateSync } from 'node:zlib'

export interface FilePayload {
  name: string
  mimeType: string
  buffer: Buffer
}

export function sha256(data: Buffer | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex')
}

/** 한 가지 색으로 칠한 w×h PNG (8비트 RGB) */
export function pngBytes(width: number, height: number, [r, g, b]: [number, number, number]): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4)
    length.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(body))
    return Buffer.concat([length, body, crc])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8 // 비트 깊이
  header[9] = 2 // RGB
  const row = width * 3 + 1
  const raw = Buffer.alloc(row * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = y * row + 1 + x * 3
      raw[o] = r
      raw[o + 1] = g
      raw[o + 2] = b
    }
  }
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  return Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

/** 글자 한 줄이 있는 한 쪽짜리 PDF (xref 오프셋까지 맞춘 정상 파일) */
export function pdfBytes(text: string): Buffer {
  const stream = `BT /F1 14 Tf 20 50 Td (${text}) Tj ET`
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 100] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((o, i) => {
    offsets.push(out.length)
    out += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  out += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}

export const RECEIPT_PNG: FilePayload = { name: '영수증.png', mimeType: 'image/png', buffer: pngBytes(40, 30, [220, 60, 40]) }
export const WARRANTY_PDF: FilePayload = { name: 'warranty-card.pdf', mimeType: 'application/pdf', buffer: pdfBytes('Warranty 2 years') }
export const MANUAL_TXT: FilePayload = { name: '사용 설명.txt', mimeType: 'text/plain', buffer: Buffer.from('필터는 6개월마다 교체하세요.\n', 'utf8') }
