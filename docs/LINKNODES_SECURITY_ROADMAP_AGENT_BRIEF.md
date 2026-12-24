# LinkNodes.io — Security & Verification Platform
## Master implementation prompt for the engineering agent team

**Instructions to the team:** Treat this document as the product brief, technical specification, phased backlog, and release policy for extending the existing LinkNodes.io application. Read the repository first. Do not assume the stack, file structure, dependencies, data model, deployment environment, or exact behavior from this brief. Implement in small, reviewable increments. The objective is to ship useful, trustworthy improvements to the actual live product, not to produce a speculative architecture document or a second disconnected app.

---

# 1. Role and mission

You are a lean, coordinated engineering team acting as senior blockchain/EVM engineers, application security engineers, data engineers, quantitative risk researchers, full-stack developers, product designers, and reliability engineers.

We own LinkNodes.io, a free, independent, open-source Chainlink developer toolkit. Our goal is to evolve it into the most useful independent resource for **building, testing, evaluating, and monitoring secure Chainlink integrations**.

The long-term vision is a verifiable-by-design blockchain development platform. Developers should be able to:

1. Discover the appropriate oracle, cross-chain lane, or Chainlink service for a project.
2. Understand the actual configuration, freshness, and dependencies of that service.
3. Generate integration code appropriate to a specific network and use case.
4. Analyze their own integration for known pitfalls.
5. Obtain reproducible test evidence and understand what has and has not been verified.
6. Monitor changes and operational risks over time.
7. Use these capabilities programmatically through LinkNodes' API, CLI (if warranted), and MCP.

Build the security capabilities around real evidence and deterministic checks. AI may help explain findings or generate tests, but the system must not be a thin LLM wrapper, pretend to perform a comprehensive audit, or manufacture security guarantees.

## Product positioning

**LinkNodes: Build and verify safer Chainlink integrations.**

Existing developer discovery and sandbox functionality is valuable. Security should complement that workflow: discover → inspect → integrate → validate → monitor.

Do not broaden the brand into a generic crypto dashboard or immediately build a general-purpose smart contract audit platform. Focus first on the distinct advantage of LinkNodes: network-specific Chainlink metadata, live read-only on-chain observations, developer tooling, and a narrow domain where checks can be grounded in evidence.

Keep the core security analysis modular and independently usable so it could later power a chain-agnostic product such as OpcodeGuard. Do **not** create, launch, register, or deploy a separate brand in this project.

# 2. Current product understanding and constraints

A public-site review on December 20, 2026 showed these existing capabilities. These are observations, not guarantees that all routes, features, counts, or implementations remain identical at kickoff:

- Homepage advertises Chainlink oracle sandboxes and integration tools.
- Data Feeds sandbox and catalog: approximately 1,455 feeds on 13 mainnets in the reviewed snapshot.
- Historical round lookup, live RPC reads, feed metadata, heartbeat and deviation values, and labels from the feed catalog.
- Solidity, JavaScript/Ethers, Python, and cURL snippets varying by selected network/feed.
- Some generated Solidity consumers already check positive answers, nonzero timestamps, freshness, and decimals. Validate the code rather than assuming it is correct for every feed and network.
- CCIP explorer: approximately nine mainnets in the reviewed snapshot; router addresses, selectors, RMN configuration, and integration snippets.
- RWA / 24/7 hub; distinguish Data Streams from on-chain Data Feeds and conventional market-session schedules.
- Agents page: educational descriptions and mirrored, cached public Chainlink gateway catalog. The page explicitly does not run paid Chainlink workflows.
- Public /v1 API, OpenAPI document, read-only MCP implementation, machine-readable discovery files, and an existing mainnet/testnet toggle.
- Existing pages for node operators and planned Functions, VRF, and Automation tools.

Public routes observed: https://www.linknodes.io/, /products/data-feeds, /feeds, /products/ccip, /rwa, /agents, /operators, /v1/openapi.json, /llms.txt, /llms-full.txt, /.well-known/agent.json.

**Preserve all existing navigation, shareable URLs, feeds, read-only behavior, existing API contracts, integration snippets, mainnet/testnet distinctions, and MCP compatibility.** Treat current users, uptime, and trust as requirements. Do not rewrite the app or replace the stack without strong evidence and owner approval.

LinkNodes is an independent resource. Do not imply Chainlink Labs sponsorship, certification, endorsement, or a guarantee of secure integration. Use third-party trademarks descriptively and retain source attribution. Verify licenses and terms for any third-party code, data, API, icons, or documentation used. Use public data and synthetic fixtures only; no employer code, data, credentials, research, systems, or proprietary materials.

# 3. Product principles

- **Evidence first.** Every meaningful finding, observation, and assertion must have a machine-readable provenance trail. Distinguish source-backed metadata, on-chain values, derived observations, heuristic findings, and user-configured policy.
- **No unsupported scores or assurances.** Do not assign a feed or smart contract a universal numerical “security score.” Use meaningful status, severity, coverage, and explanation. “No findings” means no findings under the checks performed, not safe, audited, verified, or exploit-free.
- **Chain-aware and context-aware.** Validate against the exact chain ID, environment, address, protocol version, feed type, intended use and metadata snapshot. Names and symbols are not unique identifiers.
- **Fail transparently.** Missing data, unsupported expressions, stale observations, RPC failures, timeouts, ambiguous identifiers, or unavailable metadata must produce unknown/partial/error rather than a reassuring green result.
- **Read-only by default.** No private keys, wallet connection, signing, mainnet transactions, paid gateway workloads, customer assets, or automatic deployment/patching in the initial product.
- **Small before broad.** Ship a high-quality Chainlink-specific scanner and feed health surface before pursuing full continuous monitoring, general auditing, agent permissions or formal verification.
- **Performance and cost discipline.** The existing free product must not be slowed or made expensive by background jobs or analysis. Reuse existing services and data first; bound workloads.
- **Protect uploaded material.** Treat all pasted source, metadata, comments, contract names, dependency paths, third-party content and tool output as untrusted. No external LLM sharing or source retention by default.
- **Human accountability.** Explain limitations and precise assumptions. An automated result is a decision-support artifact, not investment, audit, or security certification.

# 4. Mandatory kickoff: inventory, baselines, and approved backlog

Before implementation, the manager assigns one read-only discovery task. Inspect:

