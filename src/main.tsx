import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { startPwa } from './app/pwa'
import './styles/index.css'

startPwa({ production: import.meta.env.PROD })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
