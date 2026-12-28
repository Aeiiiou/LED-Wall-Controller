import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../styles.css'
import { ControlPanel } from './ControlPanel'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ControlPanel />
  </StrictMode>
)
