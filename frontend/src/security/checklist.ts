import type { Configuration } from './config'

const sources = {
  directory: { label: 'Reference Data Directory', url: 'https://docs.chain.link/data-feeds/price-feeds/addresses' },
  selection: { label: 'Selecting Data Feeds', url: 'https://docs.chain.link/data-feeds/selecting-data-feeds' },
  api: { label: 'Data Feeds API', url: 'https://docs.chain.link/data-feeds/api-reference' },
  sequencer: { label: 'L2 sequencer uptime', url: 'https://docs.chain.link/data-feeds/l2-sequencer-feeds' },
}

const response = {
  pause: 'Define which operations pause, who can resume them and what evidence is required to restart.',
  alternate: 'Check the alternate source independently. Match its asset, units and time window, and decide what happens if both sources fail.',
  undecided: 'Choose a response to missing, late or unexpected data. Test it before depending on this feed.',
}

export function checklist({ identity, catalog, policy, profile, l2 }: Configuration) {
  const items: { id: string; title: string; prompt: string; reference: typeof sources[keyof typeof sources] }[] = []
  const omissions = [
    'No live round, provider or sequencer was checked. Observations from other pages are not imported.',
    'No contract, application or fallback was tested. Checkmarks record your review, not a safety verdict.',
  ]
  function add(id: string, title: string, prompt: string, source: keyof typeof sources) {
    items.push({ id, title, prompt, reference: sources[source] })
  }
  add('identity', 'Confirm the exact proxy',
    `Compare chain ID ${identity.chain_id}, feed path and proxy with the directory. Check the variant and any migration notices.`, 'directory')
  if (identity.environment === 'testnet') {
    add('testnet', 'Keep test data separate', 'Repeat the review with the intended mainnet proxy and update policy before launch.', 'selection')
  }
  if (profile === 'lifecycle_only') {
    add('lifecycle', 'Resolve lifecycle first', 'Check the shutdown schedule and replacement feed with the publisher. Review the replacement separately.', 'directory')
    omissions.push(`Catalog lifecycle: ${catalog.lifecycle}. Product and policy guidance is withheld.`)
    return { items, omissions }
  }
  add('units', 'Check units and scale',
    `Verify base, quote and the signed raw answer. ${catalog.decimals === null
      ? 'Catalog decimals are unknown; read decimals() before scaling.'
      : `Compare decimals() with the catalog value of ${catalog.decimals} before scaling.`}`, 'api')
  if (profile === 'crypto_price') {
    add('price', 'Define price bounds', 'Confirm a positive price is required for this pair. Set application-specific bounds and decide how to handle outliers.', 'selection')
  } else if (profile === 'session') {
    add('session', 'Check market hours', 'Confirm the trading calendar, holidays and reopening rules. Decide when a prior close can be displayed or used.', 'selection')
    omissions.push('Market sessions are not calculated. No continuous price or sign assumption is applied.')
  } else {
    omissions.push('No supported price profile. Verify product semantics, valid signs and update schedule with the publisher.')
  }
  add('age', 'Set an age policy',
    `Check updatedAt for missing or future times. Define an age limit for the intended use. ${catalog.heartbeat_s === null
      ? 'No catalog heartbeat is available.'
      : `The ${catalog.heartbeat_s} s heartbeat is not a delivery guarantee or an age limit.`}`, 'api')
  if (l2) add('sequencer', 'Plan for sequencer downtime',
    'Confirm whether an uptime feed exists on this network. Define behavior during outages, uninitialized rounds and the recovery grace period.', 'sequencer')
  if (policy.purpose === 'valuation') {
    add('valuation', 'Test value-dependent actions', 'Check rounding, exposure limits and behavior at the exact age boundary before settlement or liquidation.', 'selection')
  } else {
    add('display', 'Label the displayed value', 'Show the quote unit and last update. Distinguish a delayed value from a current one.', 'api')
  }
  add('fallback', 'Rehearse the failure response', response[policy.fallback], 'selection')
  return { items, omissions }
}

// The preview and the downloaded file use the same string. Never serialize UI state or a registry row.
export function formatWorksheet(config: Configuration, reviewed: ReadonlySet<string>) {
  const { environment, network, chain_id, path, proxy, revision } = config.identity
  const { generated_at_s, lifecycle_as_of_utc, lifecycle, decimals, heartbeat_s } = config.catalog
  const { purpose, fallback } = config.policy
  const { items, omissions } = checklist(config)
  return JSON.stringify({
    schema_version: 1, kind: 'linknodes-integration-worksheet',
    identity: { environment, network, chain_id, path, proxy, revision },
    catalog: { generated_at_s, lifecycle_as_of_utc, lifecycle, decimals, heartbeat_s },
    policy: { purpose, fallback }, profile: config.profile,
    observation: 'not_observed', omissions,
    checklist: items.map(item => ({ ...item, reviewed_by_user: reviewed.has(item.id) })),
  }, null, 2)
}
