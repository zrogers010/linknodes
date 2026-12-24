# Delivery plan and owner decisions

The original specification is [LINKNODES_SECURITY_ROADMAP_AGENT_BRIEF.md](../LINKNODES_SECURITY_ROADMAP_AGENT_BRIEF.md). Keep that file unchanged. This roadmap records what was approved and shipped after the 2026-12-20 discovery.

## Status · 2026-12-24 · main `f96649b`

M0 is complete. M1 identity, bounded observations, the additive health API, Security pages, and snippet guidance are merged. Production keeps live health off: OpenAPI lists 9 paths, and `/v1/health/...` returns 404. Feeds outside an enabled pilot keep `/v1/query`.

The 2026-12-22 decision replaced the brief’s source scanner with the local worksheet at `/security/review`. CL-DF-001 through CL-DF-006 remain proposed. M3 has only the offline catalog diff at `/security/changes`. Polling, retention, and alerts are unscheduled. M4–M7 remain unscheduled.

Next owner decisions, in order: review the rolling data refresh, then decide whether to approve an Ethereum health pilot. A pilot needs matching server and frontend allowlists, an hourly RPC budget, measured usage, and named rollback images. Do not enable health, accept pasted source, or start monitoring from this status note.

2026-12-20 · [M0 brief](PRODUCT_BRIEF.md). [PR #52](https://github.com/zrogers010/linknodes/pull/52) merged LN-SEC-001, 002 and the offline portion of 003. Later merges covered bounded observations, the additive API, the web experience, feed examples, the worksheet, and offline catalog diffs. Deployment and live enablement still require separate approval. Estimates are engineering days, excluding review and rollout.

## Identity foundation (merged)

**LN-SEC-002 · B · merged.** Goal: answer “does this exact selection exist in this dated registry?” without changing any existing lookup.

1. Freeze small synthetic registry fixtures in `backend/test_feed_identity.py`. Pin UTC date and snapshot identity. Cover two networks with the same symbol, base vs SVR, same slug on different environments, wrong chain ID, wrong proxy, path/key conflict, missing source fields, ambiguity and unknown paths. Include past/today/future shutdown, malformed dates and category-only deprecation.
2. Add `backend/feed_identity.py` with typed immutable request, snapshot and result records. Require environment, network slug, chain ID, exact feed path and expected proxy. Validate against the supplied snapshot; carry source, revision, generation time, lifecycle and explicit reason. If retrieval time is unknown, return `retrieved_at: null` rather than substituting generation time. Use `build_registry.compute_feed_status` with an injected UTC date where appropriate. Never import `main`, guess an alias, mutate the snapshot or perform I/O.
3. Add the test file to the explicit backend pytest list in `.github/workflows/ci.yml` without changing permissions or triggers. Run `python -m pytest -q test_feed_identity.py test_shutdown.py test_svr_matching.py test_request_time_status.py` from `backend/`, then the [baseline suite](RELEASE_CHECKLIST.md). Attach a sample exact result and a mismatch with no resolved target, fixture matrix and diff summary.

Acceptance: same inputs yield the same result without network or wall clock; an exact SVR path matches only itself; a mismatched environment cannot fall through; inactive and indeterminate are distinguishable. Registry match must not imply live chain/interface verification. No changes to `_resolve`, `_read_feed`, public schema, UI, builders, generated datasets, image, dependencies or deployment. Revert this isolated commit to remove the module and test registration.

## PR groups and exit evidence

Each entry owns only the named scope. Split substeps into independently reviewable changes where noted. A owns web/product, B owns backend/data and CI, manager owns integration, documentation and release gates. At most two bounded implementation workers, one editor per shared file. Manager reviews the actual diff; use a separate reviewer where feasible. No automatic progression on merge.

### M0 — repository baseline

**LN-SEC-001 · manager · merged.** Seven files in `docs/security/` only. Record observed product, source limitations, [architecture](ARCHITECTURE.md), [risks](THREAT_MODEL.md), tests, public samples and decisions. Evidence: [baseline](RELEASE_CHECKLIST.md) and local screenshot handoff. No application or deployment changes. Rollback: revert documentation commit.

### M1 — exact, bounded feed health

**LN-SEC-003 · B · merged, live reads still off · after 002 and policy/budget approval.** First PR: `backend/feed_health.py` and `backend/test_feed_health.py`, frozen time and exact integer [rule evidence](RULE_CATALOG.md). Second: characterize existing queries, share transport in `backend/main.py`, add provider fixtures, CI registration and `backend/Dockerfile` copies. No new public access until 009. Test precision, session applicability, cache identity/age, wrong provider chain, missing timestamps, deadlines, failover, saturation and cancellation. Attach fixture replay and call counts. Accept only one resolved target per observation with explicit failures, no list fan-out or history. Risk: wrong status or load on existing queries. Rollback: disable new caller and revert adapter independently of pure logic.

**LN-SEC-004 · A · merged · after 003 and 009 contract agreement.** PRs: canonical detail plus reusable `frontend/src/components/FeedHealth.tsx`, then `App.tsx`, `pages/FeedIndexPage.tsx`, proposed Security pages, `EnvironmentContext.tsx`, `types.ts`, `prerender.js` and `generate-sitemap.js`. Coordinate [PR #50](https://github.com/zrogers010/linknodes/pull/50) before editing navigation, mobile detail or SEO. No duplicate detail route. Verify mainnet/testnet links, filters, retry, old selection cancellation, copy, keyboard, 390 px and desktop layouts, direct Nginx loads and no RPC per list row. Attach screenshots and request counts. Risk: clipped evidence, stale selection or broken links. Rollback: revert web addition and associated generated routes together.

**LN-SEC-005 · A with B review · merged · after 002 and approved product profiles.** Coordinate `frontend/src/snippets.ts`, `pages/FeedDetailPage.tsx`, related copy and `backend/validate_snippets_forge.py`. Separate emitted-template fixture tests from guidance changes. Show explicit units, time policy, unsupported cases and reviewed per-chain assumptions. Exercise L1/L2, testnet, session, missing configuration and precision examples. Attach emitted examples, pinned build versions, controlled compile/test results and limitations. No transaction execution or coverage claim for unrelated templates. Risk: incorrect copyable guidance. Rollback: withdraw affected template or restore reviewed version; do not restore unsupported guarantees.

### M2 — local integration worksheet (merged)

The 2026-12-22 scope decision covers a local worksheet only. The original scanner tasks are **not approved or delivered**. The worksheet does not analyze source or establish code safety. Release and live observations remain separate decisions.

- **LN-SEC-006.** `frontend/src/security/config.ts` accepts an exact catalog selection and enumerated purpose and fallback. Test oversize values, mismatches, unknown keys and reset. See the [privacy boundary](ARCHITECTURE.md#local-integration-worksheet).
- **LN-SEC-007.** `frontend/src/security/checklist.ts` maps product and policy to educational prompts. In this isolated document no 003 evidence is available: record `not_observed`, never recalculate health. `frontend/test-review.js` covers profiles, missing context, fixed references and export redaction.
- **LN-SEC-008.** `/security/review` previews the actual JSON string before explicit download. Verify keyboard, reset, network, history and file contents in preview before release. No uploads or report service. Rollback: revert the worksheet entry, navigation, discovery and assets together; the HTML cache fix can remain.

### Shared contract and release gates

**LN-SEC-009 · B then manager · merged for the default-off health contract · after 003 for M1.** First agree the additive contract and old-client fixtures in `backend/main.py` and API tests before 004 integration. Then verify both `backend/test_mcp_server.py` and `packages/linknodes-mcp`, README, OpenAPI and `frontend/public/` discovery with the actual web release. Document only enabled public functions. No new MCP tools, publication or private API. Evidence: OpenAPI diff, fixture responses, unchanged eight-tool inventory and route smoke results. Risk: incompatible clients or premature discovery. Rollback: remove new web references first, then disable additive route. Recheck for later slices.

**LN-SEC-010 · manager and owner · release evidence recorded; live health still gated · after 003–005 and 009, plus 006–008 only if rescoped and included.** Own [release evidence](RELEASE_CHECKLIST.md), independent review and preview verification. Attach regression results, latency/error comparisons, screenshots, cost decision and prior image identifiers. No release with unapproved scope, unknown rollback operator or unresolved stop condition. Owner decides whether M1 may release independently. Rollback: owner-controlled restoration of last compatible images and smoke checks.

## Cost and expansion gates

No new paid service, persistent worker or deployment in M0. Current costs cannot be derived from source: request volume, cache hit rate, provider quotas, instance count, egress and CI billing are unknown. Existing networks configure one to three providers. A cold read can invoke four contract methods per attempted provider, a warm metadata read one, and a response hit none. Transport retries, chain checks and block lookups can add requests. These are logical counts, not a bill.

For a proposed two-provider limit, a fully cold miss costs up to eight logical contract reads **plus** chain/context checks. Estimate attempts by measured misses × average providers attempted × calls per attempt; measure actual wire requests, bytes and failures separately. Model fleet concurrency, duplicate misses and the existing comparison/RWA traffic before enabling. A static catalog already transfers about 1 MB decoded for mainnet. Avoid a second catalog, scheduled sweeps, full-history storage and additional image jobs. Owner must supply or approve quotas, budget ceiling and cut-off procedure.

M3 starts with offline catalog diffs only. `backend/catalog_diff.py` compares two approved snapshots by environment, network and exact path, records added, absent and changed fields, and writes `/data/catalog_diff.json`. A refresh that leaves both catalogs unchanged keeps the previous diff. `/security/changes` shows that artifact. Absent rows are labels, not links. No new RPC, polling, alerts or persistence service. Live monitoring remains unscheduled until demand, retention and a separate budget are approved.

M4–M7 remain unscheduled. M4 requires authoritative directed CCIP data and version-specific evidence. M5 requires pinned licensed local examples, not hosted execution. M6 is policy simulation only. M7 requires measured demand, funding, privacy and operational approval; keep existing free workflows free.

Each handoff records changed paths, command/results including failures, evidence, assumptions, untested cases, residual risks, rollback and the next explicit decision. No persistent agents, direct production changes or unattended merges.
