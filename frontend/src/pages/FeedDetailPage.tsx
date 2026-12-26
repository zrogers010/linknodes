import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CatalogFeedChange } from '../components/CatalogFeedChange'
import { CopyButton } from '../components/CopyButton'
import { FeedHealth } from '../components/FeedHealth'
import { IntegrationSafety } from '../components/IntegrationSafety'
import { PageLayout } from '../components/PageLayout'
import { SEO } from '../components/SEO'
import { apiUrl, withQuery } from '../config'
import { useEnvironment } from '../EnvironmentContext'
import {
  catalogContract, catalogLink, catalogSelection, healthPath, legacyAnswer, lifecycle, matchesReport, observationKey, readError, summarize, utc,
} from '../security/feedHealth'
import { usesHealthReport } from '../security/healthPilot'
import { feedMetadata } from '../security/metadata.js'
import { buildSnippet } from '../snippets'
import type { HealthReport, Registry, SandboxState } from '../types'

interface LegacyResult {
  meta: {
    network: string
    chain_id: number
    feed_name: string
    contract_address: string
    explorer_url: string
    decimals: number
    heartbeat_seconds: number | null
    deviation_threshold_pct: number | null
    freshness?: { status: string; message: string }
    resolved_to?: string
    resolution_note?: string
  }
  payload: { price: number; unix_timestamp: number; staleness_seconds: number; raw_integer?: string }
}

type Result = { report: HealthReport } | { legacy: LegacyResult } | { error: string; status: number }
const panel = 'rounded-2xl border border-ink-700 bg-ink-900 p-4 sm:p-6'
const link = 'text-accent-300 hover:underline'
const copy = 'min-h-9 min-w-9 shrink-0 justify-center rounded-lg border border-ink-600'

export function FeedDetailPage() {
  const { chain = '', feed = '' } = useParams()
  const { registry, revision } = useEnvironment()
  if (!registry) return null
  // Remount on selection changes so even the first paint cannot show an old value.
  return <FeedDetail key={JSON.stringify([registry.environment, revision, chain, feed])}
    registry={registry} chain={chain} slug={feed} />
}

