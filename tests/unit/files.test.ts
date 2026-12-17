// UT-FILE: 첨부 파일 형식·크기·시그니처 검사 (R-06, NFR-03, DEC-13)
import { describe, expect, it } from 'vitest'
import {
  ACCEPT_ATTRIBUTE,
  MAX_FILE_BYTES,
  MAX_FILE_NAME,
  attachmentEventTitle,
  detectSignature,
  extensionOf,
  inspectFile,
  openModeOf,
  sanitizeFileName,
} from '../../src/domain/files'
import { HEAD, bytes } from './fileFixtures'

describe('UT-FILE-01 시그니처 감지', () => {
  it.each([
    ['jpeg', 'JPEG'],
    ['png', 'PNG'],
    ['gif', 'GIF'],
    ['webp', 'WEBP'],
    ['pdf', 'PDF'],
    ['zip', 'ZIP'],
    ['ole', 'OLE'],
    ['heic', 'HEIC'],
    ['avif', 'AVIF'],
    ['text', 'TEXT'],
  ] as const)('%s → %s', (key, expected) => {
    expect(detectSignature(HEAD[key])).toBe(expected)
  })

  it('GIF87a, 앞에 바이트가 붙은 PDF, UTF-16 텍스트', () => {
    expect(detectSignature(bytes('GIF87a', [0]))).toBe('GIF')
    expect(detectSignature(bytes([0xef, 0xbb, 0xbf, 0x0a], '%PDF-1.4'))).toBe('PDF')
    expect(detectSignature(bytes([0xff, 0xfe, 0x31, 0, 0x32, 0]))).toBe('TEXT')
    expect(detectSignature(bytes([0x00, 0x01, 0x02]))).toBe('BINARY')
    expect(detectSignature(new Uint8Array(0))).toBe('TEXT')
  })
})

