import { Link } from 'react-router-dom'
import { useEnvironment } from '../EnvironmentContext'
import { catalogLink, utc } from '../security/feedHealth'
import type { HealthCheck, HealthReport } from '../types'

const outcomeLabels = {
  observed: 'Observed', attention: 'Attention', unavailable: 'Unavailable',
  unknown: 'Unknown', not_applicable: 'Not applicable', not_evaluated: 'Not evaluated',
}

const reasons: Record<string, string> = {
  within_expectation: 'Age at the reference block was within the update limit.',
  older_than_expectation: 'Update age exceeded the limit. Check the source before relying on this answer.',
  observation_expired: 'The reference is too old for a freshness decision. Retry for a newer reference.',
  valid_timestamp: 'The update time was valid against the reference clock.',
  future_updated_at: 'The update was later than the clock reference. Verify the block and timestamp.',
  within_value_domain: 'The answer matches the configured value domain and scale.',
  nonpositive_price: 'A positive price was expected. Do not use this answer as a positive price.',
  decimals_mismatch: 'The proxy and catalog decimals differ. Verify the scale before converting.',
  missing_policy: 'No applicable policy. Check the product, units and schedule independently.',
  session_calendar_unsupported: 'Session calendars are not evaluated.',
  unknown_schedule: 'The catalog does not confirm an always-on schedule.',
  not_observed: 'No round was read. This selection may not have a supported profile.',
  rpc_timeout: 'The provider timed out. Wait before retrying.',
  rpc_rate_limited: 'The provider limited requests. Wait before retrying.',
  rpc_unavailable: 'No provider response was available. Try again later.',
  provider_chain_mismatch: 'The provider did not confirm the expected chain. No round was accepted.',
  block_changed: 'The reference block changed during collection. Retry for a consistent observation.',
  inactive: 'The shutdown date has passed. No read was requested.',
}

function CheckResult({ label, check }: { label: string; check: HealthCheck }) {
  return (
    <li className="rounded-lg bg-ink-950 p-3">
      <h3 className="font-semibold text-white">{label} · <span className={check.outcome === 'attention' ? 'text-amber-300' : 'text-slate-300'}>
        {outcomeLabels[check.outcome] ?? 'Unknown'}
      </span></h3>
      <p className="mt-1 text-slate-300">{reasons[check.reason] || check.reason.replaceAll('_', ' ')}</p>
      <p className="mt-2 font-mono text-xs text-slate-400">{check.rule_id} v{check.rule_version} · {check.reason}</p>
    </li>
  )
}

function seconds(value: number | null) {
  return value === null ? 'Unknown' : `${value} s`
}

export function FeedHealth({ report, retry }: { report: HealthReport; retry: () => void }) {
  const { identity, observation, policy, timestamp, freshness, value } = report
  const read = typeof observation === 'object' ? observation : null
  const { environment } = useEnvironment()
  const canRetry = !!identity.target && observation !== null
  return (
    <section aria-labelledby="health" className="space-y-4 rounded-2xl border border-ink-700 bg-ink-900 p-4 text-sm leading-6 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="health" className="text-lg font-bold text-white">Health &amp; integration checks</h2>
        {canRetry && <button onClick={retry} className="rounded-lg border border-ink-600 px-4 py-2 text-accent-300 hover:bg-ink-800">
          {read ? 'Refresh report' : 'Retry read'}
        </button>}
      </header>
      <p role="status" className="text-slate-300">
        {identity.target ? 'Exact registry match' : `No resolved target: ${identity.reason.replaceAll('_', ' ')}`}
        {' · '}Evaluated {utc(report.evaluated_at_s)}
      </p>
      {!read && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-amber-200">
          <p>{observation ? 'Read unavailable' : 'Not observed'} · {reasons[freshness.reason] || freshness.reason.replaceAll('_', ' ')}</p>
          <p className="mt-1 text-xs">Timestamp, freshness and value: {outcomeLabels[freshness.outcome]} · {freshness.reason}</p>
        </div>
      )}
      {read && (
        <>
          <div>
            <p className="text-xs text-slate-400">Latest round · {read.round_id}</p>
            <p className="mt-1 font-mono text-xl font-semibold text-white sm:text-2xl">
              {value.decimal_text !== null && policy
                ? `${value.decimal_text} ${policy.quote} per ${policy.base}`
                : 'Scaled value unknown'}
            </p>
            <p className="mt-1 text-slate-300">Raw integer: <code>{read.raw_integer}</code> · Read decimals: {read.decimals ?? 'Unknown'}</p>
          </div>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 [&_dt]:text-xs [&_dt]:text-slate-400">
            <div><dt>Round started</dt><dd>{utc(read.started_at_s)}</dd></div>
            <div><dt>Updated</dt><dd>{utc(read.updated_at_s)}</dd></div>
            <div><dt>Observed</dt><dd>{utc(read.observed_at_s)}</dd></div>
            <div><dt>Clock · {timestamp.clock?.replaceAll('_', ' ') ?? 'unknown'}</dt><dd>{utc(timestamp.reference_s)}</dd></div>
            <div><dt>Update age at reference</dt><dd>{seconds(timestamp.age_s)}</dd></div>
            <div><dt>Observation age at evaluation</dt><dd>{seconds(report.cache_age_s)}</dd></div>
          </dl>
          <p className="text-xs text-slate-400">Provider {read.provider_id} · Chain ID {read.observed_chain_id} · {read.pinned_block
            ? `Pinned by number to block ${read.pinned_block.number} (${utc(read.pinned_block.timestamp_s)})` : 'No pinned block'}</p>
        </>
      )}
      <div className="border-t border-ink-700 pt-3">
        {policy ? (
          <>
            <p>{policy.policy_id} v{policy.version} · {policy.profile.replaceAll('_', ' ')} · {policy.base} / {policy.quote}</p>
            <p className="text-slate-300">
              {freshness.limit_s === null ? 'Freshness not evaluated.' : `Freshness limit: ${seconds(freshness.limit_s)}.`}
              {' '}Catalog heartbeat: {seconds(report.metadata?.heartbeat_s ?? null)}. Configured tolerance: {seconds(policy.tolerance_s)}.
              {' '}Maximum observation age: {seconds(policy.max_observation_age_s)}.
            </p>
          </>
        ) : <p>No applicable policy. Only confirmed always-on positive prices are covered.</p>}
      </div>
      {read && (
        <ul className="grid gap-2 md:grid-cols-3">
          <CheckResult label="Timestamp" check={timestamp} />
          <CheckResult label="Freshness" check={freshness} />
          <CheckResult label="Value" check={value} />
        </ul>
      )}
      <p className="text-slate-400">One snapshot, not monitoring. A response may reuse evidence for 5 seconds. This does not check your consumer or sequencer recovery.{' '}
        <Link className="text-accent-300 hover:underline" to={catalogLink('/security/methodology', environment)}>Methodology →</Link>
      </p>
    </section>
  )
}
