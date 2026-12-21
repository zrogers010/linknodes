"""Pure, single-round health evidence. No I/O, wall clock, or implicit policy."""

import re
from collections.abc import Mapping
from dataclasses import dataclass, field, replace
from datetime import datetime, timezone
from enum import StrEnum
from typing import Literal

from feed_identity import FeedIdentity, IdentityResult, resolve_feed_identity
from market_hours import is_always_on_hours, is_session_based_hours


@dataclass(frozen=True)
class HealthPolicy:
    """max_observation_age_s bounds both cache age and the age of the reference clock."""

    policy_id: str
    version: int
    profile: Literal["positive_price", "signed_rate"]
    base: str
    quote: str
    tolerance_s: int
    max_observation_age_s: int
    allow_service_clock: bool = False


@dataclass(frozen=True)
class FeedMetadata:
    product_type: str | None
    base: str | None
    quote: str | None
    decimals: int | None
    heartbeat_s: int | None
    market_hours: str | None


@dataclass(frozen=True)
class PinnedBlock:
    """Only supplied when the round was read at this specific block."""

    number: int
    timestamp_s: int
    block_hash: str | None = None


@dataclass(frozen=True)
class RoundObservation:
    """A read for the resolver's canonical target, not a raw provider response."""

    target: FeedIdentity
    provider_id: str
    observed_chain_id: int
    observed_at_s: int
    round_id: str
    raw_integer: str
    decimals: int | None
    started_at_s: int | None
    updated_at_s: int | None
    requested_round_id: str | None = None  # None denotes latestRoundData.
    answered_in_round: str | None = None
    pinned_block: PinnedBlock | None = None

    def __post_init__(self):
        if not isinstance(self.provider_id, str) or not re.fullmatch(r"[a-zA-Z0-9_.-]{1,64}", self.provider_id):
            raise ValueError("provider_id must be a non-secret label, not an endpoint")


class ReadFailure(StrEnum):
    TIMEOUT = "rpc_timeout"
    RATE_LIMITED = "rpc_rate_limited"
    UNAVAILABLE = "rpc_unavailable"
    WRONG_CHAIN = "provider_chain_mismatch"
    BLOCK_CHANGED = "block_changed"


@dataclass(frozen=True)
class Check:
    outcome: Literal["observed", "attention", "unknown", "unavailable", "not_applicable", "not_evaluated"]
    reason: str
    rule_version: int = field(default=1, init=False)


@dataclass(frozen=True)
class Timestamp(Check):
    rule_id: str = field(default="ORACLE_TIMESTAMP", init=False)
    clock: Literal["pinned_block", "service_utc_estimate"] | None = None
    reference_s: int | None = None
    age_s: int | None = None


@dataclass(frozen=True)
class Freshness(Check):
    rule_id: str = field(default="ORACLE_FRESHNESS", init=False)
    limit_s: int | None = None


@dataclass(frozen=True)
class Value(Check):
    rule_id: str = field(default="ORACLE_VALUE_SANITY", init=False)
    decimal_text: str | None = None


@dataclass(frozen=True)
class HealthReport:
    identity: IdentityResult
    metadata: FeedMetadata | None
    observation: RoundObservation | ReadFailure | None
    policy: HealthPolicy | None
    evaluated_at_s: int
    cache_age_s: int | None
    timestamp: Timestamp
    freshness: Freshness
    value: Value
    schema_version: int = field(default=1, init=False)


def _seconds(value: object) -> bool:
    # Unix seconds through year 9999; reject booleans, floats and current millisecond clocks.
    return type(value) is int and 0 < value <= 253402300799


def _round_id(value: object) -> bool:
    return isinstance(value, str) and bool(re.fullmatch(r"[1-9][0-9]{0,24}", value)) and int(value) < 2**80


