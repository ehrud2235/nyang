import { Download, Loader2, RefreshCw, Wifi } from 'lucide-react'
import { useState } from 'react'
import { applyUpdate, checkForUpdate, dismissUpdate, promptInstall, usePwa, type PwaState } from '../../app/pwa'
import { useRoute } from '../../app/router'
import { Button } from './Button'
import { Badge, InfoRow, SectionCard } from './display'
import { askConfirm } from './Modal'
import { toast } from './toast'

/** 화면을 새로 불러오면 입력이 사라지는 화면 (대화상자는 열려 있으면 배너를 덮어 누를 수 없다) */
const FORM_ROUTES = new Set(['productNew', 'productEdit'])

/** 새 버전 적용: 입력 화면에서는 한 번 더 묻는다 */
function useApplyUpdate() {
  const route = useRoute()
  const [busy, setBusy] = useState(false)
  const apply = async () => {
    if (FORM_ROUTES.has(route.name)) {
      const ok = await askConfirm({
        title: '새 버전을 적용할까요?',
        message: '화면을 새로 불러오므로 이 화면에서 작성 중인 내용은 저장되지 않습니다. 먼저 저장하거나 취소한 뒤 적용하는 것이 안전합니다.',
        confirmLabel: '지금 적용',
      })
      if (!ok) return
    }
    setBusy(true)
    applyUpdate()
  }
  return { busy, apply }
}

export function showUpdateBanner(pwa: PwaState): boolean {
  return pwa.update !== 'none' && !pwa.dismissed
}

/** 새 버전 안내 배너: 화면 위쪽(체험 모드 배너와 같은 줄)에 고정된다 */
export function UpdateBanner() {
  const pwa = usePwa()
  const { busy, apply } = useApplyUpdate()
  if (!showUpdateBanner(pwa)) return null
  const elsewhere = pwa.update === 'appliedElsewhere'
  return (
    <aside aria-label="새 버전 안내" data-testid="update-banner" className="border-b border-sky-200 bg-sky-50">
      <div className="mx-auto flex w-full max-w-6xl items-center gap-x-3 gap-y-1 px-4 py-2 sm:px-6 lg:px-10">
        <RefreshCw className="size-5 shrink-0 text-sky-700" aria-hidden />
        <p className="min-w-0 flex-1 text-sm leading-snug break-keep text-sky-950" role="status">
          {elsewhere ? (
            <>
              <b>다른 탭에서 새 버전을 적용했습니다.</b>
              <span className="hidden sm:inline"> 작성 중인 내용을 저장한 뒤 새로고침하세요.</span>
            </>
          ) : (
            <>
              <b>새 버전이 있습니다.</b>
              <span className="hidden sm:inline"> 적용하면 화면을 새로 불러옵니다.</span>
            </>
          )}
        </p>
        {elsewhere ? (
          <Button size="sm" className="shrink-0" onClick={() => window.location.reload()}>
            새로고침
          </Button>
        ) : (
          <span className="flex shrink-0 gap-1">
            <Button size="sm" variant="ghost" onClick={dismissUpdate}>
              나중에
            </Button>
            <Button size="sm" variant="primary" onClick={() => void apply()} disabled={busy}>
              {busy ? '적용 중…' : '지금 적용'}
            </Button>
          </span>
        )}
      </div>
    </aside>
  )
}

function OfflineBadge({ status }: { status: PwaState['offline'] }) {
  switch (status) {
    case 'ready':
      return <Badge tone="green">준비됨</Badge>
    case 'preparing':
    case 'checking':
      return <Badge tone="amber">준비 중</Badge>
    case 'unavailable':
      return <Badge tone="gray">이 주소에서는 쓸 수 없음</Badge>
    case 'dev':
      return <Badge tone="gray">개발 모드에서는 쓰지 않음</Badge>
    case 'error':
      return <Badge tone="red">설정하지 못함</Badge>
  }
}