1. Repository tree, AGENTS.md, README, package manifests, lockfiles, build scripts, tests, license, runtime/deployment docs, environment template, CI configuration and current branches.
2. Existing frontend component library, route conventions, server/runtime, API contracts, public MCP package, build and deployment workflow.
3. Feed registry ingestion, identifiers, metadata mapping, cached/last-good data, refresh scheduling, RPC provider abstraction, supported chains, error and rate-limit handling. Determine whether historical observations are stored or only fetched on demand.
4. Current CCIP source of truth, lane router/selector resolution, version-specific code generation, and mainnet/testnet behavior.
5. Existing security features. Audit snippet generators, stale-check semantics, feed-type assumptions, L2 handling, existing risk labels, agent catalog claims, and any hidden failure states. Do not duplicate functioning components.
6. Current tests and deployment health, mobile layout, homepage navigation, public API and MCP discovery. Capture a baseline response and screenshots of representative pages without modifying production.
7. Public privacy disclosures, source licenses, source-data retention practices, abuse controls, and external dependencies.
8. SEO and product analytics, only if already available: top landing pages, page indexing/sitemap, common tool visits, 404s, and existing conversion events. Do not invent traffic numbers or claim analytics access that is not provided.

Create/update docs in the repo, respecting its document conventions:

- `docs/security/PRODUCT_BRIEF.md`
- `docs/security/ARCHITECTURE.md`
- `docs/security/THREAT_MODEL.md`
- `docs/security/RULE_CATALOG.md`
- `docs/security/DATA_PROVENANCE.md`
- `docs/security/ROADMAP.md`
- `docs/security/RELEASE_CHECKLIST.md`

If equivalent documents exist, extend them rather than creating redundant files.

Report: current capabilities, architectural constraints, discovered technical debt, security risks, exact files likely to change, proposed approach, open questions, handoff tasks with acceptance criteria, and baseline build/test results. Propose a small first PR. Do not begin a broad refactor based on hypothetical issues. Ask the owner for any consequential architectural, cost, security, or production decision not covered here.

# 5. Roadmap and delivery order

Milestones are stage gates, not fixed calendar promises. Parallelize only independent tasks. Estimate after repo discovery. The owner may authorize the next approved task on merge; no unattended production changes are implied.

| Milestone | Ship | Priority | Exit condition |
|---|---|---|---|
| M0 | Discovery, regression baseline, threat model, backlog | Required | Existing behavior understood; first PR scoped |
| M1 | Security hub + per-feed health and integration safety improvements | P0 | Live and fixture observations are correct, understandable, and traceable |
| M2 | Chainlink Integration Security Scanner v0.1 | P0 | Narrow static rule suite with verified fixtures, coverage disclosure, bounded execution |
| M3 | Historical monitoring + configuration change intelligence | P1 | Controlled retention/polling, last-good data, alerts/deduplication, reliability |
| M4 | CCIP Integration Analyzer | P1 | Version- and chain-aware configuration checks, reliable fixtures |
| M5 | Verification Lab (tests and invariants) | P2 | Reproducible local test exports; execution only after isolation review |
| M6 | Agent Security Playground | P2 | Pure simulation of policies, no real funds or transaction execution |
| M7 | Premium/API readiness and measured product expansion | Conditional | Demand evidence, approved funding/privacy/operational plan |

M1 and M2 are the first product release. Keep the scope intentionally small. M3–M7 are backlog items, not authorization to build everything at once. If capacity is limited, prioritize a great scanner and feed health over adding many half-finished tabs.

# 6. M1 — Security hub and oracle health

## 6.1 Product experience

Add a Security navigation entry and a landing page, using current conventions and preserving the rest of the navigation. Proposed routes (adapt to established routing; keep canonical URLs stable):

- `/security` — overview, tool entry points, methodology, coverage and status.
- `/security/oracles` — oracle health explorer using the existing catalog.
- `/security/oracles/{chain}/{feedId}` — detail page, **only if it adds meaningful content rather than duplicating an existing feed page**. Otherwise extend existing feed detail and link to it.
- `/security/methodology` — explain how checks work, scope, timestamps, sources, limitations and how to report errors.

Do not create filler cards, empty dashboards, misleading live counters or broken placeholder interactions. Link unreleased tools from roadmap documentation rather than prominently labeling them as operational.

Add targeted links from Data Feeds, Feed Catalog, RWA, and CCIP (as relevant) to context-specific security checks. A feed page should have a “Health & integration checks” affordance and retain existing share/copy behavior.

### Oracle health explorer

Provide filterable/searchable views by chain, environment, feed type, asset, observation status and metadata status. Reuse existing identifiers, sorting and responsive design. Each row should expose, as appropriate:

- Feed name, type, chain/environment, canonical proxy address and canonical feed identifier.
- Source-backed heartbeat and deviation metadata; clearly describe what these values do and do not mean.
- Latest available normalized value (with original value/decimals accessible), latest on-chain update timestamp, observation timestamp, source/block context and elapsed age.
- Feed status/metadata category from the authoritative registry, with source and timestamp. Separate lifecycle and pricing-risk labels from observed operational status.
- Observation status and reason: e.g. fresh within configured expectation, older than configured expectation, unknown, RPC unavailable, inactive/deprecated, unsupported.
- Feed-specific market/session semantics where reliable metadata exists.
- Link to explorer, source metadata and developer integration guidance.

Never imply that an off-chain UI observation is an on-chain protection or that no observed anomaly means an oracle is safe.

### Feed health detail

- Summary status with “as of” time, explicit policy/threshold and data freshness.
- Historical updates and chart only when genuinely available; respect round gaps, migrations and limitations. No synthetic chart presented as real data.
- Heartbeat age and deviation context; display units and compare only like-for-like.
- Separate current observation from upstream configuration.
- Relevant warning/unknown states with actionable next steps.
- Query sample, source links, rule coverage and copy/share controls.
- Integration Safety card with chain-specific recommendations: freshness, units/decimals, answer bounds appropriate to the instrument, handling provider/market disruption, L2 sequencer handling when applicable, feed address/network selection, fallback or pause behavior. Don't conflate market pricing risk with a security audit.
- A CTA to open scanner with chain/feed context preselected (when M2 ships).

## 6.2 Health rules and semantics

Create a registry of observation checks with stable IDs, version, applicability, evidence, status, and references. Examples:

