// node --experimental-strip-types --test test-integration-safety.js
import assert from 'node:assert/strict'
import test from 'node:test'
import { integrationSafety } from './src/security/integrationSafety.ts'

const today = '2026-12-24'
const price = {
  name: 'ETH / USD', path: 'eth-usd', address: '0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419',
  aggregator: '0x7d4E742018fb52E48b08BE73d041C18B21de6Fb5',
  decimals: 8, heartbeat: 3600, deviation_threshold_pct: 0.5, category: 'low',
  feed_type: 'Crypto', product_type: 'Price', attribute_type: 'cex_price', product_type_code: 'RefPrice',
  base: 'ETH', quote: 'USD', asset_name: 'Ethereum', market_hours: 'Crypto', shutdown_date: null, status: 'active',
}

function ids(items) {
  return items.map(item => item.id)
}

test('ethereum crypto prices get identity, units, bounds, age and fallback without sequencer guidance', () => {
  const items = integrationSafety({
    environment: 'mainnet', network: 'ethereum', chainId: 1, feed: price, today,
  })
  assert.deepEqual(ids(items), ['identity', 'units', 'price', 'age', 'fallback'])
  assert.match(items[0].body, /0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419/)
  assert.match(items[0].body, /copy the proxy unless the integration specifically requires the aggregator/)
  assert.match(items.find(item => item.id === 'age').body, /3600 s/)
  assert.doesNotMatch(items.map(item => item.body).join('\n'), /sequencer/i)
})

test('L2 feeds add sequencer guidance and testnet feeds stay separate', () => {
  const l2 = integrationSafety({
    environment: 'mainnet', network: 'base', chainId: 8453, feed: { ...price, path: 'eth-usd' }, today,
  })
  assert.ok(ids(l2).includes('sequencer'))
  assert.match(l2.find(item => item.id === 'sequencer').body, /not checked here/)
  const testnet = integrationSafety({
    environment: 'testnet', network: 'optimism-sepolia', chainId: 11155420,
    feed: { ...price, path: 'ape-usd', base: null, quote: null }, today,
  })
  assert.ok(ids(testnet).includes('testnet'))
  assert.ok(ids(testnet).includes('sequencer'))
  assert.ok(ids(testnet).includes('product'))
})

test('session, missing units and shutdowns do not inherit crypto-price assumptions', () => {
  const session = integrationSafety({
    environment: 'mainnet', network: 'ethereum', chainId: 1,
    feed: { ...price, path: 'aapl-usd', feed_type: 'Equities', product_type: 'Price', market_hours: 'NYSE', attribute_type: null, product_type_code: null },
    today,
  })
  assert.ok(ids(session).includes('session'))
  assert.ok(!ids(session).includes('price'))
  const missing = integrationSafety({
    environment: 'mainnet', network: 'ethereum', chainId: 1,
    feed: { ...price, decimals: null, base: null, quote: null }, today,
  })
  assert.match(missing.find(item => item.id === 'units').body, /unknown/)
  const stopped = integrationSafety({
    environment: 'mainnet', network: 'ethereum', chainId: 1,
    feed: { ...price, shutdown_date: '2026-12-01' }, today,
  })
  assert.deepEqual(ids(stopped), ['identity', 'lifecycle'])
})

test('mismatched chain or environment withholds a substitute address', () => {
  const items = integrationSafety({
    environment: 'mainnet', network: 'ethereum', chainId: 8453, feed: price, today,
  })
  assert.deepEqual(ids(items), ['identity'])
  assert.match(items[0].body, /Do not substitute/)
})
