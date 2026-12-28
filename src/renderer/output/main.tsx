import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../styles.css'
import { OutputScreen } from './OutputScreen'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <OutputScreen />
  </StrictMode>
)