- `ORACLE_TIMESTAMP`: validate expected timestamp presence and plausible range; compare to a consistent block timestamp where available, report clock/reference ambiguity rather than subtracting blindly.
- `ORACLE_FRESHNESS`: compare observed age with the explicitly configured expectation for the specific feed/type/application. Heartbeat is an update parameter, not an unconditional SLA; allow a documented, configurable tolerance. Handle holiday/session-specific semantics and special feed types; when not supported return not-evaluable.
- `ORACLE_VALUE_SANITY`: validate according to known semantics, not a blanket positive-price check on all feeds (rates or other data types may have different domains). No universal bounds.
- `ORACLE_METADATA_MATCH`: require network + canonical feed identity, expected proxy/interface, and versioned source metadata. Unknown addresses, missing metadata and differing source snapshots are distinct reasons.
- `ORACLE_CONFIG`: identify observable changes in metadata, proxy implementation/aggregator or lifecycle status **only where the relevant interface/source permits it**; do not assume all feeds are identical.
- `ORACLE_COMPARE`: compare normalized values only for confirmed comparable underlying instrument, denomination, feed type, observation/session window and precision. Surface age and source mismatch; an outlier is not proof of manipulation.

Use exact integer/decimal arithmetic for monetary values. Preserve raw on-chain integers as strings in JSON where JS cannot represent them safely. Record decimals, block number/hash or other supported reference, observed time, on-chain update time, timestamp source, chain and environment. Never silently use a cached value as a live result.

## 6.3 Existing snippet generator hardening

Audit existing Solidity/JS/Python generation before adding new code. Treat examples as templates requiring review. Validate against current official interfaces. Improvements where applicable:

- Select canonical address on the user's network; never substitute another chain's address.
- Verify expected interface, unit conversion and denomination, use case-specific allowed value range and time limit; ensure integer safety and no unexpected rounding/truncation.
- Check timestamp validity/recency and handle RPC/revert errors appropriately. A heartbeat-derived default can be a suggestion, not a universal app policy.
- For supported L2 environments, account for sequencer uptime and a suitable recovery grace period when consuming affected feeds, per official guidance; disclose unsupported networks explicitly.
- Include comments describing assumptions, known gaps, source and metadata update time.
- Separate historical price examples from current valuation checks.
- Do not rely on deprecated fields or assume min/max aggregator answers are protective in every feed.
- Do not claim “production-ready” or “audited” for unaudited examples. Prefer “integration example” and clearly disclose validation requirements.
- Test generated code with representative pinned fixtures; maintain stable source code for existing copy/export controls.

## M1 acceptance criteria

- Existing pages, /v1 API, MCP, and share links still pass baseline checks.
- A representative set of price feeds across Ethereum and supported L2s demonstrates expected fresh, old, unknown, deprecated, and RPC error behavior with deterministic fixtures.
- Market/session-specific and non-price data types are not incorrectly labeled as stale/invalid based on a universal price rule.
- Raw and normalized data can be traced to the correct network, metadata source, timestamps and units; missing provenance is explicit.
- Generated examples include appropriate warnings and compile under the declared supported configuration when compilation is part of the existing validation or a safe CI test.
- Mobile (320–430px) and desktop work; keyboard navigation, visible focus, non-color status labels, error and empty states are tested.
- No mass frontend-triggered RPC fanout, new secrets, mainnet writes, or unapproved cost increases. Document cost and known limitations.

# 7. M2 — Chainlink Integration Security Scanner (flagship release)

## 7.1 Core workflow

Route proposal: `/security/scanner`.

The user selects a chain/environment, optionally chooses an existing LinkNodes feed or CCIP context, then pastes a small Solidity source unit or loads an explicitly labeled sample. The core MVP is **static, read-only, rule-based analysis**; no wallet, sign-in, private key, transaction, mandatory external AI, source retention or contract deployment.

Screen layout:
- Concise heading and scope statement: Chainlink integration checks, not a complete audit.
- Easy input: network, product (Data Feeds initially), optional canonical feed, source editor with size limit, “Try example,” Analyze.
- Analysis status and explicit coverage, including unsupported inputs and prerequisites.
- Report: counts by severity/status, grouped findings; no misleading overall grade.
- Finding details: stable rule ID, impact, confidence/evidence strength, source location/snippet, explanation, relevant network/metadata, remediation guidance, reference, assumptions and verification state.
- Source editor highlights the matching lines; mobile experience remains readable.
- Locally export JSON or Markdown report without publishing it. If suggesting fixes, show a diff/snippet and explain limitations. Never automatically apply changes, deploy code, or represent a generated fix as validated unless the relevant checks actually ran.
- Clear privacy statement: what is sent to the backend, what is retained, whether any third party is used. Default no external AI or source persistence.

Provide an example with an intentionally incomplete integration and an improved fixture. These should be synthetic, harmless educational examples, not exploit targets or demonstrations against actual deployed contracts.

### Scope of inputs

Start with a single Solidity source unit and pinned/recognized interfaces. Validate supported language/compiler ranges explicitly. Do not claim complete cross-file resolution, proxy resolution, inheritance, interprocedural proof or assembly handling without implementing and testing it.

Support additional file sets, public verified contract lookups, and full projects only as future gated features. Do not accept arbitrary RPC URLs, arbitrary dependencies, arbitrary remote imports, shell flags, archive extraction, or execution scripts in v0.1.

## 7.2 Architecture

Prefer a proven Solidity parser/AST compatible with selected versions, reuse existing language stack where feasible. Evaluate maintained parsers and static analysis tools, including compiler AST where appropriate, licensing, supported versions and performance. If considering Slither, defer compiler-driven analysis until safe execution isolation exists; it is not required for the MVP.

Rule interface: evaluate typed parsed/source context + optional catalog/network/policy context → list of findings and applicability results.

- Separate syntax parsing, context resolution, rule evaluation, evidence mapping and presentation.
- Use semantic AST/context where possible; don't use a regex-only scanner and claim verified behavior.
- Handle aliases, wrappers, imported interfaces and dynamic values conservatively. If a pattern cannot be resolved, emit unknown/manual-review instead of asserting an absent security check.
- Maintain rule version and engine version. Deterministic inputs with frozen context produce reproducible outputs.
- Enforce explicit time, memory and source budgets. Do not interpolate source into a shell, execute Solidity, fetch arbitrary URLs, install arbitrary dependencies, or trust comments.
- Prefer fully local/browser-side parsing if it is reliable and efficient for the existing app; otherwise use a bounded API. Run parsing in an appropriate isolated worker boundary to prevent blocking production requests; enforce timeout and terminate workers on budget violation. Review this choice in M0.
- Keep live data lookup limited to known catalog records using existing read-only abstractions; do not allow user-controlled URL destinations.

