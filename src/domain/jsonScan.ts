// 큰 백업 파일 읽기 (ARCHITECTURE §6, DEC-55)
// 백업 JSON에는 첨부 파일이 base64 문자열로 들어 있어 수백 MB가 될 수 있다. 파일 전체를 문자열 하나로 만들면
// 브라우저의 문자열 길이 한도(Chrome 약 512MB)와 메모리에 걸리므로, 바이트를 앞에서부터 읽으며
// 길이가 threshold를 넘는 JSON 문자열 값만 따로 Blob으로 떼어 두고 그 자리에 짧은 표시 문자열을 넣는다.
// 나머지(기록 데이터)는 작으므로 그대로 JSON.parse 할 수 있다. JSON 문법은 따지지 않고 문자열 경계만 본다.

export type ScanErrorCode = 'NOT_JSON' | 'TRUNCATED' | 'BAD_ENCODING' | 'TOO_MUCH_TEXT' | 'VALUE_TOO_LONG'

export class ScanError extends Error {
  readonly code: ScanErrorCode
  constructor(code: ScanErrorCode, message: string) {
    super(message)
    this.name = 'ScanError'
    this.code = code
  }
}

export interface ScanOptions {
  /** 이 길이(바이트)를 넘는 문자열 값은 떼어 낸다 */
  threshold?: number
  /** 떼어 내지 않은 나머지 텍스트의 최대 크기 */
  maxTextBytes?: number
  /** 떼어 낸 문자열 하나의 최대 크기 (20MB 파일의 base64는 약 27MB) */
  maxValueBytes?: number
}

export interface ScanResult {
  /** 긴 문자열 자리에 표시 문자열을 넣은 JSON 텍스트 */
  text: string
  /** 떼어 낸 문자열 값의 원래 바이트(따옴표 제외, 이스케이프는 처리 전) */
  big: Blob[]
  /** 표시 문자열의 앞부분. 뒤에 순번이 붙는다 */
  marker: string
}

export const SCAN_DEFAULTS = { threshold: 128 * 1024, maxTextBytes: 200 * 1024 * 1024, maxValueBytes: 64 * 1024 * 1024 } as const

const QUOTE = 0x22
const BACKSLASH = 0x5c
const OPEN_BRACE = 0x7b
const BOM = [0xef, 0xbb, 0xbf]
const NOT_JSON_MESSAGE = '백업 파일(JSON)이 아닙니다.'

function isSpace(b: number): boolean {
  return b === 0x20 || b === 0x0a || b === 0x0d || b === 0x09
}

