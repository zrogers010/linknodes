# Threat model and operating limits

LN-SEC-001 · 2026-12-20. Design review for the [proposed boundaries](ARCHITECTURE.md), not an audit, test of hostile traffic or assurance about production. Controls described as required below are release conditions, not claims that they already exist.

## Assets and trust boundaries

- Protect the binding between chain, proxy, feed, source revision, displayed value and copied code. Preserve evidence integrity, availability of current tools and users' ability to tell when a result is incomplete.
- Protect private selections and exports, operational logs, provider budgets, CI credentials, package identity and release authority. No secret, wallet or source submission is needed for the proposed scope.
- Public documents and catalogs enter builders, then Git review, packaged files and caches. RPCs answer server reads. Even official metadata, descriptions, URLs and returned numbers need validation. Two copies of one file are not independent confirmation.
- Browser routes, query parameters and MCP arguments cross into a public API. API output crosses into HTML, copy actions and agent context. A client includes untrusted input even if it normally uses a picker. The current site includes a global Google tag.
- A future private worksheet would cross from user input to local memory to an explicit download only. CI, registry refresh, preview and production are separate authority boundaries. A read-only application does not need release authority.

## Failure cases, controls and required evidence

**Wrong instrument or environment — B (data), A (presentation).** A convenient fallback, renamed path, proxy change, stale cache or ambiguous label can put a valid value beside the wrong example. Require explicit environment and chain mapping, exact proxy/path and snapshot, separate cache identity and provider-chain validation. Clear old results on selection changes. Test duplicate symbols, SVR variants, shutdown at UTC midnight, mismatched snapshots and out-of-order responses. Residual: the source itself can be wrong; expose its revision and a correction path.

**Misleading observations — B and product owner.** A provider can lag, return conflicting metadata or fail. Session estimates, rounding, historical gaps and stale cached ages can change the apparent result. Preserve integer strings, reference times and read provenance; apply only supported [rules](RULE_CATALOG.md). Use a visible unavailable/unknown state, not “not found” or “safe”. Replay frozen clock, phase, precision, missing metadata and provider failure fixtures. Residual: a single RPC response is not independent consensus or proof of application suitability.

**Resource and spend limits — B and operations owner.** Catalog-wide refreshes, repeated retries and comparison requests multiply provider traffic. The existing in-memory limiter, expiry pruning and per-request timeout do not impose a fleet-wide quota. Proposed starting limits for the new path, subject to measurement and approval:

- No background polling, arbitrary batches or list-page RPCs. One selected feed per request, one active observation per page. Coalesce identical in-flight reads and account for each attempted provider, including failures.
- Start with at most two configured providers, one attempt each, 4 s per attempt within an 8 s total deadline, no nested transport retries. Cap the new path at four simultaneous provider attempts per process; reject excess work without an unbounded queue. Bound cache size and include snapshot identity. Keep legacy limits unchanged.
- Validate small typed parameters and bounded pagination before work. Return a categorized error on saturation; never retry indefinitely. Test with simulated slow, failing and limited providers in isolation. Verify cancellation releases capacity and normal sandbox requests still complete.

Residual: instance scaling multiplies quotas; a trusted edge, fleet allowance, headroom and operating owner are unconfirmed. Block enablement until cost and capacity are approved. Cost and capacity modeling stays in local planning docs outside this tree.

**Untrusted destinations and content — A and B.** No user-supplied RPC, remote import, arbitrary fetch, redirect target or execution endpoint. Select operators' approved HTTPS destinations by ID and validate upstream types, ranges, size and schema before accepting a snapshot. Keep last reviewed data on failed refresh with age shown. Render text as text, constrain links and escape generated HTML, structured data, snippets and exports in their respective contexts. Treat remote descriptions as data, never agent instructions. Test inert synthetic text, rejected destinations, schema changes and last-good retention without contacting arbitrary hosts. Residual: legitimate upstream content and links can change after review.

**Privacy and report handling — A and owner.** Browser-only does not imply private: analytics, URL history, console messages, traces, errors, clipboard and downloaded reports can persist information. Current global tagging and infrastructure retention require review. No source intake, submitted projects, private reports in URLs, durable browser storage, automatic clipboard writes, model APIs or new analytics. Before accepting private settings, isolate that view from telemetry and third-party scripts; retain values in memory only, clear on reset and download only allowlisted fields after preview. Use synthetic markers to verify no private values in network requests, history, logs, storage or error output. Check the actual downloaded file. Residual: downloads, extensions and device backups are user-controlled; disclose this before export.

**Execution and dependencies — B and independent reviewer.** No uploaded code, compiler service, parser, remote dependency resolution, archive extraction or hosted job runner. Run only maintained fixtures in isolated CI with reviewed pinned dependencies, time and resource limits and no production credentials. Review lockfile, license, image and generated artifact changes. Current floating Python/tooling versions reduce reproducibility. Record resolved versions and replay builds before relying on them. Residual: trust in toolchain, registries and build environment remains.

**Release authority and compatibility — manager and owner.** Keep API/MCP read-only and additive. New actions, publication, permissions and deployments require separate approval. Keep refresh writes separate from feature work. Verify old clients, discovery, deep links, both environments, and previous images in preview. Require a second reviewer where feasible and a named rollback operator. Residual: routing, deployment settings and managed logs are outside this checkout. Repository checks alone cannot authorize production.

## Stop conditions

Stop rollout for wrong identity or units, a false normal state, unbounded work, private data egress, unexpected writes, missing rollback artifacts, broken existing routes or unresolved critical review concerns. Disable the affected addition or restore the last approved pair of images using the approved release procedure. Preserve only sanitized evidence, inform the owner and require a regression fixture and review before re-enabling.
