import { catalogContract } from './feedHealth.ts'

export interface CatalogDiffRow {
  network: string
  path: string
  proxy: string | null
  aggregator: string | null
  svr_proxy: string | null
  contract_version: number | null
  fields?: Record<string, [unknown, unknown]>
}

export interface CatalogDiff {
  before: { generated_at: number; revision: string; entries: number }
  after: { generated_at: number; revision: string; entries: number }
  added: CatalogDiffRow[]
  absent: CatalogDiffRow[]
  changed: CatalogDiffRow[]
  note: string
}

const TOKEN = /^[a-zA-Z0-9_.+[\]-]{1,64}$/
const PATH = /^[a-zA-Z0-9_.+[\] -]{1,128}$/
const REVISION = /^[0-9a-f]{64}$/

function snapshot(value: unknown) {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const generated = record.generated_at
  const entries = record.entries
  const revision = record.revision
  if (!Number.isSafeInteger(generated) || (generated as number) <= 0) return null
  if (!Number.isSafeInteger(entries) || (entries as number) < 0) return null
  if (typeof revision !== 'string' || !REVISION.test(revision)) return null
  return { generated_at: generated as number, revision, entries: entries as number }
}

function row(value: unknown, changed: boolean): CatalogDiffRow | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (typeof record.network !== 'string' || !TOKEN.test(record.network)) return null
  if (typeof record.path !== 'string' || !PATH.test(record.path)) return null
  const proxy = record.proxy == null ? null : catalogContract(record.proxy)
  if (record.proxy != null && !proxy) return null
  const aggregator = record.aggregator == null ? null : catalogContract(record.aggregator)
  if (record.aggregator != null && !aggregator) return null
  const svr_proxy = record.svr_proxy == null ? null : catalogContract(record.svr_proxy)
  if (record.svr_proxy != null && !svr_proxy) return null
  if (record.contract_version != null && !Number.isSafeInteger(record.contract_version)) return null
  const contract_version = record.contract_version == null ? null : record.contract_version as number
  if (!changed) return { network: record.network, path: record.path, proxy, aggregator, svr_proxy, contract_version }
  if (!record.fields || typeof record.fields !== 'object' || Array.isArray(record.fields)) return null
  const fields: Record<string, [unknown, unknown]> = {}
  for (const [field, pair] of Object.entries(record.fields)) {
    if (!field || field.length > 64 || !Array.isArray(pair) || pair.length !== 2) return null
    fields[field] = [pair[0], pair[1]]
  }
  return { network: record.network, path: record.path, proxy, aggregator, svr_proxy, contract_version, fields }
}

function rows(value: unknown, changed: boolean) {
  if (!Array.isArray(value)) return null
  const parsed = value.map(item => row(item, changed))
  return parsed.every(item => item) ? parsed as CatalogDiffRow[] : null
}

export function readCatalogDiff(data: unknown, environment: 'mainnet' | 'testnet'): CatalogDiff | null {
  if (!data || typeof data !== 'object') return null
  const record = data as Record<string, unknown>
  if (record.schema_version !== 1 || record.kind !== 'linknodes-catalog-diff') return null
  const selected = record[environment]
  if (!selected || typeof selected !== 'object') return null
  const diff = selected as Record<string, unknown>
  if (diff.environment !== environment || typeof diff.note !== 'string' || !diff.note.trim()) return null
  const before = snapshot(diff.before)
  const after = snapshot(diff.after)
  const added = rows(diff.added, false)
  const absent = rows(diff.absent, false)
  const changed = rows(diff.changed, true)
  if (!before || !after || !added || !absent || !changed) return null
  return { before, after, added, absent, changed, note: diff.note }
}

export function catalogFeedChange(diff: CatalogDiff, network: string, path: string) {
  const added = diff.added.find(row => row.network === network && row.path === path)
  if (added) return { kind: 'added' as const, row: added, note: diff.note }
  const changed = diff.changed.find(row => row.network === network && row.path === path)
  if (changed) return { kind: 'changed' as const, row: changed, note: diff.note }
  return null
}

export function catalogFieldEdits(fields: Record<string, [unknown, unknown]> | undefined) {
  if (!fields) return ''
  return Object.entries(fields).map(([field, [before, after]]) =>
    `${field}: ${String(before)} → ${String(after)}`).join(' · ')
}
