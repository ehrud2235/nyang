// 첨부 파일 검사 (DATA_MODEL §2.6, DEC-13, ARCHITECTURE §5)
// 브라우저가 알려 주는 MIME 형식만 믿지 않고, 확장자와 파일 앞부분 바이트(시그니처)가 모두 맞아야 받는다.
import { formatBytes } from './labels'
import type { FileType } from './types'

export const MAX_FILE_BYTES = 20 * 1024 * 1024
export const MAX_FILES_PER_UPLOAD = 10
export const MAX_FILE_NAME = 150
/** 형식 검사에 읽는 앞부분 크기 */
export const HEAD_BYTES = 4096

/** 파일 앞부분으로 알아낸 실제 형식 */
export type Signature = 'JPEG' | 'PNG' | 'GIF' | 'WEBP' | 'PDF' | 'ZIP' | 'OLE' | 'HEIC' | 'AVIF' | 'TEXT' | 'BINARY'

interface FormatSpec {
  fileType: FileType
  mimeType: string
  signature: Signature
  /** 안내 문구에 쓰는 이름 */
  label: string
}

const OOXML = 'application/vnd.openxmlformats-officedocument'

/** 받는 확장자와 그 확장자가 가져야 할 시그니처 */
export const FORMATS: Readonly<Record<string, FormatSpec>> = {
  jpg: { fileType: 'IMAGE', mimeType: 'image/jpeg', signature: 'JPEG', label: 'JPG 이미지' },
  jpeg: { fileType: 'IMAGE', mimeType: 'image/jpeg', signature: 'JPEG', label: 'JPG 이미지' },
  png: { fileType: 'IMAGE', mimeType: 'image/png', signature: 'PNG', label: 'PNG 이미지' },
  gif: { fileType: 'IMAGE', mimeType: 'image/gif', signature: 'GIF', label: 'GIF 이미지' },
  webp: { fileType: 'IMAGE', mimeType: 'image/webp', signature: 'WEBP', label: 'WebP 이미지' },
  pdf: { fileType: 'PDF', mimeType: 'application/pdf', signature: 'PDF', label: 'PDF' },
  txt: { fileType: 'DOCUMENT', mimeType: 'text/plain', signature: 'TEXT', label: '텍스트(TXT)' },
  docx: { fileType: 'DOCUMENT', mimeType: `${OOXML}.wordprocessingml.document`, signature: 'ZIP', label: 'Word 문서(DOCX)' },
  xlsx: { fileType: 'DOCUMENT', mimeType: `${OOXML}.spreadsheetml.sheet`, signature: 'ZIP', label: 'Excel 문서(XLSX)' },
  pptx: { fileType: 'DOCUMENT', mimeType: `${OOXML}.presentationml.presentation`, signature: 'ZIP', label: 'PowerPoint 문서(PPTX)' },
  hwpx: { fileType: 'DOCUMENT', mimeType: 'application/hwp+zip', signature: 'ZIP', label: '한글 문서(HWPX)' },
  hwp: { fileType: 'DOCUMENT', mimeType: 'application/x-hwp', signature: 'OLE', label: '한글 문서(HWP)' },
  doc: { fileType: 'DOCUMENT', mimeType: 'application/msword', signature: 'OLE', label: 'Word 문서(DOC)' },
  xls: { fileType: 'DOCUMENT', mimeType: 'application/vnd.ms-excel', signature: 'OLE', label: 'Excel 문서(XLS)' },
}

/** <input type=file accept> 값 */
export const ACCEPT_ATTRIBUTE = Object.keys(FORMATS)
  .map((ext) => `.${ext}`)
  .join(',')

export const ALLOWED_FORMATS_TEXT = '이미지(JPG·PNG·GIF·WebP), PDF, 문서(TXT·DOCX·XLSX·PPTX·HWP·HWPX·DOC·XLS)'

