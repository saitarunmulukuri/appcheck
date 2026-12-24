import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import App from './App'
import { Phone } from './Phone'
import { hasAndroidPickers } from './lib/android'
import { ErrorBoundary } from './components/ErrorBoundary'
import './index.css'

const rootElement = document.getElementById('root')

if (!rootElement) {
  throw new Error('Root element was not found')
}

createRoot(rootElement).render(
  <StrictMode>
    <ErrorBoundary>
      {hasAndroidPickers() || import.meta.env.VITE_BUNDLED_ANDROID === '1' ? <Phone /> : <App />}
    </ErrorBoundary>
  </StrictMode>,
)
