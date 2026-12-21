# Regression baseline and release checklist

LN-SEC-001 · 2026-12-20 · base `5d0a870c3f358bd4f833c7bf55bbe3c34602f63d` on `main`. This record is not release authorization. No production writes, deployment, package publication, settings changes or load tests.

## Reproduce the baseline

Use a disposable checkout at the stated revision. The frontend build rewrites tracked `frontend/public/sitemap.xml` and generates assets; do not include these in a docs change. Commands below start at repository root. Local Node 22.14.0, npm 10.9.2, Python 3.13.2; CI targets Node 22 and Python 3.12. Local preinstalled dependencies were incomplete (`sharp`, pytest/MCP); clean installs in an isolated checkout succeeded.

```sh
(cd backend && python3 -m venv .venv && .venv/bin/python -m pip install -r requirements.txt pytest)
(cd backend && LINKNODES_DISABLE_AGENTS_REFRESH=1 .venv/bin/python -m pytest -q --ignore=test_backend.py)
(cd backend && .venv/bin/python validate_ccip_registry.py)
(cd frontend && npm ci --no-audit --no-fund && npm run lint -- --format unix && npm run build)
(cd frontend && node test-malformed-dates.js && node --experimental-strip-types test-market-hours.js && node check-registry-sync.js)
(cd packages/linknodes-mcp && npm ci --no-audit --no-fund && npm test)
```

`test_backend.py` is a separate integration runner, not a pytest module. For a local integration run with public RPC reads, start the first command in one terminal, wait for readiness, run the second from the repository root in another and stop the temporary server afterward. Disabling agent refresh does not block RPC traffic. Do not treat the entire suite as hermetic.

```sh
(cd backend && LINKNODES_DISABLE_AGENTS_REFRESH=1 .venv/bin/python -m uvicorn main:app --host 127.0.0.1 --port 8100)
(cd backend && .venv/bin/python test_backend.py)
```

### Local results