const OFFLINE_NOTE: Record<PwaState['offline'], string> = {
  ready: '한 번 연 뒤에는 인터넷이 끊겨도 이 주소로 앱을 열 수 있습니다. 데이터는 처음부터 이 기기에만 저장되므로 그대로 보입니다.',
  preparing: '앱 파일을 이 기기에 저장하는 중입니다. 다음에 열 때부터 인터넷 없이 쓸 수 있습니다.',
  checking: '앱 파일을 이 기기에 저장하는 중입니다. 다음에 열 때부터 인터넷 없이 쓸 수 있습니다.',
  unavailable:
    '보안 연결(https)이 아닌 주소에서는 브라우저가 오프라인 기능을 허용하지 않습니다. 인터넷 없이 쓰려면 https 주소나 이 PC의 localhost 주소로 여세요. 데이터 저장은 어느 주소에서나 됩니다.',
  dev: '개발 서버에서는 수정한 내용이 바로 보이도록 오프라인 기능을 끕니다.',
  error: '브라우저가 오프라인 기능을 설정하지 못했습니다. 인터넷이 연결된 상태에서는 그대로 쓸 수 있습니다.',
}

/** 설정 화면: 버전, 오프라인 사용, 새 버전 확인, 앱 설치 */
export function AppInfoCard() {
  const pwa = usePwa()
  const { busy, apply } = useApplyUpdate()
  const [checking, setChecking] = useState(false)
  const check = async () => {
    setChecking(true)
    const result = await checkForUpdate()
    setChecking(false)
    if (result === 'found') toast.info('새 버전을 받고 있습니다. 준비되면 화면 위쪽에 안내가 나타납니다.')
    else if (result === 'none') toast.success('지금 쓰는 버전이 최신입니다')
    else if (result === 'failed') toast.error('새 버전을 확인하지 못했습니다. 인터넷 연결을 확인하세요.')
    else toast.info('이 주소에서는 새 버전을 자동으로 확인하지 않습니다. 새로고침하면 서버의 최신 버전을 엽니다.')
  }
  const install = async () => {
    if (await promptInstall()) toast.success('앱으로 설치했습니다')
  }
  return (
    <SectionCard title="앱·오프라인" icon={<Wifi className="size-5 text-brand-600" aria-hidden />}>
      <dl className="divide-y divide-line">
        <InfoRow label="버전">
          <span data-testid="app-version">{__APP_VERSION__}</span>
          {pwa.build && (
            <span className="ml-1.5 text-sm font-normal text-stone-500">
              빌드 <span data-testid="app-build">{pwa.build}</span>
            </span>
          )}
        </InfoRow>
        <InfoRow label="오프라인 사용">
          <span data-testid="offline-status">
            <OfflineBadge status={pwa.offline} />
          </span>
        </InfoRow>
        {pwa.update !== 'none' && (
          <InfoRow label="새 버전">
            {pwa.update === 'available' ? (
              <span className="flex flex-wrap items-center gap-2">
                적용 대기 중
                <Button size="sm" variant="primary" onClick={() => void apply()} disabled={busy}>
                  {busy ? '적용 중…' : '지금 적용'}
                </Button>
              </span>
            ) : (
              <span className="flex flex-wrap items-center gap-2">
                다른 탭에서 적용함
                <Button size="sm" onClick={() => window.location.reload()}>
                  새로고침
                </Button>
              </span>
            )}
          </InfoRow>
        )}
        <InfoRow label="실행 방식">{pwa.standalone ? '설치한 앱' : '브라우저'}</InfoRow>
      </dl>
      <p className="mt-3 text-[13px] leading-relaxed text-stone-500">{OFFLINE_NOTE[pwa.offline]}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {(pwa.offline === 'ready' || pwa.offline === 'preparing') && pwa.update === 'none' && (
          <Button size="sm" onClick={() => void check()} disabled={checking} icon={checking ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <RefreshCw className="size-4" aria-hidden />}>
            새 버전 확인
          </Button>
        )}
        {pwa.installable && !pwa.standalone && (
          <Button size="sm" onClick={() => void install()} icon={<Download className="size-4" aria-hidden />}>
            앱으로 설치
          </Button>
        )}
      </div>
      {!pwa.installable && !pwa.standalone && (
        <p className="mt-2 text-[13px] leading-relaxed text-stone-500">
          브라우저 메뉴의 ‘앱 설치’나 ‘홈 화면에 추가’로 바탕 화면·홈 화면에서 바로 열 수 있습니다.
        </p>
      )}
    </SectionCard>
  )
}
