// 보관함: 모든 첨부 자료를 종류·물건별로 거르고 검색한다 (설계서 §03-F, 정보 구조 §3 보관함)
import { FolderArchive, Plus, Search, Upload } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSnapshot } from '../../app/WorkspaceContext'
import { attachmentItems, countByKind, filterAttachments, totalBytes } from '../../domain/attachments'
import { ATTACHMENT_KIND_LABEL, formatBytes } from '../../domain/labels'
import { ATTACHMENT_KINDS, type AttachmentKind } from '../../domain/types'
import { AttachmentRow } from '../components/attachments'
import { Button, LinkButton } from '../components/Button'
import { EmptyState, PageHeader } from '../components/display'
import { useAttachmentActions } from '../dialogs/attachmentDialogs'

type KindFilter = AttachmentKind | 'ALL'

export function ArchivePage() {
  const snap = useSnapshot()
  const files = useAttachmentActions()
  const [kind, setKind] = useState<KindFilter>('ALL')
  const [productId, setProductId] = useState('')
  const [text, setText] = useState('')

  const all = useMemo(() => attachmentItems(snap), [snap])
  // 물건을 고르면 종류별 개수도 그 물건 기준으로 센다
  const scoped = useMemo(() => (productId ? all.filter((i) => i.product.id === productId) : all), [all, productId])
  const counts = useMemo(() => countByKind(scoped), [scoped])
  const list = useMemo(() => filterAttachments(scoped, { kind, text }), [scoped, kind, text])
  const productsWithFiles = useMemo(() => {
    const ids = new Set(all.map((i) => i.product.id))
    return snap.products.filter((p) => ids.has(p.id)).sort((a, b) => a.name.localeCompare(b.name, 'ko'))
  }, [all, snap.products])
  const filtered = kind !== 'ALL' || productId !== '' || text.trim() !== ''
  const reset = () => {
    setKind('ALL')
    setProductId('')
    setText('')
  }

  if (snap.products.length === 0) {
    return (
      <>
        <PageHeader title="보관함" />
        <EmptyState
          icon={<FolderArchive className="size-6" aria-hidden />}
          title="먼저 물건을 등록하세요"
          actions={
            <LinkButton href="#/products/new" variant="primary" icon={<Plus className="size-4" aria-hidden />}>
              물건 등록하기
            </LinkButton>
          }
        >
          자료는 물건에 연결해 보관합니다. 물건을 등록한 뒤 영수증·보증서·제품 사진을 올리세요.
        </EmptyState>
      </>
    )
  }

  const uploadButton = (
    <Button variant="primary" onClick={() => files.upload(productId ? { productId } : {})} icon={<Upload className="size-4" aria-hidden />}>
      파일 추가
    </Button>
  )

  return (
    <>
      <PageHeader title="보관함" subtitle="영수증·제품 사진·보증서·설명서·수리 내역서를 물건별로 모아 둡니다." actions={all.length > 0 && uploadButton} />

      {all.length === 0 ? (
        <EmptyState icon={<FolderArchive className="size-6" aria-hidden />} title="아직 보관한 자료가 없어요" actions={uploadButton}>
          <p>
            구매 영수증, 보증서, 제품 사진처럼 나중에 필요할 자료를 물건에 연결해 올려 두세요. 반품·수리 접수 때 이곳이나 물건 상세에서 바로 찾을 수 있습니다.
          </p>
          <p className="mt-2 text-[13px] text-stone-500">사진(JPG·PNG·GIF·WebP)·PDF·문서, 파일당 20MB까지. 파일은 이 브라우저에만 저장됩니다.</p>
        </EmptyState>
      ) : (
        <>
          <div className="mb-4 space-y-3">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="자료 종류">
              {(['ALL', ...ATTACHMENT_KINDS] as KindFilter[])
                .filter((k) => k === 'ALL' || k === kind || counts[k] > 0)
                .map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={kind === k}
                    onClick={() => setKind(k)}
                    className="h-11 rounded-full border border-line bg-white px-3.5 text-sm font-semibold text-stone-600 aria-pressed:border-brand-500 aria-pressed:bg-brand-50 aria-pressed:text-brand-700 sm:h-9"
                  >
                    {k === 'ALL' ? '전체' : ATTACHMENT_KIND_LABEL[k]}{' '}
                    <span className="font-normal tabular-nums text-stone-500">{k === 'ALL' ? scoped.length : counts[k]}</span>
                  </button>
                ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <label className="min-w-0 basis-48 sm:flex-none">
                <select
                  aria-label="물건으로 거르기"
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  className="h-11 w-full rounded-xl border border-line bg-white px-3 pr-8 text-base outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100 sm:w-56"
                >
                  <option value="">모든 물건</option>
                  {productsWithFiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="relative min-w-0 flex-1 basis-56">
                <span className="sr-only">자료 검색</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-400" aria-hidden />
                <input
                  type="search"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="파일 이름·메모·물건 이름으로 검색"
                  className="h-11 w-full rounded-xl border border-line bg-white pl-9 pr-3 text-base outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100"
                />
              </label>
            </div>
          </div>

          {list.length === 0 ? (
            <EmptyState icon={<Search className="size-6" aria-hidden />} title="조건에 맞는 자료가 없어요" actions={<Button onClick={reset}>필터 초기화</Button>} />
          ) : (
            <section className="rounded-2xl border border-line bg-white px-5 py-2" aria-label="자료 목록">
              <p className="pt-2 text-[13px] text-stone-500" data-testid="archive-summary">
                {filtered ? `${list.length}개 찾음` : `모두 ${list.length}개`} · {formatBytes(totalBytes(list.map((i) => i.attachment)))}
              </p>
              <ul className="divide-y divide-line" data-testid="archive-list">
                {list.map((i) => (
                  <AttachmentRow key={i.attachment.id} attachment={i.attachment} product={i.product} serviceCase={i.serviceCase ?? undefined} handlers={files} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      {files.dialogs}
    </>
  )
}
