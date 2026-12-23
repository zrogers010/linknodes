"""Opt-in HTTP adapter for exact, latest-round observations."""

import hashlib
import json
import logging
from collections.abc import Callable, Mapping
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Query, Request, Response
from fastapi import Path as PathParam

from feed_health import HealthPolicy, HealthReport, evaluate_feed_health
from feed_identity import FeedIdentity, resolve_feed_identity
from health_budget import BudgetExceeded, HealthBudget
from health_pilot import parse_pilot
from health_reader import Busy, HealthReader
from market_hours import is_always_on_hours


def load_registry(path: Path) -> tuple[dict, str]:
    """Bind the revision to the same bytes we parse, before visibility filtering."""
    data = path.read_bytes()
    return json.loads(data), hashlib.sha256(data).hexdigest()


def _supported(feed: dict) -> bool:
    # Price alone also describes exchange rates and other products. Never infer
    # units from the name, including on testnet where units are often absent.
    return (
        feed.get("product_type") == "Price" and feed.get("feed_type") == "Crypto"
        and feed.get("attribute_type") == "cex_price" and feed.get("product_type_code") == "RefPrice"
        and all(isinstance(feed.get(key), str) and feed[key].strip() for key in ("base", "quote"))
        and isinstance(feed.get("market_hours"), str) and is_always_on_hours(feed["market_hours"])
    )


def register_health(
    app: FastAPI, catalogs: dict[str, tuple[dict, str]], reader: HealthReader,
    settings: Mapping[str, str], clock: Callable,
) -> None:
    if settings.get("LINKNODES_FEED_HEALTH") != "1":
        return
    try:
        tolerance = int(settings["LINKNODES_HEALTH_TOLERANCE_S"])
        max_age = int(settings["LINKNODES_HEALTH_MAX_AGE_S"])
        budget_limit = int(settings["LINKNODES_HEALTH_RPC_BUDGET"])
        if not 0 <= tolerance <= 86400 or not 1 <= max_age <= 86400:
            raise ValueError
        budget = HealthBudget(budget_limit)
        pilot = parse_pilot(settings.get("LINKNODES_HEALTH_PILOT"))
        if pilot is None:
            raise ValueError
    except (KeyError, ValueError):
        logging.getLogger(__name__).warning("Feed health disabled: missing or invalid time limits, budget or pilot")
        return

    reader._budget = budget

    @app.get("/v1/health/usage", tags=["feeds"])
    async def health_usage() -> dict:
        """Process-local aggregates only. No provider URLs, identities or worksheet choices."""
        return budget.snapshot()

    @app.get(
        "/v1/health/{network}/{feed}", tags=["feeds"], response_model=HealthReport,
        responses={
            404: {"description": "Unknown network or exact feed path"},
            409: {"description": "Catalog identity or revision conflict"},
            429: {"description": "Request rate limit reached"},
            503: {"description": "No observation capacity"},
        },
    )
    async def feed_health(
        request: Request, response: Response, environment: Literal["mainnet", "testnet"],
        network: str = PathParam(min_length=1, max_length=64),
        feed: str = PathParam(min_length=1, max_length=128),
        chain_id: int = Query(gt=0, le=2**53 - 1),
        proxy: str = Query(pattern=r"^0x[0-9a-fA-F]{40}$"),
        revision: str = Query(pattern=r"^[0-9a-f]{64}$", description="SHA-256 of the static registry file"),
    ) -> HealthReport:
        """Latest only. Unsupported or unlisted profiles are not queried. Inspect individual outcomes even on 200."""
        if len(request.query_params.multi_items()) != 4 or set(request.query_params) != {
            "environment", "chain_id", "proxy", "revision",
        }:
            raise HTTPException(422, "Supply exactly one environment, chain_id, proxy and revision")
        response.headers["Cache-Control"] = "no-store"
        registry, actual_revision = catalogs[environment]
        selection = FeedIdentity(environment, network, chain_id, feed, proxy, revision)
        identity = resolve_feed_identity(
            selection, registry, revision=actual_revision, utc_date=clock().date(),
        )
        if identity.reason in ("unknown_network", "unknown_path"):
            raise HTTPException(404, identity.reason)
        if identity.outcome == "unknown":
            raise HTTPException(409, identity.reason)

        target = identity.target
        policy = observation = None
        if target is not None:
            record = registry["networks"][network]["feeds"][feed]
            if _supported(record) and (environment, network, feed) in pilot:
                policy = HealthPolicy(
                    "crypto-reference-price", 1, "positive_price", record["base"], record["quote"],
                    tolerance, max_age,
                )
                try:
                    observation = await reader.latest(target)
                except BudgetExceeded:
                    raise HTTPException(503, "Observation budget reached", headers={"Retry-After": "60"})
                except Busy:
                    raise HTTPException(503, "Observation capacity reached", headers={"Retry-After": "5"})

        report = evaluate_feed_health(
            selection, registry, observation, revision=actual_revision,
            evaluated_at_s=int(clock().timestamp()), policy=policy,
        )
        if observation is not None and report.identity.target is None:
            # A shutdown can take effect while the RPC is in flight.
            raise HTTPException(409, "Catalog visibility changed")
        return report
