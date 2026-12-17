// UT-BK-08: 큰 백업 파일 읽기 — 긴 문자열 값만 떼어 내는 스캐너 (DEC-55)
import { describe, expect, it } from 'vitest'
import { ScanError, bigValueOf, readChunks, restoreStrings, scanJson, type JsonPath, type ScanOptions } from '../../src/domain/jsonScan'

const enc = new TextEncoder()
/** 표시 문자열의 무작위 부분을 지운다 (텍스트 안에서는 \\u0000big:<nonce>:<i> 꼴) */
const withoutNonce = (text: string) => text.replace(/big:[0-9a-f]{16}:/g, 'big:')

/** 바이트를 size 크기 조각으로 나눠 흘려보낸다 */
async function* chunked(bytes: Uint8Array, size: number): AsyncGenerator<Uint8Array> {
  for (let i = 0; i < bytes.length; i += size) yield bytes.subarray(i, i + size)
}

const scan = (input: string | Uint8Array, size = 1 << 16, options: ScanOptions = {}) => scanJson(chunked(typeof input === 'string' ? enc.encode(input) : input, size), options)

async function codeOf(input: string | Uint8Array, options: ScanOptions = {}, size = 1 << 16) {
  try {
    await scan(input, size, options)
    return null
  } catch (e) {
    expect(e).toBeInstanceOf(ScanError)
    return (e as ScanError).code
  }
}

