import { SearchX } from 'lucide-react'
import { LinkButton } from '../components/Button'
import { EmptyState } from '../components/display'

/** 없는 주소, 또는 지워진 기록(물건·관리 건)의 주소. 기록 안내는 부르는 쪽이 문장 전체를 준다. */
export function NotFoundPage({ message = '요청한 화면을 찾을 수 없습니다. 주소가 바르게 입력되었는지 확인하세요.' }: { message?: string }) {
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
      {message}
    </EmptyState>
  )
}
