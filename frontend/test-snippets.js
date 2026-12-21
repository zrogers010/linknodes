// Run with Node 22: node --experimental-strip-types test-snippets.js
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { buildSnippet } from './src/snippets.ts'
import { emit, examples } from './snippet-fixtures.js'

const languages = ['solidity', 'javascript', 'python', 'curl']

for (const lang of languages) {
  test(`${lang}: chain, product and time assumptions travel with copied code`, () => {
    const [l1, l2, testnet, session, unknown] = Object.values(examples).map(input => emit(lang, input))
    for (const code of [l1, l2, testnet, session, unknown]) {
      assert.match(code, /Educational read only/)
      assert.match(code, /Reference Data Directory. Generated: 2026-12-06T13:18:25.000Z/)
      if (lang !== 'curl' && (code === l1 || code === l2)) {
        assert.match(code, /Stale price/)
        assert.match(code, /trusted application policy/)
      } else assert.match(code, /No freshness limit enforced/)
      assert.match(code, /latestRoundData\(\)/)
      assert.match(code, /decimals\(\)/)
      assert.doesNotMatch(code, /getRoundData|round_?id\s*-|Number\(raw\)|18\s*-|3600|GRACE_PERIOD|FdB631F5|marketClosed/i)
      if (lang === 'solidity') {
        assert.match(code, /external view returns \(int256 raw, uint8 decimals, uint256 updatedAt\)/)
        assert.match(code, /updatedAt > 0 && updatedAt <= block.timestamp/)
      } else {
        assert.match(code, /RPC_URL/)
      }
    }
    assert.match(l1, /mainnet ethereum \(1\) \/ asset-usd/)
    assert.match(l1, /USD per ASSET/)
    assert.match(l1, /heartbeat: 127s/)
    assert.doesNotMatch(l1, /sequencer/)
    assert.match(l2, /mainnet base \(8453\)/)
    assert.match(l2, /2{40}/)
    assert.match(testnet, /testnet arbitrum-sepolia \(421614\)/)
    for (const code of [l2, testnet]) assert.match(code, /L2 sequencer uptime and recovery grace not checked/)
    assert.match(session, /Session calendar unsupported/)
    assert.match(session, /Catalog labels only: base ASSET, quote USD/)
    assert.match(unknown, /heartbeat: unknown/)
    assert.match(unknown, /Catalog decimals unknown/)
    assert.match(unknown, /schedule unknown/)
    for (const code of [testnet, session, unknown]) assert.doesNotMatch(code, /positive/i)
    if (lang !== 'curl') {
      assert.match(l1, /Expected positive price/)
      assert.match(l1, /Unexpected decimals/)
      assert.doesNotMatch(unknown, /Unexpected decimals/)
    }
  })

  test(`${lang}: ambiguous products, missing configuration and unsafe text`, () => {
    for (const feed of [
      { product_type: 'Rate' }, { product_type: 'Proof of Reserve' },
      { attribute_type: 'exchange_rate' }, { attribute_type: 'realized_volatility' },
      { market_hours: 'NYSE' }, { market_hours: 'Forex' }, { base: null }, { quote: null },
    ]) {
      const code = emit(lang, { feed })
      assert.match(code, /Signed observation only/)
      assert.doesNotMatch(code, /positive/i)
    }
    const marker = '\nUNTRUSTED_TEXT'
    const prefix = ['python', 'curl'].includes(lang) ? /^# [^\n]+$/ : /^\/\/ [^\n]+$/
    for (const input of [
      { selection: marker }, { network: 'unknown' }, { network: '__proto__' },
      { chainId: 8453 }, { environment: 'testnet' }, { feed: { path: marker } },
      { feed: { address: '0x' + '0'.repeat(40) } }, { feed: { address: marker } },
      { feed: { status: 'shut_down' } }, { feed: { category: 'deprecating' } },
      { feed: { shutdown_date: 'not-a-date' } },
      { feed: { decimals: -1 } }, { feed: { decimals: 256 } }, { feed: { decimals: marker } },
    ]) {
      assert.match(emit(lang, input), prefix)
    }
    const feed = { name: marker, base: marker, path: 'example', status: 'active',
      address: '0x' + '1'.repeat(40), market_hours: marker, heartbeat: marker }
    const net = { label: marker, rpc_urls: [marker], chain_id: 1, feeds: { example: feed } }
    const registry = { environment: 'mainnet', networks: { ethereum: net } }
    const selection = { network: 'ethereum', feed: 'example' }
    const code = buildSnippet(registry, selection, lang)
    assert.match(code, /heartbeat: unknown/)
    assert.doesNotMatch(code, /UNTRUSTED_TEXT/)
    assert.doesNotMatch(emit(lang, { feed: { base: marker } }), /UNTRUSTED_TEXT|positive/)
    assert.match(emit(lang, { feed: { heartbeat: -17 } }), /heartbeat: unknown/)
    feed.path = 'sibling'
    assert.match(buildSnippet(registry, selection, lang), prefix)
  })
}