## 7.3 Initial rule catalog

Implement a small, defensible subset first. Each rule must specify what input proves it, what is heuristic, when it is not applicable or unknown, tests, references, and a documented confidence policy. Choose default severities based on potential impact and use case (not absolute claims about exploitability).

| Rule ID | Check | Evidence / cautions |
|---|---|---|
| CL-DF-001 | Feed chain/address mismatch | Match literal/resolved addresses to canonical registry for the selected chain/environment. Unknown/custom feeds are not automatically malicious; dynamic resolution may be unknown. |
| CL-DF-002 | Recency validation not demonstrated | Detect use of latestRoundData or wrappers and whether the timestamp is used in a meaningful recency policy before relying on the value. Flag for review if incomplete control-flow context. |
| CL-DF-003 | Timestamp validity | Review handling of missing, incomplete, future, or invalid update timestamps; do not assert all interfaces have identical behavior. |
| CL-DF-004 | Answer validation | Detect missing application-appropriate value validation/limits before valuation. Positive-only checks apply to appropriate price instruments, not every feed type. |
| CL-DF-005 | Decimals/units | Examine scaling/casts/assumptions and denomination, including potential precision loss. Fixed scaling may be legitimate if supported by known context. |
| CL-DF-006 | L2 sequencer handling | On relevant supported L2s, evaluate sequencer status and recovery grace period where applicable. L1 and non-applicable cases must not trigger the rule. |
| CL-DF-007 | Staleness policy mismatch | Compare declared thresholds to specific feed metadata and use-case configuration, not a hardcoded global “safe” threshold. Missing policy = manual review. |
| CL-DF-008 | Feed lifecycle status | Use source-backed canonical data to identify deprecated/inactive/new/custom status and explain it. Do not misrepresent lifecycle labels as exploit findings. |
| CL-DF-009 | Untrusted feed configuration | Review access control of a mutable feed or oracle selection, with inheritance/initialization limitations disclosed. |
| CL-DF-010 | Exceptional behavior | Review missing handling for invalid/unavailable oracle input and whether unsafe continuation is possible. An intentional fail-closed revert can be appropriate; no blanket “no fallback” vulnerability. |

MVP focus: CL-DF-001–006 plus lifecycle context if it is inexpensive. Other rules can remain documented as proposed until tests and evidence support them.

Later add CCIP-specific rules in M4. General Solidity detector coverage (reentrancy, authorization, arithmetic, upgradeability) is not the initial differentiator; optional maintained tool integration later, with separate findings, versioning, licenses and coverage.

## 7.4 Finding schema and outcome

Define a typed schema, compatible with repo conventions; illustrative fields:

```json
{
  "schemaVersion": "1.0",
  "engineVersion": "0.1.0",
  "ruleID": "CL-DF-002",
  "ruleVersion": "1",
  "status": "finding",
  "severity": "high",
  "confidence": "medium",
  "title": "Recency validation not demonstrated",
  "locations": [{"file": "Input.sol", "startLine": 12, "endLine": 17}],
  "evidenceSummary": "The supported analysis did not establish a recency policy on this value path.",
  "context": {"chainId": 1, "environment": "mainnet", "catalogSnapshotId": "fixture-1"},
  "assumptions": ["Single source unit", "Selected chain context"],
  "recommendation": "Review and test the configured maximum acceptable data age.",
  "references": ["https://docs.chain.link/data-feeds/overview"],
  "verification": "static-heuristic",
  "limitations": ["External wrappers were not resolved"]
}
```

Statuses: finding, pass-within-scope, unknown, not-applicable, not-run/error. “Pass” represents only a specific evaluated rule under documented assumptions, never a contract guarantee. Distinguish severity from confidence; ambiguous patterns are not proven exploits. Include rule coverage counts and input parse status. Avoid arbitrary percentage scores. Include source hash for reproducibility in a user-downloaded report if useful; it is not a proof of safety. Do not retain source/hash with identifying data without a specific approved retention policy.

## 7.5 API and privacy

If the current app uses /v1 public routes, propose additive endpoints such as:
- `GET /v1/security/rules` — public rule definitions, references and applicability.
- `POST /v1/security/analyze` — bounded single-source analysis, if server-side analysis is needed.
- `GET /v1/security/oracles/{chain}/{feedId}` — bounded health lookup, if needed.
- `GET /v1/security/oracles` — paginated/filtered observations, never an all-feeds live fanout.

Names are proposed; follow the existing resource model and version conventions. Update the OpenAPI document and relevant discovery documentation for implemented routes only. Do not add paid or state-changing agent tools to MCP.

- Require JSON schema validation and explicit request-size/rate/concurrency limits. Proposed initial source size ≤64 KiB UTF-8, one source unit; adjust after load testing, document exact values.
- No arbitrary URL/chain endpoints, no source in query strings. Only allow listed chain IDs and registry resources.
- Reject invalid or unsupported requests with understandable structured errors and documented status codes. Return partial/unknown for analyses that cannot resolve context.
- No raw submitted source, generated findings containing source, or secrets in application logs, analytics, metrics, traces or exception reporting. Redact errors. No storing source by default. Do not enable public report URLs by default.
- Escape all user content in UI and export safely. Apply CSP, security headers, CSRF where relevant, safe CORS and request limits following the current stack.
- No external LLM in v0.1. Future opt-in explanation must be explicit, have data-handling terms and send minimum redacted context. Treat source comments and tool output as untrusted; model output cannot alter severity, evidence, permissions, or execution just because it sounds confident.
- Log only operational metadata necessary to detect abuse, with a bounded retention policy and no source payload. Do not imply zero logs if operational metadata is retained.

## 7.6 Validation and quality gates

Build a versioned fixture corpus with narrow, labeled examples. For each rule: known-trigger, correct/non-trigger, borderline, unknown/unsupported and non-applicable cases where appropriate. Include aliases/wrappers and realistic control flow, but label unresolved cases. Tests should compare stable IDs, outcomes and source spans, not brittle prose.

