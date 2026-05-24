import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary
      title="TapFlow Canvas Crashed"
      message="The application encountered an unexpected error. Your workspace data is safe."
    >
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
