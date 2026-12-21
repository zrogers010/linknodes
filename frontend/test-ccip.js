// node --experimental-strip-types test-ccip.js
import assert from 'node:assert/strict'
import test from 'node:test'
import mainnet from './data/ccip_registry.json' with { type: 'json' }
import testnet from './data/ccip_registry_testnet.json' with { type: 'json' }
import { defaultLanePath, laneEnvironment, matchesLane, supportsLane } from './src/ccip.ts'

test('every advertised lane resolves to its own environment and directed endpoints', () => {
  for (const registry of [mainnet, testnet]) {
    const { environment, networks } = registry
    const [, , , start, end] = defaultLanePath(environment).split('/')
    assert.ok(supportsLane(registry, start, end))
    for (const [source, network] of Object.entries(networks)) {
      for (const dest of network.supports) {
        assert.equal(laneEnvironment(source, dest), environment)
        assert.ok(matchesLane(registry, source, dest, {
          success: true,
          source: { ...network, network: source },
          destination: { ...networks[dest], network: dest },
        }), `${source} → ${dest}`)
      }
    }
  }
})

test('unknown, mixed, unsupported or wrong-environment endpoints cannot produce a lane', () => {
  assert.equal(laneEnvironment('sepolia', 'arbitrum-sepolia'), 'testnet')
  assert.equal(supportsLane(mainnet, 'sepolia', 'arbitrum-sepolia'), false)
  assert.equal(supportsLane(testnet, 'sepolia', 'arbitrum'), false)
  assert.equal(supportsLane(mainnet, 'constructor', 'arbitrum'), false)
  const unsupported = { ...mainnet.networks.ethereum, supports: [] }
  assert.equal(supportsLane({ ...mainnet, networks: { ...mainnet.networks, ethereum: unsupported } }, 'ethereum', 'arbitrum'), false)
})

test('reject stale or mismatched responses before showing addresses or code', () => {
  const source = { ...testnet.networks.sepolia, network: 'sepolia' }
  const destination = { ...testnet.networks['arbitrum-sepolia'], network: 'arbitrum-sepolia' }
  const lane = { success: true, source, destination }
  const matches = data => matchesLane(testnet, 'sepolia', 'arbitrum-sepolia', data)
  assert.equal(matches(lane), true)
  assert.equal(matches({ ...lane, source: destination, destination: source }), false)
  for (const key of ['source', 'destination']) {
    assert.equal(matches({ ...lane, [key]: null }), false)
    for (const field of ['network', 'label', 'chain_id', 'chain_selector', 'router']) {
      assert.equal(matches({ ...lane, [key]: { ...lane[key], [field]: mainnet.networks.ethereum[field] } }), false)
    }
  }
})
