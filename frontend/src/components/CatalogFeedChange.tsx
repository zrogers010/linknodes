import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useEnvironment } from '../EnvironmentContext'
import { catalogFeedChange, catalogFieldEdits, readCatalogDiff, type CatalogDiff } from '../security/catalogDiff'
import { catalogLink } from '../security/feedHealth'

export function CatalogFeedChange({ network, path }: { network: string; path: string }) {
  const { environment } = useEnvironment()
  const [diff, setDiff] = useState<CatalogDiff | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetch('/data/catalog_diff.json', { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('missing')
        return response.json()
      })
      .then(data => {
        const selected = readCatalogDiff(data, environment)
        if (!controller.signal.aborted) setDiff(selected)
      })
      .catch(() => {
        if (!controller.signal.aborted) setDiff(null)
      })
    return () => controller.abort()
  }, [environment])

  const change = diff && catalogFeedChange(diff, network, path)
  if (!change) return null
  const edits = catalogFieldEdits(change.row.fields)
  return (
    <section className="rounded-2xl border border-ink-700 bg-ink-900 p-4 text-sm leading-6 sm:p-6">
      <h2 className="text-lg font-bold text-white">Catalog change</h2>
      <p className="mt-2 text-slate-300">
        {change.kind === 'added'
          ? 'This catalog entry was added in the later approved snapshot.'
          : 'This catalog entry changed between the last two approved snapshots.'}
        {' '}A catalog edit is not an on-chain effective time.
      </p>
      {change.row.proxy && <p className="mt-2 break-all text-xs text-slate-400">Catalog proxy {change.row.proxy}</p>}
      {change.row.aggregator && <p className="mt-2 break-all text-xs text-slate-400">Catalog aggregator {change.row.aggregator}</p>}
      {change.row.svr_proxy && <p className="mt-2 break-all text-xs text-slate-400">Catalog SVR proxy {change.row.svr_proxy}</p>}
      {change.row.contract_version != null && <p className="mt-2 text-xs text-slate-400">Catalog contract version {change.row.contract_version}</p>}
      {edits && <p className="mt-2 text-xs text-slate-400">{edits}</p>}
      <Link className="mt-2 inline-block text-accent-300 hover:underline" to={catalogLink('/security/changes', environment)}>
        Review catalog changes →
      </Link>
    </section>
  )
}
