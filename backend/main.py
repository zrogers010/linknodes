"""
LinkNodes Core Engine
=====================
The query engine behind the "Postman for Chainlink developers".

Stateless and un-gated: every request is a set of concurrent read-only
`eth_call`s against free-tier public RPCs. No database, no node, no accounts.
The full Chainlink Data Feeds catalog (generated from Chainlink's own
reference-data directory by `build_registry.py`) lives in `registry.json`,
loaded into memory at boot for O(1) lookups.

Production posture (still zero infrastructure):
- Micro-cache: latest-round responses are cached in-memory for a few seconds,
  historical rounds for an hour (they are immutable). This bounds upstream RPC
  load to O(feeds) instead of O(users).
- Rate limit: a small per-IP sliding window keeps abusive clients from burning
  shared public-RPC goodwill. Generous enough that no human ever sees it.
"""

import asyncio
import json
import os
import threading
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path

import uvicorn
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from starlette.routing import Mount, Route as StarletteRoute
from web3 import AsyncWeb3

from build_agents_catalog import (
    build_catalog,
    empty_catalog,
    load_existing,
    load_selector_labels,
    should_keep_last_good,
)
from health_api import load_registry, register_health
from health_reader import HealthReader
from market_hours import assess_freshness
from mcp_server import create_mcp_http_app, mcp as linknodes_mcp


class _McpHttpHolder:
    """ASGI wrapper so POST /mcp works without a trailing-slash 307."""

    def __init__(self) -> None:
        self.app = create_mcp_http_app()

    async def __call__(self, scope, receive, send):
        if scope.get("type") in ("http", "websocket"):
            path = scope.get("path", "")
            if path in ("/mcp", "/mcp/"):
                scope = dict(scope)
                scope["path"] = "/"
                scope["raw_path"] = b"/"
        await self.app(scope, receive, send)


MCP_HTTP = _McpHttpHolder()

REGISTRY_MAINNET_PATH = Path(__file__).parent / "registry.json"
REGISTRY_MAINNET, MAINNET_REVISION = load_registry(REGISTRY_MAINNET_PATH)

REGISTRY_TESTNET_PATH = Path(__file__).parent / "registry_testnet.json"
REGISTRY_TESTNET, TESTNET_REVISION = load_registry(REGISTRY_TESTNET_PATH)

OPERATORS_PATH = Path(__file__).parent / "operators.json"
OPERATORS: dict = json.loads(OPERATORS_PATH.read_text())

CCIP_REGISTRY_MAINNET_PATH = Path(__file__).parent / "ccip_registry.json"
CCIP_REGISTRY_MAINNET: dict = json.loads(CCIP_REGISTRY_MAINNET_PATH.read_text())

CCIP_REGISTRY_TESTNET_PATH = Path(__file__).parent / "ccip_registry_testnet.json"
CCIP_REGISTRY_TESTNET: dict = json.loads(CCIP_REGISTRY_TESTNET_PATH.read_text())

STREAMS_247_PATH = Path(__file__).parent / "streams_247.json"
STREAMS_247: dict = json.loads(STREAMS_247_PATH.read_text()) if STREAMS_247_PATH.exists() else {
    "version": "1.0.0",
    "count": 0,
    "streams": [],
}

AGENTS_CATALOG_PATH = Path(__file__).parent / "agents_catalog.json"
AGENTS_CATALOG: dict = load_existing(AGENTS_CATALOG_PATH) or empty_catalog()
_agents_catalog_lock = threading.Lock()
AGENTS_CATALOG_REFRESH_S = 30 * 60
CCIP_SELECTOR_LABELS = load_selector_labels(Path(__file__).parent / "ccip_registry.json")


def get_agents_catalog() -> dict:
    """Return the in-memory agents catalog (baked file, plus optional live refresh)."""
    with _agents_catalog_lock:
        return AGENTS_CATALOG


def refresh_agents_catalog_in_place() -> bool:
    """Re-fetch the gateway catalog. On failure, keep the last good in-memory copy."""
    try:
        catalog, _statuses = build_catalog(CCIP_SELECTOR_LABELS)
        with _agents_catalog_lock:
            previous = dict(AGENTS_CATALOG)
        if should_keep_last_good(catalog, previous):
            return False
        with _agents_catalog_lock:
            AGENTS_CATALOG.clear()
            AGENTS_CATALOG.update(catalog)
        return True
    except Exception:
        return False


