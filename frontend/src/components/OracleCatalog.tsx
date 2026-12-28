import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useEnvironment } from '../EnvironmentContext'
import { SecurityNav } from '../pages/SecurityPage'
import { catalogFeedChange, readCatalogDiff, type CatalogDiff } from '../security/catalogDiff'
import { catalogLink, lifecycle, observationKey, searchRows, utc } from '../security/feedHealth'
import type { catalogRows } from '../security/feedHealth'
import { securityPages } from '../security/metadata.js'
import { PageLayout } from './PageLayout'
import { SEO } from './SEO'

const pageSize = 20
const control = 'mt-1 block min-h-11 w-full rounded-lg border border-ink-600 bg-ink-900 px-3 text-sm text-white focus:border-accent-400'
const button = 'rounded-lg border border-ink-600 px-3 py-2 text-sm text-accent-300 enabled:hover:bg-ink-800 disabled:text-slate-500'
const statuses = { not_observed: 'Not observed', observed: 'Observed', unavailable: 'Unavailable', unknown: 'Unknown' }
const lifecycles = { active: 'Active', deprecating: 'Deprecating', shut_down: 'Shut down', unknown: 'Unknown' }
const catalogChanges = { added: 'Added', changed: 'Changed' }

export function OracleCatalog({ rows }: { rows: ReturnType<typeof catalogRows> }) {
  const { registry, environment, observations, revision, healthEnabled } = useEnvironment()
  const [params, setParams] = useSearchParams()
  const [diff, setDiff] = useState<CatalogDiff | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const today = new Date().toISOString().slice(0, 10)
  const products = useMemo(() => [...new Set(rows.map(r => r.product_type || 'Unknown'))].sort(), [rows])
  const feedTypes = useMemo(() => [...new Set(rows.map(r => r.feed_type))].sort(), [rows])
  const categories = useMemo(() => [...new Set(rows.map(r => r.category))].sort(), [rows])
  useEffect(() => {
    const controller = new AbortController()
    setDiff(null)
    fetch('/data/catalog_diff.json', { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('missing')
        return response.json()
      })
      .then(data => {
        if (!controller.signal.aborted) setDiff(readCatalogDiff(data, environment))
      })
      .catch(() => {
        if (!controller.signal.aborted) setDiff(null)
      })
    return () => controller.abort()
  }, [environment])
  if (!registry) return null
  const filters = [
    { key: 'network', label: 'Network', options: Object.entries(registry.networks).map(([id, n]) => [id, n.label]) },
    { key: 'product', label: 'Product type', options: products.map(value => [value, value]) },
    { key: 'type', label: 'Feed type', options: feedTypes.map(value => [value, value]) },
    { key: 'category', label: 'Pricing risk', options: categories.map(value => [value, value]) },
    { key: 'lifecycle', label: 'Lifecycle', options: Object.entries(lifecycles) },
    { key: 'observation', label: 'Observation', options: Object.entries(statuses) },
    { key: 'change', label: 'Catalog change', options: Object.entries(catalogChanges) },
  ]
  const get = (key: string) => params.get(key) || ''
  function update(key: string, value: string) {
    const next = new URLSearchParams(params)
    next.delete('page')
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: key !== 'page' })
    if (key === 'page') {
      heading.current?.focus()
      heading.current?.scrollIntoView({ block: 'start' })
    }
  }
  const matches = (key: string, value: string) => !get(key) || get(key) === value
  const results = searchRows(rows, get('q')).flatMap(row => {
    const state = lifecycle(row, today)
    const known = revision ? observations.get(observationKey(revision, row.chain, row.slug)) : null
    const status = known?.status ?? 'not_observed'
    const change = diff ? catalogFeedChange(diff, row.chain, row.slug) : null
    if (!matches('network', row.chain) || !matches('type', row.feed_type) || !matches('product', row.product_type || 'Unknown') ||
        !matches('category', row.category) || !matches('lifecycle', state) || !matches('observation', status) ||
        (diff && get('change') && change?.kind !== get('change'))) return []
    return [{ row, state, status, known, change } as const]
  })
  const pages = Math.ceil(results.length / pageSize)
  const requested = Number(get('page'))
  const page = Number.isSafeInteger(requested) && requested > 0 && requested <= pages ? requested : 1
  const start = (page - 1) * pageSize

  return (
    <PageLayout>
      <SEO {...securityPages.oracles} />
      <SecurityNav />
      <h1 className="text-2xl font-bold text-white">Oracle catalog</h1>
      <p className="mt-2 text-sm text-slate-300">
        {rows.length.toLocaleString()} {environment} entries · Generated {utc(registry.generated_at)} · Lifecycle as of {today} UTC
      </p>
      <p className="mt-1 text-sm text-slate-400">
        {healthEnabled && revision
          ? 'Only results from feed pages opened in this tab appear here. Observed means a round was read, not that it is fresh.'
          : 'Health checks are unavailable in this view. Not observed does not mean a feed failed.'}
        {' '}This list makes no oracle requests.
      </p>
      <div className="my-5 space-y-3">
        <input type="search" aria-label="Search oracle catalog" className={control}
          placeholder="Search by asset, path or proxy" value={get('q')} onChange={e => update('q', e.target.value)} />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {filters.map(({ key, label, options }) => (
            <label key={key} className="min-w-0 text-xs text-slate-300">{label}
              <select value={get(key)} className={control} onChange={e => update(key, e.target.value)}>
                <option value="">All</option>
                {get(key) && !options.some(([value]) => value === get(key)) && <option value={get(key)}>Unknown filter</option>}
                {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
              </select>
            </label>
          ))}
        </div>
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 ref={heading} tabIndex={-1} aria-live="polite" className="scroll-mt-4 text-sm font-medium">
          {results.length ? `${start + 1}–${Math.min(page * pageSize, results.length)} of ${results.length} entries` : 'No matching entries'}
        </h2>
        <button className="py-2 text-sm text-accent-300 hover:underline" onClick={() => setParams({ environment }, { replace: true })}>Reset filters</button>
      </div>
      {!results.length && <p className="rounded-xl border border-ink-700 p-6 text-sm text-slate-400">Try another network or clear a filter. A feed without a known result appears under “Not observed”.</p>}
      <ul className="divide-y divide-ink-700 rounded-xl bg-ink-900">
        {results.slice(start, start + pageSize).map(({ row, state, status, known, change }) => (
          <li key={`${row.chain}/${row.slug}`}
            className="grid grid-cols-2 items-start gap-3 rounded-lg p-4 text-sm wrap-anywhere hover:bg-ink-800 md:grid-cols-[2fr_1fr_1fr_1.3fr]">
              <div className="col-span-2 md:col-span-1">
                {state === 'active' || state === 'deprecating'
                  ? <Link to={catalogLink(`/feeds/${encodeURIComponent(row.chain)}/${encodeURIComponent(row.slug)}`, environment)}
                      className="font-semibold text-accent-300 hover:underline">{row.name} →</Link>
                  : <span className="font-semibold">{row.name}</span>}
                <p className="text-slate-300">{row.chainLabel} ({registry.networks[row.chain].chain_id}) · <code className="text-xs">{row.slug}</code></p>
                <code className="text-xs text-slate-400">{row.address}</code>
                {change && (
                  <>
                    <p className="text-xs text-amber-300">
                      {change.kind === 'added' ? 'Added in the later snapshot' : 'Changed in the later snapshot'}
                    </p>
                    {change.row.proxy && <p className="break-all text-xs text-slate-400">Catalog proxy {change.row.proxy}</p>}
                    {change.row.aggregator && <p className="break-all text-xs text-slate-400">Catalog aggregator {change.row.aggregator}</p>}
                    {change.row.svr_proxy && <p className="break-all text-xs text-slate-400">Catalog SVR proxy {change.row.svr_proxy}</p>}
                    {change.row.contract_version != null && <p className="text-xs text-slate-400">Catalog contract version {change.row.contract_version}</p>}
                  </>
                )}
              </div>
              <div>{row.feed_type} · {row.product_type || 'Unknown product'}
                <p className="text-xs text-slate-400">Pricing risk: {row.category}</p>
                <p className="text-xs text-slate-400">Heartbeat: {row.heartbeat && row.heartbeat > 0 ? `${row.heartbeat}s` : 'Unknown'}</p>
                <p className="text-xs text-slate-400">Deviation: {row.deviation_threshold_pct == null ? 'Unknown' : `${row.deviation_threshold_pct}%`}</p>
              </div>
              <div className={state === 'active' ? 'text-slate-300' : 'text-amber-300'}>{lifecycles[state]}
                {row.shutdown_date && <p className="text-xs">Shutdown: {row.shutdown_date}</p>}
              </div>
              <div className="col-span-2 md:col-span-1">{statuses[status]}
                {known?.value && <p className="text-xs">{known.value} · {known.freshness} at read</p>}
                {known && <p className="text-xs text-slate-400">{utc(known.time)}</p>}
              </div>
          </li>
        ))}
      </ul>
      {pages > 1 && (
        <nav aria-label="Catalog pages" className="mt-5 flex items-center justify-between text-sm">
          <button className={button} disabled={page <= 1} onClick={() => update('page', String(page - 1))}>Previous</button>
          <span>Page {page} of {pages}</span>
          <button className={button} disabled={page >= pages} onClick={() => update('page', String(page + 1))}>Next</button>
        </nav>
      )}
    </PageLayout>
  )
}
