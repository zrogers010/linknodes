// node --experimental-strip-types --test test-catalog-diff.js
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { catalogChangeMarks } from './prerender.js'
import { catalogFeedChange, catalogFieldEdits, readCatalogDiff } from './src/security/catalogDiff.ts'

const proxy = '0xa9d0B1F1D7b5C4129b27EcE9a4562B32dB33343C'
const revision = 'a'.repeat(64)

function document(environment = 'mainnet') {
  return {
    schema_version: 1,
    kind: 'linknodes-catalog-diff',
    [environment]: {
      environment,
      before: { generated_at: 1, revision, entries: 2 },
      after: { generated_at: 2, revision: 'b'.repeat(64), entries: 1 },
      added: [{
        network: 'ethereum', path: 'new-usd',
        proxy: '0x' + '11'.repeat(20), aggregator: '0x' + '44'.repeat(20), svr_proxy: '0x' + '66'.repeat(20),
        contract_version: 6,
      }],
      absent: [{
        network: 'optimism', path: 'virtune-avax-etp-por',
        proxy, aggregator: '0x' + '55'.repeat(20), svr_proxy: null, contract_version: 6,
      }],
      changed: [{
        network: 'polygon', path: 'ibbtc-pps',
        proxy: '0xc3E676E68dB28c9Fb2199f25B60560723237cc76',
        aggregator: '0x6401df10b86a960DD036152232D77eb6385CDBF4',
        svr_proxy: null,
        contract_version: 6,
        fields: { attribute_type: [null, 'exchange_rate'] },
      }],
      note: 'Absence is not proof of shutdown.',
    },
  }
}

function assertPublished(diff) {
  assert.ok(diff)
  assert.match(diff.before.revision, /^[0-9a-f]{64}$/)
  assert.match(diff.after.revision, /^[0-9a-f]{64}$/)
  assert.ok(Number.isSafeInteger(diff.before.entries) && diff.before.entries >= 0)
  assert.ok(Number.isSafeInteger(diff.after.entries) && diff.after.entries >= 0)
  assert.match(diff.note, /not proof of shutdown/)
}

test('published catalog diffs parse with revisions, counts and shutdown note', async () => {
  const data = JSON.parse(await readFile(new URL('./data/catalog_diff.json', import.meta.url)))
  assertPublished(readCatalogDiff(data, 'mainnet'))
  assertPublished(readCatalogDiff(data, 'testnet'))
})

test('fixture diffs keep absence, proxies and field edits', () => {
  const valid = document()
  const parsed = readCatalogDiff(valid, 'mainnet')
  assert.equal(parsed.absent[0].proxy, proxy)
  assert.equal(parsed.absent[0].aggregator, '0x' + '55'.repeat(20))
  assert.equal(parsed.changed[0].proxy, '0xc3E676E68dB28c9Fb2199f25B60560723237cc76')
  assert.equal(parsed.changed[0].aggregator, '0x6401df10b86a960DD036152232D77eb6385CDBF4')
  assert.equal(parsed.added[0].aggregator, '0x' + '44'.repeat(20))
  assert.equal(parsed.added[0].svr_proxy, '0x' + '66'.repeat(20))
  assert.equal(parsed.absent[0].svr_proxy, null)
  assert.equal(parsed.changed[0].svr_proxy, null)
  assert.equal(parsed.added[0].contract_version, 6)
  assert.equal(parsed.absent[0].contract_version, 6)
  assert.equal(parsed.changed[0].contract_version, 6)
  assert.equal(parsed.changed[0].fields.attribute_type[1], 'exchange_rate')
  assert.equal(catalogFeedChange(parsed, 'polygon', 'ibbtc-pps').kind, 'changed')
  assert.equal(catalogFeedChange(parsed, 'polygon', 'ibbtc-pps').row.proxy, '0xc3E676E68dB28c9Fb2199f25B60560723237cc76')
  assert.equal(catalogFeedChange(parsed, 'polygon', 'ibbtc-pps').row.aggregator, '0x6401df10b86a960DD036152232D77eb6385CDBF4')
  assert.equal(catalogFieldEdits(parsed.changed[0].fields), 'attribute_type: null → exchange_rate')
  assert.equal(catalogFeedChange(parsed, 'ethereum', 'new-usd').kind, 'added')
  assert.equal(catalogFeedChange(parsed, 'ethereum', 'new-usd').row.proxy, '0x' + '11'.repeat(20))
  assert.equal(catalogFeedChange(parsed, 'ethereum', 'new-usd').row.aggregator, '0x' + '44'.repeat(20))
  assert.equal(catalogFeedChange(parsed, 'ethereum', 'new-usd').row.svr_proxy, '0x' + '66'.repeat(20))
  assert.equal(catalogFeedChange(parsed, 'polygon', 'ibbtc-pps').row.svr_proxy, null)
  assert.equal(catalogFeedChange(parsed, 'polygon', 'ibbtc-pps').row.contract_version, 6)
  assert.equal(catalogFeedChange(parsed, 'ethereum', 'new-usd').row.contract_version, 6)
  assert.equal(catalogFeedChange(parsed, 'ethereum', 'eth-usd'), null)
  assert.equal(catalogFeedChange(parsed, 'optimism', 'virtune-avax-etp-por'), null)
  assert.equal(readCatalogDiff(valid, 'testnet'), null)
  const badRevision = document()
  badRevision.mainnet.before.revision = 'abc'
  assert.equal(readCatalogDiff(badRevision, 'mainnet'), null)
  const badProxy = document()
  badProxy.mainnet.absent[0].proxy = 'ETH'
  assert.equal(readCatalogDiff(badProxy, 'mainnet'), null)
  const badChangedProxy = document()
  badChangedProxy.mainnet.changed[0].proxy = 'ETH'
  assert.equal(readCatalogDiff(badChangedProxy, 'mainnet'), null)
  const badAggregator = document()
  badAggregator.mainnet.changed[0].aggregator = 'ETH'
  assert.equal(readCatalogDiff(badAggregator, 'mainnet'), null)
  const badSvr = document()
  badSvr.mainnet.added[0].svr_proxy = 'ETH'
  assert.equal(readCatalogDiff(badSvr, 'mainnet'), null)
  const badVersion = document()
  badVersion.mainnet.changed[0].contract_version = '6'
  assert.equal(readCatalogDiff(badVersion, 'mainnet'), null)
  const wrongKind = document()
  wrongKind.kind = 'other'
  assert.equal(readCatalogDiff(wrongKind, 'mainnet'), null)
})