@asynccontextmanager
async def _lifespan(_app: FastAPI):
    """MCP session manager + optional in-process agents catalog refresh."""
    refresh_disabled = (
        os.environ.get("LINKNODES_DISABLE_AGENTS_REFRESH") == "1"
        or os.environ.get("PYTEST_CURRENT_TEST")
    )
    stop = asyncio.Event()

    async def _loop() -> None:
        first = True
        while not stop.is_set():
            timeout = 60 if first else AGENTS_CATALOG_REFRESH_S
            first = False
            try:
                await asyncio.wait_for(stop.wait(), timeout=timeout)
                return
            except asyncio.TimeoutError:
                await asyncio.to_thread(refresh_agents_catalog_in_place)

    # Rebuild the mounted /mcp app so session_manager.run() can start again
    # after TestClient (or a process recycle) exits a previous lifespan.
    MCP_HTTP.app = create_mcp_http_app()
    for route in _app.router.routes:
        if isinstance(route, Mount) and route.path == "/mcp":
            route.app = MCP_HTTP.app
            break

    async with linknodes_mcp.session_manager.run():
        if refresh_disabled:
            yield
            return
        task = asyncio.create_task(_loop())
        try:
            yield
        finally:
            stop.set()
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass


def get_registry(environment: str = "mainnet") -> dict:
    """Get the appropriate registry based on environment."""
    return REGISTRY_TESTNET if environment == "testnet" else REGISTRY_MAINNET


def get_ccip_registry(environment: str = "mainnet") -> dict:
    """Get the appropriate CCIP registry based on environment."""
    return CCIP_REGISTRY_TESTNET if environment == "testnet" else CCIP_REGISTRY_MAINNET


# Injectable clock for testing shutdown logic
def _utc_now() -> datetime:
    """Get current UTC time. Injectable for testing."""
    return datetime.now(timezone.utc)

_CLOCK_OVERRIDE: datetime | None = None

def set_test_clock(dt: datetime | None) -> None:
    """Set a test clock override. Pass None to reset to real time.
    
    Normalizes to UTC:
    - Naive datetime -> treated as UTC (adds UTC timezone)
    - Aware datetime -> converted to UTC
    """
    global _CLOCK_OVERRIDE
    if dt is None:
        _CLOCK_OVERRIDE = None
    elif dt.tzinfo is None:
        # Naive datetime - treat as UTC
        _CLOCK_OVERRIDE = dt.replace(tzinfo=timezone.utc)
    else:
        # Aware datetime - convert to UTC
        _CLOCK_OVERRIDE = dt.astimezone(timezone.utc)

def get_current_time() -> datetime:
    """Get current time, respecting test clock override."""
    return _CLOCK_OVERRIDE if _CLOCK_OVERRIDE is not None else _utc_now()


def is_feed_visible(feed_meta: dict) -> bool:
    """Determine if a feed should be visible at request time.
    
    Recomputes status based on shutdown_date vs UTC now:
    - Feeds with past shutdown dates are hidden (status: shut_down)
    - Feeds with today/future shutdown dates or category=deprecating are visible (status: deprecating)
    - All other feeds are visible (status: active)
    - Malformed shutdown dates (not strict ISO YYYY-MM-DD) are treated as immediate shutdown (hidden)
    """
    shutdown_date_str = feed_meta.get("shutdown_date")
    category = feed_meta.get("category", "unranked")
    
    if shutdown_date_str:
        # Validate strict ISO YYYY-MM-DD format and parseable as date
        import re
        from datetime import date
        
        if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', shutdown_date_str):
            # Malformed format => treat as immediate shutdown => hidden
            return False
        
        try:
            date.fromisoformat(shutdown_date_str)
        except ValueError:
            # Invalid date => treat as immediate shutdown => hidden
            return False
        
        # Recompute status at request time
        utc_now = get_current_time().strftime("%Y-%m-%d")
        
        # shutdown_date_str is in ISO YYYY-MM-DD format
        if shutdown_date_str < utc_now:
            # Past date => shut_down => hidden
            return False
        # Today or future => deprecating => visible
        return True
    
    # No shutdown date => visible (active or deprecating based on category)
    return True


