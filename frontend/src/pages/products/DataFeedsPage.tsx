import { Link } from 'react-router-dom'
import { useEnvironment } from '../../EnvironmentContext'
import { ProductLayout } from '../../components/ProductLayout'
import { catalogLink } from '../../security/feedHealth'
import { SandboxPage } from '../SandboxPage'
import { SEO } from '../../components/SEO'
import { ChartBarIcon } from '../../components/icons/Icon'
import type { Registry } from '../../types'

export function DataFeedsPage({ registry }: { registry: Registry }) {
  const { healthEnabled, revision } = useEnvironment()
  return (
    <>
      <SEO 
        title="Data Feeds — Chainlink Oracle Sandbox"
        description="Query Chainlink Data Feeds, inspect historical rounds and compare update settings across networks."
        path="/products/data-feeds"
      />
      <ProductLayout
        icon={ChartBarIcon}
        title="Data Feeds"
        tagline="Oracle sandbox"
        status="live"
        description={
          <>
            Browse feed metadata and query current or historical rounds.{' '}
            <Link className="text-accent-300 hover:underline" to={catalogLink('/security/oracles', registry.environment)}>
              {healthEnabled && revision ? 'Explore feed health' : 'Browse the oracle catalog'}
            </Link>
          </>
        }
      >
        <SandboxPage registry={registry} />
      </ProductLayout>
    </>
  )
}
