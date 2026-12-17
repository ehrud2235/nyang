// UT-HASH: SHA-256 자체 구현과 WebCrypto 결과 비교 (첨부 무결성, 백업 체크섬)
import { createHash, randomBytes } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sha256Bytes, sha256Hex, sha256HexSync, toHex } from '../../src/domain/sha256'

const nodeHash = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')

describe('UT-HASH-01 표준 시험 벡터 (FIPS 180-4)', () => {
  it.each([
    ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
    ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
    ['abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq', '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'],
    [
      'abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu',
      'cf5b16a778af8380036ce59e7b0492370b249b11e8f07a51afac45037afee9d1',
    ],
  ])('자체 구현: %j', (input, expected) => {
    expect(sha256HexSync(input)).toBe(expected)
  })

  it('백만 개의 "a"', () => {
    expect(sha256HexSync(new Uint8Array(1_000_000).fill(0x61))).toBe('cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0')
  })

  it('한글(UTF-8)도 같은 결과', () => {
    const text = '산 다음 영수증.jpg'
    expect(sha256HexSync(text)).toBe(nodeHash(new TextEncoder().encode(text)))
  })
})

describe('UT-HASH-02 자체 구현 = Node·WebCrypto', () => {
  it('블록 경계 길이(0~200바이트)에서 모두 같다', () => {
    const data = randomBytes(200)
    for (let n = 0; n <= 200; n++) {
      const part = new Uint8Array(data.subarray(0, n))
      expect(toHex(sha256Bytes(part)), `길이 ${n}`).toBe(nodeHash(part))
    }
  })

  it('다른 배열의 일부(subarray)도 정확히 그 범위만 계산한다', () => {
    const big = new Uint8Array(randomBytes(300))
    const view = big.subarray(37, 251)
    expect(sha256HexSync(view)).toBe(nodeHash(view))
  })

  it('큰 파일(약 3MB)에서도 WebCrypto와 같다', async () => {
    const data = new Uint8Array(randomBytes(3 * 1024 * 1024 + 17))
    const viaWebCrypto = await sha256Hex(data)
    expect(sha256HexSync(data)).toBe(viaWebCrypto)
    expect(viaWebCrypto).toBe(nodeHash(data))
  })

  it('ArrayBuffer·문자열 입력도 받는다', async () => {
    const bytes = new Uint8Array([1, 2, 3, 250])
    expect(await sha256Hex(bytes.buffer)).toBe(nodeHash(bytes))
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})

describe('UT-HASH-03 crypto.subtle이 없는 환경 (http 주소로 연 휴대폰 등)', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('자체 구현으로 같은 값을 계산한다', async () => {
    const data = new Uint8Array(randomBytes(4096 + 5))
    const expected = nodeHash(data)
    vi.stubGlobal('crypto', {})
    expect(globalThis.crypto.subtle).toBeUndefined()
    expect(await sha256Hex(data)).toBe(expected)
  })

  it('WebCrypto가 실패해도 자체 구현으로 계산한다', async () => {
    vi.stubGlobal('crypto', { subtle: { digest: () => Promise.reject(new Error('not allowed')) } })
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})
