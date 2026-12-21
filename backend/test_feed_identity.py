"""Frozen registry-only examples. No application, provider or real-time clock."""

from copy import deepcopy
from dataclasses import FrozenInstanceError, replace
from datetime import date

import pytest

from feed_identity import FeedIdentity, Snapshot, resolve_feed_identity


TODAY = date(2026, 12, 20)
PROXY = "0x" + "aB" * 20
SVR = "0x" + "cd" * 20
OTHER = "0x" + "ef" * 20
REQUEST = FeedIdentity("mainnet", "alpha", 1, "asset-usd", PROXY.lower(), "fixture-1")


def feed(path, proxy, **extra):
    return {
        "path": path, "address": proxy, "name": "ASSET / USD",
        "category": "low", "shutdown_date": None, "status": "active", **extra,
    }


@pytest.fixture
def registry():
    return {
        "version": "3.0.0",
        "source": "synthetic",
        "environment": "mainnet",
        "generated_at": 1796563105,
        "networks": {
            "alpha": {
                "chain_id": 1,
                "feeds": {
                    "asset-usd": feed("asset-usd", PROXY, aggregator=OTHER, svr_proxy=SVR),
                    "asset-usd-svr": feed("asset-usd-svr", SVR, base_path="asset-usd"),
                },
            },
            "beta": {"chain_id": 2, "feeds": {"asset-usd": feed("asset-usd", OTHER)}},
        },
    }


def resolve(registry, request=REQUEST, **kwargs):
    return resolve_feed_identity(request, registry, revision="fixture-1", utc_date=TODAY, **kwargs)


def test_exact_match_is_reproducible_and_registry_only(registry):
    original = deepcopy(registry)
    result = resolve(registry)
    assert result == resolve(registry)
    assert registry == original
    assert result.request == REQUEST
    assert result.target == replace(REQUEST, proxy=PROXY)
    assert result.snapshot == Snapshot("mainnet", "synthetic", "3.0.0", "fixture-1", 1796563105, None)
    assert result.utc_date == TODAY
    assert (result.outcome, result.reason) == ("observed", "exact_registry_match")
    assert (result.category, result.lifecycle, result.base_path) == ("low", "active", None)
    assert result.live_verification == "not_evaluated"
    assert resolve(registry, retrieved_at=1796563110).snapshot.retrieved_at == 1796563110
    with pytest.raises(FrozenInstanceError):
        result.snapshot.revision = "changed"
    registry["networks"]["alpha"]["feeds"]["asset-usd"]["address"] = OTHER
    assert result.target.proxy == PROXY


def test_same_symbol_and_exact_svr_are_distinct(registry):
    other = replace(REQUEST, network="beta", chain_id=2, proxy=OTHER)
    assert resolve(registry, other).target == other
    svr = replace(REQUEST, path="asset-usd-svr", proxy=SVR)
    result = resolve(registry, svr)
    assert result.target == svr
    assert result.base_path == "asset-usd"
    del registry["networks"]["alpha"]["feeds"]["asset-usd"]
    assert resolve(registry).reason == "unknown_path"
    assert resolve(registry, svr).target == svr


def test_exact_case_and_environment_even_with_identical_slugs(registry):
    registry["environment"] = "testnet"
    feeds = registry["networks"]["alpha"]["feeds"]
    feeds["ASSET-usd"] = feed("ASSET-usd", PROXY)
    del feeds["asset-usd"]
    request = replace(REQUEST, environment="testnet")
    assert resolve(registry, request).reason == "unknown_path"
    assert resolve(registry, replace(request, path="ASSET-usd")).target.proxy == PROXY
    assert resolve(registry, replace(REQUEST, path="ASSET-usd")).reason == "environment_mismatch"


