# Delivery plan and owner decisions

2026-12-20 · [M0 brief](PRODUCT_BRIEF.md). Only LN-SEC-001 is in scope now. Proposed PR groups below are local planning labels, not GitHub issues or approvals. Estimates are engineering days for one contributor including tests, excluding review waits, procurement and rollout. Re-estimate after each gate.

## First code PR for approval

**LN-SEC-002 · B · proposed · 1–2 days · low risk · depends on accepted 001.** Suggested branch `feat/ln-sec-002-feed-identity`. Goal: answer “does this exact selection exist in this dated registry?” without changing any existing lookup.

1. Freeze small synthetic registry fixtures in `backend/test_feed_identity.py`. Pin UTC date and snapshot identity. Cover two networks with the same symbol, base vs SVR, same slug on different environments, wrong chain ID, wrong proxy, path/key conflict, missing source fields, ambiguity and unknown paths. Include past/today/future shutdown, malformed dates and category-only deprecation.
2. Add `backend/feed_identity.py` with typed immutable request, snapshot and result records. Require environment, network slug, chain ID, exact feed path and expected proxy. Validate against the supplied snapshot; carry source, revision, generation time, lifecycle and explicit reason. Missing retrieval time stays unknown. Use `build_registry.compute_feed_status` with an injected UTC date where appropriate. Never import `main`, guess an alias, mutate the snapshot or perform I/O.
3. Add the test file to the explicit backend pytest list in `.github/workflows/ci.yml` without changing permissions or triggers. Run `python -m pytest -q test_feed_identity.py test_shutdown.py test_svr_matching.py test_request_time_status.py` from `backend/`, then the [baseline suite](RELEASE_CHECKLIST.md). Attach a sample exact result and a mismatch with no resolved target, fixture matrix and diff summary.

Acceptance: same inputs yield the same result without network or wall clock; an exact SVR path matches only itself; a mismatched environment cannot fall through; inactive and indeterminate are distinguishable. Registry match must not imply live chain/interface verification. No changes to `_resolve`, `_read_feed`, public schema, UI, builders, generated datasets, image, dependencies or deployment. Revert this isolated commit to remove the module and test registration.

## PR groups and exit evidence

Each entry owns only the named scope. Split substeps into independently reviewable changes where noted. A owns web/product, B owns backend/data and CI, manager owns integration, documentation and release gates. At most two bounded implementation workers, one editor per shared file. Manager reviews the actual diff; use a separate reviewer where feasible. No automatic progression on merge.

### M0 — repository baseline

**LN-SEC-001 · manager · ready for review · 0.5–1 day · low · no dependencies.** Seven files in `docs/security/` only. Record observed product, source limitations, [architecture](ARCHITECTURE.md), [risks](THREAT_MODEL.md), tests, public samples and decisions. Acceptance: links resolve, diff stays documentation-only, commands and gaps are recorded and 002 is independently reviewable. Evidence: [baseline](RELEASE_CHECKLIST.md) and local screenshot handoff. No application or deployment changes. Rollback: revert documentation commit.

### M1 — exact, bounded feed health

**LN-SEC-003 · B · proposed · 3–5 days · high · after 002 and policy/budget approval.** First PR: `backend/feed_health.py` and `backend/test_feed_health.py`, frozen time and exact integer [rule evidence](RULE_CATALOG.md). Second: characterize existing queries, share transport in `backend/main.py`, add provider fixtures, CI registration and `backend/Dockerfile` copies. No new public access until 009. Test precision, session applicability, cache identity/age, wrong provider chain, missing timestamps, deadlines, failover, saturation and cancellation. Attach fixture replay and call counts. Accept only one resolved target per observation with explicit failures, no list fan-out or history. Risk: wrong status or load on existing queries. Rollback: disable new caller and revert adapter independently of pure logic.

