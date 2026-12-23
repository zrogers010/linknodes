# Single-feed observations · v1

This is an opt-in preview. No scheduler, database, wallet, payment or new MCP tool. The frontend catalog works without the health service. The existing `/v1/query` endpoint retains its historical reads and fallback behavior.

## Enablement and rollback

Before enabling, approve the supported product profile, per-application time assumptions, RPC terms and fleet-wide budget. These **server** variables must all be set at startup:

- `LINKNODES_FEED_HEALTH=1`
- `LINKNODES_HEALTH_TOLERANCE_S`: nonnegative seconds added to the catalog heartbeat, 0–86400.
- `LINKNODES_HEALTH_MAX_AGE_S`: maximum age of the observation **and** block reference at evaluation, 1–86400 seconds. Allow for the chain's block cadence.
- `LINKNODES_HEALTH_RPC_BUDGET`: process-local JSON-RPC calls allowed per hour, at least 10.
- `LINKNODES_HEALTH_PILOT`: comma-separated `environment/network/path` entries. Empty or invalid lists keep health off.

Missing or invalid limits leave the route out of both routing and OpenAPI. The limits above are configuration bounds, not recommended values. Neither a heartbeat nor a successful check is a guarantee. Do not enable across networks if one reviewed policy cannot cover them.

Verify `/v1/openapi.json` and the edge's `/v1/*` routing in preview before building the frontend with `VITE_FEED_HEALTH=1` and the same `VITE_HEALTH_PILOT` list. Unlisted or unsupported feeds keep `/v1/query`. Web Crypto requires HTTPS or localhost. Serve both `/data/registry*.json` files unmodified, from the same release as the API. To roll back, restore the previous web image or rebuild without the frontend flag, then remove the backend flag and restart through the approved release process. No data migration. Do not advertise through public discovery or publish a client before actual enablement.

## Request

`GET /v1/health/{network}/{feed}?environment=mainnet&chain_id=1&proxy={address}&revision={digest}`

Use one exact path (case-sensitive, URL-encoded) and one of each query parameter. Get the network slug, integer EVM chain ID, feed key and proxy `address` from `/data/registry.json` or `/data/registry_testnet.json` for `environment=testnet`. The revision is the lowercase SHA-256 hex of the downloaded JSON bytes after HTTP content decoding, **not** the filtered `/v1/registry`, a reserialization, Git blob ID or generation timestamp. No batch, historical round, arbitrary endpoint or alias selection.

For example, from the repo root, with matching local frontend data and a configured local API, the following issues **one** latest-read request:

```sh
revision=$(shasum -a 256 frontend/data/registry.json | cut -d ' ' -f1)
curl -fsS "http://127.0.0.1:8100/v1/health/ethereum/eth-usd?environment=mainnet&chain_id=1&proxy=0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419&revision=$revision"
```

## Read the report, not just HTTP status

`200` returns `HealthReport` with `schema_version: 1`, requested/resolved identity and snapshot, metadata, policy, observation, `evaluated_at_s`, `cache_age_s` and independent `timestamp`, `freshness`, `value` checks. See the enabled OpenAPI schema for field types and the [rule catalog](RULE_CATALOG.md) for interpretation. All times are Unix seconds except the UTC lifecycle date. Round IDs, raw answers and normalized decimal values are strings. `identity.live_verification` describes the registry lookup only.

- A round object includes a non-secret provider label, observed chain, exact target and block number, hash and time. The service checks chain ID, reads decimals and the latest round at one block number and rechecks the block hash. This is not finality or independent provider agreement.
- `observation: null` means no read: inactive, unsupported or outside the pilot list. Coverage requires catalog `Price` / `Crypto` / `cex_price` / `RefPrice`, explicit base and quote, and an always-on schedule. Ambiguous products and missing testnet units are not inferred. Other data stays available in the sandbox and on the standard lookup.
- A string observation is a categorized failure, such as `rpc_timeout`, `rpc_unavailable`, `rpc_rate_limited`, `provider_chain_mismatch` or `block_changed`. Do not treat this as a failed feed. Check `outcome` and `reason` for each rule; a measured timestamp does not establish correct decimals.
- `404` unknown exact path/network or disabled route; `409` identity or revision conflict (refresh the static catalog); `422` invalid arguments; `429` rate limit; `503` local saturation (respect `Retry-After`). No automatic client retries.

## Operating envelope

Latest only. One attempt per configured provider, at most two providers, four seconds each within eight seconds total. A normal attempt uses five sequential JSON-RPC calls. Four distinct reads per process, at most 32 waiters per identity, no queue for new targets at capacity. Identical requests share work. Successful reads are reused for five seconds, up to 256 entries keyed by full identity including revision. Failures are not cached. A process reserves ten calls before starting a new observation and refuses the read when that reservation would exceed the hourly budget. Window counters reset together each hour. `GET /v1/health/usage` returns process-local aggregates only. The existing IP rate limit still applies. These are per-process limits; budget for all replicas, legacy traffic and reorgs. No calls on list pages.

Offline checks from `backend/`: `python -m pytest -q test_feed_identity.py test_feed_health.py test_health_reader.py test_health_api.py test_request_time_status.py test_mcp_server.py`. Tests supply fixed clocks and mock Web3 replies; they need no provider credentials.
