// node --experimental-strip-types --test test-feed-health.js
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import {
  catalogContract, catalogLink, catalogRows, catalogSelection, healthPath, legacyAnswer, lifecycle, matchesReport, observationKey,
  readError, registryRevision, searchRows, summarize, utc,
} from './src/security/feedHealth.ts'
import { feedMetadata, securityPages } from './src/security/metadata.js'

const target = {
  environment: 'mainnet', network: 'chain+one', chain_id: 1, path: 'USD+ / Rate',
  proxy: `0x${'ab'.repeat(20)}`, revision: 'a'.repeat(64),
}
const check = { reason: 'within_expectation', outcome: 'observed' }
const read = {
  target, observed_chain_id: 1, observed_at_s: 100, requested_round_id: null,
  round_id: '9007199254740993', raw_integer: '1234567890123456789012345',
}
const report = {
  schema_version: 1, evaluated_at_s: 103, cache_age_s: 3, identity: {
    request: target, target, snapshot: { revision: target.revision, environment: 'mainnet' },
  },
  observation: read, freshness: check, timestamp: check, value: { ...check, decimal_text: '12345678901234567.89012345' },
}

test('revisions identify unmodified static bytes in both environments', async () => {
  for (const file of ['registry.json', 'registry_testnet.json']) {
    const bytes = await readFile(new URL(`./data/${file}`, import.meta.url))
    const revision = await registryRevision(Uint8Array.from(bytes).buffer)
    assert.equal(revision, createHash('sha256').update(bytes).digest('hex'))
    assert.notEqual(revision, await registryRevision(new TextEncoder().encode(JSON.stringify(JSON.parse(bytes))).buffer))
  }
})

test('a missing Web Crypto implementation does not reject catalog loading', async () => {
  const crypto = Object.getOwnPropertyDescriptor(globalThis, 'crypto')
  try {
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true })
    assert.equal(await registryRevision(new ArrayBuffer(1)), null)
  } finally {
    Object.defineProperty(globalThis, 'crypto', crypto)
  }
})

test('catalog search and identity preserve exact network, variant, proxy and path casing', () => {
  const feed = { address: target.proxy, path: 'ETH-usd', name: 'ETH / USD' }
  const net = { chain_id: 1, label: 'Ethereum', feeds: { 'ETH-usd': feed } }
  const registry = { networks: { ethereum: net } }
  assert.equal(catalogSelection(registry, 'ethereum', 'ETH-usd')?.feed, feed)
  assert.equal(catalogSelection(registry, 'ethereum', 'eth-usd'), null)
  assert.equal(catalogSelection(registry, 'ethereum', 'ETH-usd-svr'), null)
  assert.equal(catalogSelection(registry, 'constructor', 'ETH-usd'), null)
  assert.equal(catalogSelection(registry, 'ethereum', 'constructor'), null)
  assert.deepEqual(catalogRows(registry, 'sepolia'), [])
  assert.equal(searchRows(catalogRows(registry), '0xAB')[0].slug, feed.path)
  assert.equal(catalogLink('/security/oracles', 'testnet'), '/security/oracles?environment=testnet')
  assert.equal(catalogLink('/feeds/ethereum/ETH-usd', 'mainnet'), '/feeds/ethereum/ETH-usd')
  assert.equal(healthPath(target), `/v1/health/chain%2Bone/USD%2B%20%2F%20Rate?environment=mainnet&chain_id=1&proxy=${target.proxy}&revision=${target.revision}`)
})

test('shutdown dates are compared against UTC today, not frozen status', () => {
  const state = (shutdown_date, category = 'low') => lifecycle({ shutdown_date, category, status: 'active' }, '2026-12-20')
  assert.equal(state('2026-12-19'), 'shut_down')
  assert.equal(state('2026-12-20'), 'deprecating')
  assert.equal(state('2026-12-21'), 'deprecating')
  assert.equal(state(null, 'deprecating'), 'deprecating')
  assert.equal(state(null), 'active')
  for (const invalid of [undefined, '', '2026-02-29', '2026-2-8']) assert.equal(state(invalid), 'unknown')
  assert.equal(utc(0), 'Unknown')
  assert.equal(utc(1), '1970-01-01 00:00:01 UTC')
})

test('accept only the selected latest report and exact answer strings', () => {
  assert.ok(matchesReport(report, target))
  for (const change of [{ environment: 'testnet' }, { chain_id: 2 }, { network: 'other' }, { revision: 'b'.repeat(64) },
    { proxy: `0x${'12'.repeat(20)}` }, { path: `${target.path}-svr` }]) {
    assert.equal(matchesReport(report, { ...target, ...change }), false)
    assert.equal(matchesReport({ ...report, observation: { ...read, target: { ...target, ...change } } }, target), false)
  }
  for (const change of [{ requested_round_id: '1' }, { observed_chain_id: 2 }, { raw_integer: 123 }, { round_id: 10 }]) {
    assert.equal(matchesReport({ ...report, observation: { ...read, ...change } }, target), false)
  }
  assert.equal(matchesReport({ ...report, value: { ...check, decimal_text: 1.2 } }, target), false)
  assert.equal(matchesReport({ ...report, schema_version: 2 }, target), false)
})

test('the legacy detail display retains precision and sign for the proxy scale', () => {
  assert.equal(legacyAnswer(read.raw_integer, 8), report.value.decimal_text)
  assert.equal(legacyAnswer('-1', 8), '-0.00000001')
  assert.equal(legacyAnswer('0', 0), '0')
  assert.equal(legacyAnswer('0', null), null)
  assert.equal(legacyAnswer('1', 256), null)
})

test('only a known round counts as observed, even after a failed read or inactive resolution', () => {
  assert.deepEqual(summarize(report), { status: 'observed', time: read.observed_at_s })
  assert.notEqual(observationKey('v1', 'network', 'path'), observationKey('v2', 'network', 'path'))
  const inactive = { ...report, identity: { ...report.identity, target: null, reason: 'inactive' }, observation: null }
  assert.ok(matchesReport(inactive, target))
  assert.equal(summarize(inactive), null)
  const failure = { ...report, observation: 'rpc_timeout', cache_age_s: null }
  assert.ok(matchesReport(failure, target))
  assert.deepEqual(summarize(failure), { status: 'unavailable', time: report.evaluated_at_s })
  assert.match(readError(404), /not found/)
  assert.match(readError(409), /Reload/)
  for (const status of [0, 429, 503]) assert.doesNotMatch(readError(status), /not found/)
})

test('catalog contract addresses reject missing, zero and malformed values', () => {
  assert.equal(catalogContract('0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419'), '0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419')
  assert.equal(catalogContract(null), null)
  assert.equal(catalogContract('0x' + '0'.repeat(40)), null)
  assert.equal(catalogContract('ETH / USD'), null)
})

test('shared static and client metadata have distinct canonical paths and no repeated brand', () => {
  assert.deepEqual(Object.values(securityPages).map(p => p.path), ['/security', '/security/oracles', '/security/methodology', '/security/changes', '/security/review'])
  assert.deepEqual(Object.values(securityPages).map(p => p.label), ['Overview', 'Oracles', 'Methodology', 'Changes', 'Worksheet'])
  const page = feedMetadata('chain', 'a+b c', 'Chain', { name: 'A / B', address: target.proxy })
  assert.equal(page.path, '/feeds/chain/a%2Bb%20c')
  assert.equal(page.jsonLd.url, `https://www.linknodes.io${page.path}`)
  for (const { title } of [page, ...Object.values(securityPages)]) assert.doesNotMatch(title, /LinkNodes.io/)
})
