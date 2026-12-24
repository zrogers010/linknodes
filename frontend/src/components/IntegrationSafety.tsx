import type { Environment, FeedMeta } from '../types'
import { integrationSafety } from '../security/integrationSafety'

export function IntegrationSafety({
  environment, network, chainId, feed, today,
}: {
  environment: Environment
  network: string
  chainId: number
  feed: FeedMeta
  today: string
}) {
  const items = integrationSafety({ environment, network, chainId, feed, today })
  return (
    <section aria-labelledby="integration-safety" className="space-y-4 rounded-2xl border border-ink-700 bg-ink-900 p-4 text-sm leading-6 sm:p-6">
      <header>
        <h2 id="integration-safety" className="text-lg font-bold text-white">Integration safety</h2>
        <p className="mt-2 text-slate-300">
          Catalog guidance for this exact selection. This is not a health observation, audit or safety rating.
          Choose application limits and test failure handling before relying on the feed.
        </p>
      </header>
      <ol className="space-y-3">
        {items.map(item => (
          <li key={item.id} className="rounded-lg bg-ink-950 p-3">
            <h3 className="font-semibold text-white">{item.title}</h3>
            <p className="mt-1 text-slate-300">{item.body}</p>
            {item.reference && (
              <a className="mt-2 inline-block text-accent-300 hover:underline" href={item.reference.url}
                target="_blank" rel="noopener noreferrer">
                {item.reference.label} ↗
              </a>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
