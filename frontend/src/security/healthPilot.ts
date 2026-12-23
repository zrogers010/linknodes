import { isCryptoPrice } from './profiles.ts'
import { lifecycle } from './feedHealth.ts'
import type { Environment, FeedMeta } from '../types'

const TOKEN = /^[a-zA-Z0-9_.+[\]-]{1,64}$/
const PATH = /^[a-zA-Z0-9_.+[\] -]{1,128}$/

export function parsePilot(raw: string | undefined) {
  if (!raw || raw.length > 2048) return new Set<string>()
  const selected = new Set<string>()
  for (const item of raw.split(',')) {
    const parts = item.trim().split('/')
    if (parts.length !== 3) return new Set<string>()
    const [environment, network, path] = parts
    if ((environment !== 'mainnet' && environment !== 'testnet') || !TOKEN.test(network) || !PATH.test(path)) {
      return new Set<string>()
    }
    selected.add(`${environment}/${network}/${path}`)
  }
  return selected
}

export function usesHealthReport(
  enabled: boolean, revision: string | null, environment: Environment,
  network: string, path: string, feed: FeedMeta, today: string, pilot: ReadonlySet<string>,
) {
  return enabled && !!revision && pilot.has(`${environment}/${network}/${path}`) &&
    isCryptoPrice(feed) && ['active', 'deprecating'].includes(lifecycle(feed, today))
}
