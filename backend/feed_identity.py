"""Exact identity in a supplied registry. No RPC, alias resolution or live verification."""

import re
from collections.abc import Mapping
from dataclasses import dataclass, field, replace
from datetime import date
from typing import Literal

from build_registry import compute_feed_status


@dataclass(frozen=True)
class FeedIdentity:
    environment: Literal["mainnet", "testnet"]
    network: str
    chain_id: int
    path: str
    proxy: str
    revision: str


@dataclass(frozen=True)
class Snapshot:
    """Provenance only; never retain a reference to the mutable registry."""

    environment: str
    source: str
    version: str
    revision: str
    generated_at: int
    retrieved_at: int | None


@dataclass(frozen=True)
class IdentityResult:
    request: FeedIdentity
    snapshot: Snapshot | None
    utc_date: date
    outcome: Literal["observed", "attention", "unknown"]
    reason: str
    target: FeedIdentity | None = None
    category: str | None = None
    base_path: str | None = None
    lifecycle: str | None = None
    shutdown_date: str | None = None
    live_verification: Literal["not_evaluated"] = field(default="not_evaluated", init=False)


def _text(value: object) -> bool:
    return isinstance(value, str) and bool(value.strip())


def _positive_int(value: object) -> bool:
    return type(value) is int and value > 0


def _valid_proxy(value: object) -> bool:
    return (
        isinstance(value, str)
        and re.fullmatch(r"0x[0-9a-fA-F]{40}", value) is not None
        and int(value, 16) != 0
    )


def _snapshot(registry: Mapping, revision: str, retrieved_at: int | None) -> Snapshot | None:
    if not isinstance(registry, Mapping):
        return None
    environment = registry.get("environment")
    source = registry.get("source")
    version = registry.get("version")
    generated_at = registry.get("generated_at")
    if (
        environment not in ("mainnet", "testnet")
        or not _text(source)
        or not _text(version)
        or not _text(revision)
        or not _positive_int(generated_at)
        or (retrieved_at is not None and not _positive_int(retrieved_at))
    ):
        return None
    return Snapshot(environment, source, version, revision, generated_at, retrieved_at)


def resolve_feed_identity(
    request: FeedIdentity,
    registry: Mapping,
    *,
    revision: str,
    utc_date: date,
    retrieved_at: int | None = None,
) -> IdentityResult:
    """Resolve against one registry whose revision is supplied by its loader.

    The request's expected revision is independent of the loader's revision.
    Slugs are exact (some catalog paths are mixed case); only address casing
    is insignificant. A target is returned only for an exact, visible match.
    """
    if type(utc_date) is not date:  # datetime.isoformat() would break date-only comparison
        raise TypeError("utc_date must be a UTC calendar date")

    snapshot = _snapshot(registry, revision, retrieved_at)

    def unknown(reason: str) -> IdentityResult:
        return IdentityResult(request, snapshot, utc_date, "unknown", reason)

    if snapshot is None:
        return unknown("invalid_snapshot")
    if snapshot.version != "3.0.0":
        return unknown("unsupported_registry_version")
    if (
        request.environment not in ("mainnet", "testnet")
        or not _positive_int(request.chain_id)
        or not all(map(_text, (request.network, request.path, request.revision)))
    ):
        return unknown("invalid_request")
    if request.revision != revision:
        return unknown("snapshot_mismatch")
    if request.environment != snapshot.environment:
        return unknown("environment_mismatch")
    if not _valid_proxy(request.proxy):
        return unknown("invalid_proxy")

    networks = registry.get("networks")
    if not isinstance(networks, Mapping):
        return unknown("invalid_snapshot")
    if request.network not in networks:
        return unknown("unknown_network")
    network = networks[request.network]
    if not isinstance(network, Mapping) or not _positive_int(network.get("chain_id")):
        return unknown("invalid_metadata")
    if network["chain_id"] != request.chain_id:
        return unknown("chain_id_mismatch")
    if any(
        key != request.network and isinstance(other, Mapping) and other.get("chain_id") == request.chain_id
        for key, other in networks.items()
    ):
        return unknown("ambiguous_network")

    feeds = network.get("feeds")
    if not isinstance(feeds, Mapping):
        return unknown("invalid_metadata")
    if request.path not in feeds:
        return unknown("unknown_path")
    feed = feeds[request.path]
    if not isinstance(feed, Mapping):
        return unknown("invalid_metadata")
    if feed.get("path") != request.path:
        return unknown("path_mismatch")
    proxy = feed.get("address")
    if not _valid_proxy(proxy):
        return unknown("invalid_proxy")
    if proxy.lower() != request.proxy.lower():
        return unknown("proxy_mismatch")
    for key, other in feeds.items():
        if key == request.path or not isinstance(other, Mapping):
            continue
        address = other.get("address")
        if other.get("path") == request.path or (
            isinstance(address, str) and address.lower() == proxy.lower()
        ):
            return unknown("ambiguous_feed")

    category = feed.get("category")
    base_path = feed.get("base_path")
    if not _text(category) or (base_path is not None and not _text(base_path)) or "shutdown_date" not in feed:
        return unknown("invalid_metadata")
    shutdown = feed["shutdown_date"]
    # The shared helper hides both malformed and past dates. Only the latter
    # are evidence of a real shutdown; reject noncanonical ISO formats too.
    if shutdown is not None:
        try:
            if date.fromisoformat(shutdown).isoformat() != shutdown:
                return unknown("invalid_shutdown_date")
        except (TypeError, ValueError):
            return unknown("invalid_shutdown_date")
    lifecycle = compute_feed_status(category, shutdown, utc_date.isoformat())
    inactive = lifecycle == "shut_down"
    return IdentityResult(
        request, snapshot, utc_date,
        outcome="attention" if inactive else "observed",
        reason="inactive" if inactive else "exact_registry_match",
        target=None if inactive else replace(request, proxy=proxy),
        category=category, base_path=base_path, lifecycle=lifecycle, shutdown_date=shutdown,
    )
