import { ArchiveRestore, CalendarClock, FileCheck2, ListTodo, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { FEATURES } from '../../app/features'
import { useWorkspace } from '../../app/WorkspaceContext'
import { Button } from '../components/Button'
import { Badge, Card } from '../components/display'
import { TextField } from '../components/fields'
import { releaseAllTabUrls } from '../components/fileActions'
import { Logo } from '../components/icons'
import { toast } from '../components/toast'
import { RestoreDialog } from '../dialogs/backupDialogs'
import { StartDemoButton } from '../components/demo'

const POINTS = [
  { Icon: CalendarClock, title: '반품 마감·보증 만료를 놓치지 않게', text: '확인한 날짜를 적어 두면 임박한 일정부터 알려 줍니다.' },
  { Icon: FileCheck2, title: '영수증·보증서·수리 내역을 물건에 연결', text: '흩어진 증빙을 물건별로 모아 다시 꺼내 볼 수 있어요.' },
  { Icon: ListTodo, title: '다음에 할 일을 한눈에', text: '기한이 지난 일, 곧 마감되는 일, 진행 중인 수리를 먼저 보여 줍니다.' },
]

/** 첫 화면에서 서비스가 무엇을 해 주는지 보여 주는 예시 카드 (실제 데이터 아님) */
function ExampleCard() {
  return (
    <div className="relative rounded-2xl border border-line bg-white p-5 shadow-sm" aria-label="예시 화면">
      <span className="absolute -top-2.5 right-4 rounded-full bg-stone-800 px-2 py-0.5 text-[11px] font-semibold text-white">예시</span>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-base font-bold">무선 이어폰</p>
          <p className="text-sm text-stone-500">2026.12.01 구매 · 159,000원 · 온라인 쇼핑몰</p>
        </div>
        <Badge tone="green">보증 중</Badge>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-xl bg-amber-50 p-3 ring-1 ring-amber-200">
          <p className="text-xs font-semibold text-amber-800">반품 마감</p>
          <p className="font-bold">12.08 · D-2</p>
        </div>
        <div className="rounded-xl bg-stone-50 p-3">
          <p className="text-xs font-semibold text-stone-500">보증 만료</p>
          <p className="font-bold">2027.12.01</p>
        </div>
      </div>
      <ol className="mt-4 space-y-2 border-l-2 border-stone-200 pl-4 text-sm">
        <li><span className="text-stone-500">12.01</span> 제품 구매</li>
        <li><span className="text-stone-500">12.03</span> 제품 등록 · 영수증 첨부</li>
        <li><span className="text-stone-500">12.05</span> 왼쪽 유닛 소리 끊김 발견</li>
      </ol>
    </div>
  )
}

export function WelcomePage() {
  const { createWorkspace, repo, mode, reopen } = useWorkspace()
  const [name, setName] = useState('내 물건')
  const [busy, setBusy] = useState(false)
  const [restoring, setRestoring] = useState(false)

  return (
    <div className="min-h-dvh bg-paper">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-8 sm:py-12 lg:grid-cols-[1.15fr_1fr] lg:gap-14 lg:py-16">
        <div>
          <Logo />
          <h1 className="mt-8 text-[34px] font-extrabold leading-tight tracking-tight text-balance sm:text-5xl">
            사고 나서부터
            <br />
            진짜 관리가 시작됩니다
          </h1>
          <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-stone-600">
            산 물건의 반품 마감, 보증 기간, 수리 기록, 유지보수 일정을 한곳에서 관리하세요. 물건마다 구매부터 지금까지의 이력이 타임라인으로 쌓입니다.
          </p>
          <ul className="mt-7 space-y-4">
            {POINTS.map(({ Icon, title, text }) => (
              <li key={title} className="flex gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
                  <Icon className="size-5" aria-hidden />
                </span>
                <span>
                  <span className="block font-bold">{title}</span>
                  <span className="block text-[15px] text-stone-600">{text}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-8 hidden max-w-md lg:block">
            <ExampleCard />
          </div>
        </div>

        <div className="lg:pt-10">
          <Card className="p-6 shadow-sm">
            <h2 className="text-xl font-bold">내 관리 공간 만들기</h2>
            <p className="mt-1 text-[15px] text-stone-600">회원가입 없이 이 브라우저에 바로 만들어집니다.</p>
            <form
              className="mt-5 space-y-4"
              onSubmit={async (e) => {
                e.preventDefault()
                if (busy) return
                setBusy(true)
                await createWorkspace(name)
                setBusy(false)
              }}
            >
              <TextField label="공간 이름" name="workspaceName" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} hint="나중에 설정에서 바꿀 수 있어요." />
              <Button type="submit" variant="primary" className="w-full" disabled={busy}>
                {busy ? '만드는 중…' : '시작하기'}
              </Button>
            </form>
            <div className="mt-6 flex gap-3 rounded-xl bg-stone-50 p-4 text-[13px] leading-relaxed text-stone-600">
              <ShieldCheck className="mt-0.5 size-5 shrink-0 text-brand-600" aria-hidden />
              <div className="space-y-1.5">
                <p>
                  <b className="text-stone-800">데이터는 이 브라우저에만 저장</b>되며 서버로 전송되지 않습니다.
                </p>
                <p>브라우저 저장소는 암호화되지 않으니 카드번호·계좌·비밀번호 같은 결제·민감 정보는 적지 마세요.</p>
                <p>브라우저 데이터를 지우면 함께 지워집니다. 설정에서 백업 파일을 정기적으로 만들어 두세요.</p>
              </div>
            </div>
          </Card>
          {FEATURES.backup && (
            <Card className="mt-4 p-5">
              <h2 className="font-bold">다른 기기에서 쓰던 기록이 있나요?</h2>
              <p className="mt-1 text-[15px] text-stone-600">[백업 파일 만들기]로 받아 둔 파일로 물건·일정·기록·첨부를 그대로 되살립니다.</p>
              <Button className="mt-3" onClick={() => setRestoring(true)} icon={<ArchiveRestore className="size-4" aria-hidden />}>
                백업 파일에서 복구
              </Button>
            </Card>
          )}
          {FEATURES.demo && (
            <Card className="mt-4 p-5">
              <h2 className="font-bold">먼저 둘러보고 싶나요?</h2>
              <p className="mt-1 text-[15px] text-stone-600">
                가상의 물건 5개와 반품·보증 일정, 수리·교환 기록이 담긴 체험 공간을 엽니다. 체험 데이터는 따로 저장되고 [체험 끝내기]를 누르면 지워집니다.
              </p>
              <StartDemoButton className="mt-3" />
            </Card>
          )}
          <div className="mt-8 lg:hidden">
            <ExampleCard />
          </div>
        </div>
      </div>
      {restoring && repo && (
        <RestoreDialog
          current={null}
          repo={repo}
          kind={mode === 'demo' ? 'DEMO' : 'PERSONAL'}
          onClose={() => setRestoring(false)}
          onRestored={async (summary) => {
            releaseAllTabUrls()
            // 브라우저가 저장소를 임의로 비우지 않도록 요청 (RISK-01)
            void navigator.storage?.persist?.().catch(() => false)
            toast.success(`백업 파일에서 복구했습니다. 물건 ${summary.counts.products}개, 첨부 ${summary.counts.attachments}개`)
            await reopen()
          }}
        />
      )}
    </div>
  )
}
