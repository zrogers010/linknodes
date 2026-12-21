export interface FeedMeta {
  name: string
  path: string
  address: string
  aggregator?: string | null
  contract_version?: number | null
  svr_proxy?: string | null
  svr_label?: string | null
  decimals: number | null
  heartbeat: number | null
  deviation_threshold_pct: number | null
  category: string
  feed_type: string
  product_type?: string | null
  base?: string | null
  quote?: string | null
  asset_name: string
  market_hours?: string | null
  issuer?: string | null
  por_auditor?: string | null
  por_source?: string | null
  clic_product_name?: string | null
  shutdown_date?: string | null
  status?: string
  base_path?: string | null
  attribute_type?: string | null
  product_type_code?: string | null
  is_247?: boolean
}

export type MarketSession = 'open' | 'pre' | 'post' | 'overnight' | 'closed' | 'extended'

export interface Freshness {
  status: 'fresh' | 'stale' | 'market_closed' | 'unknown'
  heartbeat_seconds: number
  max_age_seconds: number
  age_seconds: number | null
  session: MarketSession
  session_source: 'linknodes'
  message: string
}

export interface Stream247 {
  name: string
  display_name: string
  path: string
  feed_id: string
  schema: string
  asset_class: string
  feed_type?: string | null
  base?: string | null
  quote?: string | null
  asset_name: string
  network: string
  chain_id: number
  notes?: string
}

export interface Streams247Doc {
  version: string
  source?: string
  product?: string
  chain_id: number
  network: string
  schema: string
  access?: string
  note?: string
  count: number
  streams: Stream247[]
}

export interface NetworkMeta {
  label: string
  chain_id: number
  explorer: string
  rpc_urls: string[]
  feed_count: number
  feeds: Record<string, FeedMeta>
}

export type Environment = 'mainnet' | 'testnet'

export interface Registry {
  environment: Environment
  version: string
  source: string
  generated_at: number
  networks: Record<string, NetworkMeta>
}

export interface FeedIdentity {
  environment: Environment
  network: string
  chain_id: number
  path: string
  proxy: string
  revision: string
}

export interface HealthCheck {
  rule_id: string
  rule_version: number
  outcome: 'observed' | 'attention' | 'unknown' | 'unavailable' | 'not_applicable' | 'not_evaluated'
  reason: string
}

export interface HealthReport {
  schema_version: 1
  identity: {
    request: FeedIdentity
    target: FeedIdentity | null
    snapshot: Pick<Registry, 'environment' | 'source' | 'generated_at' | 'version'> & {
      revision: string
      retrieved_at: number | null
    } | null
    reason: string
    lifecycle: string | null
    utc_date: string
  }
  metadata: { heartbeat_s: number | null } | null
  observation: 'rpc_timeout' | 'rpc_rate_limited' | 'rpc_unavailable' | null | {
    target: FeedIdentity
    provider_id: string
    observed_chain_id: number
    observed_at_s: number
    round_id: string
    requested_round_id: string | null
    raw_integer: string
    decimals: number | null
    started_at_s: number | null
    updated_at_s: number | null
    pinned_block: { number: number; timestamp_s: number } | null
  }
  policy: {
    policy_id: string
    version: number
    profile: string
    base: string
    quote: string
    tolerance_s: number
    max_observation_age_s: number
  } | null
  evaluated_at_s: number
  cache_age_s: number | null
  timestamp: HealthCheck & { clock: string | null; reference_s: number | null; age_s: number | null }
  freshness: HealthCheck & { limit_s: number | null }
  value: HealthCheck & { decimal_text: string | null }
}

export interface ObservationSummary {
  status: 'observed' | 'unavailable' | 'unknown'
  time: number
  value?: string
  freshness?: string
}

export interface QueryResult {
  success: boolean
  provider: string
  query_type: string
  meta: Record<string, string | number | boolean | null | Freshness>
  payload: Record<string, string | number>
}

export interface SandboxState {
  network: string
  feed: string
}

export interface CompareRow {
  network: string
  network_label: string
  success: boolean
  price?: number
  unix_timestamp?: number
  staleness_seconds?: number
  contract_address?: string
  explorer_url?: string
  rpc_latency_ms?: number
  cache?: string
  error?: string
}

export interface CompareResponse {
  success: boolean
  feed: string
  summary: {
    chains_queried: number
    chains_ok: number
    total_latency_ms: number
    min?: { network: string; price: number }
    max?: { network: string; price: number }
    spread_bps?: number
  }
  results: CompareRow[]
}
