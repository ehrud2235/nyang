import { SearchX } from 'lucide-react'
import { LinkButton } from '../components/Button'
import { EmptyState } from '../components/display'

export function NotFoundPage({ message = '요청한 화면을 찾을 수 없습니다.' }: { message?: string }) {
  return (
    <EmptyState
      icon={<SearchX className="size-6" aria-hidden />}
      title="찾을 수 없어요"
      actions={
        <>
          <LinkButton href="#/products">내 물건으로</LinkButton>
          <LinkButton href="#/" variant="primary">
            대시보드로
          </LinkButton>
        </>
      }
    >
      {message} 다른 탭에서 삭제되었을 수 있습니다.
    </EmptyState>
  )
}