def _timestamp(read: RoundObservation, *, allow_service_clock: bool) -> Timestamp:
    block = read.pinned_block
    if block is not None:
        if block.block_hash is not None and (
            not isinstance(block.block_hash, str) or not re.fullmatch(r"0x[0-9a-fA-F]{64}", block.block_hash)
        ):
            return Timestamp("unknown", "invalid_block_hash")
        if type(block.number) is not int or block.number < 0 or not _seconds(block.timestamp_s):
            return Timestamp("unknown", "invalid_block_reference")
        if block.timestamp_s > read.observed_at_s:
            return Timestamp("unknown", "clock_disagreement")
        clock, reference = "pinned_block", block.timestamp_s
    elif allow_service_clock:
        # A cache hit must never advance the original observation clock.
        clock, reference = "service_utc_estimate", read.observed_at_s
    else:
        return Timestamp("unknown", "no_clock_reference")

    updated = read.updated_at_s
    if updated is None:
        return Timestamp("unknown", "missing_updated_at", clock, reference)
    if not _seconds(updated):
        return Timestamp("unknown", "invalid_updated_at", clock, reference)
    if updated > reference:
        return Timestamp("unknown", "future_updated_at", clock, reference)
    return Timestamp("observed", "valid_timestamp", clock, reference, reference - updated)


def _freshness(
    meta: FeedMetadata, policy: HealthPolicy, timestamp: Timestamp, evaluated_at_s: int,
) -> Freshness:
    hours = meta.market_hours if isinstance(meta.market_hours, str) else None
    if is_session_based_hours(hours):
        return Freshness("not_evaluated", "session_calendar_unsupported")
    if not is_always_on_hours(hours):
        return Freshness("unknown", "unknown_schedule")
    if timestamp.age_s is None or timestamp.reference_s is None:
        return Freshness("unknown", timestamp.reason)
    if type(meta.heartbeat_s) is not int or meta.heartbeat_s <= 0:
        return Freshness("unknown", "invalid_heartbeat")
    if any(type(n) is not int or n < 0 for n in (policy.tolerance_s, policy.max_observation_age_s)):
        return Freshness("unknown", "invalid_time_policy")
    limit = meta.heartbeat_s + policy.tolerance_s
    # Bound both cached observations and a newly received but old block reference.
    if evaluated_at_s - timestamp.reference_s > policy.max_observation_age_s:
        return Freshness("unknown", "observation_expired", limit)
    if timestamp.age_s > limit:
        return Freshness("attention", "older_than_expectation", limit)
    return Freshness("observed", "within_expectation", limit)


def _value(meta: FeedMetadata, read: RoundObservation, policy: HealthPolicy) -> Value:
    if any(type(d) is not int or not 0 <= d <= 255 for d in (meta.decimals, read.decimals)):
        return Value("unknown", "invalid_decimals")
    if meta.decimals != read.decimals:
        return Value("unknown", "decimals_mismatch")
    raw = read.raw_integer
    if not isinstance(raw, str) or not re.fullmatch(r"0|-?[1-9][0-9]{0,76}", raw):
        return Value("unknown", "invalid_raw_integer")
    answer = int(raw)
    if not -(2**255) <= answer < 2**255:
        return Value("unknown", "invalid_raw_integer")

    # Insert the decimal point without float conversion or Decimal context rounding.
    scale = read.decimals
    text = raw
    if scale:
        digits = raw.lstrip("-").zfill(scale + 1)
        text = ("-" if answer < 0 else "") + digits[:-scale] + "." + digits[-scale:]
    if policy.profile == "positive_price" and answer <= 0:
        return Value("attention", "nonpositive_price", text)
    return Value("observed", "within_value_domain", text)