describe('UT-BK-08 JSON 스캐너', () => {
  const long = 'QUJD'.repeat(50) // 200바이트 base64
  const doc = JSON.stringify({ short: '짧은 값 "따옴표" \\ 역슬래시', files: [{ id: 'f1', base64: long }, { id: 'f2', base64: `${long}x` }], n: 1 }, null, 2)

  it('threshold보다 긴 문자열만 떼어 내고 나머지는 그대로 JSON으로 읽힌다', async () => {
    const r = await scan(doc, 1 << 16, { threshold: 100 })
    const parsed = JSON.parse(r.text)
    expect(parsed.short).toBe('짧은 값 "따옴표" \\ 역슬래시')
    expect(parsed.n).toBe(1)
    expect(r.big).toHaveLength(2)
    expect(await bigValueOf(r, parsed.files[0].base64)!.text()).toBe(long)
    expect(await bigValueOf(r, parsed.files[1].base64)!.text()).toBe(`${long}x`)
    expect(bigValueOf(r, parsed.short)).toBeNull()
    expect(bigValueOf(r, `${r.marker}99`)).toBeNull()
    expect(r.text.length).toBeLessThan(doc.length - 300)
  })

  it('조각을 1바이트씩 받아도, 이스케이프가 조각 경계에 걸려도 결과가 같다', async () => {
    const tricky = JSON.stringify({ a: `${'x'.repeat(150)}\\"끝"\n`, b: '\\', c: '"', d: `${'é'.repeat(80)}\\u0041` })
    const whole = await scan(tricky, 1 << 16, { threshold: 100 })
    for (const size of [1, 2, 3, 7]) {
      const r = await scan(tricky, size, { threshold: 100 })
      expect(withoutNonce(r.text)).toBe(withoutNonce(whole.text))
      expect(await Promise.all(r.big.map((b) => b.text()))).toEqual(await Promise.all(whole.big.map((b) => b.text())))
    }
    const parsed = JSON.parse(whole.text)
    expect(parsed.b).toBe('\\')
    expect(parsed.c).toBe('"')
    // 떼어 낸 값은 이스케이프가 처리되지 않은 원래 바이트다
    expect(JSON.parse(`"${await bigValueOf(whole, parsed.a)!.text()}"`)).toBe(`${'x'.repeat(150)}\\"끝"\n`)
    expect(JSON.parse(`"${await bigValueOf(whole, parsed.d)!.text()}"`)).toBe(`${'é'.repeat(80)}\\u0041`)
  })

  it('UTF-8 BOM과 앞쪽 공백은 건너뛴다', async () => {
    const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...enc.encode('\r\n\t {"a": "가"}')])
    expect(JSON.parse((await scan(bom, 2)).text)).toEqual({ a: '가' })
  })

  it('JSON 객체가 아니면 NOT_JSON', async () => {
    expect(await codeOf('')).toBe('NOT_JSON')
    expect(await codeOf('   \n ')).toBe('NOT_JSON')
    expect(await codeOf('[{"a": 1}]')).toBe('NOT_JSON')
    expect(await codeOf('"문자열"')).toBe('NOT_JSON')
    expect(await codeOf(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x22, 0x7b]))).toBe('NOT_JSON')
    expect(await codeOf('hello {"a": 1}')).toBe('NOT_JSON')
  })

  it('문자열 중간에서 끝나면 TRUNCATED (긴 값 중간, 이스케이프 직후 포함)', async () => {
    expect(await codeOf(doc.slice(0, doc.indexOf('QUJD') + 50), { threshold: 100 })).toBe('TRUNCATED')
    expect(await codeOf('{"a": "abc\\')).toBe('TRUNCATED')
    expect(await codeOf('{"a": "abc\\"')).toBe('TRUNCATED')
    // 따옴표 밖에서 끝난 경우는 스캐너가 아니라 JSON.parse가 잡는다
    expect(await codeOf('{"a": 1')).toBeNull()
  })

  it('UTF-8이 아닌 기록 부분은 BAD_ENCODING', async () => {
    const latin1 = new Uint8Array([...enc.encode('{"a": "'), 0xc0, 0xaf, ...enc.encode('"}')])
    expect(await codeOf(latin1)).toBe('BAD_ENCODING')
  })

  it('기록 부분이 너무 크면 TOO_MUCH_TEXT, 떼어 낸 값 하나가 너무 크면 VALUE_TOO_LONG', async () => {
    expect(await codeOf(doc, { maxTextBytes: 100 })).toBe('TOO_MUCH_TEXT')
    expect(await codeOf(doc, { threshold: 50, maxValueBytes: 150 })).toBe('VALUE_TOO_LONG')
    expect(await codeOf(doc, { threshold: 50, maxValueBytes: 300 })).toBeNull()
  })

  it('떼어 낸 값(떼기 전에 읽은 부분 포함)은 기록 부분 크기에 세지 않는다: 경계값', async () => {
    for (const size of [3, 1 << 16]) {
      const bytes = enc.encode((await scan(doc, size, { threshold: 100 })).text).length
      expect(await codeOf(doc, { threshold: 100, maxTextBytes: bytes }, size)).toBeNull()
      expect(await codeOf(doc, { threshold: 100, maxTextBytes: bytes - 1 }, size)).toBe('TOO_MUCH_TEXT')
    }
  })

  it('짧은 값이 아주 많아도 조각 크기와 상관없이 빨리 읽는다 (값 60만 개 · 1MB 조각, NFR-06)', async () => {
    // 예전 구현은 문자열마다 조각 끝까지 역슬래시를 찾아 (문자열 수 × 조각 크기)만큼 걸렸다: 물건 500개 백업 검사에 브라우저에서 32초
    const events = Array.from({ length: 100_000 }, (_, i) => ({ id: `e-${i}`, type: 'USER_EVENT', title: '사용 기록', description: '' }))
    const json = JSON.stringify({ data: { events }, tail: 'a\\"b' })
    const started = performance.now()
    const r = await scan(json, 1 << 20)
    const elapsed = performance.now() - started
    const parsed = JSON.parse(r.text)
    expect(parsed.data.events).toHaveLength(100_000)
    expect(parsed.tail).toBe('a\\"b')
    expect(elapsed).toBeLessThan(2000)
  })

  it('restoreStrings: 파일 내용 자리만 남기고 나머지(키 포함)는 JSON.parse와 같은 값으로 되돌린다', async () => {
    const longKey = `k${'키'.repeat(60)}`
    const value = { data: { files: [{ base64: long }], notes: [`${'메모 "인용"\n'.repeat(20)}`] }, [longKey]: 1 }
    const text = JSON.stringify(value)
    const r = await scan(text, 5, { threshold: 100 })
    const keepFile = (path: JsonPath) => path.join('.') === 'data.files.0.base64'
    const restored = await restoreStrings(JSON.parse(r.text), r, keepFile, 1 << 20)
    const out = restored.value as typeof value
    expect(bigValueOf(r, out.data.files[0]!.base64)).not.toBeNull()
    expect({ ...out, data: { ...out.data, files: [{ base64: long }] } }).toEqual(value)
    expect(restored.restoredBytes).toBeGreaterThan(300)
    await expect(restoreStrings(JSON.parse(r.text), r, keepFile, 100)).rejects.toMatchObject({ code: 'TOO_MUCH_TEXT' })
  })

  it('readChunks는 Blob 전체를 읽고 진행률을 알린다', async () => {
    const blob = new Blob([enc.encode(doc)])
    const seen: number[] = []
    let total = 0
    for await (const c of readChunks(blob, (read, size) => {
      seen.push(read)
      expect(size).toBe(blob.size)
    }))
      total += c.length
    expect(total).toBe(blob.size)
    expect(seen.at(-1)).toBe(blob.size)
    // 스캔과 함께 쓰면 같은 결과
    const r = await scanJson(readChunks(blob), { threshold: 100 })
    expect(r.big).toHaveLength(2)
  })
})
