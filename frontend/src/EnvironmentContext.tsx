import { createContext, useCallback, useContext, useState, useEffect } from 'react'
import type { ReactNode } from 'react'
import { matchPath, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { defaultLanePath, laneEnvironment } from './ccip'
import { registryRevision } from './security/feedHealth'
import type { Environment, ObservationSummary, Registry } from './types'

const healthEnabled = import.meta.env.VITE_FEED_HEALTH === '1'

interface Catalog {
  registry: Registry
  revision: string | null
}

interface EnvironmentContextType {
  environment: Environment
  setEnvironment: (env: Environment) => void
  invalidEnvironment: boolean
  registry: Registry | null
  registryError: string | null
  healthEnabled: boolean
  revision: string | null
  observations: ReadonlyMap<string, ObservationSummary>
  recordObservation: (key: string, summary: ObservationSummary | null) => void
}

const EnvironmentContext = createContext<EnvironmentContextType | null>(null)

export function useEnvironment() {
  const context = useContext(EnvironmentContext)
  if (!context) {
    throw new Error('useEnvironment must be used within EnvironmentProvider')
  }
  return context
}

async function loadRegistry(environment: Environment, signal: AbortSignal): Promise<Catalog> {
  const url = environment === 'mainnet' ? '/data/registry.json' : '/data/registry_testnet.json'
  const response = await fetch(url, { signal, cache: healthEnabled ? 'no-cache' : 'default' })
  if (!response.ok) {
    throw new Error(`${url} failed: HTTP ${response.status}`)
  }
  const bytes = await response.arrayBuffer()
  const registry: Registry = JSON.parse(new TextDecoder().decode(bytes))
  if (registry.environment !== environment || !registry.networks) throw new Error(`Invalid ${environment} catalog`)
  return { registry, revision: healthEnabled ? await registryRevision(bytes) : null }
}

export function EnvironmentProvider({ children }: { children: ReactNode }) {
  const [preferred, setPreferred] = useState<Environment>('mainnet')
  const [catalogs, setCatalogs] = useState<Record<Environment, Catalog> | null>(null)
  const [registryError, setRegistryError] = useState<string | null>(null)
  const [observations, setObservations] = useState(new Map<string, ObservationSummary>())
  const recordObservation = useCallback((key: string, summary: ObservationSummary | null) => {
    setObservations(previous => {
      const next = new Map(previous)
      if (summary) next.set(key, summary)
      else next.delete(key)
      return next
    })
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      loadRegistry('mainnet', controller.signal),
      loadRegistry('testnet', controller.signal),
    ])
      .then(([mainnet, testnet]) => {
        if (!controller.signal.aborted) setCatalogs({ mainnet, testnet })
      })
      .catch((e) => {
        if (!controller.signal.aborted) setRegistryError(String(e))
      })
    return () => controller.abort()
  }, [])

  // Resolve synchronously before mounting detail, including old bare testnet links.
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const isCatalog = /^\/(feeds|security)(\/|$)/.test(pathname)
  const isCcip = !!matchPath('/products/ccip/*', pathname)
  const lane = matchPath('/products/ccip/:source/:dest', pathname)?.params
  const laneEnv = lane?.source && lane.dest ? laneEnvironment(lane.source, lane.dest) : null
  const chain = matchPath('/feeds/:chain/*', pathname)?.params.chain
  const inferred = catalogs && chain && Object.hasOwn(catalogs.testnet.registry.networks, chain) &&
    !Object.hasOwn(catalogs.mainnet.registry.networks, chain) ? 'testnet' : 'mainnet'
  const requested = isCatalog || isCcip ? params.getAll('environment') : []
  const invalidEnvironment = requested.length > 1 || requested.some(env => env !== 'mainnet' && env !== 'testnet')
    || (!!laneEnv && requested.length === 1 && requested[0] !== laneEnv)
  const environment = requested[0] === 'testnet' || requested[0] === 'mainnet'
    ? requested[0] : laneEnv ?? (isCatalog ? inferred : preferred)
  const registry = catalogs?.[environment].registry ?? null
  const revision = catalogs?.[environment].revision ?? null

  useEffect(() => {
    if (registry && !invalidEnvironment) setPreferred(environment)
  }, [environment, registry, invalidEnvironment])

  function setEnvironment(env: Environment) {
    if (isCcip) {
      // Resolving a conflicting query in favor of the URL keeps the named lane.
      navigate(env === laneEnv ? pathname : defaultLanePath(env))
      return
    }
    if (!isCatalog) return setPreferred(env)
    const next = new URLSearchParams(params)
    next.set('environment', env)
    next.delete('network')
    next.delete('page')
    setParams(next)
  }

  return (
    <EnvironmentContext.Provider value={{
      environment, setEnvironment, invalidEnvironment, registry, registryError,
      healthEnabled, revision, observations, recordObservation,
    }}>
      {children}
    </EnvironmentContext.Provider>
  )
}
