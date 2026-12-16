// 한국어 조사 고르기: 앞말의 마지막 글자 받침에 맞춘다 (예: 날짜를, 반품 마감일을, 확인함으로, 처리 완료로)

export type JosaPair = '을/를' | '이/가' | '은/는' | '과/와' | '으로/로'

/** 숫자를 읽을 때 마지막 소리의 받침: 0 없음, 1 ㄹ, 2 그 밖 */
const DIGIT_FINAL: Record<string, 0 | 1 | 2> = { '0': 2, '1': 1, '2': 0, '3': 2, '4': 0, '5': 0, '6': 2, '7': 1, '8': 1, '9': 0 }

/** 받침 종류: 0 없음, 1 ㄹ, 2 그 밖, null 알 수 없음(영문 등) */
function finalSound(word: string): 0 | 1 | 2 | null {
  const trimmed = word.replace(/[\s'"’”)\]}.,!?…·~-]+$/u, '')
  const ch = trimmed.at(-1)
  if (!ch) return null
  const code = ch.charCodeAt(0)
  if (code >= 0xac00 && code <= 0xd7a3) {
    const jong = (code - 0xac00) % 28
    return jong === 0 ? 0 : jong === 8 ? 1 : 2
  }
  return DIGIT_FINAL[ch] ?? null
}

/** word 뒤에 붙일 조사. 받침을 알 수 없으면 '을(를)'처럼 둘 다 적는다 */
export function josa(word: string, pair: JosaPair): string {
  const [withFinal, withoutFinal] = pair.split('/') as [string, string]
  const f = finalSound(word)
  if (f === null) return pair === '으로/로' ? '(으)로' : `${withFinal}(${withoutFinal})`
  if (pair === '으로/로') return f === 2 ? '으로' : '로'
  return f === 0 ? withoutFinal : withFinal
}

/** word에 조사를 붙인 문자열 */
export function withJosa(word: string, pair: JosaPair): string {
  return `${word}${josa(word, pair)}`
}
