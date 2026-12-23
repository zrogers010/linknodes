import assert from 'node:assert/strict'
import test from 'node:test'
import { parsePilot, usesHealthReport } from './src/security/healthPilot.ts'

const feed = {
  path: 'eth-usd', address: '0x' + '11'.repeat(20), category: 'low', shutdown_date: null,
  product_type: 'Price', feed_type: 'Crypto', attribute_type: 'cex_price', product_type_code: 'RefPrice',
  base: 'ETH', quote: 'USD', market_hours: 'Crypto',
}

test('invalid or empty pilot lists select nothing', () => {
  assert.equal(parsePilot(undefined).size, 0)
  assert.equal(parsePilot('').size, 0)
  assert.equal(parsePilot('ethereum/eth-usd').size, 0)
  assert.deepEqual([...parsePilot('mainnet/ethereum/eth-usd')], ['mainnet/ethereum/eth-usd'])
})

test('only listed supported feeds use a health report', () => {
  const pilot = parsePilot('mainnet/ethereum/eth-usd')
  assert.equal(usesHealthReport(true, 'a'.repeat(64), 'mainnet', 'ethereum', 'eth-usd', feed, '2026-12-23', pilot), true)
  assert.equal(usesHealthReport(false, 'a'.repeat(64), 'mainnet', 'ethereum', 'eth-usd', feed, '2026-12-23', pilot), false)
  assert.equal(usesHealthReport(true, 'a'.repeat(64), 'mainnet', 'ethereum', 'btc-usd', feed, '2026-12-23', pilot), false)
  assert.equal(usesHealthReport(true, null, 'mainnet', 'ethereum', 'eth-usd', feed, '2026-12-23', pilot), false)
  assert.equal(usesHealthReport(true, 'a'.repeat(64), 'testnet', 'sepolia', 'eth-usd', feed, '2026-12-23', pilot), false)
  assert.equal(usesHealthReport(true, 'a'.repeat(64), 'mainnet', 'ethereum', 'eth-usd', { ...feed, product_type: 'Rates' }, '2026-12-23', pilot), false)
})
