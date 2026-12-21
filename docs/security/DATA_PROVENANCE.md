# Data provenance

Evidence reviewed 2026-12-20 UTC. This is a record of the [checked-in revision](https://github.com/zrogers010/linknodes/tree/5d0a870c3f358bd4f833c7bf55bbe3c34602f63d) and separate [public samples](RELEASE_CHECKLIST.md), not a certification of the running revision.

## Snapshot inventory

Git blob identifiers below identify exact repository files (`git ls-tree HEAD backend/` at the baseline). They are not upstream signatures. Dates are file `generated_at` converted from Unix seconds, not fetch times.

- `backend/registry.json` v3.0.0, `c96e785b5ab9dd04e4cb851f135d707d4c08cdb6`, 2026-12-06 13:18:25 UTC. 1,455 records. Ethereum 1, Arbitrum 42161, Base 8453, Optimism 10, Polygon 137, Avalanche 43114, BNB 56, Gnosis 100, Scroll 534352, Linea 59144, Celo 42220, Sonic 146, zkSync 324.
- `backend/registry_testnet.json` v3.0.0, `864ce0a04e1b422999ca3b2015b80761982fcc5f`, 2026-11-13 17:24:53 UTC. 288 records. Sepolia 11155111, Arbitrum Sepolia 421614, Base Sepolia 84532, Optimism Sepolia 11155420, Polygon Amoy 80002, Avalanche Fuji 43113, BNB testnet 97.
- `backend/ccip_registry.json` and `backend/ccip_registry_testnet.json` v2.0.0, `36b30b42e8eb270dd05b4423c99bd7ba93618f57` and `6b7fa8b54a899d63c84f842bd0c67718aceefea4`, both 2026-12-06 13:20:04 UTC. Nine and seven networks, 49 and 42 configured directions respectively. Do not join to the feed set by position; for example, CCIP includes Wemix.
- `backend/streams_247.json` v1.0.0, `1b2a0758de79dceda8dac642dcc5023fd3baeb54`. No `generated_at` field. 19 Arbitrum entries, report schema v2, list-only. `feedId` is not a Data Feed proxy. This catalog does not supply market status or live reports.

`frontend/sync-registry-data.js` copies these five datasets to `frontend/data/`; `check-registry-sync.js` checks parity. Build, PR approval, deployment and browser cache can all be at different revisions. The feed builder can preserve `generated_at` when unchanged. Operator enrichment can also change a file separately. A successful daily job is not proof that the browser or API has newer data.

## Source to display

**Data Feeds.** [Builder](../../backend/build_registry.py) selects configured network files from the [reference data directory](https://reference-data-directory.vercel.app), excluding hidden and non-proxy rows. `compact` maps `path` to catalog identity, `proxyAddress` to `address`, `contractAddress` to `aggregator` and `secondaryProxyAddress` to `svr_proxy`. Preserve `base_path`, variant, decimals, heartbeat (seconds), `threshold` (deviation percent), category, product/type, market hours, base/quote and shutdown date. Configured RPC and explorer destinations are LinkNodes choices. A build-time chain check on a first provider is not a runtime attestation.

The request-time visibility rule in [main.py](../../backend/main.py) hides an invalid nonempty date or a date strictly before UTC today. Today and future shutdowns are visible but deprecating. With no date, category can still signal deprecation. Do not trust a frozen status across midnight. On 2026-12-20 the files had 31 and two past dates, reconciling 1,424 and 286 visible rows with `/healthz`. Two mainnet records without a positive heartbeat describe sequencer uptime, not ordinary prices.

**Live and historical values.** A configured RPC returns proxy round data, decimals, version and description. These are provider-reported chain observations, not registry fields. Legacy `payload.unix_timestamp` is `updatedAt`; `started_at` is separate. Preserve `raw_integer`, `round_id` and `answered_in_round` as strings. `price` is a display float. A requested round may not exist; phases, gaps or migrations can break sequential assumptions. Historical lookup is not a historical series or proof of the metadata in effect then.

**CCIP.** [Builder](../../backend/build_ccip_registry.py) uses the Chainlink [mainnet](https://docs.chain.link/api/ccip/v1/chains?environment=mainnet) and [testnet](https://docs.chain.link/api/ccip/v1/chains?environment=testnet) chain APIs for chain configuration. `fetch_lane_support` supplies local directed lists. Record source router, destination selector as exact text, environment, endpoint identities and per-field origin. Do not infer the reverse direction, RMN behavior or protocol version from a registry version, npm package, selector or successful structural check.

**Operators.** `backend/build_operators.py` associates on-chain transmitters with `backend/data/nodes/` and local overrides, writes `backend/data/operators.json` and `feed_operators.json` there and updates feed counts. The API and image use the separate `backend/operators.json`. Do not describe a curated listing as complete live participation, reputation or independent confirmation.

**Agents.** `backend/build_agents_catalog.py` uses unpaid [public catalog](https://agents.chain.link/v1/catalog) and item detail GETs. Validate shape and keep the last good copy on failure. The API starts from `backend/agents_catalog.json` and normally refreshes after about 60 s then every 30 minutes per instance; `LINKNODES_DISABLE_AGENTS_REFRESH=1` disables that background work. A missing public USDC price is unknown, not free. An external action description grants no execution authority.

## Required provenance for new results (proposed)

1. Keep requested and resolved environment, network slug, EVM chain ID, exact path and canonical proxy distinct. Compare addresses by validated 20-byte value, retain display form, and never replace a selected proxy with its aggregator, symbol match or sibling. Tie the record to an immutable snapshot ID. Different addresses across revisions are different evidence.
2. Attribute each fact to registry, RPC, LinkNodes derivation or explicit user policy. Carry source identifier and stable public reference, schema version, snapshot ID, generated time and retrieval time when actually captured. Record missing times as null with reason. For packaged files use a build-supplied revision or content identity, not access to a runtime Git checkout. Do not manufacture a fresh timestamp on cache hits.
3. For a read record a non-secret provider label, requested round, observed chain ID, proxy, raw values, decimals, units, `updatedAt`, `observedAt`, cache age and optional block number/hash/time plus pinning status. Use UTC seconds with explicit field units. Keep evaluation time, clock source, session/calendar version, tolerance and rule versions separate. Never export full provider URLs, headers or credentials.
4. On conflicting snapshots or unavailable sources return partial coverage with reasons. Label last-good metadata as such with age; it is not a current read. Retain synthetic regression fixtures and reviewed public snapshots in Git. M1 adds no persistent read history or private data store. Revisit retention before monitoring.

## Reference register

Interpretations reviewed 2026-12-20 against the following official pages. Recheck on implementation and record changes with the affected [rule version](RULE_CATALOG.md). These are guidance, not independent live verification of every address.

- [Data Feeds overview](https://docs.chain.link/data-feeds/overview) — `ORACLE_FRESHNESS` and `ORACLE_VALUE_SANITY` v1: update triggers and application-specific bounds.
- [API reference](https://docs.chain.link/data-feeds/api-reference) — `ORACLE_METADATA_MATCH`, `ORACLE_TIMESTAMP` and `ORACLE_VALUE_SANITY` v1: proxy/interface, decimals, update fields and deprecated `answeredInRound`.
- [Selecting feeds](https://docs.chain.link/data-feeds/selecting-data-feeds) — `ORACLE_CONFIG` and `ORACLE_COMPARE` v1: pricing risk and suitability are contextual, not uptime.
- [L2 sequencer uptime](https://docs.chain.link/data-feeds/l2-sequencer-feeds) — `ORACLE_SEQUENCER` v1: per-network feeds, status and recovery semantics.
- [CCIP directory](https://docs.chain.link/ccip/directory/mainnet) and [Chainlink for Agents](https://docs.chain.link/solutions/chainlink-for-agents) — product context only, no lane or execution rule shipped.

**Rights and retention gate.** No root license or environment template found. The MCP package declares MIT; Tabler attribution is in `frontend/src/components/icons/Icon.tsx`, Inter source/OFL notices in `frontend/fonts/`. These do not establish rights to relicense the project or redistribute upstream catalogs, reports, code or branding. Obtain owner review of upstream terms, RPC quotas, attribution, sample licenses and retention before expansion. Public accessibility is not permission. Infrastructure log retention and analytics settings are unverified.