def _profile_issue(meta: FeedMetadata, policy: HealthPolicy | None) -> Check | None:
    if policy is None:
        return Check("unknown", "missing_policy")
    if (
        not isinstance(policy.policy_id, str) or not policy.policy_id.strip()
        or type(policy.version) is not int or policy.version <= 0
        or type(policy.allow_service_clock) is not bool
    ):
        return Check("unknown", "invalid_policy")
    if policy.profile not in ("positive_price", "signed_rate"):
        return Check("not_evaluated", "unsupported_profile")
    expected = ("Price",) if policy.profile == "positive_price" else ("Rate", "Rates")
    if meta.product_type not in expected:
        return Check("unknown", "product_mismatch")
    if not all(isinstance(unit, str) and unit.strip() for unit in (meta.base, meta.quote)):
        return Check("unknown", "missing_units")
    if (meta.base, meta.quote) != (policy.base, policy.quote):
        return Check("unknown", "units_mismatch")
    return None


def evaluate_feed_health(
    request: FeedIdentity,
    registry: Mapping,
    observation: RoundObservation | ReadFailure | None,
    *,
    revision: str,
    evaluated_at_s: int,
    policy: HealthPolicy | None,
    retrieved_at: int | None = None,
) -> HealthReport:
    """Recheck visibility on the evaluation date, even for cached observations."""
    if not _seconds(evaluated_at_s):
        raise ValueError("evaluated_at_s must be positive Unix seconds")
    identity = resolve_feed_identity(
        request, registry, revision=revision, retrieved_at=retrieved_at,
        utc_date=datetime.fromtimestamp(evaluated_at_s, timezone.utc).date(),
    )
    target = identity.target
    metadata = None

    def skipped(issue: Check) -> HealthReport:
        args = issue.outcome, issue.reason
        return HealthReport(
            identity, metadata, observation, policy, evaluated_at_s, None,
            Timestamp(*args), Freshness(*args), Value(*args),
        )

    if target is None:
        return skipped(Check("not_evaluated", identity.reason))
    feed = registry["networks"][target.network]["feeds"][target.path]
    metadata = FeedMetadata(
        feed.get("product_type"), feed.get("base"), feed.get("quote"),
        feed.get("decimals"), feed.get("heartbeat"), feed.get("market_hours"),
    )
    if observation is None:
        return skipped(Check("not_evaluated", "not_observed"))
    if isinstance(observation, ReadFailure):
        return skipped(Check("unavailable", observation.value))
    # Keep the provider's display casing in the evidence. Only the 20-byte
    # address, not the path or revision, is case-insensitive.
    actual = observation.target
    if (
        not isinstance(actual.proxy, str) or actual.proxy.lower() != target.proxy.lower()
        or type(actual.chain_id) is not int or replace(actual, proxy=target.proxy) != target
    ):
        return skipped(Check("unknown", "observation_target_mismatch"))
    if type(observation.observed_chain_id) is not int or observation.observed_chain_id != target.chain_id:
        return skipped(Check("unknown", "provider_chain_mismatch"))
    if not _seconds(observation.observed_at_s) or observation.observed_at_s > evaluated_at_s:
        return skipped(Check("unknown", "invalid_observation_time"))
    rid = observation.round_id
    if not _round_id(rid):
        return skipped(Check("unknown", "invalid_round_id"))
    if observation.requested_round_id is not None:
        if not _round_id(observation.requested_round_id):
            return skipped(Check("unknown", "invalid_requested_round_id"))
        if observation.requested_round_id != rid:
            return skipped(Check("unknown", "round_mismatch"))

    issue = _profile_issue(metadata, policy)
    timestamp = _timestamp(
        observation, allow_service_clock=issue is None and policy is not None and policy.allow_service_clock,
    )
    if issue:
        freshness = Freshness(issue.outcome, issue.reason)
        value = Value(issue.outcome, issue.reason)
    else:
        assert policy is not None  # A missing policy is an explicit profile issue.
        freshness = _freshness(metadata, policy, timestamp, evaluated_at_s)
        value = _value(metadata, observation, policy)
    if observation.requested_round_id is not None:
        freshness = Freshness("not_applicable", "historical_round")
    return HealthReport(
        identity, metadata, observation, policy, evaluated_at_s,
        evaluated_at_s - observation.observed_at_s, timestamp, freshness, value,
    )