At minimum:
- Correct vs incorrect chain/address; same symbol across networks; custom address unknown; missing metadata.
- Missing vs demonstrated recency validation; future/incomplete timestamps; reject/warn according to policy.
- Appropriate value bounds; non-price/rate feed where positive-only check is inapplicable.
- Decimals mismatch, valid fixed-decimals use, dynamic decimals unknown; no floating-point loss.
- Supported L2 example with and without relevant sequencer/grace logic; L1 not applicable.
- Empty/malformed source, oversized input, unsupported version, imports not resolved, comments containing deceptive patterns, unusual Unicode, excessive complexity, timeout and worker crash.
- Injection-like strings in user code/comments must be displayed as inert text and must not influence authorization or behavior.
- Frozen catalog and policy snapshot yields same findings across runs. Test changes in metadata snapshot separately.
- Never submit data to third parties, accidentally execute code, or log source.

Report fixture precision/recall per rule where ground truth is available (including false positives, false negatives and unknown rate); do not infer general real-world accuracy from synthetic fixtures. Hold out several examples to avoid tuning only to the initial set. Document what was not analyzed.

Release criteria: every implemented detector has tests, meaningful references and evidence; no unsupported “pass” claims; source size/time/rate limits tested; fail closed where execution cannot be safely controlled; no known critical/high defects in the scanner's own security model; all baseline regression and CI checks pass. A security reviewer must evaluate before exposing any server-side parser to public input.

# 8. M3 — Historical oracle monitoring & configuration intelligence

Implement only after M1/M2 are stable. Start with a curated subset of important feeds, then expand based on measured load and demand.

## Data ingestion

- Reuse existing feed/CCIP metadata ingestion, RPC abstraction, persistence and scheduler. No duplicate indexer or new database unless justified by actual scale.
- Define primary identity as chain ID + environment + canonical address or stable registry ID with address history. Never rely on display symbol alone.
- Version metadata snapshots or retain diffs with effective observation time and source. Preserve old identities across proxy/aggregator migrations.
- Record per-observation raw and normalized values, decimals, applicable semantics, on-chain updatedAt, observedAt, reference block, source/endpoint class, fetch status and error reason. Preserve null/unknown rather than fabricated zeros.
- Keep immutable history where required for reproducibility, but bound retention. A practical proposal: detailed sampled observations for a limited configurable window and downsampled aggregates later, subject to cost/accuracy evaluation. Do not retain everything indefinitely.
- Distinguish stale data, RPC outages, deleted/deprecated metadata, and genuine feed anomalies. Last-good value must have timestamp and explicit stale status.
- Use idempotent jobs, dedupe keys, per-chain concurrency, batching only where RPC/provider supports it, backoff/jitter, timeout, circuit breakers, retry caps, provider quotas, and overall request/time/cost caps. Don't launch 1,455 high-frequency independent pollers.
- Choose adaptive poll rates based on semantics/heartbeat, observed traffic and operational cost; start with on-demand cache plus limited scheduled samples. Measure and report requests/day and storage growth before expansion.
- Handle chain reorgs/finality as appropriate; distinguish provisional from stable observations when exposing block-sensitive changes. Never claim real-time guarantee.

## User-facing features

- Timeline of observed metadata/configuration changes and operational exceptions, with evidence and official source links.
- Historic freshness and normalized values for selected feeds where sufficient data exists; indicate sampling interval and missing periods.
- Comparable feed views across chains, with axes, units, update age and comparability caveats.
- Data provenance/detail panel and documented methodology.
- Later: user-selected watchlists and alert rules, only with approved account/notification/retention design. Alerts deduplicate, debounce, support recovery and communicate source/observed status; do not represent anomaly alerts as proof of an attack.

## Acceptance

A controlled simulated RPC outage does not take down the site or overwrite good data. Replay duplicate events without duplication, discover a sample metadata change and correctly display its timestamp/source, show recovery, verify missing data and old cache visibly, demonstrate bounded concurrency and measured costs. No new external notifications or scheduled production tasks without approval of scope and budget.

# 9. M4 — CCIP Integration Analyzer

Extend the existing lane explorer, not a second competing directory. Implement route `/security/ccip` or integrate the checks into existing CCIP details.

- Accept selected source/destination + environment + optional user contract configuration/source. Use the canonical current CCIP directory and existing registry. Show provenance, registry/protocol version, exact router/selector and support status.
- Distinguish registry-supported lane/configuration from actual observed operational availability and from application's end-to-end security.
- Validate selected source/destination chain selectors and router addresses, sender/receiver expectations and applicable protocol interface version. Account for lane direction and differences between mainnet/testnet.
- Static integration checks: destination allowlist or equivalent trust policy at send time where relevant; receiving endpoint/router restriction (including recognized base contracts); source-chain validation; sender validation where required by application trust model; correct decoding/validation of application payloads; authorization and token handling assumptions; appropriate gas/fees/error-recovery review.
- Document which checks depend on code inheritance, actual configuration, deployment or protocol versions and require manual review. Use current official CCIP guidance. Do not blindly apply older example interfaces to new protocol versions.
- If making reporting about RMN/CCV, executors, token pools, rate limits, finality, lane versions, or other controls, verify supported APIs and source. Do not invent configuration or judge the complete bridge security based solely on a router address.
- Provide validated configuration checklist, relevant snippets, read-only metadata, fixture-backed rule results and test scaffolding. No message sending, live bridging, wallet funding, fee transactions or signing.

Acceptance: correctly matched/mismatched chain selectors and routers; direction/environment cases; tests for a receiver using valid recognized base restrictions vs unresolved/missing router restriction; source/sender allowlist examples and context-sensitive unknown; unsupported versions handled gracefully; no on-chain state changes.

# 10. M5 — Verification Lab (developer education and reproducible testing)

This is the path toward genuinely differentiated, verifiable-by-design engineering.

Start with **local test export rather than arbitrary hosted code execution**. A developer chooses a scenario and downloads a reproducible, pinned, licensed Foundry example or test harness which can be reviewed/run in their own authorized environment.

Suggested initial scenarios:
1. An oracle consumer rejects stale/invalid price data according to selected policy.
2. A consumer correctly normalizes values with different decimal precision.
3. An applicable L2 integration pauses while sequencer unavailable and through configured recovery period.
4. A toy collateral protocol maintains an explicitly defined accounting invariant under allowed operations, with mock price inputs.
5. A simulated CCIP receiver accepts only messages that satisfy its declared trust policy (mocked; no live send).
6. Regression test templates generated for scanner findings, labeled generated/unrun until execution evidence exists.