def filter_visible_feeds(feeds: dict) -> dict:
    """Filter feeds dict to only include visible feeds at request time."""
    return {slug: meta for slug, meta in feeds.items() if is_feed_visible(meta)}


def recompute_feed_status(feed_meta: dict) -> str:
    """Recompute feed status at request time using current UTC date."""
    from build_registry import compute_feed_status
    
    shutdown_date_iso = feed_meta.get("shutdown_date")
    category = feed_meta.get("category", "unranked")
    utc_now = get_current_time().strftime("%Y-%m-%d")
    
    return compute_feed_status(category, shutdown_date_iso, utc_now)


def recompute_feeds_status(feeds: dict) -> dict:
    """Return feeds dict with status recomputed at request time."""
    return {
        slug: {**meta, "status": recompute_feed_status(meta)}
        for slug, meta in feeds.items()
    }


RPC_TIMEOUT_S = 8.0
LATEST_CACHE_TTL_S = 5.0       # Chainlink updates on heartbeat/deviation; 5s loses nothing
HISTORICAL_CACHE_TTL_S = 3600  # past rounds never change
RATE_LIMIT_WINDOW_S = 60
RATE_LIMIT_MAX_REQUESTS = 120

# Minimal view-only AggregatorV3 ABI: live reads, historical rounds, metadata.
CHAINLINK_ABI = [
    {
        "inputs": [],
        "name": "latestRoundData",
        "outputs": [
            {"internalType": "uint80", "name": "roundId", "type": "uint80"},
            {"internalType": "int256", "name": "answer", "type": "int256"},
            {"internalType": "uint256", "name": "startedAt", "type": "uint256"},
            {"internalType": "uint256", "name": "updatedAt", "type": "uint256"},
            {"internalType": "uint80", "name": "answeredInRound", "type": "uint80"},
        ],
        "stateMutability": "view",
        "type": "function",
    },
    {
        "inputs": [{"internalType": "uint80", "name": "_roundId", "type": "uint80"}],
        "name": "getRoundData",
        "outputs": [
            {"internalType": "uint80", "name": "roundId", "type": "uint80"},
            {"internalType": "int256", "name": "answer", "type": "int256"},
            {"internalType": "uint256", "name": "startedAt", "type": "uint256"},
            {"internalType": "uint256", "name": "updatedAt", "type": "uint256"},
            {"internalType": "uint80", "name": "answeredInRound", "type": "uint80"},
        ],
        "stateMutability": "view",
        "type": "function",
    },
    {
        "inputs": [],
        "name": "decimals",
        "outputs": [{"internalType": "uint8", "name": "", "type": "uint8"}],
        "stateMutability": "view",
        "type": "function",
    },
    {
        "inputs": [],
        "name": "description",
        "outputs": [{"internalType": "string", "name": "", "type": "string"}],
        "stateMutability": "view",
        "type": "function",
    },
    {
        "inputs": [],
        "name": "version",
        "outputs": [{"internalType": "uint256", "name": "", "type": "uint256"}],
        "stateMutability": "view",
        "type": "function",
    },
]

# Aggregator metadata is immutable per proxy version; memoizing it keeps
# repeat queries at a single eth_call without any persistence layer.
_static_meta_cache: dict[tuple[str, str], tuple[int, str, int]] = {}

# (network, feed, round_id) -> (expires_at_monotonic, response_dict)
_response_cache: dict[tuple[str, str, int | None], tuple[float, dict]] = {}

# ip -> recent request timestamps (monotonic)
_rate_buckets: dict[str, deque[float]] = defaultdict(deque)

