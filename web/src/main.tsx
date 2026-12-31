import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MotionConfig } from 'framer-motion'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import './index.css'
import { ApiError } from './lib/api'
import { AuthProvider } from './lib/auth'
import { ToastProvider } from './ui/kit'

const client = new QueryClient({
  // networkMode 'always': our own api layer answers from the phone when there is no signal.
  defaultOptions: { queries: { networkMode: 'always', staleTime: 15_000, retry: (n, e) => !(e instanceof ApiError) && n < 1 }, mutations: { networkMode: 'always' } },
  // Everything is connected: a delivery changes stock, bills and the dashboard. Refresh what is on screen after any change.
  mutationCache: new MutationCache({ onSuccess: () => { client.invalidateQueries() } }),
})

// After an update, a screen from the old version may be gone. Load the new version instead of failing.
addEventListener('vite:preloadError', () => { if (navigator.onLine) location.reload() })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={client}><BrowserRouter><AuthProvider><ToastProvider><App /></ToastProvider></AuthProvider></BrowserRouter></QueryClientProvider>
    </MotionConfig>
  </StrictMode>,
)
