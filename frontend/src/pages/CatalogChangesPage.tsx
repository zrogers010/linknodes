import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageLayout } from '../components/PageLayout'
import { SEO } from '../components/SEO'
import { useEnvironment } from '../EnvironmentContext'
import { catalogLink, utc } from '../security/feedHealth'
import { securityPages } from '../security/metadata.js'
import { SecurityNav } from './SecurityPage'

interface DiffRow { network: string; path: string; proxy?: string; fields?: Record<string, [unknown, unknown]> }
interface SnapshotDiff {
  before: { generated_at: number; entries: number }
  after: { generated_at: number; entries: number }
  added: DiffRow[]
  absent: DiffRow[]
  changed: DiffRow[]
  note: string
}

export function CatalogChangesPage() {
  const { environment } = useEnvironment()
  const [diff, setDiff] = useState<SnapshotDiff | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetch('/data/catalog_diff.json', { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('missing')
        return response.json()
      })
      .then(data => {
        const selected = data?.[environment]
        if (data?.schema_version !== 1 || !selected?.added || !selected?.absent || !selected?.changed) {
          throw new Error('invalid')
        }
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
  title: string; rows: DiffRow[]; environment: 'mainnet' | 'testnet'; link?: boolean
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
