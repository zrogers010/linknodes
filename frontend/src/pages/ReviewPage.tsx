import { useRef, useState } from 'react'
import type { Environment } from '../types'
import type { Catalog } from '../security/catalog'
import { fallbacks, initialChoices, purposes, resolveConfig, type Choices, type Configuration } from '../security/config'
import { checklist, formatWorksheet } from '../security/checklist'
import { utc } from '../security/feedHealth'

const field = 'mt-1 block min-h-11 w-full min-w-0 truncate rounded-lg border border-ink-600 bg-ink-950 px-3 text-sm text-white disabled:text-slate-500'
const panel = 'min-w-0 rounded-2xl border border-ink-700 bg-ink-900 p-5 sm:p-6'
const link = 'text-accent-300 hover:underline'

function download(json: string) {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'linknodes-worksheet.json'
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function Checklist({ config }: { config: Configuration }) {
  const [reviewed, setReviewed] = useState(new Set<string>())
  const [preview, setPreview] = useState(false)
  const { items, omissions } = checklist(config)
  const json = preview ? formatWorksheet(config, reviewed) : ''
  const { identity, catalog } = config

  function toggle(id: string) {
    const next = new Set(reviewed)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setReviewed(next)
    setPreview(false)
  }

  return (
    <div className="min-w-0 space-y-5">
      <section className={panel} aria-labelledby="review-title">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="review-title" className="text-lg font-semibold text-white">Integration checklist</h2>
          <span role="status" className="text-xs text-accent-300">{reviewed.size} of {items.length} reviewed by you</span>
        </div>
        <div className="my-4 rounded-lg bg-ink-950 p-4 text-xs leading-5 [overflow-wrap:anywhere]">
          <p className="font-mono text-white">{identity.environment} / {identity.network} / {identity.path}</p>
          <p className="font-mono">Chain {identity.chain_id} · {identity.proxy}</p>
          <p className="mt-2">Catalog generated {utc(catalog.generated_at_s)}</p>
          <p>Lifecycle: {catalog.lifecycle.replace('_', ' ')} as of {catalog.lifecycle_as_of_utc} UTC</p>
        </div>
        <p className="text-sm">Changing any selection clears your checkmarks and preview.</p>
        <ul className="divide-y divide-ink-700">
          {items.map(item => (
            <li key={item.id} className="py-4 last:pb-0">
              <label className="flex cursor-pointer items-start gap-3">
                <input type="checkbox" autoComplete="off" checked={reviewed.has(item.id)} onChange={() => toggle(item.id)}
                  className="mt-1 size-4 shrink-0 accent-accent-500" />
                <span><strong className="block font-semibold text-white">{item.title}</strong>{item.prompt}</span>
              </label>
              <a className={`${link} ml-7 inline-block py-1 text-xs`} href={item.reference.url}
                target="_blank" rel="noopener noreferrer">{item.reference.label} ↗</a>
            </li>
          ))}
        </ul>
      </section>
      <section className={panel}>
        <h2 className="text-base font-semibold text-white">What this leaves out</h2>
        <ul className="my-3 list-disc space-y-1 pl-5">{omissions.map(text => <li key={text}>{text}</li>)}</ul>
        <p>The file includes the public feed, policy choices and checkmarks. Downloads can remain on your device and in backups after reset.</p>
        <button className={`${link} mt-3 min-h-11 font-semibold`} aria-expanded={preview}
          onClick={() => setPreview(!preview)}>{preview ? 'Hide JSON preview' : 'Preview JSON'}</button>
        {preview && (
          <>
            <pre tabIndex={0} aria-label="JSON preview"
              className="mb-4 max-h-80 overflow-auto rounded-lg bg-ink-950 p-4 text-xs whitespace-pre-wrap [overflow-wrap:anywhere]">{json}</pre>
            <button className="min-h-11 rounded-lg bg-accent-600 px-4 font-semibold text-white hover:bg-accent-500"
              onClick={() => download(json)}>Download JSON</button>
          </>
        )}
      </section>
    </div>
  )
}

export function ReviewPage({ catalogs }: { catalogs: Record<Environment, Catalog> }) {
  const [choices, setChoices] = useState(initialChoices)
  const first = useRef<HTMLSelectElement>(null)
  const catalog = catalogs[choices.environment]
  const networks = catalog.registry.networks
  const feeds = networks[choices.network]?.feeds ?? {}
  const config = resolveConfig(choices, catalog, new Date().toISOString().slice(0, 10))

  return (
    <div className="text-sm leading-6 text-slate-300 [color-scheme:dark] [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-offset-2 [&_:focus-visible]:outline-accent-300">
      <header className="border-b border-ink-700 bg-ink-900">
        <nav aria-label="Breadcrumb" className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-4 sm:px-8">
          <a href="/" className="font-bold text-white">LinkNodes<span className="text-slate-400">.io</span></a>
          <span aria-hidden="true">/</span><a href="/security" className={link}>Security</a>
          <span className="ml-auto text-xs font-semibold uppercase tracking-wider text-accent-300">Local only</span>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-7 sm:px-8 sm:py-10">
        <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">Feed integration worksheet</h1>
        <p className="mt-2 max-w-2xl">Build a checklist for one public feed. Your selections stay in this page until you reset or leave. No analytics, uploads or live reads.</p>
        <div className="mt-7 grid items-start gap-5 lg:grid-cols-[21rem_minmax(0,1fr)]">
          <section className={`${panel} space-y-4`}>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">Configuration</h2>
              <button className={`${link} min-h-10 px-1`} onClick={() => {
                setChoices(initialChoices)
                first.current?.focus()
              }}>Reset</button>
            </div>
            <label className="block">Environment
              <select aria-label="Environment" ref={first} className={field} autoComplete="off" value={choices.environment}
                onChange={e => setChoices({ ...choices, environment: e.target.value as Environment, network: '', path: '' })}>
                <option value="mainnet">Mainnet</option><option value="testnet">Testnet</option>
              </select>
            </label>
            <label className="block">Network
              <select aria-label="Network" className={field} autoComplete="off" value={choices.network}
                onChange={e => setChoices({ ...choices, network: e.target.value, path: '' })}>
                <option value="">Select a network</option>
                {Object.entries(networks).map(([key, net]) => <option key={key} value={key}>{net.label}</option>)}
              </select>
            </label>
            <label className="block">Feed path
              <select aria-label="Feed path" className={field} autoComplete="off" disabled={!choices.network} value={choices.path}
                onChange={e => setChoices({ ...choices, path: e.target.value })}>
                <option value="">Select a feed</option>
                {Object.keys(feeds).sort().map(path => <option key={path} value={path}>{path}</option>)}
              </select>
            </label>
            <label className="block">Intended use
              <select aria-label="Intended use" className={field} autoComplete="off" value={choices.purpose}
                onChange={e => setChoices({ ...choices, purpose: e.target.value as Choices['purpose'] })}>
                {Object.entries(purposes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <label className="block">If data is unavailable
              <select aria-label="If data is unavailable" className={field} autoComplete="off" value={choices.fallback}
                onChange={e => setChoices({ ...choices, fallback: e.target.value as Choices['fallback'] })}>
                {Object.entries(fallbacks).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
          </section>
          {config ? <Checklist key={JSON.stringify(choices)} config={config} /> : (
            <section className={panel} role="status">
              <h2 className="text-lg font-semibold text-white">Integration checklist</h2>
              <p className="mt-2">{choices.path
                ? 'This catalog identity could not be confirmed. Check the environment, network and exact feed path.'
                : 'Select a network and feed to review the proxy, units, update policy and failure response.'}</p>
              <p className="mt-2">This worksheet records your review. It does not inspect code or verify an integration.</p>
            </section>
          )}
        </div>
      </main>
    </div>
  )
}