**LN-SEC-004 · A · proposed · 3–5 days · medium · after 003 and 009 contract agreement.** PRs: canonical detail plus reusable `frontend/src/components/FeedHealth.tsx`, then `App.tsx`, `pages/FeedIndexPage.tsx`, proposed Security pages, `EnvironmentContext.tsx`, `types.ts`, `prerender.js` and `generate-sitemap.js`. Coordinate [PR #50](https://github.com/zrogers010/linknodes/pull/50) before editing navigation, mobile detail or SEO. No duplicate detail route. Verify mainnet/testnet links, filters, retry, old selection cancellation, copy, keyboard, 390 px and desktop layouts, direct Nginx loads and no RPC per list row. Attach screenshots and request counts. Risk: clipped evidence, stale selection or broken links. Rollback: revert web addition and associated generated routes together.

**LN-SEC-005 · A with B review · proposed · 2–4 days · high · after 002 and approved product profiles.** Coordinate `frontend/src/snippets.ts`, `pages/FeedDetailPage.tsx`, related copy and `backend/validate_snippets_forge.py`. Separate emitted-template fixture tests from guidance changes. Show explicit units, time policy, unsupported cases and reviewed per-chain assumptions. Exercise L1/L2, testnet, session, missing configuration and precision examples. Attach emitted examples, pinned build versions, controlled compile/test results and limitations. No transaction execution or coverage claim for unrelated templates. Risk: incorrect copyable guidance. Rollback: withdraw affected template or restore reviewed version; do not restore unsupported guarantees.

### M2 — hold for scope decision

The original scanner tasks are **not approved or delivered**. The following estimates apply only to a proposed local configuration worksheet. It does not analyze source or establish code safety. If the owner does not accept this substitution, leave these IDs blocked; do not count M2 complete.

- **LN-SEC-006 · A · held · 1–2 days · medium · after owner approval and privacy review.** Proposed `frontend/src/security/config.ts` and tests: bounded enumerated selections and public catalog identity only. Verify invalid/oversized settings are rejected, reset clears state and no submission or persistence occurs. Evidence: limits and privacy trace. Risk: data exposure. Rollback: remove the input surface.
- **LN-SEC-007 · B · held · 1–2 days · medium · after 006 and 003.** Own proposed `frontend/src/security/checklist.ts` and fixtures. Map supported public product profiles and chosen policy to reviewed educational references; consume 003 evidence without recomputing health. No automated findings. Test missing context, unsupported profiles and source links. Evidence: reviewed fixture outputs. Risk: overstatement. Rollback: withdraw unreviewed guidance.
- **LN-SEC-008 · A · held · 2–3 days · medium · after 006–007.** Proposed `frontend/src/pages/ReviewPage.tsx` and local export formatter. Show coverage, omissions, references and preview before explicit JSON download. Verify keyboard operation, reset, redaction, no telemetry/storage or private URLs, and output schema with synthetic markers. Attach screenshots and example file. No uploads or report service. Risk: private values in exports. Rollback: disable entry point and export.

### Shared contract and release gates

**LN-SEC-009 · B then manager · proposed · 1–2 days per public slice · medium · after 003 for M1.** First agree the additive contract and old-client fixtures in `backend/main.py` and API tests before 004 integration. Then verify both `backend/test_mcp_server.py` and `packages/linknodes-mcp`, README, OpenAPI and `frontend/public/` discovery with the actual web release. Document only enabled public functions. No new MCP tools, publication or private API. Evidence: OpenAPI diff, fixture responses, unchanged eight-tool inventory and route smoke results. Risk: incompatible clients or premature discovery. Rollback: remove new web references first, then disable additive route. Recheck for later slices.

**LN-SEC-010 · manager and owner · gated · 1–2 days per release candidate · high · after 003–005 and 009, plus 006–008 only if rescoped and included.** Own [release evidence](RELEASE_CHECKLIST.md), independent review and preview verification. Attach regression results, latency/error comparisons, screenshots, cost decision and prior image identifiers. No release with unapproved scope, unknown rollback operator or unresolved stop condition. Owner decides whether M1 may release independently. Rollback: owner-controlled restoration of last compatible images and smoke checks.

## Cost and expansion gates

No new paid service, persistent worker or deployment in M0. Current costs cannot be derived from source: request volume, cache hit rate, provider quotas, instance count, egress and CI billing are unknown. Existing networks configure one to three providers. A cold read can invoke four contract methods per attempted provider, a warm metadata read one, and a response hit none. Transport retries, chain checks and block lookups can add requests. These are logical counts, not a bill.

For a proposed two-provider limit, a fully cold miss costs up to eight logical contract reads **plus** chain/context checks. Estimate attempts by measured misses × average providers attempted × calls per attempt; measure actual wire requests, bytes and failures separately. Model fleet concurrency, duplicate misses and the existing comparison/RWA traffic before enabling. A static catalog already transfers about 1 MB decoded for mainnet. Avoid a second catalog, scheduled sweeps, full-history storage and additional image jobs. Owner must supply or approve quotas, budget ceiling and cut-off procedure.

M3–M7 remain unscheduled. M3 requires demand, a curated sample, retention and polling budget, dated diffs, last-good semantics and alert deduplication. M4 requires authoritative directed CCIP data and version-specific evidence. M5 requires pinned licensed local examples, not hosted execution. M6 is policy simulation only. M7 requires measured demand, funding, privacy and operational approval; keep existing free workflows free.

Each handoff records changed paths, command/results including failures, evidence, assumptions, untested cases, residual risks, rollback and the next explicit decision. No persistent agents, direct production changes or unattended merges.
