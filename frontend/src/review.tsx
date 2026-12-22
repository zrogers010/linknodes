import { createRoot } from 'react-dom/client'
import './index.css'
import { ReviewPage } from './pages/ReviewPage'
import { loadCatalogs } from './security/catalog'

// A separate document: no SPA, analytics, stored preferences or observation requests.
const root = createRoot(document.getElementById('root')!)
const controller = new AbortController()
window.addEventListener('pagehide', () => {
  controller.abort()
  root.unmount()
})
window.addEventListener('pageshow', event => {
  if (event.persisted) location.reload()
})

loadCatalogs(controller.signal, true).then(catalogs => {
  if (controller.signal.aborted) return
  if (!catalogs.mainnet.revision || !catalogs.testnet.revision) throw new Error('Catalog revision unavailable')
  root.render(<ReviewPage catalogs={catalogs} />)
}).catch(() => {
  if (!controller.signal.aborted) root.render(
    <main className="mx-auto max-w-xl p-8">
      <h1 className="text-xl font-bold">Worksheet unavailable</h1>
      <p role="alert" className="my-4">Could not load or identify both catalogs. Check your connection and use HTTPS.</p>
      <a className="text-accent-300" href="/security/review">Retry</a>
    </main>,
  )
})