describe('UT-FILE-02 받는 형식', () => {
  it.each([
    ['영수증.jpg', 'jpeg', 'IMAGE', 'image/jpeg'],
    ['photo.JPEG', 'jpeg', 'IMAGE', 'image/jpeg'],
    ['제품 사진.png', 'png', 'IMAGE', 'image/png'],
    ['a.gif', 'gif', 'IMAGE', 'image/gif'],
    ['a.webp', 'webp', 'IMAGE', 'image/webp'],
    ['보증서.PDF', 'pdf', 'PDF', 'application/pdf'],
    ['메모.txt', 'text', 'DOCUMENT', 'text/plain'],
    ['설명서.docx', 'zip', 'DOCUMENT', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    ['정리.xlsx', 'zip', 'DOCUMENT', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
    ['발표.pptx', 'zip', 'DOCUMENT', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
    ['수리내역.hwpx', 'zip', 'DOCUMENT', 'application/hwp+zip'],
    ['수리내역.hwp', 'ole', 'DOCUMENT', 'application/x-hwp'],
    ['옛 문서.doc', 'ole', 'DOCUMENT', 'application/msword'],
    ['옛 표.xls', 'ole', 'DOCUMENT', 'application/vnd.ms-excel'],
  ] as const)('%s', (name, head, fileType, mimeType) => {
    const r = inspectFile(name, 1234, HEAD[head])
    expect(r).toEqual({ ok: true, fileName: name, ext: extensionOf(name), fileType, mimeType })
  })

  it('정확히 20MB는 받고, 1바이트라도 넘으면 거부한다', () => {
    expect(inspectFile('a.png', MAX_FILE_BYTES, HEAD.png).ok).toBe(true)
    const r = inspectFile('a.png', MAX_FILE_BYTES + 1, HEAD.png)
    expect(r).toMatchObject({ ok: false, code: 'TOO_LARGE' })
    expect(!r.ok && r.reason).toContain('20MB를 넘는 파일은 올릴 수 없습니다(이 파일 20.0 MB)')
  })

  it('파일 선택 창의 형식 목록에 모든 확장자가 들어 있다', () => {
    for (const ext of ['jpg', 'jpeg', 'png', 'gif', 'webp', 'pdf', 'txt', 'docx', 'xlsx', 'pptx', 'hwpx', 'hwp', 'doc', 'xls']) {
      expect(ACCEPT_ATTRIBUTE.split(',')).toContain(`.${ext}`)
    }
  })
})

describe('UT-FILE-03 거부와 사유', () => {
  const reject = (name: string, size: number, head: Uint8Array) => {
    const r = inspectFile(name, size, head)
    if (r.ok) throw new Error(`받으면 안 됨: ${name}`)
    return r
  }

  it('0바이트 파일', () => {
    expect(reject('빈파일.png', 0, new Uint8Array())).toMatchObject({ code: 'EMPTY', reason: expect.stringContaining('빈 파일(0바이트)') })
  })

  it('HEIC: 확장자로, 그리고 JPG로 이름만 바꾼 경우 내용으로', () => {
    expect(reject('IMG_0001.HEIC', 2000, HEAD.heic)).toMatchObject({ code: 'HEIC', reason: expect.stringContaining('JPG나 PNG로 바꿔') })
    expect(reject('IMG_0001.heif', 2000, HEAD.heic).code).toBe('HEIC')
    const renamed = reject('IMG_0001.jpg', 2000, HEAD.heic)
    expect(renamed.code).toBe('HEIC')
    expect(renamed.reason).toContain('실제로는 HEIC 사진')
  })

  it('지원하지 않는 확장자와 확장자 없음', () => {
    expect(reject('setup.exe', 100, bytes('MZ', [0x90, 0]))).toMatchObject({ code: 'UNSUPPORTED', reason: expect.stringContaining('.exe') })
    expect(reject('묶음.zip', 100, HEAD.zip).code).toBe('UNSUPPORTED')
    expect(reject('README', 100, HEAD.text).code).toBe('NO_EXTENSION')
    expect(reject('.hidden', 100, HEAD.text).code).toBe('NO_EXTENSION')
  })

  it('확장자와 내용이 다르면 실제 형식을 알려 준다', () => {
    const r = reject('사진.jpg', 500, HEAD.png)
    expect(r.code).toBe('MISMATCH')
    expect(r.reason).toBe('확장자는 .jpg이지만 실제 내용은 PNG 이미지입니다. 확장자가 바뀌었거나 파일이 손상되었을 수 있습니다.')
    expect(reject('보증서.pdf', 500, HEAD.jpeg).reason).toContain('실제 내용은 JPG 이미지')
    expect(reject('설명서.docx', 500, HEAD.ole).reason).toContain('오피스 문서(DOC·XLS·HWP)')
    expect(reject('그림.png', 500, HEAD.avif).reason).toContain('AVIF')
  })

  it('알 수 없는 내용이면 기대한 형식을 알려 준다', () => {
    expect(reject('문서.hwp', 500, bytes('HWP Document File V3.00')).reason).toBe(
      '파일 내용이 한글 문서(HWP) 형식이 아닙니다. 확장자가 바뀌었거나 파일이 손상되었을 수 있습니다.',
    )
  })

  it('텍스트 파일: NUL 바이트가 있거나 다른 형식이면 거부, UTF-16은 받음', () => {
    expect(reject('메모.txt', 10, bytes('abc', [0], 'def')).code).toBe('MISMATCH')
    expect(reject('메모.txt', 10, HEAD.pdf).reason).toContain('실제 내용은 PDF')
    expect(reject('메모.txt', 10, HEAD.zip).code).toBe('MISMATCH')
    expect(inspectFile('utf16.txt', 6, bytes([0xff, 0xfe, 0x31, 0, 0x32, 0])).ok).toBe(true)
  })
})

describe('UT-FILE-04 파일 이름', () => {
  it('한글·공백은 그대로, 제어 문자와 경로 구분자는 정리한다', () => {
    expect(sanitizeFileName('  이어폰   영수증.jpg ')).toBe('이어폰 영수증.jpg')
    expect(sanitizeFileName('a\u0000b\u001f.png')).toBe('ab.png')
    expect(sanitizeFileName('..\\..\\evil/name.pdf')).toBe('.._.._evil_name.pdf')
    expect(sanitizeFileName('\u0007')).toBe('이름 없는 파일')
  })

  it('150자를 넘으면 확장자를 남기고 줄인다', () => {
    const long = `${'가'.repeat(200)}.pdf`
    const out = sanitizeFileName(long)
    expect(Array.from(out)).toHaveLength(MAX_FILE_NAME)
    expect(out.endsWith('….pdf')).toBe(true)
    const r = inspectFile(long, 100, HEAD.pdf)
    expect(r.ok && r.fileName).toBe(out)
  })

  it('확장자 읽기', () => {
    expect(extensionOf('a.b.JPG')).toBe('jpg')
    expect(extensionOf('noext')).toBe('')
    expect(extensionOf('dot.')).toBe('')
    expect(extensionOf('dir.d/file')).toBe('')
  })
})

describe('UT-FILE-05 여는 방식과 기록 제목', () => {
  it('이미지는 미리 보기, PDF는 새 탭, 문서는 내려받기', () => {
    expect(openModeOf('IMAGE')).toBe('PREVIEW')
    expect(openModeOf('PDF')).toBe('TAB')
    expect(openModeOf('DOCUMENT')).toBe('DOWNLOAD')
  })

  it('첨부 추가 기록 제목', () => {
    expect(attachmentEventTitle(['영수증.jpg'])).toBe('첨부 추가: 영수증.jpg')
    expect(attachmentEventTitle(['영수증.jpg', 'b.png', 'c.pdf'])).toBe('첨부 추가: 영수증.jpg 외 2개')
    expect(attachmentEventTitle([])).toBe('첨부 추가')
  })
})
