// Run with `node test-prerender.js` after the frontend build. No server or RPC needed.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { catalogChangeFacts, isFeedVisible } from './prerender.js'

const dist = fileURLToPath(new URL('./dist/', import.meta.url))
const read = file => readFileSync(join(dist, file), 'utf8')
const origin = 'https://www.linknodes.io'
const overclaim = /\bproduction[- ]ready\b|\bproduction (?:code|snippets)\b|\d\+? live (?:Chainlink )?(?:Data|price) Feeds\b/i

function page(route, expectBody = true) {
  // Catalog filenames are decoded on disk; canonical and social URLs stay encoded.
  const html = read(join(decodeURIComponent(route), 'index.html'))
  assert.ok(html.includes(`rel="canonical" href="${origin}${route}"`), `Canonical: ${route}`)
  assert.ok(html.includes(`property="og:url" content="${origin}${route}"`), `Open Graph URL: ${route}`)
  assert.doesNotMatch(html, overclaim, route)
  if (expectBody) assert.match(html, /<div id="root"><div data-prerender="true"[^>]*>\s*<h1\b/, route)
  return html
}

const home = page('/')
const catalog = page('/feeds')
const catalogDiff = JSON.parse(read('data/catalog_diff.json'))
const mainnetDiff = catalogDiff.mainnet
const mainnetRegistryBytes = readFileSync(join(dist, 'data/registry.json'))
const mainnetNetworks = JSON.parse(mainnetRegistryBytes.toString('utf8')).networks
const visibleMainnetMarked = [...mainnetDiff.added, ...mainnetDiff.changed].filter(row => {
  const feed = mainnetNetworks[row.network]?.feeds?.[row.path]
  return feed && isFeedVisible(feed)
})
const catalogMarkClaim = /Later-snapshot adds and edits are marked with identity fields/
const catalogMarkMeta = /name="description" content="Browse Chainlink Data Feeds by network. Proxies, update settings and examples. Later-snapshot adds and edits are marked with identity fields."/
function metaDescription(html) {
  return html.match(/name="description" content="([^"]*)"/)?.[1] ?? ''
}
function assertMetaLength(route, html) {
  const description = metaDescription(html)
  assert.ok(description.length <= 160, `${route} description length ${description.length}`)
}
assertMetaLength('/feeds', catalog)
if (visibleMainnetMarked.length) {
  assert.match(catalog, catalogMarkClaim)
  assert.match(catalog, catalogMarkMeta)
} else {
  assert.doesNotMatch(catalog, catalogMarkClaim)
  assert.doesNotMatch(catalog, catalogMarkMeta)
}
for (const route of ['/security', '/security/oracles', '/security/methodology', '/security/changes']) page(route)
const methodology = page('/security/methodology')
assert.match(methodology, /name="description" content="How LinkNodes interprets registry metadata, timestamps, heartbeat, tolerance, raw answers and offline catalog changes, including limits and corrections."/)
assertMetaLength('/security/methodology', methodology)
assert.match(methodology, /Catalog changes/)
assert.match(methodology, /href="\/security\/changes"/)
assert.match(methodology, /not an on-chain effective time/)
assert.match(methodology, /not proof of shutdown/)
assert.match(methodology, /makes no live reads/)
assert.match(methodology, /catalog proxy, aggregator, SVR proxy when present, and contract version/)
assert.match(methodology, /Added and changed rows use the later snapshot/)
assert.match(methodology, /Absent rows use the earlier snapshot/)
assert.match(methodology, /those catalog identity fields/)
assert.match(methodology, /href="\/security\/oracles"/)
assert.match(methodology, /href="\/feeds"/)
assert.match(methodology, /mark added and changed entries from the later snapshot/)
assert.match(methodology, /offline catalog changes/)
const worksheet = page('/security/review')
assert.match(worksheet, /Content-Security-Policy" content="default-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'"/)
assert.doesNotMatch(worksheet, /googletagmanager|gtag\(|dataLayer|style=|<form\b/i)
assert.equal(worksheet.match(/<script\b/g)?.length, 1)
assert.match(worksheet, /<script type="module"[^>]* src="\/assets\/review-[\w-]+\.js"/)
for (const [, file] of worksheet.matchAll(/(?:src|href)="\/(assets\/[\w-]+\.js)"/g)) {
  assert.doesNotMatch(read(file), /googletagmanager|gtag\(|dataLayer|localStorage|sessionStorage|sendBeacon|indexedDB/)
}
assert.ok(read('sitemap.xml').includes(`<loc>${origin}/security/review</loc>`))
for (const route of ['/products/data-feeds', '/products/ccip', '/rwa', '/chainlink-247']) page(route, false)
assert.match(page('/products/ccip/ethereum/arbitrum'), /Source Router/)

const hub = page('/security')
assert.match(hub, /Catalog revision/)
assert.match(hub, new RegExp(createHash('sha256').update(mainnetRegistryBytes).digest('hex')))
if (visibleMainnetMarked.length) {
  assert.match(catalog, /Added or changed in the later snapshot/)
} else {
  assert.doesNotMatch(catalog, /Added or changed in the later snapshot/)
}
for (const row of visibleMainnetMarked) {
  assert.match(catalog, new RegExp(`${row.network}/${row.path}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  if (row.proxy) assert.match(catalog, new RegExp(row.proxy))
  if (row.aggregator) assert.match(catalog, new RegExp(row.aggregator))
  if (row.svr_proxy) assert.match(catalog, new RegExp(row.svr_proxy))
  if (row.contract_version != null) assert.match(catalog, new RegExp(`Catalog contract version ${row.contract_version}`))
  const item = catalog.match(new RegExp(`<li>${`${row.network}/${row.path}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?<\\/li>`))?.[0]
  assert.ok(item, `mark item ${row.network}/${row.path}`)
  if (!row.svr_proxy) assert.doesNotMatch(item, /Catalog SVR proxy/)
  if (!row.proxy) assert.doesNotMatch(item, /Catalog proxy/)
  if (!row.aggregator) assert.doesNotMatch(item, /Catalog aggregator/)
  if (row.contract_version == null) assert.doesNotMatch(item, /Catalog contract version/)
  const networkCatalog = page(`/feeds/${row.network}`)
  assert.match(networkCatalog, catalogMarkClaim)
  assert.match(networkCatalog, /Added or changed in the later snapshot/)
  assert.match(networkCatalog, new RegExp(`${row.network}/${row.path}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  if (row.proxy) assert.match(networkCatalog, new RegExp(row.proxy))
  if (row.aggregator) assert.match(networkCatalog, new RegExp(row.aggregator))
  if (row.svr_proxy) assert.match(networkCatalog, new RegExp(row.svr_proxy))
  if (row.contract_version != null) assert.match(networkCatalog, new RegExp(`Catalog contract version ${row.contract_version}`))
  const networkItem = networkCatalog.match(new RegExp(`<li>${`${row.network}/${row.path}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?<\\/li>`))?.[0]
  assert.ok(networkItem, `network mark item ${row.network}/${row.path}`)
  if (!row.svr_proxy) assert.doesNotMatch(networkItem, /Catalog SVR proxy/)
}
for (const row of [...mainnetDiff.added, ...mainnetDiff.changed, ...mainnetDiff.absent]) {
  const feed = mainnetNetworks[row.network]?.feeds?.[row.path]
  if (feed && isFeedVisible(feed)) continue
  const escaped = `${row.network}/${row.path}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  assert.doesNotMatch(catalog, new RegExp(`<li>${escaped}<`))
  if (Object.hasOwn(mainnetNetworks, row.network)) {
    assert.doesNotMatch(page(`/feeds/${encodeURIComponent(row.network)}`), new RegExp(`<li>${escaped}<`))
  }
}
const markedNetworks = new Set(visibleMainnetMarked.map(row => row.network))
for (const chain of Object.keys(mainnetNetworks)) {
  if (markedNetworks.has(chain)) continue
  const networkCatalog = page(`/feeds/${encodeURIComponent(chain)}`)
  assert.doesNotMatch(networkCatalog, /Added or changed in the later snapshot/)
  for (const row of visibleMainnetMarked) {
    assert.doesNotMatch(networkCatalog, new RegExp(`${row.network}/${row.path}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  }
}
const testnetDiff = catalogDiff.testnet
const testnetMarked = [...(testnetDiff?.added || []), ...(testnetDiff?.changed || [])]
for (const file of ['registry_testnet.json']) {
  const testnetNetworks = JSON.parse(read(`data/${file}`)).networks
  for (const chain of Object.keys(testnetNetworks)) {
    const networkCatalog = page(`/feeds/${encodeURIComponent(chain)}`)
    for (const row of visibleMainnetMarked) {
      assert.doesNotMatch(networkCatalog, new RegExp(`${row.network}/${row.path}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), `mainnet mark on testnet ${chain}`)
    }
    const chainMarks = testnetMarked.filter(row => row.network === chain)
    if (!chainMarks.length) {
      assert.doesNotMatch(networkCatalog, /Added or changed in the later snapshot/)
    }
  }
}
const unchangedNetwork = Object.keys(mainnetNetworks).find(chain => !markedNetworks.has(chain))
assert.ok(unchangedNetwork, 'Expected a mainnet network without visible catalog marks')
const unchangedCatalog = page(`/feeds/${encodeURIComponent(unchangedNetwork)}`)
assert.doesNotMatch(unchangedCatalog, catalogMarkClaim)
assert.doesNotMatch(unchangedCatalog, /Added or changed in the later snapshot/)
assert.doesNotMatch(unchangedCatalog, /name="description" content="[^"]*Later-snapshot adds and edits are marked with identity fields/)
assertMetaLength(`/feeds/${encodeURIComponent(unchangedNetwork)}`, unchangedCatalog)
for (const row of visibleMainnetMarked) {
  assertMetaLength(`/feeds/${encodeURIComponent(row.network)}`, page(`/feeds/${encodeURIComponent(row.network)}`))
}
const oracles = page('/security/oracles')
assert.match(oracles, /name="description" content="Filter Chainlink Data Feeds by network, product and lifecycle. Find the feed path and proxy. Later-snapshot adds and edits show identity fields."/)
assert.match(oracles, /Later-snapshot adds and edits show identity fields/)
assert.match(oracles, /Added or changed in the later snapshot/)
assertMetaLength('/security/oracles', oracles)
for (const row of [...catalogDiff.mainnet.added, ...catalogDiff.mainnet.changed]) {
  assert.match(oracles, new RegExp(`${row.network}/${row.path}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  if (row.proxy) assert.match(oracles, new RegExp(row.proxy))
  if (row.aggregator) assert.match(oracles, new RegExp(row.aggregator))
  if (row.svr_proxy) assert.match(oracles, new RegExp(row.svr_proxy))
  if (row.contract_version != null) assert.match(oracles, new RegExp(`Catalog contract version ${row.contract_version}`))
}
const changes = page('/security/changes')
assert.match(changes, /name="description" content="Review added, absent and changed Chainlink catalog entries between the last two approved snapshots, including catalog identity fields. No live reads."/)
assertMetaLength('/security/changes', changes)
assert.match(changes, new RegExp(mainnetDiff.before.revision))
assert.match(changes, new RegExp(mainnetDiff.after.revision))
assert.match(changes, /not proof of shutdown/)
assert.match(changes, /including catalog identity fields/)
assert.match(changes, /Added · /)
assert.match(changes, /Absent from the later snapshot · /)
assert.match(changes, /Changed fields · /)
for (const row of [...mainnetDiff.added, ...mainnetDiff.absent, ...mainnetDiff.changed]) {
  assert.match(changes, new RegExp(`${row.network}/${row.path}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  if (row.proxy) assert.match(changes, new RegExp(row.proxy))
  if (row.aggregator) assert.match(changes, new RegExp(row.aggregator))
  if (row.svr_proxy) assert.match(changes, new RegExp(row.svr_proxy))
  if (row.contract_version != null) assert.match(changes, new RegExp(`Catalog contract version ${row.contract_version}`))
}
let checked = 0
for (const file of ['registry.json', 'registry_testnet.json']) {
  const registry = JSON.parse(read(`data/${file}`))
  const { networks } = registry
  let total = 0
  let visible = 0
  for (const [chain, network] of Object.entries(networks)) {
    const entries = Object.entries(network.feeds)
    let listed = 0
    const path = `/feeds/${encodeURIComponent(chain)}`

    for (const [slug, feed] of entries) {
      const route = `${path}/${encodeURIComponent(slug)}`
      if (!isFeedVisible(feed)) {
        assert.ok(!existsSync(join(dist, decodeURIComponent(route), 'index.html')), `Hidden feed: ${route}`)
        continue
      }
      const html = page(route)
      assert.doesNotMatch(html, /live Chainlink [^<]*price feed|\b(?:null|undefined)(?: seconds|%|<)/i, route)
      const heartbeat = feed.heartbeat > 0 ? `${feed.heartbeat} seconds` : 'Unknown'
      assert.equal(html.match(/>Heartbeat<\/dt>\s*<dd[^>]*>([^<]*)<\/dd>/)?.[1], heartbeat, `Heartbeat: ${route}`)
      assert.equal(html.match(/>Aggregator<\/dt>\s*<dd[^>]*>([^<]*)<\/dd>/)?.[1], feed.aggregator || 'Unknown', `Aggregator: ${route}`)
      assert.equal(html.match(/>Contract Version<\/dt>\s*<dd[^>]*>([^<]*)<\/dd>/)?.[1], String(feed.contract_version ?? 'Unknown'), `Contract version: ${route}`)
      const changeFacts = catalogChangeFacts(catalogDiff, registry.environment, chain, slug)
      const fact = label => changeFacts.find(([name]) => name === label)?.[1] ?? null
      assert.equal(html.match(/>Catalog change<\/dt>\s*<dd[^>]*>([^<]*)<\/dd>/)?.[1] ?? null, fact('Catalog change'), `Catalog change: ${route}`)
      assert.equal(html.match(/>Catalog proxy<\/dt>\s*<dd[^>]*>([^<]*)<\/dd>/)?.[1] ?? null, fact('Catalog proxy'), `Catalog proxy: ${route}`)
      assert.equal(html.match(/>Catalog aggregator<\/dt>\s*<dd[^>]*>([^<]*)<\/dd>/)?.[1] ?? null, fact('Catalog aggregator'), `Catalog aggregator: ${route}`)
      assert.equal(html.match(/>Catalog SVR proxy<\/dt>\s*<dd[^>]*>([^<]*)<\/dd>/)?.[1] ?? null, fact('Catalog SVR proxy'), `Catalog SVR proxy: ${route}`)
      assert.equal(html.match(/>Catalog contract version<\/dt>\s*<dd[^>]*>([^<]*)<\/dd>/)?.[1] ?? null, fact('Catalog contract version'), `Catalog contract version: ${route}`)
      assert.equal(html.match(/>Catalog field edits<\/dt>\s*<dd[^>]*>([^<]*)<\/dd>/)?.[1] ?? null, fact('Catalog field edits'), `Catalog field edits: ${route}`)
      const data = JSON.parse(html.match(/<script id="jsonld-seo"[^>]*>(.*?)<\/script>/s)?.[1] ?? 'null')
      assert.equal(data?.['@type'], 'DataFeed', route)
      assert.equal(data.url, origin + route, route)
      assert.equal(data.identifier, feed.address, route)
      listed++
    }
    assert.ok(page(path).includes(`${listed} of ${entries.length} catalog entries`), `Coverage: ${path}`)
    total += entries.length
    visible += listed
  }
  checked += visible
  if (file === 'registry.json') {
    const coverage = `${visible.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} catalog entries`
    assert.ok(home.includes(coverage) && catalog.includes(coverage), `Mainnet coverage: ${coverage}`)
  }
}
assert.ok(checked > 0, 'No visible feed pages checked')

const full = read('llms-full.txt')
assert.doesNotMatch(full, overclaim)
assert.doesNotMatch(full, /disallowed in robots\.txt/i)
assert.match(full, /\/security\/changes/)
assert.match(full, /\/security\/review/)
assert.match(full, /Later-snapshot adds and edits are marked with identity fields/)
assert.match(full, /catalog proxy, aggregator, SVR proxy when present, and contract version/)
assert.match(full, /later-snapshot catalog edit and catalog identity fields/)
assert.match(full, /The feed catalog lists active and deprecating entries by network. Later-snapshot adds and edits are marked with identity fields/)
assert.match(full, /catalog identity fields on the changes page, feed catalog, oracle catalog and matching feed pages/)
assert.doesNotMatch(read('llms.txt'), overclaim)
assert.match(read('llms.txt'), /https:\/\/www\.linknodes\.io\/security\/changes/)
assert.match(read('llms.txt'), /https:\/\/www\.linknodes\.io\/security\/review/)
assert.match(read('llms.txt'), /https:\/\/www\.linknodes\.io\/feeds\): Search active and deprecating feeds by network. Later-snapshot adds and edits are marked with identity fields/)
assert.match(read('llms.txt'), /https:\/\/www\.linknodes\.io\/security\/oracles\): Browse all lifecycle states by chain and product without polling feeds. Later-snapshot adds and edits are marked with identity fields/)
assert.match(read('llms.txt'), /including catalog identity fields/)
assert.match(read('llms.txt'), /offline catalog changes and limitations/)
console.log(`Prerender checks passed for ${checked} feeds, catalog, security, product and discovery pages.`)