function randomNonce(): string {
  const bytes = new Uint8Array(8)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export async function scanJson(chunks: AsyncIterable<Uint8Array>, options: ScanOptions = {}): Promise<ScanResult> {
  const threshold = options.threshold ?? SCAN_DEFAULTS.threshold
  const maxText = options.maxTextBytes ?? SCAN_DEFAULTS.maxTextBytes
  const maxValue = options.maxValueBytes ?? SCAN_DEFAULTS.maxValueBytes
  const marker = `\u0000big:${randomNonce()}:`
  const encoder = new TextEncoder()

  // 떼어 내지 않은 텍스트: 늘려 가며 쓰는 버퍼 하나 (짧은 값마다 배열을 따로 만들지 않는다)
  let buf = new Uint8Array(64 * 1024)
  let len = 0
  const write = (bytes: Uint8Array) => {
    if (len + bytes.length > buf.length) {
      const grown = new Uint8Array(Math.max(buf.length * 2, len + bytes.length))
      grown.set(buf.subarray(0, len))
      buf = grown
    }
    buf.set(bytes, len)
    len += bytes.length
  }
  /** 확정된 텍스트 크기 검사 (값을 끝까지 읽어 텍스트에 남기기로 한 뒤에만 센다) */
  const checkText = () => {
    if (len > maxText) throw new ScanError('TOO_MUCH_TEXT', '백업 파일의 기록 부분이 비정상적으로 큽니다.')
  }
  const push = (bytes: Uint8Array) => {
    if (bytes.length === 0) return
    write(bytes)
    checkText()
  }

  const big: Blob[] = []
  let started = false
  let atStart = true
  let bomMatched = 0
  let inString = false
  let escape = false
  /** 읽는 중인 문자열 값이 텍스트 버퍼에서 시작한 곳 (여는 따옴표 다음) */
  let stringStart = 0
  let partBytes = 0
  /** threshold를 넘어 떼어 내는 중인 값의 조각 */
  let parts: Uint8Array[] = []
  let diverted = false

  const startString = () => {
    write(Uint8Array.of(QUOTE))
    stringStart = len
    inString = true
  }

  const appendString = (bytes: Uint8Array) => {
    if (bytes.length === 0) return
    partBytes += bytes.length
    if (diverted) {
      parts.push(bytes.slice())
    } else if (partBytes > threshold) {
      // 지금까지 버퍼에 쓴 부분과 이번 조각을 떼어 내고, 여는 따옴표도 버퍼에서 거둔다
      diverted = true
      parts = [buf.slice(stringStart, len), bytes.slice()]
      len = stringStart - 1
    } else {
      write(bytes)
    }
    if (diverted && partBytes > maxValue) throw new ScanError('VALUE_TOO_LONG', '백업 파일 안에 비정상적으로 긴 값이 있습니다.')
  }

  const finishString = () => {
    if (diverted) {
      big.push(new Blob(parts as BlobPart[]))
      // JSON 문자열 안의 NUL은 \u0000으로 써야 한다
      push(encoder.encode(JSON.stringify(`${marker}${big.length - 1}`)))
    } else {
      push(Uint8Array.of(QUOTE))
    }
    parts = []
    partBytes = 0
    diverted = false
    inString = false
  }

  for await (const raw of chunks) {
    let chunk = raw
    if (atStart) {
      // UTF-8 BOM (조각 경계에 걸쳐 있어도 건너뛴다)
      let k = 0
      while (k < chunk.length && bomMatched < BOM.length && chunk[k] === BOM[bomMatched]) {
        k++
        bomMatched++
      }
      if (bomMatched === BOM.length || k < chunk.length) {
        if (bomMatched > 0 && bomMatched < BOM.length) throw new ScanError('NOT_JSON', NOT_JSON_MESSAGE)
        atStart = false
      }
      chunk = chunk.subarray(k)
    }
    let i = 0
    // 이 조각에서 다음 역슬래시 위치 (-1: 더 없음). 문자열마다 조각 끝까지 다시 찾으면
    // 짧은 문자열이 많은 기록 데이터에서 (문자열 수 × 조각 크기)만큼 걸리므로 한 번 찾은 위치를 다시 쓴다.
    let nextBackslash = chunk.indexOf(BACKSLASH)
    while (i < chunk.length) {
      if (!inString) {
        const q = chunk.indexOf(QUOTE, i)
        const end = q === -1 ? chunk.length : q
        if (!started) {
          for (let k = i; k < end; k++) {
            const b = chunk[k]!
            if (isSpace(b)) continue
            if (b !== OPEN_BRACE) throw new ScanError('NOT_JSON', NOT_JSON_MESSAGE)
            started = true
            break
          }
          if (!started && q !== -1) throw new ScanError('NOT_JSON', NOT_JSON_MESSAGE)
        }
        push(chunk.subarray(i, end))
        if (q === -1) break
        startString()
        i = q + 1
        continue
      }
      if (escape) {
        appendString(chunk.subarray(i, i + 1))
        escape = false
        i += 1
        continue
      }
      const q = chunk.indexOf(QUOTE, i)
      if (nextBackslash !== -1 && nextBackslash < i) nextBackslash = chunk.indexOf(BACKSLASH, i)
      const bs = nextBackslash
      if (bs !== -1 && (q === -1 || bs < q)) {
        if (bs + 1 < chunk.length) {
          appendString(chunk.subarray(i, bs + 2))
          i = bs + 2
        } else {
          appendString(chunk.subarray(i, bs + 1))
          escape = true
          i = chunk.length
        }
        continue
      }
      if (q === -1) {
        appendString(chunk.subarray(i))
        break
      }
      appendString(chunk.subarray(i, q))
      finishString()
      i = q + 1
    }
  }

  if (!started) throw new ScanError('NOT_JSON', NOT_JSON_MESSAGE)
  if (inString) throw new ScanError('TRUNCATED', '파일이 중간에 끊겨 있습니다. 백업 파일이 다 내려받아지지 않았거나 손상되었습니다.')

  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buf.subarray(0, len))
  } catch {
    throw new ScanError('BAD_ENCODING', '파일의 글자 인코딩(UTF-8)이 올바르지 않습니다. 백업 파일이 손상되었습니다.')
  }
  return { text, big, marker }
}

