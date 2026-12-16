import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/index.css'

function Placeholder() {
  return <main className="p-8 text-lg">산 다음 (AFTERBUY) — 준비 중</main>
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Placeholder />
  </StrictMode>,
)