const SIGNATURE_LABEL: Partial<Record<Signature, string>> = {
  JPEG: 'JPG 이미지',
  PNG: 'PNG 이미지',
  GIF: 'GIF 이미지',
  WEBP: 'WebP 이미지',
  PDF: 'PDF',
  ZIP: 'ZIP 압축 파일',
  OLE: '오피스 문서(DOC·XLS·HWP)',
}

function startsWith(head: Uint8Array, bytes: number[], offset = 0): boolean {
  if (head.length < offset + bytes.length) return false
  return bytes.every((b, i) => head[offset + i] === b)
}

function ascii(head: Uint8Array, start: number, end: number): string {
  return String.fromCharCode(...head.subarray(start, Math.min(end, head.length)))
}

const HEIF_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1'])
const AVIF_BRANDS = new Set(['avif', 'avis'])

/** 파일 앞부분 바이트로 실제 형식을 알아낸다 */
export function detectSignature(head: Uint8Array): Signature {
  if (startsWith(head, [0xff, 0xd8, 0xff])) return 'JPEG'
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'PNG'
  if (ascii(head, 0, 6) === 'GIF87a' || ascii(head, 0, 6) === 'GIF89a') return 'GIF'
  if (ascii(head, 0, 4) === 'RIFF' && ascii(head, 8, 12) === 'WEBP') return 'WEBP'
  if (startsWith(head, [0x50, 0x4b, 0x03, 0x04])) return 'ZIP'
  if (startsWith(head, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return 'OLE'
  if (ascii(head, 4, 8) === 'ftyp') {
    const brand = ascii(head, 8, 12)
    if (HEIF_BRANDS.has(brand)) return 'HEIC'
    if (AVIF_BRANDS.has(brand)) return 'AVIF'
  }
  // PDF는 앞에 다른 바이트가 조금 붙어 있어도 열리므로 처음 1024바이트 안에서 찾는다
  if (ascii(head, 0, 1024).includes('%PDF-')) return 'PDF'
  return looksLikeText(head) ? 'TEXT' : 'BINARY'
}

/** 텍스트 파일 여부: NUL 바이트가 없거나(UTF-8·EUC-KR 등), UTF-16 BOM으로 시작한다 */
export function looksLikeText(head: Uint8Array): boolean {
  if (startsWith(head, [0xff, 0xfe]) || startsWith(head, [0xfe, 0xff])) return true
  return !head.includes(0)
}

/** 확장자 (소문자, 점 제외). 없으면 '' */
export function extensionOf(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? ''
  const dot = base.lastIndexOf('.')
  if (dot <= 0 || dot === base.length - 1) return ''
  return base.slice(dot + 1).toLowerCase()
}

/** 표시·저장용 파일 이름: 제어 문자·경로 구분자를 바꾸고 150자 안으로 줄인다(확장자는 남김) */
export function sanitizeFileName(name: string): string {
  const cleaned = name
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
  const safe = cleaned || '이름 없는 파일'
  const chars = Array.from(safe)
  if (chars.length <= MAX_FILE_NAME) return safe
  const ext = extensionOf(safe)
  const suffix = ext ? `.${ext}` : ''
  const keep = MAX_FILE_NAME - Array.from(suffix).length - 1
  const base = Array.from(ext ? safe.slice(0, safe.length - suffix.length) : safe)
  return `${base.slice(0, Math.max(1, keep)).join('')}…${suffix}`
}

export type FileRejectCode = 'EMPTY' | 'TOO_LARGE' | 'NO_EXTENSION' | 'UNSUPPORTED' | 'HEIC' | 'MISMATCH' | 'TOO_MANY' | 'READ_ERROR'

export type FileCheck =
  | { ok: true; fileName: string; ext: string; fileType: FileType; mimeType: string }
  | { ok: false; code: FileRejectCode; reason: string }

const HEIC_REASON = 'HEIC 사진은 Windows 브라우저에서 미리 볼 수 없어 받지 않습니다. JPG나 PNG로 바꿔 올려 주세요. (아이폰: 설정 › 카메라 › 포맷 › 높은 호환성)'

export function tooManyReason(): string {
  return `한 번에 ${MAX_FILES_PER_UPLOAD}개까지 올릴 수 있습니다. 나머지는 저장한 뒤 다시 올려 주세요.`
}

/** 크기만 먼저 확인한다 (파일을 읽기 전에) */
export function checkFileSize(size: number): FileCheck | null {
  if (size <= 0) return { ok: false, code: 'EMPTY', reason: '빈 파일(0바이트)입니다. 내용이 있는 파일을 골라 주세요.' }
  if (size > MAX_FILE_BYTES)
    return {
      ok: false,
      code: 'TOO_LARGE',
      reason: `20MB를 넘는 파일은 올릴 수 없습니다(이 파일 ${formatBytes(size)}). 사진은 크기를 줄이고, 큰 PDF는 나눠서 올려 주세요.`,
    }
  return null
}

/**
 * 파일 검사: 크기 → 확장자 → 시그니처(앞부분 바이트)와 확장자 일치.
 * head: 파일 앞부분 (HEAD_BYTES 이하). 받는 파일이면 저장할 이름과 형식을 돌려준다.
 */
export function inspectFile(name: string, size: number, head: Uint8Array): FileCheck {
  const sizeProblem = checkFileSize(size)
  if (sizeProblem) return sizeProblem
  const fileName = sanitizeFileName(name)
  const ext = extensionOf(fileName)
  if (ext === 'heic' || ext === 'heif') return { ok: false, code: 'HEIC', reason: HEIC_REASON }
  if (!ext) return { ok: false, code: 'NO_EXTENSION', reason: `확장자가 없는 파일은 형식을 확인할 수 없습니다. 올릴 수 있는 형식: ${ALLOWED_FORMATS_TEXT}` }
  const spec = FORMATS[ext]
  if (!spec) return { ok: false, code: 'UNSUPPORTED', reason: `지원하지 않는 형식입니다(.${ext}). 올릴 수 있는 형식: ${ALLOWED_FORMATS_TEXT}` }

  const actual = detectSignature(head)
  if (actual === 'HEIC') return { ok: false, code: 'HEIC', reason: `확장자는 .${ext}이지만 실제로는 HEIC 사진입니다. ${HEIC_REASON}` }
  const matches = spec.signature === 'TEXT' ? looksLikeText(head) && actual !== 'PDF' && actual !== 'ZIP' && actual !== 'OLE' : actual === spec.signature
  if (!matches) {
    const actualLabel = actual === 'AVIF' ? 'AVIF 이미지(지원하지 않는 형식)' : SIGNATURE_LABEL[actual]
    return {
      ok: false,
      code: 'MISMATCH',
      reason: actualLabel
        ? `확장자는 .${ext}이지만 실제 내용은 ${actualLabel}입니다. 확장자가 바뀌었거나 파일이 손상되었을 수 있습니다.`
        : `파일 내용이 ${spec.label} 형식이 아닙니다. 확장자가 바뀌었거나 파일이 손상되었을 수 있습니다.`,
    }
  }
  return { ok: true, fileName, ext, fileType: spec.fileType, mimeType: spec.mimeType }
}

/** 화면에서 여는 방식: 이미지는 앱 안에서 미리 보기, PDF는 새 탭, 문서는 내려받기 */
export type OpenMode = 'PREVIEW' | 'TAB' | 'DOWNLOAD'
export function openModeOf(fileType: FileType): OpenMode {
  return fileType === 'IMAGE' ? 'PREVIEW' : fileType === 'PDF' ? 'TAB' : 'DOWNLOAD'
}

/** 같은 저장 묶음의 첨부 추가 기록 제목: "첨부 추가: 영수증.jpg 외 2개" */
export function attachmentEventTitle(fileNames: string[]): string {
  if (fileNames.length === 0) return '첨부 추가'
  const first = fileNames[0]
  return fileNames.length === 1 ? `첨부 추가: ${first}` : `첨부 추가: ${first} 외 ${fileNames.length - 1}개`
}