function FeedDetail({ registry, chain, slug }: { registry: Registry; chain: string; slug: string }) {
  const { environment, healthEnabled, healthPilot, revision, recordObservation } = useEnvironment()
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result | null>(null)
  const selection = useMemo(() => catalogSelection(registry, chain, slug), [registry, chain, slug])
  const todayUtc = new Date().toISOString().slice(0, 10)
  const useHealth = !!(selection && usesHealthReport(
    healthEnabled, revision, environment, chain, slug, selection.feed, todayUtc, healthPilot,
  ))
  const target = useMemo(() => useHealth && selection && revision ? {
    environment, network: chain, path: slug, chain_id: selection.net.chain_id, proxy: selection.feed.address, revision,
  } : null, [useHealth, selection, revision, environment, chain, slug])
  const route = `${encodeURIComponent(chain)}/${encodeURIComponent(slug)}`
  const path = useHealth ? target && healthPath(target) : withQuery(`/v1/query/${route}`, { environment })
  const url = path && apiUrl(path)

  useEffect(() => {
    if (!url) return
    const controller = new AbortController()
    const { signal } = controller
    const load = async (): Promise<Result> => {
      const response = await fetch(url, { signal, cache: 'no-store' })
      if (!response.ok) return { status: response.status, error: readError(response.status) }
      const data = await response.json()
      if (target) {
        if (!matchesReport(data, target)) {
          return { status: 0, error: 'Unconfirmed report. Check the identity, provider chain and report version before retrying.' }
        }
        return { report: data }
      }
      if (!data?.success || !data.meta?.contract_address || typeof data.payload?.price !== 'number') {
        return { status: 0, error: 'Incomplete lookup response. Retry later.' }
      }
      return { legacy: data }
    }
    // A discarded StrictMode mount must not start a second oracle request.
    queueMicrotask(async () => {
      if (signal.aborted) return
      const next: Result = await load().catch(() => ({ error: readError(0), status: 0 }))
      if (signal.aborted) return
      if (target) {
        recordObservation(observationKey(target.revision, chain, slug), 'report' in next ? summarize(next.report) : null)
      }
      setResult(next)
    })
    return () => controller.abort()
  }, [url, attempt, target, recordObservation, chain, slug])

  function retry() {
    setResult(null)
    setAttempt(n => n + 1)
  }
  const report = result && 'report' in result ? result.report : null
  const legacy = result && 'legacy' in result ? result.legacy : null
  const meta = legacy?.meta
  const feed = selection?.feed
  const net = selection?.net
  const today = report?.identity.utc_date ?? new Date().toISOString().slice(0, 10)
  const state = report?.identity.lifecycle ?? (feed ? lifecycle(feed, today) : 'unknown')
  const legacyMatch = !!meta && !!selection && meta.network === chain && meta.chain_id === selection.net.chain_id &&
    (!meta.resolved_to || meta.resolved_to === slug) && meta.contract_address.toLowerCase() === selection.feed.address.toLowerCase()
  const canShowExamples = (legacyMatch || !!report?.identity.target) && (state === 'active' || state === 'deprecating')
  const missing = !selection && useHealth
  const label = net?.label ?? chain
  const aggregator = catalogContract(feed?.aggregator)
  const svrProxy = catalogContract(feed?.svr_proxy)

  return (
    <PageLayout>
      {feed ? <SEO {...feedMetadata(chain, slug, label, feed)} /> : (
        <SEO title={missing || (result && 'status' in result && result.status === 404) ? 'Feed not found' : 'Feed lookup'}
          description={`Look up ${slug} on ${chain}.`} path={`/feeds/${route}`} />
      )}
      <div className="mx-auto max-w-5xl space-y-5 text-sm wrap-anywhere">
        <nav aria-label="Feed navigation" className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Link className={link} to={catalogLink('/feeds', environment)}>All feeds</Link>
          {net && <Link className={link} to={catalogLink(`/feeds/${encodeURIComponent(chain)}`, environment)}>{label}</Link>}
          <Link className={`${link} sm:ml-auto`} to={catalogLink('/security/oracles', environment)}>Oracle catalog →</Link>
        </nav>
        <header className={panel}>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-accent-300">{environment} · {label}{net && ` · Chain ID ${net.chain_id}`}</p>
          <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">{feed?.name ?? meta?.feed_name ?? slug}</h1>
          <code className="text-xs text-slate-400">{chain}/{slug}</code>
          {feed && net && (
            <>
              <div className="my-4 flex flex-wrap gap-2 text-xs [&>span]:rounded-md [&>span]:bg-ink-800 [&>span]:px-2 [&>span]:py-1">
                <span>{feed.feed_type} · {feed.product_type || 'Unknown product'}</span>
                <span>Pricing risk: {feed.category}</span>
                <span className={state === 'active' ? 'text-slate-200' : 'text-amber-300'}>Lifecycle: {state.replaceAll('_', ' ')}{feed.shutdown_date && ` · Shutdown ${feed.shutdown_date} UTC`}</span>
                {feed.base_path && <span>Base path: {feed.base_path}</span>}
              </div>
              <CatalogAddress label="Catalog proxy" address={feed.address} explorer={net.explorer} copyClass={copy} linkClass={link} />
              <CatalogAddress label="Catalog aggregator" address={aggregator} explorer={net.explorer} copyClass={copy} linkClass={link} />
              {svrProxy && (
                <CatalogAddress label="Catalog SVR proxy" address={svrProxy} explorer={net.explorer} copyClass={copy} linkClass={link} />
              )}
              <p className="mt-3 text-xs text-slate-400">These addresses come from the catalog snapshot. They are not a live aggregator or implementation read.</p>
              <dl className="my-5 grid grid-cols-2 gap-4 border-t border-ink-700 pt-4 sm:grid-cols-3 [&_dt]:text-xs [&_dt]:text-slate-400">
                <div><dt>Base / quote</dt><dd>{feed.base || 'Unknown'} / {feed.quote || 'Unknown'}</dd></div>
                <div><dt>Catalog decimals</dt><dd>{feed.decimals ?? 'Unknown'}</dd></div>
                <div><dt>Market hours</dt><dd>{feed.market_hours || 'Unknown'}</dd></div>
                <div><dt>Heartbeat</dt><dd>{feed.heartbeat && feed.heartbeat > 0 ? `${feed.heartbeat} s` : 'Unknown'}</dd></div>
                <div><dt>Deviation threshold</dt><dd>{feed.deviation_threshold_pct == null ? 'Unknown' : `${feed.deviation_threshold_pct}%`}</dd></div>
                <div><dt>Contract version</dt><dd>{feed.contract_version ?? 'Unknown'}</dd></div>
                <div><dt>Lifecycle date</dt><dd>{today} UTC</dd></div>
              </dl>
              <details className="text-xs leading-5 text-slate-400">
                <summary className="cursor-pointer text-slate-300">Catalog source · Generated {utc(registry.generated_at)}</summary>
                <p>{registry.source} v{registry.version} · Retrieved: {utc(report?.identity.snapshot?.retrieved_at)}</p>
                {revision && <p>SHA-256: <code>{revision}</code></p>}
              </details>
            </>
          )}
        </header>
        {missing ? (
          <p role="alert" className={panel}>Exact feed not found in the {environment} catalog, or the proxy is invalid. Check the environment and case-sensitive path. No alternative feed was queried.</p>
        ) : !url ? (
          <p role="alert" className={panel}>Health unavailable: the browser could not verify the catalog revision. Open this page over HTTPS with Web Crypto enabled.</p>
        ) : !result ? (
          <p role="status" className={panel}>{useHealth ? 'Requesting a latest-round report…' : 'Looking up the latest round…'}</p>
        ) : 'error' in result ? (
          <section role="alert" className={`${panel} space-y-3`}>
            <p className="text-amber-200">{result.error}</p>
            {result.status === 409 ? <button className={link} onClick={() => window.location.reload()}>Reload catalog</button>
              : result.status !== 404 && <button className={link} onClick={retry}>Retry read</button>}
          </section>
        ) : report ? <FeedHealth report={report} retry={retry} /> : legacy && (
          <LegacyLookup data={legacy} matched={legacyMatch} />
        )}
        {report?.identity.target && !report.policy && (
          <p className={panel}>
            This profile has no health policy.{' '}
            <a className={link} href={apiUrl(withQuery(`/v1/query/${route}`, { environment }))} target="_blank" rel="noopener noreferrer">
              Open the standard lookup (JSON)
            </a>. It may resolve a different variant; verify the returned proxy.
          </p>
        )}
        {url && (
          <section className={panel}>
            <h2 className="mb-2 text-xs text-slate-400">{useHealth ? 'Exact health request' : 'Standard lookup'} · GET</h2>
            <div className="flex items-start gap-3">
              <code className="min-w-0 flex-1 break-all text-xs">{url}</code>
              <CopyButton text={url} className={copy} />
            </div>
            {!useHealth && (
              <p className="mt-3 text-slate-400">
                A standard lookup can return a different feed or network. Verify the chain, proxy and units, then set your own age limit and fallback.{' '}
                <Link className={link} to={catalogLink('/security/methodology', environment)}>Methodology →</Link>
              </p>
            )}
          </section>
        )}
        {feed && net && <CatalogFeedChange network={chain} path={slug} />}
        {feed && net && (
          <IntegrationSafety environment={environment} network={chain} chainId={net.chain_id}
            feed={feed} today={today} />
        )}
        {canShowExamples && <Examples registry={registry} state={{ network: chain, feed: slug }} />}
      </div>
    </PageLayout>
  )
}

