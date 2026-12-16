import type { FieldErrors } from './validation'

/** 입력값 오류: 필드별 메시지를 담아 폼에 표시한다 */
export class ValidationError extends Error {
  readonly fields: FieldErrors
  constructor(fields: FieldErrors, message = '입력값을 확인해 주세요') {
    super(message)
    this.name = 'ValidationError'
    this.fields = fields
  }
}

export class NotFoundError extends Error {
  constructor(message = '대상을 찾을 수 없습니다. 다른 탭에서 삭제되었을 수 있습니다.') {
    super(message)
    this.name = 'NotFoundError'
  }
}

/** 저장소·브라우저 오류를 사용자가 이해할 수 있는 문장으로 바꾼다 (NFR-09) */
export function describeError(error: unknown): string {
  const name = (error as { name?: string } | null)?.name ?? ''
  const message = (error as { message?: string } | null)?.message ?? ''
  if (/quota/i.test(name) || /quota/i.test(message))
    return '저장 공간이 부족해 저장하지 못했습니다. 큰 첨부 파일을 정리하거나 백업 후 공간을 확보해 주세요.'
  if (name === 'VersionError')
    return '더 새로운 버전의 앱에서 만든 데이터입니다. 앱을 새로고침해 최신 버전으로 열어 주세요.'
  if (name === 'InvalidStateError')
    return '저장소 연결이 끊어졌습니다. 페이지를 새로고침해 주세요.'
  if (name === 'UnknownError')
    return '브라우저 저장소에서 알 수 없는 오류가 발생했습니다. 브라우저를 다시 시작해 주세요.'
  if (error instanceof ValidationError || error instanceof NotFoundError) return error.message
  return message || '알 수 없는 오류가 발생했습니다.'
}
