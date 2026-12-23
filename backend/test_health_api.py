"""Opt-in health API contract. All provider results are synthetic."""

from datetime import datetime, timezone
from unittest.mock import AsyncMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from feed_health import PinnedBlock, ReadFailure, RoundObservation
from health_api import register_health
from health_reader import Busy


NOW = 1797804000
URL = "/v1/health/ethereum/asset-usd"
PATH = "/v1/health/{network}/{feed}"
SETTINGS = {
    "LINKNODES_FEED_HEALTH": "1",
    "LINKNODES_HEALTH_TOLERANCE_S": "900",
    "LINKNODES_HEALTH_MAX_AGE_S": "30",
    "LINKNODES_HEALTH_RPC_BUDGET": "100",
    "LINKNODES_HEALTH_PILOT": "mainnet/ethereum/asset-usd",
}
PARAMS = {"environment": "mainnet", "chain_id": 1, "proxy": "0x" + "ab" * 20, "revision": "a" * 64}


def setup_api(settings=SETTINGS, **changes):
    feed = {
        "address": "0x" + "aB" * 20, "path": "asset-usd", "category": "low", "shutdown_date": None,
        "product_type": "Price", "feed_type": "Crypto", "attribute_type": "cex_price",
        "product_type_code": "RefPrice", "market_hours": "Crypto", "base": "ASSET", "quote": "USD",
        "decimals": 8, "heartbeat": 3600, **changes,
    }
    registry = {
        "version": "3.0.0", "environment": "mainnet", "generated_at": NOW - 500, "source": "synthetic",
        "networks": {"ethereum": {"chain_id": 1, "feeds": {"asset-usd": feed}}},
    }
    catalogs = {"mainnet": (registry, PARAMS["revision"]),
                "testnet": ({**registry, "environment": "testnet", "networks": {}}, "b" * 64)}
    app = FastAPI()
    reader = AsyncMock()
    register_health(app, catalogs, reader, settings, lambda: datetime.fromtimestamp(NOW, timezone.utc))
    return TestClient(app), reader.latest


@pytest.mark.parametrize("settings", [
    {}, {"LINKNODES_FEED_HEALTH": "1"}, {**SETTINGS, "LINKNODES_HEALTH_MAX_AGE_S": "-1"},
    {**SETTINGS, "LINKNODES_HEALTH_TOLERANCE_S": "no"},
    {k: v for k, v in SETTINGS.items() if k != "LINKNODES_HEALTH_RPC_BUDGET"},
    {**SETTINGS, "LINKNODES_HEALTH_RPC_BUDGET": "9"},
    {k: v for k, v in SETTINGS.items() if k != "LINKNODES_HEALTH_PILOT"},
    {**SETTINGS, "LINKNODES_HEALTH_PILOT": "ethereum/asset-usd"},
])
def test_disabled_or_invalid_settings_hide_route_and_schema(settings):
    client, latest = setup_api(settings)
    paths = client.get("/openapi.json").json()["paths"]
    assert PATH not in paths and "/v1/health/usage" not in paths
    assert client.get(URL, params=PARAMS).status_code == 404
    assert client.get("/v1/health/usage").status_code == 404
    latest.assert_not_awaited()


def test_single_exact_read_contract_and_openapi():
    client, latest = setup_api()

    async def read(target):
        return RoundObservation(
            target, "ethereum-1", 1, NOW, "129127208515966899160", "900719925474099312345", 8,
            NOW - 100, NOW - 50, pinned_block=PinnedBlock(100, NOW - 2, "0x" + "ac" * 32),
        )

    latest.side_effect = read
    response = client.get(URL, params=PARAMS)
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    report = response.json()
    latest.assert_awaited_once()
    assert report["schema_version"] == 1
    assert report["identity"]["snapshot"]["revision"] == PARAMS["revision"]
    assert report["identity"]["target"]["proxy"] == "0x" + "aB" * 20
    assert report["observation"]["round_id"] == "129127208515966899160"
    assert report["timestamp"]["age_s"] == 48
    assert report["value"]["decimal_text"] == "9007199254740.99312345"
    assert report["freshness"]["limit_s"] == 4500
    assert "rpc_endpoint" not in response.text
    spec = client.get("/openapi.json").json()["paths"][PATH]
    assert set(spec) == {"get"}
    assert all(p["required"] for p in spec["get"]["parameters"])
    assert "HealthReport" in str(spec["get"]["responses"]["200"])