app = FastAPI(
    title="LinkNodes API",
    version="2.1.0",
    description=(
        "Read-only public API for the LinkNodes Chainlink developer toolkit. "
        "No API keys. Rate limited to 120 requests/minute/IP. "
        "OpenAPI is served at `/v1/openapi.json` (FastAPI's default `/openapi.json` "
        "is not used because the public site only proxies `/v1/*`)."
    ),
    openapi_url="/v1/openapi.json",
    docs_url="/v1/docs",
    redoc_url=None,
    lifespan=_lifespan,
    servers=[
        {"url": "https://www.linknodes.io", "description": "Production"},
        {"url": "http://localhost:8100", "description": "Local backend"},
    ],
    openapi_tags=[
        {"name": "feeds", "description": "Data Feeds catalog, live reads, and cross-chain compare"},
        {"name": "ccip", "description": "CCIP registry and lane lookup"},
        {"name": "catalogs", "description": "Operators, 24/7 streams, and Chainlink for Agents catalog"},
        {"name": "meta", "description": "Health"},
    ],
)

# Universal CORS: the sandbox is a public utility, callable from anywhere.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
# The full-catalog registry is ~450 KB raw; gzip ships it in ~15% of that.
app.add_middleware(GZipMiddleware, minimum_size=1024)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    """Low-risk browser headers for the public API (HSTS is ignored on plain HTTP)."""
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    return response

# Streamable HTTP MCP on the same process — no extra host, container, or LB.
# Exact /mcp (no 307) plus /mcp/* for the mounted Streamable HTTP app.
_app_routes = app.router.routes
_app_routes.insert(
    0,
    StarletteRoute(
        "/mcp",
        endpoint=MCP_HTTP,
        methods=["GET", "POST", "DELETE", "OPTIONS", "HEAD"],
    ),
)
app.mount("/mcp", MCP_HTTP.app)


@app.middleware("http")
async def rate_limit(request: Request, call_next):
    if request.url.path.startswith("/v1/") or request.url.path.startswith("/mcp"):
        # X-Forwarded-For: client, proxy1, proxy2, ..., ALB
        # The ALB appends the real client IP as the last entry (rightmost trusted hop).
        # Earlier entries can be spoofed by the client. We trust the last entry when behind ALB.
        forwarded_for = request.headers.get("X-Forwarded-For")
        if forwarded_for:
            # Take the LAST IP in the chain (ALB-appended client IP)
            # This prevents spoofing: clients can add fake IPs but can't remove the real one the ALB adds
            ips = [ip.strip() for ip in forwarded_for.split(',')]
            ip = ips[-1] if ips else "unknown"
        else:
            # Direct connection (no proxy/ALB)
            ip = request.client.host if request.client else "unknown"
        
        now = time.monotonic()
        bucket = _rate_buckets[ip]
        while bucket and now - bucket[0] > RATE_LIMIT_WINDOW_S:
            bucket.popleft()
        if len(_rate_buckets) > 10000:
            for stale_ip in [k for k, v in _rate_buckets.items() if not v or now - v[-1] > RATE_LIMIT_WINDOW_S]:
                del _rate_buckets[stale_ip]
        if len(bucket) >= RATE_LIMIT_MAX_REQUESTS:
            return JSONResponse(
                status_code=429,
                content={"detail": "Rate limit exceeded (120 requests/min). The API is free; please pace your calls."},
                headers={"Retry-After": str(RATE_LIMIT_WINDOW_S)},
            )
        bucket.append(now)
    return await call_next(request)


