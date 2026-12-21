// Offline examples only. Neither the tests nor Forge consume catalog or user-supplied code.
import { buildSnippet } from './src/snippets.ts'

const price = {
  path: 'asset-usd', address: '0xAbCd0123456789abcdef0123456789abcdef0123',
  status: 'active', decimals: 8, heartbeat: 127, market_hours: 'Crypto',
  product_type: 'Price', attribute_type: 'cex_price', product_type_code: 'RefPrice',
  feed_type: 'Crypto', base: 'ASSET', quote: 'USD',
}

export const examples = {
  l1: {},
  l2: {
    network: 'base', chainId: 8453,
    feed: { address: '0x2222222222222222222222222222222222222222', decimals: 18 },
  },
  testnet: {
    network: 'arbitrum-sepolia', chainId: 421614, environment: 'testnet',
    feed: { product_type: null, base: null, quote: null, decimals: 0 },
  },
  session: {
    feed: { path: 'equity-usd', market_hours: 'us_equities_24/5', feed_type: 'Equities' },
  },
  unknown: {
    feed: { path: 'unknown', product_type: null, market_hours: null, decimals: null, heartbeat: null },
  },
}

export function emit(lang, {
  network = 'ethereum', chainId = 1, environment = 'mainnet', feed = {}, selection,
} = {}) {
  const row = { ...price, ...feed }
  const net = { chain_id: chainId, feeds: { [row.path]: row } }
  const registry = { environment, generated_at: 1796563105, networks: { [network]: net } }
  return buildSnippet(registry, { network, feed: selection ?? row.path }, lang)
}

if (process.argv[2] === '--emit-solidity') {
  const sources = Object.entries(examples).map(([name, input]) => [name, emit('solidity', input)])
  process.stdout.write(JSON.stringify(Object.fromEntries(sources)))
}
