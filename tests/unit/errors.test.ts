// UT-ERR: 저장소·브라우저 오류를 사용자 문장으로 바꾸기 (NFR-09) — Phase 7
import { describe, expect, it } from 'vitest'
import { NotFoundError, ValidationError, describeError } from '../../src/domain/errors'

const named = (name: string, message = '') => Object.assign(new Error(message), { name })

describe('UT-ERR-01 오류 안내 문장', () => {
  it('저장 공간 부족: 이름이나 메시지에 quota가 있으면 공간을 확보하라고 안내한다', () => {
    const expected = '저장 공간이 부족해 저장하지 못했습니다. 큰 첨부 파일을 정리하거나 백업 후 공간을 확보해 주세요.'
    expect(describeError(named('QuotaExceededError'))).toBe(expected)
    expect(describeError(named('AbortError', 'Transaction aborted: Quota exceeded'))).toBe(expected)
    expect(describeError(new DOMException('The quota has been exceeded.', 'QuotaExceededError'))).toBe(expected)
  })

  it('IndexedDB 버전·연결·알 수 없는 오류는 원인과 할 일을 말한다', () => {
    expect(describeError(named('VersionError'))).toBe('더 새로운 버전의 앱에서 만든 데이터입니다. 앱을 새로고침해 최신 버전으로 열어 주세요.')
    expect(describeError(named('InvalidStateError'))).toBe('저장소 연결이 끊어졌습니다. 페이지를 새로고침해 주세요.')
    expect(describeError(named('UnknownError'))).toBe('브라우저 저장소에서 알 수 없는 오류가 발생했습니다. 브라우저를 다시 시작해 주세요.')
  })

  it('입력 오류·없는 대상은 그 문장을 그대로, 그 밖에는 메시지 또는 기본 문장', () => {
    expect(describeError(new ValidationError({ name: '제품명을 입력해 주세요' }))).toBe('입력값을 확인해 주세요')
    expect(describeError(new NotFoundError('이 물건은 삭제되었습니다.'))).toBe('이 물건은 삭제되었습니다.')
    expect(describeError(new NotFoundError())).toBe('대상을 찾을 수 없습니다. 다른 탭에서 삭제되었을 수 있습니다.')
    expect(describeError(new Error('파일을 읽지 못했습니다.'))).toBe('파일을 읽지 못했습니다.')
    expect(describeError(new Error(''))).toBe('알 수 없는 오류가 발생했습니다.')
    expect(describeError(null)).toBe('알 수 없는 오류가 발생했습니다.')
    expect(describeError(undefined)).toBe('알 수 없는 오류가 발생했습니다.')
    expect(describeError('문자열 오류')).toBe('알 수 없는 오류가 발생했습니다.')
  })
})
