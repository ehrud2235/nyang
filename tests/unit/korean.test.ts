// UT-KO: 조사 고르기 (안내 문구가 "날짜을"처럼 어긋나지 않게)
import { describe, expect, it } from 'vitest'
import { josa, withJosa } from '../../src/domain/korean'

describe('UT-KO-01 조사', () => {
  it('받침 유무에 맞춘다', () => {
    expect(withJosa('날짜', '을/를')).toBe('날짜를')
    expect(withJosa('반품 마감일', '을/를')).toBe('반품 마감일을')
    expect(withJosa('메모', '은/는')).toBe('메모는')
    expect(withJosa('제품 이름', '은/는')).toBe('제품 이름은')
    expect(withJosa('보증', '이/가')).toBe('보증이')
    expect(withJosa('영수증', '과/와')).toBe('영수증과')
  })

  it("'(으)로'는 받침 ㄹ이면 '로'", () => {
    expect(withJosa('처리 완료', '으로/로')).toBe('처리 완료로')
    expect(withJosa('확인함', '으로/로')).toBe('확인함으로')
    expect(withJosa('알림 끔', '으로/로')).toBe('알림 끔으로')
    expect(withJosa('건너뜀', '으로/로')).toBe('건너뜀으로')
    expect(withJosa('서울', '으로/로')).toBe('서울로')
  })

  it('숫자는 읽는 소리, 끝의 따옴표·괄호·공백은 건너뛴다', () => {
    expect(withJosa('갤럭시 S24', '을/를')).toBe('갤럭시 S24를')
    expect(withJosa('모델 3', '을/를')).toBe('모델 3을')
    expect(withJosa('2027', '으로/로')).toBe('2027로')
    expect(withJosa('10', '으로/로')).toBe('10으로')
    expect(josa("키보드 (새 것) ", '을/를')).toBe('을')
    expect(josa("'이어폰'", '을/를')).toBe('을')
  })

  it('받침을 알 수 없으면(영문 등) 둘 다 적는다', () => {
    expect(withJosa('AirPods Pro', '을/를')).toBe('AirPods Pro을(를)')
    expect(withJosa('iPad', '으로/로')).toBe('iPad(으)로')
    expect(josa('', '이/가')).toBe('이(가)')
  })
})
