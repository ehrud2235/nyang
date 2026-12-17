// 첨부 파일 테스트용 바이트와 가짜 파일
const enc = (s: string) => Array.from(new TextEncoder().encode(s))

export const bytes = (...parts: (number[] | string)[]) => new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? enc(p) : p)))

/** 형식별 최소 머리 바이트 */
export const HEAD = {
  jpeg: bytes([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10], 'JFIF', [0]),
  png: bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13], 'IHDR'),
  gif: bytes('GIF89a', [1, 0, 1, 0, 0]),
  webp: bytes('RIFF', [0x24, 0, 0, 0], 'WEBPVP8 '),
  pdf: bytes('%PDF-1.7\n%âãÏÓ\n1 0 obj'),
  zip: bytes([0x50, 0x4b, 0x03, 0x04, 0x14, 0, 0x06, 0]),
  ole: bytes([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]),
  heic: bytes([0, 0, 0, 0x18], 'ftypheic', [0, 0, 0, 0], 'mif1heic'),
  avif: bytes([0, 0, 0, 0x1c], 'ftypavif', [0, 0, 0, 0]),
  text: bytes('영수증 메모\r\n2026-12-01 이어폰 159,000원'),
}

/** 브라우저의 File처럼 이름이 있는 Blob */
export function fakeFile(name: string, content: Uint8Array | string, extra = 0): Blob & { name: string } {
  const head = typeof content === 'string' ? new TextEncoder().encode(content) : content
  const body = extra > 0 ? new Uint8Array(extra).fill(0x41) : new Uint8Array(0)
  const blob = new Blob([head as Uint8Array<ArrayBuffer>, body], { type: 'application/octet-stream' })
  return Object.assign(blob, { name })
}
