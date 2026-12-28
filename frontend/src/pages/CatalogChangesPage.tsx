import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageLayout } from '../components/PageLayout'
import { SEO } from '../components/SEO'
import { useEnvironment } from '../EnvironmentContext'
import { readCatalogDiff, type CatalogDiff, type CatalogDiffRow } from '../security/catalogDiff'
import { catalogLink, utc } from '../security/feedHealth'
import { securityPages } from '../security/metadata.js'
import { SecurityNav } from './SecurityPage'

export function CatalogChangesPage() {
  const { environment } = useEnvironment()
  const [diff, setDiff] = useState<CatalogDiff | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetch('/data/catalog_diff.json', { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('missing')
        return response.json()
      })
      .then(data => {
        const selected = readCatalogDiff(data, environment)
        if (!selected) throw new Error('invalid')
        setDiff(selected)
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Catalog changes are unavailable.')
      })
    return () => controller.abort()
  }, [environment])

  return (
    <PageLayout>
      <SEO {...securityPages.changes} />
      <div className="mx-auto max-w-5xl space-y-5 text-sm leading-6 text-slate-300">
        <SecurityNav />
        <header>
          <h1 className="text-2xl font-bold text-white">Catalog changes</h1>
          <p className="mt-2">Differences between the last two approved {environment} snapshots. No live reads.</p>
        </header>
        {error && <p role="alert">{error}</p>}
        {!diff && !error && <p role="status">Loading catalog changes…</p>}
        {diff && (
          <>
            <p>
              {diff.before.entries.toLocaleString()} → {diff.after.entries.toLocaleString()} entries ·
              Generated {utc(diff.before.generated_at)} → {utc(diff.after.generated_at)}
            </p>
            <p className="break-all text-xs text-slate-400">
              Snapshots <code>{diff.before.revision}</code> → <code>{diff.after.revision}</code>
            </p>
            <p>{diff.note}</p>
            <ChangeList title="Added" rows={diff.added} environment={environment} link />
            <ChangeList title="Absent from the later snapshot" rows={diff.absent} environment={environment} />
            <ChangeList title="Changed fields" rows={diff.changed} environment={environment} link />
          </>
        )}
      </div>
    </PageLayout>
  )
}

function ChangeList({ title, rows, environment, link = false }: {
  title: string; rows: CatalogDiffRow[]; environment: 'mainnet' | 'testnet'; link?: boolean
}) {
  return (
    <section>
      <h2 className="mb-2 text-base font-semibold text-white">{title} · {rows.length}</h2>
      {!rows.length ? <p>None.</p> : (
        <ul className="divide-y divide-ink-700 rounded-xl bg-ink-900">
          {rows.map(row => (
            <li key={`${row.network}/${row.path}`} className="p-3 wrap-anywhere">
              {link ? (
                <Link className="text-accent-300 hover:underline"
                  to={catalogLink(`/feeds/${encodeURIComponent(row.network)}/${encodeURIComponent(row.path)}`, environment)}>
                  {row.network}/{row.path}
                </Link>
              ) : (
                <span>{row.network}/{row.path}</span>
              )}
              {row.proxy && <p className="break-all text-xs text-slate-400">Catalog proxy {row.proxy}</p>}
              {row.aggregator && <p className="break-all text-xs text-slate-400">Catalog aggregator {row.aggregator}</p>}
              {row.svr_proxy && <p className="break-all text-xs text-slate-400">Catalog SVR proxy {row.svr_proxy}</p>}
              {row.contract_version != null && <p className="text-xs text-slate-400">Catalog contract version {row.contract_version}</p>}
              {row.fields && (
                <p className="text-xs text-slate-400">
                  {Object.entries(row.fields).map(([field, [before, after]]) =>
                    `${field}: ${String(before)} → ${String(after)}`).join(' · ')}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
