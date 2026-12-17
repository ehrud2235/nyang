// 브라우저에서 파일을 내려받거나 여는 일, 남은 저장 공간 확인
import { formatBytes } from '../../domain/labels'

/** a[download]로 내려받는다. URL은 내려받기가 시작된 뒤 정리한다 */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.rel = 'noopener'
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

// 새 탭에 연 파일의 URL. 탭에서 새로 고침·저장을 해도 되도록 앱이 열려 있는 동안 남겨 두고,
// 같은 파일을 다시 열면 재사용한다(열 때마다 메모리를 더 쓰지 않도록).
const tabUrls = new Map<string, string>()

export function tabUrlFor(fileRef: string, blob: Blob): string {
  let url = tabUrls.get(fileRef)
  if (!url) {
    url = URL.createObjectURL(blob)
    tabUrls.set(fileRef, url)
  }
  return url
}

export function releaseTabUrl(fileRef: string): void {
  const url = tabUrls.get(fileRef)
  if (url) {
    URL.revokeObjectURL(url)
    tabUrls.delete(fileRef)
  }
}

/** 복구로 데이터가 통째로 바뀐 뒤: 예전 파일을 가리키던 새 탭 URL을 모두 정리한다 */
export function releaseAllTabUrls(): void {
  for (const url of tabUrls.values()) URL.revokeObjectURL(url)
  tabUrls.clear()
}

/**
 * 남은 공간이 모자라면 안내 문구, 충분하거나 알 수 없으면 null.
 * upload: 첨부 올리기(막는다), restore: 백업 복구(경고만 — 실패해도 트랜잭션이라 기존 데이터는 그대로다)
 */
export async function storageShortage(bytes: number, purpose: 'upload' | 'restore' = 'upload'): Promise<string | null> {
  try {
    const estimate = await navigator.storage?.estimate?.()
    if (!estimate?.quota) return null
    const free = Math.max(0, estimate.quota - (estimate.usage ?? 0))
    // 기록·색인에 드는 몫을 조금 더 잡는다
    if (bytes * 1.1 + 1024 * 1024 <= free) return null
    if (purpose === 'restore')
      return `저장 공간이 부족할 수 있습니다. 남은 공간은 약 ${formatBytes(free)}이고, 복구할 데이터는 약 ${formatBytes(bytes)}입니다. 복구하다 공간이 모자라면 아무것도 바뀌지 않으니, 실패하면 브라우저 저장 공간을 정리한 뒤 다시 시도해 주세요.`
    return `저장 공간이 부족합니다. 남은 공간은 약 ${formatBytes(free)}이고, 올릴 파일은 ${formatBytes(bytes)}입니다. 필요 없는 첨부를 지우거나 브라우저 저장 공간을 정리한 뒤 다시 올려 주세요.`
  } catch {
    return null
  }
}
