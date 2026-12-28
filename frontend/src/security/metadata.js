import { SITE_URL } from '../seo-config.js'

// One source for client navigation, static previews and sitemap routes.
export const securityPages = {
  hub: {
    path: '/security',
    label: 'Overview',
    title: 'Security — Chainlink Data Feed integrations',
    description: 'Review Chainlink feed identity, lifecycle and integration assumptions. Learn which details come from the catalog and what a single round can show.',
  },
  oracles: {
    path: '/security/oracles',
    label: 'Oracles',
    title: 'Oracle catalog — Chainlink feed checks',
    description: 'Filter Chainlink Data Feeds by network, product, lifecycle and known observations. Find the exact feed path and proxy. Added and changed entries from the later snapshot show catalog identity fields.',
  },
  methodology: {
    path: '/security/methodology',
    label: 'Methodology',
    title: 'Feed health methodology',
    description: 'How LinkNodes interprets registry metadata, timestamps, heartbeat, tolerance, raw answers and offline catalog changes, including limits and corrections.',
  },
  changes: {
    path: '/security/changes',
    label: 'Changes',
    title: 'Catalog changes',
    description: 'Review added, absent and changed Chainlink catalog entries between the last two approved snapshots, including catalog identity fields. No live reads.',
  },
  review: {
    path: '/security/review',
    label: 'Worksheet',
    title: 'Feed integration worksheet',
    description: 'Choose a public Chainlink feed, work through a local checklist and preview a JSON record of your review. No uploads or live reads.',
  },
}

export function catalogMetadata(chain = '', label = '', { markChanges = false } = {}) {
  const base = `Browse Chainlink Data Feeds ${label ? `on ${label}` : 'by network'}. Proxies, update settings and examples.`
  return {
    path: chain ? `/feeds/${encodeURIComponent(chain)}` : '/feeds',
    title: label ? `${label} Data Feeds — Chainlink catalog` : 'Chainlink Data Feeds — All networks',
    description: markChanges
      ? `${base} Later-snapshot adds and edits are marked with identity fields.`
      : base,
  }
}

export function feedMetadata(chain, slug, label, feed) {
  const path = `/feeds/${encodeURIComponent(chain)}/${encodeURIComponent(slug)}`
  const description = `Chainlink ${feed.name} on ${label}. Proxy: ${feed.address}. Review units, update policy and integration assumptions.`
  return {
    path,
    title: `${feed.name} on ${label} — Chainlink Data Feed`,
    description,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'DataFeed',
      name: feed.name,
      description,
      provider: { '@type': 'Organization', name: 'Chainlink', url: 'https://chain.link' },
      url: `${SITE_URL}${path}`,
      identifier: feed.address,
    },
  }
}
