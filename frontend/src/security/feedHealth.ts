import type { Environment, FeedIdentity, FeedMeta, HealthReport, ObservationSummary, Registry } from '../types'

export async function registryRevision(bytes: ArrayBuffer): Promise<string | null> {
  try {
    const hash = await crypto.subtle.digest('SHA-256', bytes)
    return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('')
  } catch {
    // Web Crypto may be unavailable outside a secure context. Keep the catalog usable.
    return null
  }
}

export function utc(seconds?: number | null) {
  return seconds && Number.isSafeInteger(seconds) && seconds > 0 && seconds <= 253402300799
    ? new Date(seconds * 1000).toISOString().replace('T', ' ').replace('.000Z', ' UTC')
    : 'Unknown'
}

// Legacy /query also supplies the integer string. Avoid rounding through its display float.
export function legacyAnswer(raw: string | undefined, decimals: number) {
  if (!raw || !/^-?\d+$/.test(raw) || !Number.isInteger(decimals) || decimals < 0 || decimals > 255) return null
  if (!decimals) return raw
  const digits = raw.replace(/^-/, '').padStart(decimals + 1, '0')
  return `${raw.startsWith('-') ? '-' : ''}${digits.slice(0, -decimals)}.${digits.slice(-decimals)}`
}

export function lifecycle(feed: Pick<FeedMeta, 'category' | 'shutdown_date'>, today: string) {
  const date = feed.shutdown_date
  if (!feed.category || date === undefined) return 'unknown'
  if (date === null) return feed.category === 'deprecating' ? 'deprecating' : 'active'
  const parsed = new Date(`${date}T00:00:00Z`)
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || date.startsWith('0000') ||
      !Number.isFinite(parsed.getTime()) || !parsed.toISOString().startsWith(date)) return 'unknown'
  return date < today ? 'shut_down' : 'deprecating'
}

export function catalogLink(path: string, environment: Environment) {
  return environment === 'testnet' && /^\/(feeds|security)(\/|$)/.test(path) ? `${path}?environment=testnet` : path
}

export function catalogRows(registry: Registry, chain?: string) {
  return Object.entries(registry.networks).flatMap(([key, network]) =>
    chain && key !== chain ? [] : Object.entries(network.feeds).map(([slug, feed]) => ({
      ...feed, slug, chain: key, chainLabel: network.label,
    })),
  )
}

export function searchRows(rows: ReturnType<typeof catalogRows>, query: string) {
  const term = query.trim().toLowerCase()
  if (!term) return rows
  return rows.filter(row => [row.name, row.asset_name, row.base, row.quote, row.slug, row.chainLabel, row.chain, row.address]
    .some(value => value?.toLowerCase().includes(term)))
}

// The file digest fixes environment, chain ID and proxy for each exact key.
export function observationKey(revision: string, network: string, path: string) {
  return JSON.stringify([revision, network, path])
}

export function catalogContract(value: unknown) {
  return typeof value === 'string' && /^0x(?!0{40}$)[a-fA-F0-9]{40}$/.test(value) ? value : null
}

export function catalogSelection(registry: Registry, network: string, path: string) {
  const net = Object.hasOwn(registry.networks, network) ? registry.networks[network] : null
  const feed = net && Object.hasOwn(net.feeds, path) ? net.feeds[path] : null
  if (!net || !feed || feed.path !== path || !Number.isSafeInteger(net.chain_id) || net.chain_id <= 0 ||
      !/^0x(?!0{40}$)[a-fA-F0-9]{40}$/.test(feed.address)) return null
  return { net, feed }
}

export function healthPath(id: FeedIdentity) {
  const params = new URLSearchParams({
    environment: id.environment, chain_id: String(id.chain_id), proxy: id.proxy, revision: id.revision,
  })
  return `/v1/health/${encodeURIComponent(id.network)}/${encodeURIComponent(id.path)}?${params}`
}

function matches(id: FeedIdentity, expected: FeedIdentity) {
  return id?.environment === expected.environment && id.network === expected.network &&
    id.chain_id === expected.chain_id && id.path === expected.path && id.revision === expected.revision &&
    id.proxy?.toLowerCase() === expected.proxy.toLowerCase()
}

// Fail closed before displaying a value or associating it with a catalog row.
export function matchesReport(report: HealthReport, expected: FeedIdentity) {
  if (report?.schema_version !== 1 || !matches(report.identity?.request, expected) ||
      !Number.isSafeInteger(report.evaluated_at_s) ||
      ![report.timestamp, report.freshness, report.value].every(check =>
        typeof check?.reason === 'string' && typeof check.outcome === 'string')) return false
  const { target, snapshot } = report.identity
  const read = report.observation
  if (snapshot?.revision !== expected.revision || snapshot.environment !== expected.environment) return false
  if (!target) return target === null && read === null && report.identity.reason === 'inactive'
  if (!matches(target, expected)) return false
  if (read === null || typeof read === 'string') return true
  return matches(read?.target, expected) && read.observed_chain_id === expected.chain_id &&
    read.requested_round_id === null && typeof read.round_id === 'string' &&
    typeof read.raw_integer === 'string' && Number.isSafeInteger(read.observed_at_s) &&
    (report.value.decimal_text === null || typeof report.value.decimal_text === 'string')
}

export function summarize(report: HealthReport): ObservationSummary | null {
  const read = report.observation
  if (!read) return null
  if (typeof read === 'string') return { status: 'unavailable', time: report.evaluated_at_s }
  if (report.cache_age_s === null) return { status: 'unknown', time: report.evaluated_at_s }
  const summary: ObservationSummary = { status: 'observed', time: read.observed_at_s }
  if (report.policy && report.value.decimal_text !== null) {
    summary.value = `${report.value.decimal_text} ${report.policy.quote} per ${report.policy.base}`
    summary.freshness = report.freshness.reason.replaceAll('_', ' ')
  }
  return summary
}

export function readError(status: number) {
  if (status === 404) return 'Feed not found for this selection. Check the network, feed path and shutdown date.'
  if (status === 409) return 'Catalog mismatch. Reload the catalog to match the API revision and proxy.'
  if (status === 429) return 'Request limit reached. Wait before retrying.'
  if (status === 503) return 'The service is unavailable. Try again later.'
  return 'Unable to read this feed. Check your connection and retry.'
}
