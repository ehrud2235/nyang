import { describe, expect, it } from 'vitest'

describe('환경', () => {
  it('fake-indexeddb가 준비되어 있다', () => {
    expect(typeof indexedDB.open).toBe('function')
  })
})