test('curl: shell syntax and raw signed result instructions, without invoking curl', () => {
  for (const input of Object.values(examples)) {
    const code = emit('curl', input)
    const check = spawnSync('sh', ['-n'], { input: code, encoding: 'utf8' })
    assert.equal(check.status, 0, check.stderr)
    const batch = JSON.parse(code.split("--data '")[1].slice(0, -1))
    assert.deepEqual(batch.map(x => x.method), ['eth_chainId', 'eth_call', 'eth_call'])
    assert.deepEqual(batch.slice(1).map(x => x.params[0].data), ['0x313ce567', '0xfeaf968c'])
    assert.equal(batch[1].params[0].to, batch[2].params[0].to)
    assert.ok(code.includes(`verify chain ID 0x${(input.chainId ?? 1).toString(16)}.`))
    assert.match(code, /two's complement/)
  }
})

// Run only our fixed examples, replacing library imports with local read-only stand-ins.
// No CLI source, live registry, network provider or external modules enter these checks.
for (const lang of ['javascript', 'python']) {
  test(`${lang}: exact decimal text, pinned block and rejected mismatches`, () => {
    const js = lang === 'javascript'
    function run(input, raw, d, expected, { chain = 1, updated = 99, error } = {}) {
      const source = emit(lang, input)
      const stub = js ? `
const ethers = {
  JsonRpcProvider: class {
    getNetwork() { return { chainId: ${chain}n } }
    getBlock() { return { number: 7, timestamp: 100 } }
  },
  Contract: class {
    latestRoundData({ blockTag }) { if (blockTag !== 7) throw Error(); return [1n, ${raw}n, 0n, ${updated}n, 1n] }
    decimals({ blockTag }) { if (blockTag !== 7) throw Error(); return ${d}n }
  }
};` : `
from types import SimpleNamespace
def result(value):
    def call(block_identifier):
        assert block_identifier == 7
        return value
    return SimpleNamespace(call=call)
class Web3:
    HTTPProvider = to_checksum_address = str
    def __init__(self, url):
        self.eth = SimpleNamespace(chain_id=${chain},
            get_block=lambda _: SimpleNamespace(number=7, timestamp=100),
            contract=lambda **kwargs: SimpleNamespace(functions=SimpleNamespace(
                latestRoundData=lambda: result((1, ${raw}, 0, ${updated}, 1)),
                decimals=lambda: result(${d}))))`
      const dependency = js ? 'import { ethers } from "ethers";' : 'from web3 import Web3'
      assert.ok(source.includes(dependency))
      const child = spawnSync(js ? process.execPath : 'python3', js ? ['--input-type=module'] : ['-I'], {
        input: source.replace(dependency, stub), encoding: 'utf8', timeout: 5000,
        env: { PATH: process.env.PATH, RPC_URL: 'offline', MAX_AGE_SECONDS: '1' },
      })
      if (error) {
        assert.notEqual(child.status, 0)
        assert.ok(child.stderr.includes(error), child.stderr)
      } else {
        assert.equal(child.status, 0, child.stderr)
        assert.ok(child.stdout.includes(js ? `text: '${expected}'` : `text: ${expected} `), child.stdout)
      }
    }
    run(examples.l1, 123456789n, 8, '1.23456789')
    run(examples.l2, 900719925474099312345678901234567890n, 18, '900719925474099312.345678901234567890', { chain: 8453 })
    run(examples.testnet, 0n, 0, '0', { chain: 421614 })
    run(examples.session, -1n, 8, '-0.00000001')
    run(examples.unknown, -1n, 255, '-0.' + '0'.repeat(254) + '1')
    run(examples.l1, 0n, 8, null, { error: 'Expected positive price' })
    run(examples.l1, 1n, 9, null, { error: 'Unexpected decimals' })
    run(examples.l1, 1n, 8, null, { chain: 10, error: 'Wrong chain' })
    run(examples.l1, 1n, 8, null, { updated: 98, error: 'Stale price' })
    for (const updated of [0, 101]) run(examples.l1, 1n, 8, null, { updated, error: 'Invalid update' })
  })
}