- Use mocks, deterministic fixtures, test seed, pinned compiler/Foundry dependencies, versioned cases and clear expected behavior. Provide source, command examples, input assumptions, expected properties, output interpretation and documented limitations.
- Distinguish unit tests, fuzzing, stateful invariant testing, symbolic/formal proof. A test pass is evidence within sampled cases, not a mathematical proof that no vulnerability exists.
- Display test artifacts only from actual recorded runs with tool/version, timestamp, scenario hash, seed, run counts, pass/fail/skip and any resource limits.
- No claims of formal verification unless a sound verification method was actually run and properties, assumptions and limits are documented. Explore Solidity SMTChecker/Certora or other tools only after evaluating current suitability, licensing and cost.
- Any future public hosted execution requires a separate threat-model and infrastructure approval. Isolate each job from the application and secrets: non-root, disposable filesystem, restricted syscalls/capabilities, read-only image/source as appropriate, no network egress except explicitly controlled read-only data if approved, strict CPU/RAM/process/disk/time/output limits, no Docker socket, no host mounts or credentials, no arbitrary dependency installation or script execution, and per-tenant separation. Plain Docker alone is not a robust multitenant hostile-code security boundary. If isolation cannot be justified, keep execution local-only.

Acceptance: example artifacts compile and pass in pinned CI; intentionally failing synthetic regression case fails for the expected property; reproduce result from documented steps; coverage/assumptions surfaced; no arbitrary uploaded-code execution in production.

# 11. M6 — Agent Security Playground

The reviewed Agents page currently explains Chainlink for Agents and mirrors a public catalog; do not confuse education/registry data with LinkNodes executing those workflows.

Build a local/pure policy simulator, using synthetic transactions and mock agent identities. Demonstrate a model in which a deterministic authorization layer evaluates proposed actions independently of LLM output:

- Inputs: simulated agent role, action type, chain ID, destination/resource, token amount, relevant price context, transaction and rolling-period policy, protocol allow/deny, optional recipient allowlist, approval state and timestamp.
- Outcomes: allowed within mock policy, denied, approval required, insufficient context. Default deny for undefined actions, expired/missing required approval, malformed requests, unsupported chain, or incomparable units. Explain evidence and rule ID.
- Model amount/unit normalization and explicit oracle freshness policy; do not mix token decimals and fiat values silently. No live funds, wallet operations, or automatic gateway calls.
- Verify policy evaluation in code, not natural-language reasoning. Include tests for attempts to override policy via untrusted notes, conflicting permissions, duplicate requests, expired/replayed approval and missing/invalid data.
- Document this is an educational simulator, not Chainlink's actual gateway enforcement or a validated production smart wallet. Link to official docs for what Chainlink supports. Confirm current product/version and source before making claims.
- Later, optional read-only MCP rule lookup or policy evaluation of mock requests. Never expand MCP into state-changing execution without separate owner approval, formal authentication/authorization, abuse review, and deployment security assessment.

Acceptance: run deterministic allow/deny/approval fixtures, demonstrate blocked unauthorized mock actions, explain limits in the UI, no actual transactions, secrets, funds or grants. Separate demo simulated outputs from observed live data.

# 12. Architecture and maintainability

Prefer a modular monolith or existing service boundary at first. The diagram is conceptual, not an instruction to create microservices.

```text
LinkNodes existing UI & navigation
          |
Existing API / route layer  --- existing read-only MCP
          |
Security application module
   |         |           |
Rule engine  Feed health  (future) job orchestrator
   |         |           |
Typed context resolver / metadata registry
          |
Existing data adapters, cache, persistence, approved RPC providers
```

Use clear interfaces between generic rule evaluation and Chainlink-specific adapters. Keep UI separate from rule logic. No hard dependency on a single model vendor; no AI required for correctness. Extract a library/package only if it reduces coupling and enables reuse, with a stable API and tests. Do not force a new language/framework because it looks cleaner.

Conceptual modules:
- Registry/metadata provider: source-backed chain, feed, lane and version context.
- Observation provider: read-only RPC, normalized responses and freshness.
- Analyzer: input validation/parser, applicability resolver and rule engine.
- Evidence/report: structured findings, original evidence, coverage, export and version.
- Policy/configuration: explicit thresholds, defaults, units, source attribution and versioned rules.
- Frontend security UX: responsive views built out of existing components.
- API/MCP adapter: additive versioned endpoints; read-only MCP semantics unchanged.
- Future scheduler: asynchronous jobs, bounded queues and observability.
- Future verification/agent simulation: isolated and independently enabled.

Suggested records (adapt to existing storage):
- `CatalogSnapshot`: source ID/URL, retrievedAt, digest/version, normalization version.
- `FeedIdentity`: chain ID/environment, stable feed ID, canonical proxy/address, metadata history.
- `Observation`: identity, observedAt, block context, raw answer/decimals, update timestamp, source, fetch status and normalization status.
- `RuleDefinition`: stable ID/version, severity defaults, evidence class, applicability, docs and test coverage.
- `AnalysisResult`: local/transient result, schema/engine version, rule outcomes, context snapshot, unresolved assumptions. Persist only explicitly approved derived summaries; no user source by default.
- `ChangeEvent`: source-backed before/after, observedAt, dedupe key, confidence and lifecycle/recovery state.

Avoid concurrent incompatible schema migrations. Use additive, reversible changes; document backup/rollback and backward compatibility. No migration touching production without owner authorization and verified recovery plan.

# 13. Threat model & operational safeguards (non-negotiable)

Treat the new security product itself as a security-sensitive application. Document assets, trust boundaries, attacker-controlled inputs, data flow, mitigations, residual risks, owners and validation evidence.

Threats to consider:
- Resource exhaustion through pathological source input, long-running analysis, expensive RPC fanout or abuse of free features.
- Source code leaks via logs, traces, exports, caches, analytics, external model APIs or error messages.
- XSS/content injection through contract comments, metadata, names, untrusted external documents, rendered code, Markdown, reports or model output.
- SSRF and untrusted external data through URLs, chain endpoints, metadata ingestion, import resolution or proxy requests.
- RCE/supply-chain issues through parsers, compilers, malicious project dependencies, execution scripts or sandbox escape.
- Poisoned registry data, tampered metadata snapshots, ambiguous identifiers, incorrect chain assumptions and RPC manipulation/failure.
- False reassurance caused by incomplete coverage, incorrect severity, stale data, misleading UI or unjustified proof claims.
- Privilege escalation and accidental writes from agents/tooling. MCP remains read-only.
- Unexpected API changes, dependency compromise, secrets leakage, service downtime and unsafe rollbacks.

