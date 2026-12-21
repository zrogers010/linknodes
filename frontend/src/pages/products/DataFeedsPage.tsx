import { Link } from 'react-router-dom'
import { ProductLayout } from '../../components/ProductLayout'
import { catalogLink } from '../../security/feedHealth'
import { SandboxPage } from '../SandboxPage'
import { SEO } from '../../components/SEO'
import { ChartBarIcon } from '../../components/icons/Icon'
import type { Registry } from '../../types'

export function DataFeedsPage({ registry }: { registry: Registry }) {
  return (
    <>
      <SEO 
        title="Data Feeds — Live Chainlink Price Oracle Sandbox"
        description="Query Chainlink Data Feeds, inspect historical rounds and compare update settings across networks."
        path="/products/data-feeds"
      />
      <ProductLayout
        icon={ChartBarIcon}
        title="Data Feeds"
        tagline="Price oracle sandbox"
        status="live"
        description={
          <>
            Browse feed metadata and query current or historical rounds.{' '}
            <Link className="text-accent-300 hover:underline" to={catalogLink('/security/oracles', registry.environment)}>Explore feed health</Link>
          </>
        }
      >
        <SandboxPage registry={registry} />
      </ProductLayout>
    </>
  )
}