def _resolve(network: str, feed: str, environment: str = "mainnet") -> tuple[dict, dict, str | None]:
    """
    Resolve network and feed, returning (network_data, feed_data, resolved_name).
    resolved_name is set if we fell back to a variant (e.g., eth-usd -> eth-usd-svr).
    Chain slugs are globally unique, so if not found in the requested environment, try the other.
    Filters out shut-down feeds at request time.
    """
    registry = get_registry(environment)
    net = registry["networks"].get(network.lower())
    
    # If not found in requested environment, try the other environment (chain slugs are unique)
    if not net:
        alt_env = "testnet" if environment == "mainnet" else "mainnet"
        alt_registry = get_registry(alt_env)
        net = alt_registry["networks"].get(network.lower())
    
    if not net:
        raise HTTPException(status_code=400, detail=f"Unknown network '{network}'.")
    
    # Try exact match first (check if feed exists, even if shut down)
    feed_lower = feed.lower()
    all_feeds = net["feeds"]
    
    # If the requested feed exists but is shut down, return 404 immediately
    # Do NOT fall back to SVR variants or base feeds
    if feed_lower in all_feeds and not is_feed_visible(all_feeds[feed_lower]):
        raise HTTPException(status_code=404, detail=f"Feed '{feed}' not found on {net['label']}.")
    
    # Filter visible feeds at request time
    visible_feeds = filter_visible_feeds(all_feeds)
    
    feed_meta = visible_feeds.get(feed_lower)
    resolved_name = None
    
    # If not found, try SVR (Smart Value Recapture) variants
    # Prefer plain -svr, then -shared-svr, then -shared-svr-2
    if not feed_meta:
        for suffix in ['-svr', '-shared-svr', '-shared-svr-2']:
            variant = f"{feed_lower}{suffix}"
            if variant in visible_feeds:
                feed_meta = visible_feeds[variant]
                resolved_name = variant
                break
        
        # If still not found, try removing -svr suffix (reverse direction)
        if not feed_meta and feed_lower.endswith('-svr'):
            base_name = feed_lower.replace('-svr', '').replace('-shared', '')
            if base_name in visible_feeds:
                feed_meta = visible_feeds[base_name]
                resolved_name = base_name
    
    if not feed_meta:
        # Provide helpful error with close matches from visible feeds
        available_feeds = list(visible_feeds.keys())
        close_matches = [f for f in available_feeds if feed_lower in f or f in feed_lower][:5]
        
        error_msg = f"Feed '{feed}' not found on {net['label']}."
        if close_matches:
            error_msg += f" Did you mean: {', '.join(close_matches)}?"
        else:
            error_msg += f" Available feeds: {len(available_feeds)} total. Try /v1/registry to see all feeds."
        
        raise HTTPException(status_code=404, detail=error_msg)
    
    return net, feed_meta, resolved_name


def _feed_contract(w3: AsyncWeb3, address: str):
    """Shared read-only interface; callers own provider budgets and cache semantics."""
    return w3.eth.contract(address=w3.to_checksum_address(address), abi=CHAINLINK_ABI)


register_health(
    app,
    {"mainnet": (REGISTRY_MAINNET, MAINNET_REVISION), "testnet": (REGISTRY_TESTNET, TESTNET_REVISION)},
    HealthReader(_feed_contract), os.environ, get_current_time,
)