@pytest.mark.parametrize(("changes", "status"), [
    ({"chain_id": 2}, 409), ({"proxy": "0x" + "cd" * 20}, 409), ({"revision": "c" * 64}, 409),
    ({"environment": "testnet", "revision": "b" * 64}, 404),
    ({"environment": "staging"}, 422), ({"round_id": "42"}, 422), ({"rpc": "other"}, 422),
    ({"environment": ["mainnet", "testnet"]}, 422), ({"revision": ""}, 422),
])
def test_no_read_on_invalid_selection(changes, status):
    client, latest = setup_api()
    assert client.get(URL, params={**PARAMS, **changes}).status_code == status
    latest.assert_not_awaited()


@pytest.mark.parametrize("changes", [
    {"shutdown_date": "2026-12-19"}, {"market_hours": "NYSE"}, {"base": None},
    {"product_type": "Rates"}, {"attribute_type": "exchange_rate"},
])
def test_inactive_or_unsupported_profiles_return_catalog_only(changes):
    client, latest = setup_api(**changes)
    report = client.get(URL, params=PARAMS).json()
    latest.assert_not_awaited()
    assert report["observation"] is None
    assert report["freshness"]["outcome"] == "not_evaluated"


def test_provider_timeout_is_not_a_missing_feed_or_local_saturation():
    client, latest = setup_api()
    latest.return_value = ReadFailure.TIMEOUT
    report = client.get(URL, params=PARAMS).json()
    assert report["observation"] == "rpc_timeout"
    assert report["freshness"]["outcome"] == "unavailable"
    latest.side_effect = Busy()
    response = client.get(URL, params=PARAMS)
    assert response.status_code == 503 and response.headers["retry-after"] == "5"


def test_unlisted_pilot_feed_returns_catalog_only():
    from datetime import datetime, timezone
    from fastapi import FastAPI
    from health_api import register_health

    feed = {
        "address": "0x" + "aB" * 20, "path": "asset-usd", "category": "low", "shutdown_date": None,
        "product_type": "Price", "feed_type": "Crypto", "attribute_type": "cex_price",
        "product_type_code": "RefPrice", "market_hours": "Crypto", "base": "ASSET", "quote": "USD",
        "decimals": 8, "heartbeat": 3600,
    }
    registry = {
        "version": "3.0.0", "environment": "mainnet", "generated_at": NOW - 500, "source": "synthetic",
        "networks": {"ethereum": {"chain_id": 1, "feeds": {"asset-usd": feed}}},
    }
    app = FastAPI()
    reader = AsyncMock()
    register_health(
        app, {"mainnet": (registry, PARAMS["revision"]),
              "testnet": ({**registry, "environment": "testnet", "networks": {}}, "b" * 64)},
        reader, {**SETTINGS, "LINKNODES_HEALTH_PILOT": "mainnet/ethereum/other-usd"},
        lambda: datetime.fromtimestamp(NOW, timezone.utc),
    )
    report = TestClient(app).get(URL, params=PARAMS).json()
    reader.latest.assert_not_awaited()
    assert report["observation"] is None
    assert report["freshness"]["outcome"] == "not_evaluated"


def test_usage_exposes_aggregates_without_provider_urls():
    client, _ = setup_api()
    usage = client.get("/v1/health/usage").json()
    assert usage["limit"] == 100 and usage["used"] == 0
    assert "http" not in str(usage).lower()
