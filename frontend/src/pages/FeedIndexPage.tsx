import { useEffect, useMemo, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { PageLayout } from '../components/PageLayout'
import { SEO } from '../components/SEO'
import { useEnvironment } from '../EnvironmentContext'
import { catalogFeedChange, readCatalogDiff, type CatalogDiff } from '../security/catalogDiff'
import { catalogLink, catalogRows, lifecycle, searchRows } from '../security/feedHealth'
import { catalogMetadata } from '../security/metadata.js'
import { OracleCatalog } from '../components/OracleCatalog'

export function FeedIndexPage({ security = false }: { security?: boolean }) {
  const { chain } = useParams<{ chain?: string }>()
  const { registry } = useEnvironment()
  const feeds = useMemo(() => registry ? catalogRows(registry, chain) : [], [registry, chain])
  if (security) return <OracleCatalog rows={feeds} />
  return <FeedCatalog key={chain} feeds={feeds} />
}

function FeedCatalog({ feeds }: { feeds: ReturnType<typeof catalogRows> }) {
  const { chain } = useParams()
  const { registry, environment } = useEnvironment()
  const [searchQuery, setSearchQuery] = useState('')
  const [diff, setDiff] = useState<CatalogDiff | null>(null)
  const networkData = chain && registry && Object.hasOwn(registry.networks, chain) ? registry.networks[chain] : null
  const today = new Date().toISOString().slice(0, 10)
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
  const filteredFeeds = useMemo(() => searchRows(feeds, searchQuery)
    .filter(feed => ['active', 'deprecating'].includes(lifecycle(feed, today))), [feeds, searchQuery, today])
  const hasVisibleCatalogMarks = useMemo(
    () => Boolean(diff && filteredFeeds.some(feed => catalogFeedChange(diff, feed.chain, feed.slug))),
    [diff, filteredFeeds],
  )

  // Group by category
  const groupedFeeds = useMemo(() => {
    const groups: Record<string, typeof feeds> = {}
    filteredFeeds.forEach(feed => {
      const category = feed.feed_type || 'Other'
      if (!groups[category]) groups[category] = []
      groups[category].push(feed)
    })
    return Object.entries(groups).sort(([a], [b]) => a.localeCompare(b))
  }, [filteredFeeds])

  if (!registry) {
    return (
      <PageLayout>
        <div className="flex items-center justify-center py-20">
          <div className="text-slate-400">Loading feeds...</div>
        </div>
      </PageLayout>
    )
  }

  if (chain && !networkData) {
    return (
      <PageLayout>
        <SEO
          title="Network Not Found"
          description={`The network ${chain} was not found.`}
          path={`/feeds/${chain}`}
        />
        <div className="mx-auto max-w-3xl py-10">
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-6">
            <h2 className="mb-2 text-lg font-bold text-rose-400">Network Not Found</h2>
            <p className="mb-4 text-sm text-slate-300 wrap-anywhere">The network "{chain}" is not in the {environment} catalog.</p>
            <Link
              to={catalogLink('/feeds', environment)}
              className="inline-block rounded-lg bg-ink-700 px-4 py-2 text-sm font-medium text-white hover:bg-ink-600"
            >
              View all feeds
            </Link>
          </div>
        </div>
      </PageLayout>
    )
  }

  return (
    <PageLayout>
      <SEO {...catalogMetadata(chain, networkData?.label, { markChanges: hasVisibleCatalogMarks })} />

      <div className="mx-auto max-w-7xl">
        {/* Header */}
        <div className="mb-6">
          <div className="mb-4">
            {chain && (
              <Link to={catalogLink('/feeds', environment)} className="mb-2 inline-flex items-center text-sm text-slate-400 hover:text-accent-300">
                ← All Networks
              </Link>
            )}
            <h1 className="text-2xl font-bold text-white">
              {chain ? `${networkData?.label} Data Feeds` : 'Chainlink Data Feeds'}
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Showing {filteredFeeds.length} of {feeds.length} catalog entries · Active and deprecating feeds only.
              Categories describe pricing risk, not observations.
              {hasVisibleCatalogMarks && ' Later-snapshot adds and edits are marked with identity fields.'}
            </p>
            <Link className="mt-2 inline-block text-sm text-accent-300 hover:underline"
              to={{ pathname: '/security/oracles', search: new URLSearchParams({ environment, ...(chain && { network: chain }) }).toString() }}>
              View all lifecycle states in the oracle catalog →
            </Link>
          </div>

          {/* Search */}
          <input
            type="search"
            aria-label="Search feeds"
            placeholder="Search feeds..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-xl border border-ink-700 bg-ink-900 px-4 py-3 text-sm text-white placeholder-slate-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
          />
        </div>

        {/* Network grid if viewing all feeds */}
        {!chain && registry && (
          <div className="mb-8">
            <h2 className="mb-4 text-base font-bold text-white">Browse by Network</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(registry.networks).map(([key, network]) => (
                <Link
                  key={key}
                  to={catalogLink(`/feeds/${key}`, environment)}
                  className="rounded-xl border border-ink-700 bg-ink-900 p-4 transition-colors hover:border-accent-500/50 hover:bg-ink-800"
                >
                  <div className="mb-1 font-medium text-white">{network.label}</div>
                  <div className="text-sm text-slate-400">{network.feed_count} total catalog entries</div>
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Feeds list */}
        {groupedFeeds.length === 0 ? (
          <div className="rounded-xl border border-ink-700 bg-ink-900 p-6 text-center text-slate-400">
            No feeds found matching "{searchQuery}"
          </div>
        ) : (
          <div className="space-y-6">
            {groupedFeeds.map(([category, categoryFeeds]) => (
              <div key={category}>
                <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-400">
                  {category}
                </h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {categoryFeeds.map((feed) => {
                    const change = diff ? catalogFeedChange(diff, feed.chain, feed.slug) : null
                    return (
                    <Link
                      key={`${feed.chain}-${feed.slug}`}
                      to={catalogLink(`/feeds/${encodeURIComponent(feed.chain)}/${encodeURIComponent(feed.slug)}`, environment)}
                      className="min-w-0 rounded-xl border border-ink-700 bg-ink-900 p-4 wrap-anywhere transition-colors hover:border-accent-500/50 hover:bg-ink-800"
                    >
                      <div className="mb-2 flex items-start justify-between">
                        <div className="font-medium text-white">{feed.name}</div>
                        <span className={`ml-2 shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                          feed.category === 'low' ? 'bg-emerald-500/10 text-emerald-400' :
                          feed.category === 'medium' ? 'bg-yellow-500/10 text-yellow-400' :
                          'bg-slate-700 text-slate-300'
                        }`}>
                          {feed.category}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-slate-400">
                        {!chain && <span>{feed.chainLabel}</span>}
                        <span className="text-slate-600">•</span>
                        <code className="text-slate-500">{feed.slug}</code>
                      </div>
                      {change && (
                        <>
                          <p className="mt-2 text-xs text-amber-300">
                            {change.kind === 'added' ? 'Added in the later snapshot' : 'Changed in the later snapshot'}
                          </p>
                          {change.row.proxy && <p className="break-all text-xs text-slate-400">Catalog proxy {change.row.proxy}</p>}
                          {change.row.aggregator && <p className="break-all text-xs text-slate-400">Catalog aggregator {change.row.aggregator}</p>}
                          {change.row.svr_proxy && <p className="break-all text-xs text-slate-400">Catalog SVR proxy {change.row.svr_proxy}</p>}
                          {change.row.contract_version != null && <p className="text-xs text-slate-400">Catalog contract version {change.row.contract_version}</p>}
                        </>
                      )}
                    </Link>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </PageLayout>
  )
}