async def _read_feed(network: str, feed: str, round_id: int | None, environment: str = "mainnet") -> dict:
    """Core read path: micro-cache, then concurrent eth_calls with RPC failover.
    
    Note: _resolve() must be called BEFORE the cache lookup. It filters out shut-down
    feeds via filter_visible_feeds(), ensuring they 404 immediately at request time
    rather than being served from cache.
    """
    # Resolve feed first - this 404s shut-down feeds before cache lookup
    net, feed_meta, resolved_name = _resolve(network, feed, environment)
    
    cache_key = (environment, network, feed, round_id)
    cache_entry = _response_cache.get(cache_key)
    if cache_entry and cache_entry[0] > time.monotonic():
        cached = dict(cache_entry[1])
        cached["meta"] = {**cached["meta"], "cache": "hit"}
        return cached

    address = feed_meta["address"]

    last_error: Exception | None = None
    for rpc_url in net["rpc_urls"]:
        w3 = AsyncWeb3(AsyncWeb3.AsyncHTTPProvider(rpc_url, request_kwargs={"timeout": RPC_TIMEOUT_S}))
        contract = _feed_contract(w3, address)
        round_fn = (
            contract.functions.getRoundData(round_id)
            if round_id is not None
            else contract.functions.latestRoundData()
        )
        meta_key = (network, feed)
        try:
            started = time.perf_counter()
            if meta_key in _static_meta_cache:
                decimals, description, agg_version = _static_meta_cache[meta_key]
                round_data = await round_fn.call()
            else:
                decimals, description, agg_version, round_data = await asyncio.gather(
                    contract.functions.decimals().call(),
                    contract.functions.description().call(),
                    contract.functions.version().call(),
                    round_fn.call(),
                )
                _static_meta_cache[meta_key] = (decimals, description, agg_version)
            elapsed_ms = round((time.perf_counter() - started) * 1000, 1)
        except Exception as exc:
            # A revert is a deterministic contract answer (e.g. a round that
            # never existed), not an infrastructure failure -- don't fail over.
            if round_id is not None and "revert" in str(exc).lower():
                raise HTTPException(
                    status_code=404,
                    detail=f"The aggregator reverted for round_id={round_id}. Round IDs encode "
                    "the proxy phase in the upper 16 bits; use a roundId returned by a "
                    "previous latestRoundData() call.",
                )
            last_error = exc
            continue  # RPC flake -> fail over to the next public node

        rid, answer, started_at, updated_at, answered_in_round = round_data
        if round_id is not None and updated_at == 0:
            raise HTTPException(
                status_code=404,
                detail=f"Round {round_id} does not exist on this aggregator phase. "
                "Round IDs encode the proxy phase in the upper 16 bits; try a roundId "
                "returned by a previous latestRoundData() call.",
            )

        response = {
            "success": True,
            "provider": "chainlink",
            "query_type": "historical_round" if round_id is not None else "latest_round",
            "meta": {
                "network": network,
                "chain_id": net["chain_id"],
                "feed_name": feed_meta["name"],
                "contract_address": address,
                "explorer_url": f"{net['explorer']}/address/{address}",
                "onchain_description": description,
                "decimals": decimals,
                "aggregator_version": agg_version,
                "feed_type": feed_meta["feed_type"],
                "risk_category": feed_meta["category"],
                "status": recompute_feed_status(feed_meta),
                "heartbeat_seconds": feed_meta["heartbeat"],
                "deviation_threshold_pct": feed_meta["deviation_threshold_pct"],
                "market_hours": feed_meta["market_hours"],
                "is_247": bool(feed_meta.get("is_247")),
                "rpc_endpoint": rpc_url,
                "rpc_latency_ms": elapsed_ms,
                "cache": "miss",
            },
            "payload": {
                "price": answer / (10**decimals),
                "raw_integer": str(answer),
                "round_id": str(rid),
                "answered_in_round": str(answered_in_round),
                "started_at": started_at,
                "unix_timestamp": updated_at,
                "staleness_seconds": max(0, int(time.time()) - updated_at),
            },
        }
        response["meta"]["freshness"] = assess_freshness(
            market_hours=feed_meta.get("market_hours"),
            heartbeat=feed_meta.get("heartbeat"),
            updated_at=updated_at,
            is_247=bool(feed_meta.get("is_247")),
        )
        
        # Add resolution info if we fell back to a variant
        if resolved_name:
            response["meta"]["resolved_from"] = feed
            response["meta"]["resolved_to"] = resolved_name
            if "-svr" in resolved_name:
                response["meta"]["resolution_note"] = (
                    "Resolved to SVR (Smart Value Recapture) variant. "
                    "SVR feeds implement Smart Value Recapture to minimize oracle extractable value (OEV). "
                    "See: https://docs.chain.link/data-feeds/svr-feeds"
                )
        
        ttl = HISTORICAL_CACHE_TTL_S if round_id is not None else LATEST_CACHE_TTL_S
        _response_cache[cache_key] = (time.monotonic() + ttl, response)
        if len(_response_cache) > 8192:
            now = time.monotonic()
            for key in [k for k, (exp, _) in _response_cache.items() if exp <= now]:
                del _response_cache[key]
        return response

    raise HTTPException(status_code=502, detail=f"All public RPC nodes failed for {network}: {last_error}")


@app.get("/v1/registry", tags=["feeds"])
async def api_get_registry(
    environment: str = Query("mainnet", description="Environment: mainnet or testnet")
):
    """Full static catalog so the frontend renders every selector from one source of truth.
    Filters out shut-down feeds at request time based on UTC current time."""
    env = environment.lower()
    if env not in ["mainnet", "testnet"]:
        raise HTTPException(status_code=400, detail="environment must be 'mainnet' or 'testnet'")
    
    registry = get_registry(env)
    
    # Filter visible feeds and recompute status for each network
    filtered_registry = {
        **registry,
        "networks": {
            net_slug: {
                **net_data,
                "feeds": recompute_feeds_status(filter_visible_feeds(net_data["feeds"])),
                "feed_count": len(filter_visible_feeds(net_data["feeds"])),
            }
            for net_slug, net_data in registry["networks"].items()
        }
    }
    
    return filtered_registry