- Pytest **149 passed**, 47.85 s, one aiohttp deprecation warning. Integration runner exited 0 against loopback; unclosed aiohttp client session warnings were visible. No fixes applied. Clean environment resolved FastAPI 0.168.3, web3 8.0.0, MCP 2.4.0, HTTPX 0.29.0, Uvicorn 0.58.0 and pytest 9.2.0. Lower bounds alone do not guarantee this replay.
- CCIP validation passed for nine mainnet and seven testnet networks; this checks structure, not live support. Frontend malformed dates 20/20, market-hours tests passed and all five registry copies matched. Node MCP tests **5 passed**. Backend pytest includes local HTTP MCP initialization and tool listing.
- Frontend TypeScript/build passed. Vite 8.1.4: JS 420.80 kB (116.28 gzip), CSS 38.83 kB (7.43 gzip). Generators reported 1,832 sitemap URLs and 1,832 HTML files, including 1,710 individual feed pages and 91 lane pages. These totals describe different sets; compare paths, not just counts. Fontconfig emitted a default-config warning. Lint exited 0 with unused `escapeHtml` in `prerender.js` and a Fast Refresh export warning in `src/EnvironmentContext.tsx`.
- Docker, Nginx and Foundry were not rerun locally. [Main CI](https://github.com/zrogers010/linknodes/actions/runs/47671707706) at this SHA passed nine jobs: backend, frontend, CCIP registry, Solidity samples, frontend build, Nginx SEO/404, registry sync and both image builds. A passing sample compilation is not a test of every displayed template.
- The [December 20 refresh](https://github.com/zrogers010/linknodes/actions/runs/50630278649) succeeded. At review [data PR #51](https://github.com/zrogers010/linknodes/pull/51) was unmerged, with a [successful run](https://github.com/zrogers010/linknodes/actions/runs/50630527666) and [another requiring action](https://github.com/zrogers010/linknodes/actions/runs/50630528818). [PR #50](https://github.com/zrogers010/linknodes/pull/50) overlaps mobile, navigation and SEO. Neither is in this baseline. No GitHub deployment record established the live revision.

## Public baseline, not a benchmark

Single read-only samples around 22:32–22:33 UTC on [www.linknodes.io](https://www.linknodes.io/), all HTTP 200. Elapsed client milliseconds depend on cache, network and measurement point. No uptime, percentile or production load inference.

- `/healthz` 436 ms: `ok`, registry 3.0.0, mainnet 13 networks / 1,424 feeds / 9 CCIP, testnet 7 / 286 / 7, agents 12 (`2026-12-20T22:07:35Z`, `ok`), 1,692 cache entries. See [raw vs visible counts](DATA_PROVENANCE.md).
- [OpenAPI](https://www.linknodes.io/v1/openapi.json) 237 ms: OpenAPI 3.1.0, app 2.1.0, nine paths. `/.well-known/agent.json` 82 ms, `/llms.txt` 76 ms, `/llms-full.txt` 79 ms. Hosted `/mcp` routing not confirmed; no public handshake attempted.
- `/v1/registry` 715 ms, 1,002,816 decoded bytes; `/v1/ccip/registry` 71 ms; `/v1/streams-247` 361 ms, 19 entries. `/products/data-feeds` 366 ms, `/feeds` 77 ms, `/products/ccip` 79 ms, `/rwa` 87 ms, `/agents` 74 ms, `/operators` 76 ms; corresponding canonicals present.
- `/sitemap.xml` 362 ms, 1,841 `loc` entries vs 1,832 generated locally. Do not assume identical revision or build date. Baseline sitemap generator includes preview products disallowed in `robots.txt`. Reconcile with the open SEO work before adding routes. No Search Console, analytics or infrastructure access was established. Index coverage, traffic, landing pages, visits, conversions, 404 rates, retention and costs remain unknown.

Selected response fields from `GET /v1/query/ethereum/eth-usd` at 22:33:04 UTC (158 ms, cache miss). This is a historical sample of the existing contract, not a live quote or a new policy fixture:

```json
{
  "query_type": "latest_round",
  "meta": {
    "network": "ethereum",
    "chain_id": 1,
    "contract_address": "0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419",
    "decimals": 8,
    "cache": "miss",
    "freshness": {
      "status": "fresh",
      "heartbeat_seconds": 3600,
      "max_age_seconds": 4500,
      "age_seconds": 3233,
      "session": "closed",
      "session_source": "linknodes"
    }
  },
  "payload": {
    "raw_integer": "153358322715",
    "round_id": "129127208515966899160",
    "unix_timestamp": 1797802751
  }
}
```

The session label is a LinkNodes calendar estimate, not evidence that ETH/USD trading was closed. The raw value at eight decimals is `1533.58322715`. The API has no pinned block or independent observation timestamp here. Do not equate client receipt time with block time.

### Visual checkpoints

Local captures supplied with the M0 handoff, not committed as production assets:

- `linknodes-home-desktop.png` — `/` at 1920 × 1080. No document overflow. Feed Catalog, RWA / 24/7, Agents and Node Operators were visible; homepage reported 1,455 feeds.
- `linknodes-eth-usd-mobile.png` — `/feeds/ethereum/eth-usd` at 390 × 844. Document width 390; inner main client width 382 vs scroll width 464. Price and proxy were clipped. The observed 82 px internal overflow would be missed by a document-width-only test.

## Before approving any feature release

At baseline GitHub reported `protected: false` for `main`. The checked-in CI workflow runs on PRs and pushes to `main`; it does not show dedicated dependency or secret checks. Managed settings beyond that are unverified. Proposed owner decision: require a reviewed PR, passing required checks on the candidate, resolved review comments and separate production approval. Confirm existing managed checks or approve suitable dependency and secret checks before changing CI or repository settings. Until then apply these gates manually and record gaps.

- [ ] PR description includes summary, before/after evidence, tests and failures, screenshots for UI changes, migration/configuration impact, privacy and security implications, known limitations and rollback. No direct push, automatic merge or deployment.
- [ ] Manager records base/candidate revisions, approved [task](ROADMAP.md), owner, exclusions, changed files and any overlapping changes. Confirm CI includes new tests by name where lists are explicit. Review dependency, data rights, logging and [threat controls](THREAT_MODEL.md). Independent reviewer signs off or owner records exception.
- [ ] Repeat local checks and all CI jobs on the candidate. Freeze clocks and snapshots for identity, units, lifecycle, cache, failure, missing evidence, session and policy tests. Record coverage and classification errors. Use controlled fixtures for actual emitted snippets, not submitted projects.
- [ ] Compare old/new REST schemas, statuses and representative payloads for mainnet, testnet, latest, historical, missing and unavailable. Verify eight MCP tools and HTTP/stdio contracts locally or in approved preview. Confirm no write capability, payment or discovery of unreleased features.
- [ ] In preview validate `/`, sandbox, catalog/detail, RWA/247, directed CCIP, agents, operators, previews, API, discovery, true 404s and all new direct paths. Inspect title, canonical, sitemap, robots, structured data, public-only sharing and no private indexing. Verify generated assets and Nginx, not just Vite.
- [ ] Capture before/after at desktop and 390 px; also check 320 px, long values, inner overflow, focus, keyboard, contrast, copy feedback, navigation, environment switching, retry, loading, empty and partial states. Only code panes may intentionally scroll horizontally. Confirm no list-page RPC burst.
- [ ] Compare base and candidate in the same isolated environment with identical fixtures, resources and cache state. Separate cold/warm and error cases; record run count, concurrency, p50/p95, timeouts, unknowns, bytes, cache age/hits and outbound calls. Start with 30 serial repetitions per case and repeat noisy samples. Investigate repeatable regressions over 20%; not an SLA. Do not load-test production. No source, secrets, private selections or raw URLs in metrics.
- [ ] Obtain owner approval of provider limits, costs, privacy, actual API/edge routing, deployment method, rollback operator and previous image digests. Record a preview rollback rehearsal and deployment decision. A successful build or merged data PR is not permission to release.

## Rollback and verification

For M0 revert the isolated docs commit only. For later releases, keep old endpoints usable across mixed versions. If the [stop conditions](THREAT_MODEL.md) occur, stop rollout, notify the owner, disable the new surface if a tested control exists, otherwise have the authorized operator restore the previous web image before withdrawing its API support. Restore the matching known-good backend and snapshots as needed. Verify `/healthz`, catalog identity, a known read in each environment, direct feed and CCIP links, MCP and error rates. Record sanitized evidence and require a fix, regression test and fresh approval. No production action is part of this checklist run.