function CatalogAddress({ label, address, explorer, copyClass, linkClass }: {
  label: string
  address: string | null
  explorer: string
  copyClass: string
  linkClass: string
}) {
  return (
    <div className="mt-3">
      <p className="text-xs text-slate-400">{label}</p>
      {address ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <code className="min-w-0 break-all text-slate-100">{address}</code>
            <CopyButton text={address} className={copyClass} />
          </div>
          <a href={`${explorer}/address/${address}`} target="_blank" rel="noopener noreferrer" className={linkClass}>View on block explorer ↗</a>
        </>
      ) : <p>Unknown</p>}
    </div>
  )
}

function LegacyLookup({ data: { meta, payload }, matched }: { data: LegacyResult; matched: boolean }) {
  const { environment } = useEnvironment()
  return (
    <section className={`${panel} space-y-2`}>
      <h2 className="font-semibold text-white">Latest round · Standard lookup</h2>
      {!matched && (
        <div className="space-y-2 text-amber-200">
          <p>Not an exact catalog match. The following result is for {meta.feed_name} on {meta.network} (chain ID {meta.chain_id}). Examples are withheld.</p>
          {meta.resolved_to && <Link className={link} to={catalogLink(`/feeds/${encodeURIComponent(meta.network)}/${encodeURIComponent(meta.resolved_to)}`, environment)}>Open resolved path: {meta.resolved_to} →</Link>}
          {meta.resolution_note && <p>{meta.resolution_note}</p>}
          <div className="flex items-center gap-3"><a className={`${link} min-w-0 break-all font-mono`} href={meta.explorer_url} rel="noopener noreferrer" target="_blank">{meta.contract_address}</a>
            <CopyButton text={meta.contract_address} className={copy} />
          </div>
          <p>Heartbeat: {meta.heartbeat_seconds ?? 'Unknown'} s · Deviation: {meta.deviation_threshold_pct ?? 'Unknown'}%</p>
        </div>
      )}
      <p className="break-words font-mono text-xl font-semibold text-white sm:text-2xl">
        {legacyAnswer(payload.raw_integer, meta.decimals) ?? `≈ ${payload.price.toLocaleString(undefined, { maximumSignificantDigits: 15 })}`}
      </p>
      {payload.raw_integer && <p className="text-xs">Raw integer: <code>{payload.raw_integer}</code> · Read decimals: {meta.decimals}</p>}
      <p className="text-slate-400">Updated {utc(payload.unix_timestamp)} · Age at lookup: {payload.staleness_seconds} s</p>
      {meta.freshness?.status === 'market_closed' && <p>Legacy session estimate: {meta.freshness.message}</p>}
    </section>
  )
}

function Examples({ registry, state }: { registry: Registry; state: SandboxState }) {
  const [lang, setLang] = useState<'solidity' | 'javascript'>('solidity')
  const code = buildSnippet(registry, state, lang)
  return (
    <section className={panel}>
      <h2 className="mb-1 font-bold text-white">Integration examples</h2>
      <p className="text-slate-400">Review assumptions, configure limits for your application and test before use. Examples do not inherit a health report’s policy.</p>
      <div className="my-3 flex items-center gap-2">
        {(['solidity', 'javascript'] as const).map(id => (
          <button key={id} aria-pressed={id === lang} onClick={() => setLang(id)}
            className="rounded-lg px-3 py-2 aria-pressed:bg-ink-700 aria-pressed:text-accent-300">
            {id === 'solidity' ? 'Solidity' : 'JavaScript'}
          </button>
        ))}
        <CopyButton key={lang} text={code} className={`${copy} ml-auto`} />
      </div>
      <pre tabIndex={0} aria-label={`${lang} example`} className="max-h-96 overflow-auto rounded-lg bg-ink-950 p-3 text-xs leading-relaxed"><code>{code}</code></pre>
    </section>
  )
}