Controls: strict schema/allowlist validation, fixed provider configuration, bounded time/size/concurrency, separation of untrusted work, trusted dependency pinning/review and SBOM where feasible, source attribution, explicit unknown states, safe error handling and monitoring. Keep secrets in existing secret-management path, never in repo/CI logs. No arbitrary shell, arbitrary fetch, user-uploaded build scripts, public hosted compiler, Docker socket, or user-provided RPC in MVP. No uncontrolled paid external service calls. Test with synthetic data; never scan live targets without authorization or broadcast exploit instructions or real transactions.

# 14. Design, usability and product growth

Maintain current LinkNodes design language. The site is a serious professional developer tool, not a token marketing website.

- Clear primary workflow, concise copy, readable data tables, good contrast, responsive layout, useful examples, source links and copy actions. No gratuitous cards/badges or duplicate headings.
- Every chart labels units, time zone, sample granularity, and source. Unknown conditions are visible and distinguishable from normal operation.
- Search/filter/sort should be responsive; paginate or virtualize long lists where needed. Routes should be bookmarkable for public, non-sensitive selections; do not put submitted source or private results in URLs.
- Include clear loading/empty/error/retry/partial states; no page crash because a single RPC source fails.
- Maintain accessibility, keyboard navigation, responsive layout and copy feedback.
- Expose useful public, crawlable methodology, rule documentation, examples and feed health information when substantive. Do not index thin generated or duplicate feed pages, user uploads, private reports, or unverified SEO copy. Use canonical links, accurate titles/descriptions, sitemap updates and existing SEO conventions.
- Update public API docs, /llms.txt, /llms-full.txt, agent discovery and MCP as applicable for actually shipped features. Cite public sources; no fabricated statistics or capabilities.
- Product analytics (only if approved and privacy-safe): scanner started/completed, parse failure category, reports exported, rule docs clicked, health status viewed, API utilization, error rates, feed pages visited and repeated tool usage. Do not collect Solidity source, identifiable vulnerability evidence, or user secrets.
- Potential SEO topics derive from genuine utility: Chainlink stale price checks, oracle heartbeat by chain, safe L2 price feeds, CCIP configuration validation, Solidity integration checker, and oracle testing examples. Build useful pages, not keyword spam.

## Commercialization (defer until demand evidence)

Keep existing free workflows free. Consider premium continuous watchlists, custom alerting, higher API limits, CI integration, team reporting, private project scan features and SLA/support after a separate plan. No ad-insertion, checkout, billing, credentials, user accounts or paid infrastructure without approval. Measure adoption before deciding to create a separate general blockchain security site. Confirm organization/employer outside-activity, IP, conflict-of-interest and data restrictions before monetizing. This work must remain personal and public-source-based.

# 15. Research & reference standards

Use current official sources for product-specific behavior, recording URL, retrieval date, affected rule/version and interpretation. Do not copy extensive third-party text. Pin artifacts/versions when needed; verify the current interfaces and compatibility against the repository. Starting references (recheck at implementation):

- LinkNodes public product: https://www.linknodes.io/
- LinkNodes API description: https://www.linknodes.io/v1/openapi.json (verify actual availability; inspect in repo)
- Chainlink Data Feeds overview and monitoring guidance: https://docs.chain.link/data-feeds/overview
- Selecting feeds and risk mitigation: https://docs.chain.link/data-feeds/selecting-data-feeds
- Consuming data feeds: https://docs.chain.link/docs/consuming-data-feeds
- L2 sequencer uptime feeds: https://docs.chain.link/data-feeds/l2-sequencer-feeds
- Feed catalog and network-specific metadata: https://data.chain.link/ and official Chainlink address directories
- CCIP EVM security best practices: https://docs.chain.link/ccip/evm/concepts/best-practices
- CCIP directory: https://docs.chain.link/ccip/directory/mainnet
- Chainlink for Agents: https://docs.chain.link/solutions/chainlink-for-agents (check current product/version)
- Foundry testing/tooling: https://getfoundry.sh/forge/
- Slither documentation: https://github.com/crytic/slither/blob/master/docs/src/Usage.md
- Solidity security guidance and tool behavior: https://docs.soliditylang.org/ (select and pin applicable version)
- NIST SSDF: https://csrc.nist.gov/pubs/sp/800/218/final
- OWASP agentic security references: https://genai.owasp.org/top-10-for-agentic-applications-2026/

Create a rule-to-reference mapping. Cite official Chainlink guidance for oracle policy and CCIP validation, not random blogs. If docs conflict, differ by protocol generation, or don't support a claimed rule, mark uncertainty and resolve before claiming support. For code and fixtures, review license, upstream versions and security advisories. If analyzing synthetic examples, make them independently and clearly label them.

# 16. Nonfunctional targets and observability

Set preliminary budgets and measure rather than promising SLA:
- Existing page/API latency and uptime do not materially regress from M0 baseline. Flag any measured regression >20% in representative repeatable tests for investigation; this is a provisional investigation threshold, not a formal SLA.
- For supported small source units, aim for fast analysis (e.g. p95 <2 s on fixtures under documented load), with a tested hard timeout/upper workload budget and clear partial/error response. Adjust only with evidence; never hide slow/error runs.
- Existing API and MCP maintain backward compatibility; new result schema documented and versioned.
- Rate limits, caches, pagination, batch sizes, RPC usage and concurrency explicitly bounded and configurable within an approved cost envelope.
- Track operational metrics: availability, latency, request size buckets, error/timeout/unknown rates, cache age/hit rate, RPC failures and queue backlog. No source code or secret metrics labels.
- Collect shift in rule accuracy, coverage, false positive/negative fixture counts, and scan completion; alert on system failure before adding broad monitoring automation.
- Automated smoke checks for key routes and API contracts, plus documented manual browser checklist.

# 17. Quality, CI, deployment and rollback

