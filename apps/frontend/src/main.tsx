import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Anmeldung } from './Anmeldung'
import './index.css'

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Element #root fehlt in index.html')

createRoot(rootElement).render(
  <StrictMode>
    <Anmeldung />
  </StrictMode>,
)
