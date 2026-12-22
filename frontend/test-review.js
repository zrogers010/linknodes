import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { initialChoices, resolveConfig } from './src/security/config.ts'
import { checklist, formatWorksheet } from './src/security/checklist.ts'

const today = '2026-12-22'
const choices = { ...initialChoices, network: 'base', path: 'Asset-USD' }
const feed = {
  path: choices.path, address: `0x${'1'.repeat(40)}`, category: 'low', shutdown_date: null,
  product_type: 'Price', feed_type: 'Crypto', attribute_type: 'cex_price', product_type_code: 'RefPrice',
  base: 'ASSET', quote: 'USD', market_hours: 'Crypto', decimals: 8, heartbeat: 120,
  name: 'PRIVATE_MARKER', description: '<script>PRIVATE_MARKER</script>',
}
const snapshot = {
  revision: 'a'.repeat(64),
  registry: {
    environment: 'mainnet', generated_at: 1796563105,
    networks: { base: { chain_id: 8453, rpc_urls: ['https://example.invalid/PRIVATE_MARKER'], feeds: { [choices.path]: feed } } },
  },
}
function config(change = {}, options = {}) {
  const catalog = structuredClone(snapshot)
  Object.assign(catalog.registry.networks.base.feeds[choices.path], change)
  return resolveConfig({ ...choices, ...options }, catalog, today)
}
const ids = selection => checklist(selection).items.map(item => item.id)

test('only exact catalog identities and bounded choices are accepted', () => {
  for (const input of [null, [], {}, initialChoices, { ...choices, url: 'PRIVATE_MARKER' }]) {
    assert.equal(resolveConfig(input, snapshot, today), null)
  }
  for (const change of [
    { path: 'asset-usd' }, { path: '__proto__' }, { path: 'x'.repeat(129) }, { path: 'https://example.invalid' },
    { network: 'constructor' }, { environment: 'testnet' }, { fallback: 'toString' }, { purpose: ['display'] },
    { purpose: 'x'.repeat(10000) }, { fallback: 'PRIVATE_MARKER' },
  ]) assert.equal(config({}, change), null)
  for (const change of [{ path: 'asset-usd' }, { address: '0x0' }, { address: `0x${'0'.repeat(40)}` }]) {
    assert.equal(config(change), null)
  }
  const wrong = structuredClone(snapshot)
  wrong.registry.networks.base.chain_id = 1
  assert.equal(resolveConfig(choices, wrong, today), null)
  assert.equal(resolveConfig(choices, { ...snapshot, revision: null }, today), null)
})

test('price, layer, purpose and response produce separate educational prompts', () => {
  assert.deepEqual(ids(config()), ['identity', 'units', 'price', 'age', 'sequencer', 'display', 'fallback'])
  const valuation = config({}, { purpose: 'valuation', fallback: 'alternate' })
  assert.ok(ids(valuation).includes('valuation'))
  assert.match(checklist(valuation).items.at(-1).prompt, /alternate source/)
  assert.match(checklist(config({}, { fallback: 'pause' })).items.at(-1).prompt, /pause/)
  assert.match(checklist(config()).items.at(-1).prompt, /Choose a response/)
})

test('session, unknown, signed and incomplete products do not inherit price assumptions', () => {
  for (const change of [{ product_type: 'Rates' }, { base: null }, { market_hours: null }, { attribute_type: 'exchange_rate' }]) {
    assert.equal(config(change).profile, 'unclassified')
    assert.ok(!ids(config(change)).includes('price'))
  }
  assert.ok(ids(config({ market_hours: 'NYSE' })).includes('session'))
  const partial = config({ decimals: null, heartbeat: -1 })
  assert.equal(partial.catalog.heartbeat_s, null)
  assert.equal(partial.catalog.decimals, null)
  assert.match(checklist(partial).items.find(item => item.id === 'age').prompt, /No catalog heartbeat/)
  for (const shutdown_date of ['2026-12-21', today, '2026-12-23', 'invalid', undefined]) {
    assert.deepEqual(ids(config({ shutdown_date })), ['identity', 'lifecycle'])
  }
})

test('deterministic v1 file includes only selected fields, fixed references and in-scope checkmarks', () => {
  const resolved = config()
  resolved.catalog.provider = 'PRIVATE_MARKER'
  resolved.policy.notes = 'PRIVATE_MARKER'
  resolved.identity.url = 'https://example.invalid/PRIVATE_MARKER'
  const json = formatWorksheet(resolved, new Set(['identity', 'PRIVATE_MARKER']))
  assert.equal(json, formatWorksheet(config(), new Set(['identity'])))
  assert.doesNotMatch(json, /PRIVATE_MARKER|rpc_urls|example\.invalid|<script>/)
  const doc = JSON.parse(json)
  assert.equal(doc.schema_version, 1)
  assert.equal(doc.observation, 'not_observed')
  assert.deepEqual(doc.identity, {
    environment: 'mainnet', network: 'base', chain_id: 8453, path: 'Asset-USD', proxy: feed.address, revision: snapshot.revision,
  })
  assert.deepEqual(doc.checklist.filter(i => i.reviewed_by_user).map(i => i.id), ['identity'])
  assert.ok(doc.omissions.length >= 2)
  for (const item of doc.checklist) {
    assert.match(item.reference.url, /^https:\/\/(docs\.chain\.link\/data-feeds\/(api-reference|selecting-data-feeds|l2-sequencer-feeds)|reference-data-directory\.vercel\.app\/)$/)
  }
})

test('both published catalogs preserve exact keys, testnet context and L1 scope', () => {
  for (const file of ['registry.json', 'registry_testnet.json']) {
    const registry = JSON.parse(readFileSync(new URL(`./data/${file}`, import.meta.url)))
    for (const [network, net] of Object.entries(registry.networks)) {
      for (const [path, entry] of Object.entries(net.feeds)) {
        const selection = resolveConfig({ ...initialChoices, environment: registry.environment, network, path },
          { registry, revision: snapshot.revision }, today)
        assert.equal(selection?.identity.proxy, entry.address, `${network}/${path}`)
        if (network === 'ethereum') assert.ok(!ids(selection).includes('sequencer'))
        if (registry.environment === 'testnet') assert.ok(ids(selection).includes('testnet'))
      }
    }
  }
})
