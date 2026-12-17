// 샘플 체험 공간(DEC-16·DEC-66)의 시작·끝내기 버튼과 상단 배너
import { FlaskConical, Loader2 } from 'lucide-react'
import { useState } from 'react'
import { useWorkspace } from '../../app/WorkspaceContext'
import { Button, type ButtonVariant } from './Button'
import { askConfirm } from './Modal'

export function useDemoActions() {
  const { startDemo, endDemo } = useWorkspace()
  const [busy, setBusy] = useState(false)
  const start = async () => {
    if (busy) return
    setBusy(true)
    try {
      await startDemo()
    } finally {
      setBusy(false)
    }
  }
  const end = async () => {
    const ok = await askConfirm({
      title: '체험을 끝낼까요?',
      message: (
        <>
          <p>체험 공간의 샘플과, 체험하면서 만든 물건·기록·첨부가 모두 지워집니다.</p>
          <p>내 관리 공간(실제 데이터)은 그대로입니다. 아직 만들지 않았다면 시작 화면으로 돌아갑니다.</p>
        </>
      ),
      confirmLabel: '체험 끝내기',
    })
    if (ok) await endDemo()
  }
  return { busy, start, end }
}

export function StartDemoButton({ variant = 'secondary', className = '' }: { variant?: ButtonVariant; className?: string }) {
  const { busy, start } = useDemoActions()
  return (
    <Button
      variant={variant}
      className={className}
      onClick={() => void start()}
      disabled={busy}
      icon={busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <FlaskConical className="size-4" aria-hidden />}
    >
      {busy ? '샘플 준비 중…' : '샘플로 둘러보기'}
    </Button>
  )
}

/** 체험 모드에서 모든 화면 위에 고정되는 배너 (RISK-10). 고정 위치는 Shell이 정한다. */
export function DemoBanner() {
  const { end } = useDemoActions()
  return (
    <aside aria-label="체험 모드" data-testid="demo-banner" className="border-b border-amber-200 bg-amber-50">
      <div className="mx-auto flex w-full max-w-6xl items-center gap-3 px-4 py-2 sm:px-6 lg:px-10">
        <FlaskConical className="size-5 shrink-0 text-amber-700" aria-hidden />
        <p className="min-w-0 flex-1 text-sm leading-snug break-keep text-amber-950">
          <b>체험 모드</b> · 샘플 데이터
          <span className="hidden sm:inline">입니다. 실제 관리 공간과 따로 저장되고, 체험을 끝내면 지워집니다</span>
        </p>
        <Button size="sm" className="shrink-0" onClick={() => void end()}>
          체험 끝내기
        </Button>
      </div>
    </aside>
  )
}
