import type { Environment, Registry } from '../types'
import { registryRevision } from './feedHealth'

export interface Catalog {
  registry: Registry
  revision: string | null
}

async function loadRegistry(environment: Environment, signal: AbortSignal, withRevision: boolean): Promise<Catalog> {
  const url = environment === 'mainnet' ? '/data/registry.json' : '/data/registry_testnet.json'
  const response = await fetch(url, { signal, cache: withRevision ? 'no-cache' : 'default' })
  if (!response.ok) throw new Error(`${url} failed: HTTP ${response.status}`)
  const bytes = await response.arrayBuffer()
  const registry: Registry = JSON.parse(new TextDecoder().decode(bytes))
  if (registry.environment !== environment || !registry.networks) throw new Error(`Invalid ${environment} catalog`)
  return { registry, revision: withRevision ? await registryRevision(bytes) : null }
}

// Always load both public snapshots, independent of any worksheet selections.
export async function loadCatalogs(signal: AbortSignal, withRevision: boolean) {
  const [mainnet, testnet] = await Promise.all([
    loadRegistry('mainnet', signal, withRevision),
    loadRegistry('testnet', signal, withRevision),
  ])
  return { mainnet, testnet }
}