Create a repeatable test matrix using the current project's toolchain:
- Unit tests of data normalization, source selection, rules and bounds.
- Contract/schema tests for public /v1 and existing MCP behavior.
- Integration tests using mocked RPC/known catalog snapshots. CI must not depend exclusively on live third-party services.
- Dedicated negative, timeout, malformed input, and abuse-resistance tests.
- End-to-end UI checks of core routes, mainnet/testnet selection, scanner inputs, outputs, errors, copy/export/share, mobile/desktop and navigation.
- Dependency and secret scanning in CI using existing tooling or reviewed additions. Build/test/lint/typecheck; compile only controlled test fixtures.
- A few read-only live smoke checks with conservative request limits if supported; keep flaky external dependencies distinguishable from core test failures.
- Visual check of production-like preview before merge. Existing home, Data Feeds, CCIP, RWA, Agents, APIs and MCP must still work.
- Ensure deploy workflow respects branch protections/checks where configured. If missing, propose gating policy and obtain owner approval before changing repository/production security settings.

Release in small PRs. Prefer a reversible feature flag/route gate for experimental functionality if existing infrastructure supports it. No giant branch, direct push to protected main, auto-merge, service restarts, production database writes or deploy without owner-approved process. Test rollback path in preview/local environment; document last-known-good release, config toggles, migration compatibility and post-deploy smoke checks. Do not claim “deployed”, “secure”, or “done” without actual evidence.

# 18. Team execution rules

Use the owner's lean agent approach.

**Manager / orchestrator:** own roadmap, discovery plan, task sequencing, acceptance criteria, integration review, QA, risk decisions and concise reporting. Handle small tasks directly. Spawn read-only explorer only when reduced uncertainty justifies delegation. Keep at most two concurrent bounded implementation workers unless owner approves more. Do not create persistent agents or large child sessions unnecessarily.

**Worker A — full-stack & product:** Security hub, integration UX, report presentation, existing route/API integration, accessibility/SEO and browser tests; no independent engine/schema changes without coordination.

**Worker B — security & infrastructure:** deterministic analyzer/health model, rule catalog/fixtures, provenance/validation, bounded execution and CI/test reliability; no unapproved production changes. Where architecture is uncertain, use read-only exploration first and give only one worker ownership of shared files.

Use product/growth research as a bounded task rather than a permanent third implementation worker. Security reviewer should be independent of the code author where feasible. Review code changes yourself as manager even if an agent reports success.

For each task write: ID, status, goal, files/modules owned, dependencies, explicit scope/non-goals, acceptance criteria, expected tests, artifacts, risks, rollback, and evidence. Workers report changed files, test commands/results, limitations, open issues and handoff. Avoid duplicated edits, change scope creep and token-heavy repeated repo audits.

Work on branch/PR with clear commits. Use current repo conventions. PR description must include summary, evidence, before/after, migration/config impact, security/privacy implications, test commands/results (including failures), screenshots for UI changes, known limitations and rollback. Track issues/PRs and docs in Mission Control if already integrated/authorized; do not build separate dashboard infrastructure as part of this project.

After the owner merges an approved milestone, check actual CI/deploy status and begin the next **previously approved** task according to backlog policy only if the observed state is healthy. If checks fail or scope/risk/cost materially changes, stop and report. Never make approvals implied by a merge broader than the approved roadmap.

# 19. Initial deliverables and task breakdown

Start here; adapt exact files after inventory. The suggested identifiers are for tracking, not paths that must already exist.

| ID | Task | Acceptance/evidence |
|---|---|---|
| LN-SEC-001 | Repo discovery & baseline | Existing stack/flows confirmed; threat and cost baseline; docs; regression commands and results |
| LN-SEC-002 | Source metadata & rule foundation | Typed feed identity, provenance and explicit unknown outcomes; frozen fixture tests |
| LN-SEC-003 | Health observation model | Bounded read-only feed queries, status reasons, time/decimal correctness, RPC failure fixtures |
| LN-SEC-004 | Security hub & feed UX | Existing route integration, useful overview and per-feed health, no fabricated data, responsive screenshots |
| LN-SEC-005 | Snippet generator audit | Verify existing templates and add context-specific safeguards/limitations plus controlled tests |
| LN-SEC-006 | Scanner parser + bounded input | Supported version/source scope, schema, input limits, timeout, no code execution or source logging |
| LN-SEC-007 | Initial detection rules | Deterministic fixture-backed CL-DF-001–006 rules or explicitly approved narrower subset; unknown handling |
| LN-SEC-008 | Scan results + export UI | Input workflow, source evidence, coverage, no false assurance, privacy-safe exports |
| LN-SEC-009 | API/docs/MCP compatibility | Additive public contracts and documentation for shipped features only; existing read-only MCP unchanged |
| LN-SEC-010 | Release readiness review | Regression suite, security review, load/error checks, preview screenshots, rollback, owner approval |

Subsequent milestone tasks: monitoring storage/scheduling, curated history, CCIP policy rules, downloadable Foundry verification examples, simulated agent policies, and commercial discovery. They stay unscheduled until MVP quality is proven.

# 20. What the owner expects from your first response

Do NOT just restate this prompt or immediately announce a broad implementation.

First:
1. Inspect the actual repository in read-only mode and confirm what exists.
2. State whether the documented product snapshot matches reality and identify any discrepancies.
3. Propose the leanest feasible M1/M2 architecture based on that codebase, including specific files/modules to reuse and boundaries for new modules.
4. Identify important security risks, unknowns, cost drivers and decisions.
5. Create the scoped task backlog with acceptance criteria, dependencies, estimated effort/risk, and PR grouping.
6. Point out any changes to this brief you recommend and why.
7. Provide the exact first low-risk implementation task and a short execution plan.

Then execute only the first approved stage in the owner's existing agent workflow. Show evidence before requesting review. Preserve existing product uptime and scope. Prefer small demonstrably correct releases over large speculative builds.

# Final success definition

A real developer can start with a known LinkNodes feed on a known network, understand its source configuration and observed health, select appropriate integration guidance, run a bounded static analysis on a supported Solidity example, inspect reproducible evidence and limitations, and export useful results without exposing credentials or executing transactions. The same platform can eventually offer deeper monitoring, cross-chain verification and safe agent simulations.

The core competitive advantage is **trustworthy, chain-aware Chainlink integration security grounded in real metadata and testable engineering**, not the quantity of pages, an impressive-looking security score, or adding AI for its own sake.
