import '@fontsource-variable/inter'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './i18n'
import App from './App'
import { applyA11y } from './components/A11yMenu'

// paint the last institution's colour straight away, before the session loads (avoids a flash of the default teal)

applyA11y()

async function enableMocking() {
  // The mock backend runs unless a real API base URL is configured.
  if (import.meta.env.VITE_API_BASE) return
  const [{ worker }, { initDb }] = await Promise.all([import('./mocks/browser'), import('./mocks/db')])
  await initDb()
  await worker.start({ onUnhandledFrame: 'bypass', quiet: true, serviceWorker: { url: `${import.meta.env.BASE_URL}mockServiceWorker.js` } })
}

void enableMocking().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