/** Blob을 조각으로 읽는다 (진행률 알림) */
export async function* readChunks(blob: Blob, onProgress?: (read: number, total: number) => void): AsyncGenerator<Uint8Array> {
  const reader = blob.stream().getReader()
  let read = 0
  let finished = false
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) {
        finished = true
        break
      }
      read += value.length
      onProgress?.(read, blob.size)
      yield value
    }
  } finally {
    // 검사가 중간에 멈추면 나머지는 읽지 않는다
    if (!finished) await reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}

/** 떼어 낸 문자열 값이면 그 Blob, 아니면 null */
export function bigValueOf(scan: Pick<ScanResult, 'big' | 'marker'>, value: unknown): Blob | null {
  if (typeof value !== 'string' || !value.startsWith(scan.marker)) return null
  const index = Number(value.slice(scan.marker.length))
  return Number.isInteger(index) ? (scan.big[index] ?? null) : null
}

export type JsonPath = readonly (string | number)[]

/**
 * 떼어 낸 값을 원래 문자열로 되돌린다. keep(path)가 true인 자리(파일 내용)는 표시 문자열 그대로 둔다.
 * 앱이 만든 백업의 기록에는 이렇게 긴 값이 없지만, 고쳐 쓴 파일이라도 JSON.parse와 같은 결과가 나와야
 * 체크섬·형식 검사가 올바르게 판단한다. 되돌린 바이트는 budget까지만 허용한다.
 */
export async function restoreStrings(
  value: unknown,
  scan: Pick<ScanResult, 'big' | 'marker'>,
  keep: (path: JsonPath) => boolean,
  budget: number,
): Promise<{ value: unknown; restoredBytes: number }> {
  let restoredBytes = 0
  if (scan.big.length === 0) return { value, restoredBytes }
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const restore = async (s: string): Promise<string> => {
    const blob = bigValueOf(scan, s)
    if (!blob) return s
    restoredBytes += blob.size
    if (restoredBytes > budget) throw new ScanError('TOO_MUCH_TEXT', '백업 파일의 기록 부분이 비정상적으로 큽니다.')
    let raw: string
    try {
      raw = decoder.decode(await blob.arrayBuffer())
    } catch {
      throw new ScanError('BAD_ENCODING', '파일의 글자 인코딩(UTF-8)이 올바르지 않습니다. 백업 파일이 손상되었습니다.')
    }
    return JSON.parse(`"${raw}"`) as string
  }
  const walk = async (v: unknown, path: (string | number)[]): Promise<unknown> => {
    if (typeof v === 'string') return keep(path) ? v : restore(v)
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) v[i] = await walk(v[i], [...path, i])
      return v
    }
    if (v && typeof v === 'object') {
      const obj = v as Record<string, unknown>
      for (const key of Object.keys(obj)) {
        const realKey = key.startsWith(scan.marker) ? await restore(key) : key
        const next = await walk(obj[key], [...path, realKey])
        if (realKey !== key) delete obj[key]
        obj[realKey] = next
      }
      return obj
    }
    return v
  }
  return { value: await walk(value, []), restoredBytes }
}
