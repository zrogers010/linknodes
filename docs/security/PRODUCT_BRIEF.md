# LinkNodes: build and verify safer Chainlink integrations

M0 · LN-SEC-001 · 2026-12-20 · [source baseline](https://github.com/zrogers010/linknodes/tree/5d0a870c3f358bd4f833c7bf55bbe3c34602f63d). Discovery and proposals only. No new product capability is live as a result of this work.

## Developer outcome

A developer opening Ethereum ETH/USD should be able to identify the exact proxy, inspect what the catalog says, see what was read and when, understand the applicable update policy, and copy an example with its assumptions. If the network cannot be confirmed, the developer should see why, not a different feed or a reassuring badge. A reviewer should be able to reproduce the interpretation from versioned evidence.

Preserve the free, wallet-free sandbox, existing links, historical round reads, copy actions, REST clients and read-only agent tools. Add context where developers already make decisions. No second app, generic dashboard, paid workflow, account, transaction, or universal security score.

## How the December product snapshot compares

- **Catalog:** the homepage count is real but is not a count of live observations. The mainnet file contains 1,455 entries across 13 chains. On December 20 the API showed 1,424: 31 shutdown dates had passed. Testnet was 288 vs 286 on seven chains. Explain the denominator and UTC cutoff instead of hardcoding a new total. Neither count establishes freshness.
- **Sandbox:** latest and specified rounds are read on demand. There is no stored time series. The existing lookup can cross environments or pick a Smart Value Recapture (SVR) variant. A successful convenience lookup is not evidence of an exact match. Catalog pricing-risk labels are not health results.
- **Integration examples:** the sandbox has Solidity, JavaScript, Python and cURL. Detail has separate templates. Some examples already check timestamps, sign and scale; the assumptions differ. Compilation of separate samples does not substantiate “production-ready” for every generated example.
- **CCIP:** nine mainnet networks in the explorer, but configured directions are locally maintained. A router and selector do not establish current lane availability or a deployed protocol version.
- **Other products:** RWA and 24/7 pages mix educational context with distinct catalogs. The 19 Arbitrum Streams entries are list-only, not proxy prices. Agents mirrors public catalog information, not paid workflow execution. Operators is a directory. Functions, VRF and Automation are previews.
- **Access:** public API, OpenAPI and discovery files responded. Both MCP implementations exist; the public HTTP mount and npm publication are not established by that fact. The mainnet/testnet selector exists but sandbox URLs do not encode the selection. Mobile detail clipped price and address in the sampled viewport.

See [architecture](ARCHITECTURE.md) for the code paths, [data provenance](DATA_PROVENANCE.md) for snapshot identities and [release checklist](RELEASE_CHECKLIST.md) for measurements and gaps.

## Recommended first release, subject to owner approval

1. **M1: inspect a feed.** Add Security to existing navigation. Use `/security` for coverage and entry points, `/security/methodology` for sources, limitations and corrections, and `/security/oracles` as a filtered catalog view. Extend `/feeds/:chain/:feed` with “Health & integration checks”; do not generate a second detail URL. Surface links from relevant product pages only when useful.
2. Show identity, source category, lifecycle and observation separately. Present exact units, raw value, update time, observation time, time reference, threshold, applicability and retry guidance. Start with documented always-on price feeds. Enable other classes only with reviewed fixtures. An unqueried row says **not observed**. Never issue a catalog-wide RPC sweep on page load.
3. Align example copy, assumptions and controlled tests with the selected chain and product. An off-chain observation neither protects a consumer on-chain nor verifies an integration.
4. **M2 scope change requested:** offer an optional local worksheet for explicit configuration, educational checklists and a redacted evidence download. No source intake, vulnerability scanner, contract execution or automated verdict. This is a narrower deliverable, not completion of the original scanner milestone. Keep it on hold unless the owner accepts the change.

Success means a developer can distinguish a dated registry entry from a recent read, explain a missing result, reproduce a policy decision and still use existing tools. Validate by fixture replay and a keyboard/mobile walkthrough, not by number of green rows. No history chart, monitoring promise, hidden polling, thin SEO pages or marketing for unreleased tools.

## Decisions

- **Now:** review M0 and authorize only the internal identity and provenance slice in the [roadmap](ROADMAP.md). No change to public resolution behavior.
- **Before live reads or public claims:** approve supported profiles, clock/tolerance policy, source rights, provider budgets, error handling and an owner for corrections. Confirm deployment routing and rollback access. See the [rule catalog](RULE_CATALOG.md) and [threat model](THREAT_MODEL.md).
- **Before private inputs or analytics:** approve the revised M2 scope and privacy boundary. Establish retention, consent and distribution rights first. No new tracking or external processing by default.
