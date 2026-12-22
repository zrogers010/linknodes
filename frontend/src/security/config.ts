import type { Catalog } from './catalog'
import type { Environment } from '../types'
import { catalogSelection, lifecycle, utc } from './feedHealth.ts'
import { networks, isCryptoPrice } from './profiles.ts'
import { isSessionBasedHours } from '../marketHours.ts'

export const purposes = { display: 'Display only', valuation: 'Valuation or settlement' }
export const fallbacks = { undecided: 'Not decided', pause: 'Pause use of the value', alternate: 'Use another source' }

export interface Choices {
  environment: Environment
  network: string
  path: string
  purpose: keyof typeof purposes
  fallback: keyof typeof fallbacks
}

export const initialChoices: Choices = {
  environment: 'mainnet', network: '', path: '', purpose: 'display', fallback: 'undecided',
}

function validChoices(input: unknown): input is Choices {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false
  const keys = Object.keys(input)
  if (keys.length !== Object.keys(initialChoices).length || !keys.every(k => Object.hasOwn(initialChoices, k))) return false
  const { environment, network, path, purpose, fallback } = input as Choices
  return (environment === 'mainnet' || environment === 'testnet') &&
    typeof network === 'string' && Object.hasOwn(networks, network) &&
    typeof path === 'string' && /^[a-zA-Z0-9_.+[\] -]{1,128}$/.test(path) &&
    typeof purpose === 'string' && Object.hasOwn(purposes, purpose) &&
    typeof fallback === 'string' && Object.hasOwn(fallbacks, fallback)
}

// Only these catalog fields and enumerated choices can reach the export.
export function resolveConfig(input: unknown, { registry, revision }: Catalog, today: string) {
  if (!validChoices(input) || registry.environment !== input.environment ||
      typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision) ||
      utc(registry.generated_at) === 'Unknown' || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return null
  const { environment, network, path, purpose, fallback } = input
  const [chain_id, expected, layer] = networks[network]
  const selected = catalogSelection(registry, network, path)
  if (!selected || expected !== environment || selected.net.chain_id !== chain_id ||
      typeof selected.feed.address !== 'string') return null
  const feed = selected.feed
  const status = lifecycle(feed, today)
  const session = typeof feed.market_hours === 'string' && isSessionBasedHours(feed.market_hours)
  const profile = status !== 'active' ? 'lifecycle_only'
    : isCryptoPrice(feed) ? 'crypto_price' : session ? 'session' : 'unclassified'
  return {
    identity: { environment, network, chain_id, path, proxy: feed.address, revision },
    catalog: {
      generated_at_s: registry.generated_at, lifecycle_as_of_utc: today, lifecycle: status,
      decimals: Number.isInteger(feed.decimals) && feed.decimals !== null &&
        feed.decimals >= 0 && feed.decimals <= 255 ? feed.decimals : null,
      heartbeat_s: Number.isSafeInteger(feed.heartbeat) && feed.heartbeat && feed.heartbeat > 0 ? feed.heartbeat : null,
    },
    policy: { purpose, fallback }, profile, l2: layer === 'L2',
  }
}

export type Configuration = NonNullable<ReturnType<typeof resolveConfig>>
