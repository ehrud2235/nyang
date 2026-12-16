import { ArrowDownUp, History, Pencil, ReceiptText, Tag, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { navigate } from '../../app/router'
import { useSnapshot, useWorkspace } from '../../app/WorkspaceContext'
import { formatDate, formatTimestamp } from '../../domain/dates'
import { CATEGORY_LABEL, PRODUCT_STATUS_LABEL, formatBytes, formatWon } from '../../domain/labels'
import { deleteProduct, getProductDetail, summarizeProductDeletion } from '../../services/productService'
import { Button, LinkButton } from '../components/Button'
import { Badge, InfoRow, SectionCard } from '../components/display'
import { CategoryIcon } from '../components/icons'
import { askConfirm } from '../components/Modal'
import { Timeline } from '../components/Timeline'
import { NotFoundPage } from './NotFoundPage'

const ORDER_KEY = 'afterbuy.timelineOrder'

function Empty() {
  return <span className="font-normal text-stone-400">미입력</span>
}

export function ProductDetailPage({ productId }: { productId: string }) {
  const snap = useSnapshot()
  const { run } = useWorkspace()
  const detail = useMemo(() => getProductDetail(snap, productId), [snap, productId])
  const [newestFirst, setNewestFirst] = useState(() => {
    try {
      return localStorage.getItem(ORDER_KEY) === 'desc'
    } catch {
      return false
    }
  })

  if (!detail) return <NotFoundPage message="이 물건을 찾을 수 없습니다." />
  const { product, timeline } = detail
  const items = newestFirst ? [...timeline].reverse() : timeline

  const toggleOrder = () => {
    const next = !newestFirst
    setNewestFirst(next)
    try {
      localStorage.setItem(ORDER_KEY, next ? 'desc' : 'asc')
    } catch {
      /* 무시 */
    }
  }

  const remove = async () => {
    const s = summarizeProductDeletion(snap, product.id)
    const linked = [
      s.deadlines && `일정 ${s.deadlines}개`,
      s.cases && `수리·교환 기록 ${s.cases}개`,
      s.attachments && `첨부 파일 ${s.attachments}개(${formatBytes(s.fileBytes)})`,
      s.events && `타임라인 기록 ${s.events}개`,
    ].filter(Boolean)
    const ok = await askConfirm({
      title: '물건을 삭제할까요?',
      danger: true,
      confirmLabel: '삭제',
      message: (
        <>
          <p>
            <strong>{product.name}</strong>과(와) 연결된 모든 기록이 함께 삭제됩니다. 삭제한 뒤에는 되돌릴 수 없습니다.
          </p>
          {linked.length > 0 && (
            <ul className="list-disc rounded-xl bg-red-50 py-2 pl-8 pr-3 text-sm text-red-800">
              {linked.map((l) => (
                <li key={l as string}>{l}</li>
              ))}
            </ul>
          )}
          <p className="text-sm text-stone-500">필요하면 먼저 설정·데이터에서 백업 파일을 만들어 두세요.</p>
        </>
      ),
    })
    if (!ok) return
    const r = await run((ctx) => deleteProduct(ctx, product.id), { success: `'${product.name}'을(를) 삭제했습니다` })
    if (r.ok) navigate({ name: 'products' }, { replace: true })
  }

  return (
    <>
      <nav className="mb-3 text-sm text-stone-500" aria-label="위치">
        <a href="#/products" className="hover:text-ink hover:underline">
          내 물건
        </a>
        <span className="mx-1.5" aria-hidden>
          ›
        </span>
        <span className="text-stone-700">{product.name}</span>
      </nav>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-700">
            <CategoryIcon category={product.category} className="size-6" />
          </span>
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-bold tracking-tight sm:text-[28px]" data-testid="product-name">
              {product.name}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[15px] text-stone-600">
              <span>{[CATEGORY_LABEL[product.category], product.brand, product.modelName].filter(Boolean).join(' · ')}</span>
              <Badge tone={product.status === 'IN_USE' ? 'brand' : 'gray'}>{PRODUCT_STATUS_LABEL[product.status]}</Badge>
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          <LinkButton href={`#/products/${encodeURIComponent(product.id)}/edit`} icon={<Pencil className="size-4" aria-hidden />}>
            수정
          </LinkButton>
          <Button variant="danger" onClick={() => void remove()} icon={<Trash2 className="size-4" aria-hidden />}>
            삭제
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="space-y-5">
          <SectionCard title="구매 정보" icon={<ReceiptText className="size-5 text-brand-600" aria-hidden />}>
            <dl className="divide-y divide-line" data-testid="purchase-info">
              <InfoRow label="구매일">{product.purchaseDate ? formatDate(product.purchaseDate) : <Empty />}</InfoRow>
              <InfoRow label="구매가격">{product.purchasePrice !== null ? formatWon(product.purchasePrice) : <Empty />}</InfoRow>
              <InfoRow label="구매처">{product.purchasePlace || <Empty />}</InfoRow>
            </dl>
          </SectionCard>

          <SectionCard title="기본 정보" icon={<Tag className="size-5 text-brand-600" aria-hidden />}>
            <dl className="divide-y divide-line">
              <InfoRow label="제조사">{product.brand || <Empty />}</InfoRow>
              <InfoRow label="모델명">{product.modelName || <Empty />}</InfoRow>
              <InfoRow label="시리얼 번호">{product.serialNumber ? <span className="font-mono text-[14px]">{product.serialNumber}</span> : <Empty />}</InfoRow>
              <InfoRow label="메모">{product.description ? <span className="whitespace-pre-line font-normal">{product.description}</span> : <Empty />}</InfoRow>
              <InfoRow label="등록">{formatTimestamp(product.createdAt)}</InfoRow>
              {product.updatedAt !== product.createdAt && <InfoRow label="마지막 수정">{formatTimestamp(product.updatedAt)}</InfoRow>}
            </dl>
          </SectionCard>
        </div>

        <SectionCard
          title="전체 타임라인"
          icon={<History className="size-5 text-brand-600" aria-hidden />}
          description="구매부터 수정·일정·수리 기록까지 날짜 순서로 보여 줍니다."
          actions={
            timeline.length > 1 && (
              <Button size="sm" variant="ghost" onClick={toggleOrder} icon={<ArrowDownUp className="size-4" aria-hidden />}>
                {newestFirst ? '최신순' : '오래된순'}
              </Button>
            )
          }
        >
          <Timeline items={items} emptyText="구매일을 입력하면 구매 기록부터 시작합니다." />
        </SectionCard>
      </div>
    </>
  )
}
