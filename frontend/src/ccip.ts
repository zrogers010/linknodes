import testnet from '../data/ccip_registry_testnet.json' with { type: 'json' }
import type { Environment } from './types'

// CCIP and Data Feeds have different network sets. Use the same testnet
// directory as prerender, then require both endpoints in the API registry.
export function laneEnvironment(source: string, dest: string): Environment {
  return Object.hasOwn(testnet.networks, source) && Object.hasOwn(testnet.networks, dest)
    ? 'testnet' : 'mainnet'
}

export function defaultLanePath(environment: Environment) {
  return environment === 'testnet'
    ? '/products/ccip/sepolia/arbitrum-sepolia'
    : '/products/ccip/ethereum/arbitrum'
}

interface Network {
  label: string
  chain_id: number
  chain_selector: string
  router: string
  rmn_proxy?: string
  native_fee_token?: string
  explorer: string
  rpc_urls: string[]
}

export interface CCIPRegistry {
  environment: Environment
  networks: Record<string, Network & { supports: string[] }>
}

export interface LaneData {
  success: boolean
  source: Network & { network: string }
  destination: Network & { network: string }
}

export function supportsLane(registry: CCIPRegistry, source: string, dest: string) {
  return registry.environment === laneEnvironment(source, dest)
    && Object.hasOwn(registry.networks, source) && Object.hasOwn(registry.networks, dest)
    && Array.isArray(registry.networks[source]?.supports)
    && registry.networks[source].supports.includes(dest)
}

// The legacy API can search another environment. Don't show or copy a
// response whose directed endpoints differ from the selected registry.
export function matchesLane(registry: CCIPRegistry, source: string, dest: string, data: LaneData) {
  function matches(endpoint: LaneData['source'], slug: string) {
    const expected = registry.networks[slug]
    return endpoint?.network === slug && endpoint.label === expected.label
      && Number.isSafeInteger(endpoint.chain_id) && endpoint.chain_id === expected.chain_id
      && typeof endpoint.chain_selector === 'string' && /^\d+$/.test(endpoint.chain_selector)
      && /^0x[0-9a-f]{40}$/i.test(endpoint.router)
      && endpoint.chain_selector === expected.chain_selector && endpoint.router === expected.router
  }
  return data?.success === true && supportsLane(registry, source, dest)
    && matches(data.source, source) && matches(data.destination, dest)
}