@app.get("/v1/query/{network}/{feed}", tags=["feeds"])
async def query_feed(
    network: str,
    feed: str,
    round_id: int | None = Query(
        None,
        ge=0,
        description="Optional historical roundId for getRoundData(); omit for latestRoundData().",
    ),
    environment: str = Query("mainnet", description="Environment: mainnet or testnet"),
):
    # Validate uint80 bounds (2^80 - 1 = 1208925819614629174706175)
    if round_id is not None and round_id > 1208925819614629174706175:
        raise HTTPException(
            status_code=422,
            detail=f"round_id must fit in uint80 (max 1208925819614629174706175). Got: {round_id}",
        )
    env = environment.lower()
    if env not in ["mainnet", "testnet"]:
        raise HTTPException(status_code=400, detail="environment must be 'mainnet' or 'testnet'")
    return await _read_feed(network.lower(), feed.lower(), round_id, env)


@app.get("/v1/compare/{feed}", tags=["feeds"])
async def compare_feed(
    feed: str,
    environment: str = Query("mainnet", description="Environment: mainnet or testnet"),
):
    """Query a feed on every chain it is deployed on, concurrently, and
    summarize the cross-chain spread. Only includes visible (non-shut-down) feeds."""
    env = environment.lower()
    if env not in ["mainnet", "testnet"]:
        raise HTTPException(status_code=400, detail="environment must be 'mainnet' or 'testnet'")
    
    feed = feed.lower()
    registry = get_registry(env)
    
    # Only include networks where the feed is visible
    networks = [
        key for key, net in registry["networks"].items()
        if feed in filter_visible_feeds(net["feeds"])
    ]
    
    if not networks:
        raise HTTPException(status_code=404, detail=f"No chain publishes a '{feed}' feed.")

    async def read_one(network: str) -> dict:
        try:
            r = await _read_feed(network, feed, None, env)
            return {
                "network": network,
                "network_label": registry["networks"][network]["label"],
                "success": True,
                "price": r["payload"]["price"],
                "unix_timestamp": r["payload"]["unix_timestamp"],
                "staleness_seconds": r["payload"]["staleness_seconds"],
                "contract_address": r["meta"]["contract_address"],
                "explorer_url": r["meta"]["explorer_url"],
                "rpc_latency_ms": r["meta"]["rpc_latency_ms"],
                "cache": r["meta"]["cache"],
            }
        except HTTPException as exc:
            return {
                "network": network,
                "network_label": registry["networks"][network]["label"],
                "success": False,
                "error": exc.detail,
            }

    started = time.perf_counter()
    results = await asyncio.gather(*(read_one(n) for n in networks))
    elapsed_ms = round((time.perf_counter() - started) * 1000, 1)

    ok = [r for r in results if r["success"]]
    summary: dict = {"chains_queried": len(results), "chains_ok": len(ok), "total_latency_ms": elapsed_ms}
    if len(ok) >= 2:
        lo = min(ok, key=lambda r: r["price"])
        hi = max(ok, key=lambda r: r["price"])
        mid = (lo["price"] + hi["price"]) / 2
        summary.update(
            {
                "min": {"network": lo["network"], "price": lo["price"]},
                "max": {"network": hi["network"], "price": hi["price"]},
                "spread_bps": round((hi["price"] - lo["price"]) / mid * 10000, 2) if mid else 0,
            }
        )

    return {"success": True, "feed": feed, "summary": summary, "results": results}


@app.get("/v1/streams-247", tags=["catalogs"])
async def get_streams_247():
    """List-only catalog of Chainlink 24/7 Data Streams (no live prices)."""
    return STREAMS_247


@app.get("/v1/operators", tags=["catalogs"])
async def get_operators():
    """Curated directory of well-known Chainlink node operators."""
    return OPERATORS


@app.get("/v1/agents/catalog", tags=["catalogs"])
async def get_agents_catalog_api():
    """Cached Chainlink for Agents gateway catalog (names, descriptions, published prices).

    Sourced from `https://agents.chain.link/v1/catalog` plus per-workflow detail.
    Refreshed by the daily data-refresh workflow and, when the process is up,
    an in-memory retry every 30 minutes. If the gateway is down the last good
    copy is returned. `price_usdc` is present only when the gateway published it
    without requiring payment.
    """
    return get_agents_catalog()


