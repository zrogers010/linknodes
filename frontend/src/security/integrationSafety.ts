import { isAlwaysOnHours, isSessionBasedHours } from '../marketHours.ts'
import type { Environment, FeedMeta } from '../types'
import { lifecycle } from './feedHealth.ts'
import { hasUnits, isCryptoPrice, networks } from './profiles.ts'

export interface SafetyItem {
  id: string
  title: string
  body: string
  reference?: { label: string; url: string }
}

const directory = { label: 'Reference Data Directory', url: 'https://docs.chain.link/data-feeds/price-feeds/addresses' }
const selection = { label: 'Selecting Data Feeds', url: 'https://docs.chain.link/data-feeds/selecting-data-feeds' }
const api = { label: 'Data Feeds API', url: 'https://docs.chain.link/data-feeds/api-reference' }
const sequencer = { label: 'L2 sequencer uptime', url: 'https://docs.chain.link/data-feeds/l2-sequencer-feeds' }

export function integrationSafety({
  environment, network, chainId, feed, today,
}: {
  environment: Environment
  network: string
  chainId: number
  feed: FeedMeta
  today: string
}): SafetyItem[] {
  const profile = Object.hasOwn(networks, network) ? networks[network] : null
  if (!profile || profile[0] !== chainId || profile[1] !== environment) {
    return [{
      id: 'identity',
      title: 'Confirm the exact proxy',
      body: 'The catalog network, chain ID or environment does not match a supported selection. Do not substitute another chain’s address.',
      reference: directory,
    }]
  }

  const items: SafetyItem[] = [{
    id: 'identity',
    title: 'Confirm the exact proxy',
    body: `Use chain ID ${chainId}, path ${feed.path} and proxy ${feed.address}. A matching symbol on another network is a different feed.${feed.aggregator ? ` The catalog aggregator ${feed.aggregator} is a separate contract; copy the proxy unless the integration specifically requires the aggregator.` : ''}`,
    reference: directory,
  }]

  if (environment === 'testnet') {
    items.push({
      id: 'testnet',
      title: 'Keep test data separate',
      body: 'Repeat this review with the intended mainnet proxy and update policy before launch.',
      reference: selection,
    })
  }

  const state = lifecycle(feed, today)
  if (state === 'shut_down' || state === 'unknown') {
    items.push({
      id: 'lifecycle',
      title: 'Resolve lifecycle first',
      body: 'Check the shutdown schedule and any replacement feed with the publisher before using this selection.',
      reference: directory,
    })
    return items
  }
  if (state === 'deprecating') {
    items.push({
      id: 'lifecycle',
      title: 'Plan for deprecation',
      body: `This feed is deprecating${feed.shutdown_date ? ` with shutdown ${feed.shutdown_date} UTC` : ''}. Confirm the replacement and migration window.`,
      reference: directory,
    })
  }

  items.push({
    id: 'units',
    title: 'Check units and scale',
    body: feed.decimals == null
      ? 'Catalog decimals are unknown. Read decimals() before scaling the raw answer.'
      : `Compare decimals() with the catalog value of ${feed.decimals}. ${hasUnits(feed)
        ? `Catalog units are ${feed.quote} per ${feed.base}.`
        : 'Base or quote is missing; do not infer units from the feed name.'}`,
    reference: api,
  })

  const hours = typeof feed.market_hours === 'string' ? feed.market_hours : null
  if (isCryptoPrice(feed)) {
    items.push({
      id: 'price',
      title: 'Define price bounds',
      body: 'This catalog profile is an always-on crypto price. Confirm a positive answer is required, then set application-specific bounds.',
      reference: selection,
    })
  } else if (isSessionBasedHours(hours)) {
    items.push({
      id: 'session',
      title: 'Check market hours',
      body: 'This feed uses a session schedule. Do not treat a prior close as a continuous crypto price, and do not infer market status from timestamps alone.',
      reference: selection,
    })
  } else {
    items.push({
      id: 'product',
      title: 'Verify product semantics',
      body: 'This selection is not a confirmed always-on crypto price. Check valid signs, units and update conditions with the publisher.',
      reference: selection,
    })
  }

  const heartbeat = feed.heartbeat && Number.isSafeInteger(feed.heartbeat) && feed.heartbeat > 0
    ? `${feed.heartbeat} s`
    : null
  items.push({
    id: 'age',
    title: 'Set an age policy',
    body: heartbeat
      ? `Reject missing or future updatedAt values. The catalog heartbeat is ${heartbeat}; that is not a delivery guarantee or an application age limit.`
      : 'Reject missing or future updatedAt values. No catalog heartbeat is available, so set the age limit from application policy.',
    reference: api,
  })

  if (!isAlwaysOnHours(hours) && !isSessionBasedHours(hours)) {
    items.push({
      id: 'schedule',
      title: 'Confirm the update schedule',
      body: 'The catalog does not confirm an always-on or session schedule. Verify update conditions before treating age as continuous.',
      reference: selection,
    })
  }

  if (profile[2] === 'L2') {
    items.push({
      id: 'sequencer',
      title: 'Plan for sequencer downtime',
      body: 'This network is an L2. Confirm whether an uptime feed exists, and define behavior during outages, uninitialized rounds and the recovery grace period. Sequencer recovery is not checked here.',
      reference: sequencer,
    })
  }

  items.push({
    id: 'fallback',
    title: 'Rehearse the failure response',
    body: 'Decide what happens if the read is missing, late or unexpected: pause, use an independently checked alternate source, or another reviewed response. A heartbeat or a successful lookup is not a fallback.',
    reference: selection,
  })

  return items
}
