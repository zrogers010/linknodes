import { Link, NavLink } from 'react-router-dom'
import { PageLayout } from '../components/PageLayout'
import { SEO } from '../components/SEO'
import { useEnvironment } from '../EnvironmentContext'
import { catalogLink, lifecycle, utc } from '../security/feedHealth'
import { securityPages } from '../security/metadata.js'

export function SecurityNav() {
  const { environment } = useEnvironment()
  return (
    <nav aria-label="Security" className="mb-6 flex flex-wrap gap-x-5 border-b border-ink-700 text-sm">
      {Object.values(securityPages).map(({ path, label }) => (
        <NavLink key={path} end reloadDocument={path === securityPages.review.path}
          to={path === securityPages.review.path ? path : catalogLink(path, environment)}
          className={({ isActive }) => `border-b-2 py-3 ${isActive ? 'border-accent-400 text-accent-300' : 'border-transparent text-slate-400 hover:text-white'}`}>
          {label}
        </NavLink>
      ))}
    </nav>
  )
}

export function SecurityPage() {
  const { registry, environment, healthEnabled, revision } = useEnvironment()
  if (!registry) return null
  const networks = Object.values(registry.networks)
  const feeds = networks.flatMap(net => Object.values(net.feeds))
  const today = new Date().toISOString().slice(0, 10)
  const visible = feeds.filter(feed => ['active', 'deprecating'].includes(lifecycle(feed, today)))
  const example = environment === 'mainnet' ? 'ethereum' : 'sepolia'
  return (
    <PageLayout>
      <SEO {...securityPages.hub} />
      <div className="mx-auto max-w-5xl space-y-6 text-sm leading-6 text-slate-300">
        <SecurityNav />
        <header>
          <h1 className="text-3xl font-bold tracking-tight text-white">Security</h1>
          <p className="mt-2 max-w-2xl text-base">Start with the proxy your contract will use. Check its network, units and update schedule before choosing how to handle late or unexpected answers.</p>
        </header>
        <section className="rounded-2xl border border-ink-700 bg-ink-900 p-5 sm:p-7">
          <h2 className="text-xs font-semibold uppercase tracking-widest text-accent-300">{environment} catalog · {networks.length} networks</h2>
          <p className="my-2 text-xl font-semibold text-white">{visible.length.toLocaleString()} of {feeds.length.toLocaleString()} entries active or deprecating</p>
          <p>Generated {utc(registry.generated_at)}. Counts exclude past or indeterminate shutdowns from the visible total as of {today} UTC. They do not count recent reads.</p>
          <p className="mt-2 break-all text-xs text-slate-400">
            {revision ? <>Catalog revision <code>{revision}</code></> : 'Catalog revision unavailable.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
            <Link className="rounded-lg bg-accent-600 px-4 py-2 font-semibold text-white hover:bg-accent-500" to={catalogLink('/security/oracles', environment)}>Browse oracles →</Link>
            {registry.networks[example]?.feeds['eth-usd'] && (
              <Link className="text-accent-300 hover:underline" to={catalogLink(`/feeds/${example}/eth-usd`, environment)}>Inspect ETH / USD on {registry.networks[example].label} →</Link>
            )}
          </div>
        </section>
        <div className="grid gap-6 sm:grid-cols-2">
          <section>
            <h2 className="mb-2 text-base font-semibold text-white">What was read?</h2>
            <p>{healthEnabled && revision
              ? 'Opening a listed pilot feed requests one latest-round report. Other feeds keep the standard lookup. No reads run on this page or the list.'
              : 'Health observations are unavailable in this view. The catalog still shows lifecycle and update settings. A standard price lookup is not a health check.'}</p>
          </section>
          <section>
            <h2 className="mb-2 text-base font-semibold text-white">What still needs review?</h2>
            <p>One observation cannot verify your consumer. Choose application limits, check L2 sequencer requirements and test failure handling.</p>
            <a className="mt-2 block text-accent-300 hover:underline" href={securityPages.review.path}>Start a local integration worksheet →</a>
            <Link className="mt-2 inline-block text-accent-300 hover:underline" to={catalogLink('/security/methodology', environment)}>Read the methodology →</Link>
            <Link className="mt-2 block text-accent-300 hover:underline" to={catalogLink('/security/changes', environment)}>Review catalog changes →</Link>
          </section>
        </div>
      </div>
    </PageLayout>
  )
}

export function MethodologyPage() {
  const { environment, healthEnabled, revision } = useEnvironment()
  return (
    <PageLayout>
      <SEO {...securityPages.methodology} />
      <article className="mx-auto max-w-3xl space-y-6 text-sm leading-6 text-slate-300 [&_a]:text-accent-300 [&_a:hover]:underline [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-white">
        <SecurityNav />
        <header>
          <h1 className="text-2xl font-bold text-white">Feed health methodology</h1>
          <p className="mt-2">One point-in-time observation, not a security rating, audit or monitoring service. {(!healthEnabled || !revision) && 'This view has no health observations enabled.'}</p>
        </header>
        <section>
          <h2>Catalog identity and lifecycle</h2>
          <p>The <a href="https://docs.chain.link/data-feeds/price-feeds/addresses">Chainlink Reference Data Directory</a> supplies the catalog. Generation time is not retrieval time. Matching requires the same environment, network, chain ID, case-sensitive path, proxy and file revision. A base feed and a Smart Value Recapture (SVR) variant are distinct.</p>
          <p className="mt-2">Shutdown dates before today in UTC are inactive. Today, future dates or a deprecating category mean deprecating. Missing evidence stays unknown. A pricing-risk category says nothing about the latest round.</p>
        </section>
        <section>
          <h2>Catalog changes</h2>
          <p>The <Link to={catalogLink('/security/changes', environment)}>catalog changes</Link> page compares the last two approved {environment} snapshots. It lists added entries, entries absent from the later snapshot, and changed fields. The comparison uses the published catalog files and makes no live reads.</p>
          <p className="mt-2">Each listed entry includes the catalog proxy, aggregator, SVR proxy when present, and contract version from the relevant snapshot. Added and changed rows use the later snapshot. Absent rows use the earlier snapshot.</p>
          <p className="mt-2">A difference is a catalog edit between snapshots, not an on-chain effective time. Absence is not proof of shutdown. The <Link to={catalogLink('/feeds', environment)}>feed catalog</Link> and <Link to={catalogLink('/security/oracles', environment)}>oracle catalog</Link> mark added and changed entries from the later snapshot and show those catalog identity fields. A matching feed page shows the same catalog edit and those catalog identity fields when the later snapshot still lists that path.</p>
        </section>
        <section>
          <h2>Round evidence · version 1</h2>
          <p>Where enabled, the service checks the provider chain and reads the latest round at a specific block number. The reference is that block’s timestamp, not your device clock. A block number does not guarantee finality. Cached reads may be reused for five seconds without advancing observation time.</p>
          <p className="mt-2">For confirmed always-on positive prices, compare the block time minus <code>updatedAt</code> against the catalog heartbeat plus the service’s configured tolerance. Equality is within expectation. The report shows the tolerance and the policy’s separate maximum observation age. A reference that is too old leaves freshness unknown.</p>
          <p className="mt-2">The answer must be positive with matching units and decimals. Raw integers and scaled answers are shown as exact text. We do not infer trading calendars, evaluate historical freshness or check sequencer recovery. See the <a href="https://docs.chain.link/data-feeds/api-reference">proxy reference</a> and <a href="https://docs.chain.link/data-feeds/selecting-data-feeds">feed selection guide</a>.</p>
        </section>
        <section>
          <h2>Interpreting results</h2>
          <p>Observed means a condition was measured; attention means it differed from the stated expectation. Unknown means evidence was insufficient. Unavailable means a read failed. Not applicable and not evaluated identify skipped checks. Not observed means no round evidence is available here.</p>
          <p className="mt-2">Verify assumptions independently. A heartbeat is not a delivery guarantee or a recommended limit for your application.</p>
        </section>
        <section>
          <h2>Checking discrepancies</h2>
          <p>Compare the network, feed path and proxy in the <Link to={catalogLink('/security/oracles', environment)}>oracle catalog</Link> with the Chainlink directory and block explorer. If they differ, record the catalog revision and UTC time. Never share private code, keys or RPC URLs.</p>
        </section>
      </article>
    </PageLayout>
  )
}