@app.get("/v1/ccip/registry", tags=["ccip"])
async def api_get_ccip_registry(
    environment: str = Query("mainnet", description="Environment: mainnet or testnet")
):
    """Full CCIP registry with router addresses and chain selectors."""
    env = environment.lower()
    if env not in ["mainnet", "testnet"]:
        raise HTTPException(status_code=400, detail="environment must be 'mainnet' or 'testnet'")
    return get_ccip_registry(env)


@app.get("/v1/ccip/lane/{source}/{destination}", tags=["ccip"])
async def get_ccip_lane(
    source: str,
    destination: str,
    environment: str = Query("mainnet", description="Environment: mainnet or testnet"),
):
    """Get CCIP lane details for a specific source -> destination route."""
    env = environment.lower()
    if env not in ["mainnet", "testnet"]:
        raise HTTPException(status_code=400, detail="environment must be 'mainnet' or 'testnet'")
    
    source = source.lower()
    destination = destination.lower()
    
    ccip_registry = get_ccip_registry(env)
    source_net = ccip_registry["networks"].get(source)
    dest_net = ccip_registry["networks"].get(destination)
    
    # If not found in requested environment, try the other environment (chain slugs are unique)
    if not source_net or not dest_net:
        alt_env = "testnet" if env == "mainnet" else "mainnet"
        alt_ccip_registry = get_ccip_registry(alt_env)
        if not source_net:
            source_net = alt_ccip_registry["networks"].get(source)
        if not dest_net:
            dest_net = alt_ccip_registry["networks"].get(destination)
    
    if not source_net:
        raise HTTPException(status_code=404, detail=f"Unknown source network '{source}'.")
    if not dest_net:
        raise HTTPException(status_code=404, detail=f"Unknown destination network '{destination}'.")
    
    if destination not in source_net.get("supports", []):
        raise HTTPException(
            status_code=404,
            detail=f"CCIP lane from {source_net['label']} to {dest_net['label']} is not supported or not yet enabled.",
        )
    
    return {
        "success": True,
        "lane": f"{source} → {destination}",
        "source": {
            "network": source,
            "label": source_net["label"],
            "chain_id": source_net["chain_id"],
            "chain_selector": source_net["chain_selector"],
            "router": source_net["router"],
            "rmn_proxy": source_net.get("rmn_proxy") or source_net.get("arm_proxy"),
            "native_fee_token": source_net.get("native_fee_token", "ETH"),
            "explorer": source_net["explorer"],
            "rpc_urls": source_net["rpc_urls"],
        },
        "destination": {
            "network": destination,
            "label": dest_net["label"],
            "chain_id": dest_net["chain_id"],
            "chain_selector": dest_net["chain_selector"],
            "router": dest_net["router"],
            "rmn_proxy": dest_net.get("rmn_proxy") or dest_net.get("arm_proxy"),
            "native_fee_token": dest_net.get("native_fee_token", "ETH"),
            "explorer": dest_net["explorer"],
            "rpc_urls": dest_net["rpc_urls"],
        },
    }


@app.get("/healthz", tags=["meta"])
async def healthz():
    catalog = get_agents_catalog()
    return {
        "status": "ok",
        "registry_version": REGISTRY_MAINNET["version"],
        "mainnet": {
            "networks": len(REGISTRY_MAINNET["networks"]),
            "feeds": sum(len(filter_visible_feeds(n["feeds"])) for n in REGISTRY_MAINNET["networks"].values()),
            "ccip_networks": len(CCIP_REGISTRY_MAINNET["networks"]),
        },
        "testnet": {
            "networks": len(REGISTRY_TESTNET["networks"]),
            "feeds": sum(len(filter_visible_feeds(n["feeds"])) for n in REGISTRY_TESTNET["networks"].values()),
            "ccip_networks": len(CCIP_REGISTRY_TESTNET["networks"]),
        },
        "agents_catalog": {
            "count": catalog.get("count", 0),
            "generated_at": catalog.get("generated_at"),
            "status": catalog.get("status"),
        },
        "cache_entries": len(_response_cache),
    }


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8100)