@pytest.mark.parametrize(("changes", "reason"), [
    ({"revision": "fixture-2"}, "snapshot_mismatch"),
    ({"revision": ""}, "invalid_request"),
    ({"environment": "testnet"}, "environment_mismatch"),
    ({"environment": "unknown"}, "invalid_request"),
    ({"network": "missing"}, "unknown_network"),
    ({"chain_id": 2}, "chain_id_mismatch"),
    ({"chain_id": True}, "invalid_request"),
    ({"path": "asset-usd-shared-svr"}, "unknown_path"),
    ({"path": "ASSET / USD"}, "unknown_path"),
    ({"proxy": SVR}, "proxy_mismatch"),
    ({"proxy": OTHER}, "proxy_mismatch"),
    ({"proxy": "0x1234"}, "invalid_proxy"),
    ({"proxy": "0x" + "0" * 40}, "invalid_proxy"),
    ({"proxy": "0x" + "g" * 40}, "invalid_proxy"),
])
def test_no_fallback_on_unresolved_request(registry, changes, reason):
    result = resolve(registry, replace(REQUEST, **changes))
    assert (result.outcome, result.reason, result.target) == ("unknown", reason, None)
    assert result.snapshot.revision == "fixture-1"


@pytest.mark.parametrize("key", ["version", "source", "generated_at", "environment"])
def test_missing_provenance(registry, key):
    del registry[key]
    result = resolve(registry)
    assert (result.reason, result.target, result.snapshot) == ("invalid_snapshot", None, None)


def test_unrecognized_schema_preserves_evidence_but_not_a_target(registry):
    registry["version"] = "4.0.0"
    result = resolve(registry)
    assert (result.reason, result.target) == ("unsupported_registry_version", None)
    assert result.snapshot.version == "4.0.0"


def test_missing_shutdown_field_is_not_an_explicit_null(registry):
    del registry["networks"]["alpha"]["feeds"]["asset-usd"]["shutdown_date"]
    result = resolve(registry)
    assert (result.reason, result.lifecycle, result.target) == ("invalid_metadata", None, None)


@pytest.mark.parametrize(("field", "value", "reason"), [
    ("path", "other", "path_mismatch"),
    ("address", "0x1234", "invalid_proxy"),
    ("category", None, "invalid_metadata"),
    ("shutdown_date", "2026-02-29", "invalid_shutdown_date"),
    ("shutdown_date", "20261219", "invalid_shutdown_date"),
    ("shutdown_date", 123, "invalid_shutdown_date"),
])
def test_bad_record_is_not_a_shutdown_or_match(registry, field, value, reason):
    registry["networks"]["alpha"]["feeds"]["asset-usd"][field] = value
    result = resolve(registry)
    assert (result.outcome, result.reason, result.target) == ("unknown", reason, None)
    assert result.lifecycle is None


@pytest.mark.parametrize("alias", [
    feed("asset-usd", OTHER),
    feed("alias", PROXY.lower()),
])
def test_duplicate_path_or_proxy_is_ambiguous_within_network(registry, alias):
    registry["networks"]["alpha"]["feeds"]["alias"] = alias
    result = resolve(registry)
    assert (result.reason, result.target) == ("ambiguous_feed", None)


def test_duplicate_chain_mapping_is_ambiguous(registry):
    registry["networks"]["beta"]["chain_id"] = 1
    result = resolve(registry)
    assert (result.reason, result.target) == ("ambiguous_network", None)


def test_utc_midnight_changes_visibility_without_a_new_snapshot(registry):
    registry["networks"]["alpha"]["feeds"]["asset-usd"]["shutdown_date"] = "2026-12-20"
    today = resolve(registry)
    tomorrow = resolve_feed_identity(REQUEST, registry, revision="fixture-1", utc_date=date(2026, 12, 21))
    assert today.snapshot == tomorrow.snapshot
    assert today.lifecycle == "deprecating"
    assert (tomorrow.reason, tomorrow.target) == ("inactive", None)


@pytest.mark.parametrize(("shutdown", "category", "lifecycle"), [
    ("2026-12-19", "low", "shut_down"),
    ("2026-12-20", "low", "deprecating"),
    ("2026-12-21", "low", "deprecating"),
    (None, "deprecating", "deprecating"),
    (None, "low", "active"),
])
def test_lifecycle_uses_explicit_utc_date_not_baked_status(registry, shutdown, category, lifecycle):
    record = registry["networks"]["alpha"]["feeds"]["asset-usd"]
    record.update(shutdown_date=shutdown, category=category, status="shut_down")
    result = resolve(registry)
    assert result.lifecycle == lifecycle
    assert result.shutdown_date == shutdown
    if lifecycle == "shut_down":
        assert (result.outcome, result.reason, result.target) == ("attention", "inactive", None)
    else:
        assert result.reason == "exact_registry_match"
        assert result.target.proxy == PROXY