test('catalog change marks drop orphans, other networks and the wrong environment', () => {
  const orphan = {
    network: 'optimism', path: 'virtune-avax-etp-por',
    proxy, aggregator: '0x' + '55'.repeat(20), svr_proxy: null, contract_version: 6,
  }
  const polygon = {
    network: 'polygon', path: 'ibbtc-pps',
    proxy: '0xc3E676E68dB28c9Fb2199f25B60560723237cc76',
    aggregator: '0x6401df10b86a960DD036152232D77eb6385CDBF4',
    svr_proxy: null, contract_version: 6,
  }
  const added = {
    network: 'ethereum', path: 'new-usd',
    proxy: '0x' + '11'.repeat(20), aggregator: '0x' + '44'.repeat(20),
    svr_proxy: '0x' + '66'.repeat(20), contract_version: 6,
  }
  const visibleFeed = { shutdown_date: null }
  const registry = {
    environment: 'mainnet',
    networks: {
      polygon: { feeds: { 'ibbtc-pps': visibleFeed } },
      ethereum: { feeds: { 'new-usd': visibleFeed } },
    },
  }
  const diff = {
    mainnet: { environment: 'mainnet', added: [added], changed: [orphan, polygon], absent: [] },
    testnet: {
      environment: 'testnet',
      added: [],
      changed: [{
        network: 'optimism-sepolia', path: 'ape-usd',
        proxy: '0x' + '22'.repeat(20), aggregator: '0x' + '33'.repeat(20),
        svr_proxy: null, contract_version: 4,
      }],
      absent: [],
    },
  }
  const marks = catalogChangeMarks(diff, 'mainnet', undefined, registry)
  assert.match(marks, /polygon\/ibbtc-pps/)
  assert.match(marks, /ethereum\/new-usd/)
  assert.doesNotMatch(marks, /virtune-avax-etp-por/)
  assert.doesNotMatch(marks, /optimism-sepolia/)
  const polygonItem = marks.match(/<li>polygon\/ibbtc-pps[\s\S]*?<\/li>/)?.[0]
  assert.ok(polygonItem)
  assert.match(polygonItem, /Catalog proxy/)
  assert.match(polygonItem, /Catalog aggregator/)
  assert.match(polygonItem, /Catalog contract version 6/)
  assert.doesNotMatch(polygonItem, /Catalog SVR proxy/)
  const addedItem = marks.match(/<li>ethereum\/new-usd[\s\S]*?<\/li>/)?.[0]
  assert.ok(addedItem)
  assert.match(addedItem, /Catalog SVR proxy/)

  const ethereum = catalogChangeMarks(diff, 'mainnet', 'ethereum', registry)
  assert.match(ethereum, /ethereum\/new-usd/)
  assert.doesNotMatch(ethereum, /polygon\/ibbtc-pps/)
  assert.doesNotMatch(ethereum, /virtune-avax-etp-por/)

  const testnetRegistry = {
    environment: 'testnet',
    networks: {
      'optimism-sepolia': { feeds: { 'ape-usd': visibleFeed } },
      polygon: { feeds: { 'ibbtc-pps': visibleFeed } },
    },
  }
  const testnetPage = catalogChangeMarks(diff, 'testnet', 'optimism-sepolia', testnetRegistry)
  assert.match(testnetPage, /optimism-sepolia\/ape-usd/)
  assert.doesNotMatch(testnetPage, /polygon\/ibbtc-pps/)
  assert.doesNotMatch(testnetPage, /ethereum\/new-usd/)
  const testnetItem = testnetPage.match(/<li>optimism-sepolia\/ape-usd[\s\S]*?<\/li>/)?.[0]
  assert.ok(testnetItem)
  assert.doesNotMatch(testnetItem, /Catalog SVR proxy/)

  const leakedMainnet = catalogChangeMarks(diff, 'mainnet', 'optimism-sepolia', testnetRegistry)
  assert.equal(leakedMainnet, '')
  assert.doesNotMatch(leakedMainnet || '', /polygon\/ibbtc-pps/)
})
