"""LN-SEC-003: synthetic records and explicit UTC clocks only."""

from dataclasses import asdict, replace
from datetime import date

import pytest

from feed_health import HealthPolicy, PinnedBlock, ReadFailure, RoundObservation, evaluate_feed_health
from feed_identity import FeedIdentity


NOW = 1797804000  # 2026-12-20, 22:00 UTC
TARGET = FeedIdentity("mainnet", "alpha", 1, "asset-usd", "0x" + "ab" * 20, "fixture-1")
POLICY = HealthPolicy("example-only", 1, "positive_price", "ASSET", "USD", 900, 5)
READ = RoundObservation(
    target=TARGET, provider_id="fixture", observed_chain_id=1, observed_at_s=NOW,
    round_id="129127208515966899160", raw_integer="123456789", decimals=8,
    started_at_s=NOW - 4510, updated_at_s=NOW - 4500, pinned_block=PinnedBlock(100, NOW),
)


def evaluate(read=READ, *, policy=POLICY, now=NOW, **metadata):
    feed = {
        "path": TARGET.path, "address": TARGET.proxy, "category": "low",
        "shutdown_date": None, "product_type": "Price", "base": "ASSET", "quote": "USD",
        "decimals": 8, "heartbeat": 3600, "market_hours": "Crypto", **metadata,
    }
    registry = {
        "version": "3.0.0", "source": "synthetic", "environment": "mainnet",
        "generated_at": NOW - 86400,
        "networks": {"alpha": {"chain_id": 1, "feeds": {TARGET.path: feed}}},
    }
    return evaluate_feed_health(
        TARGET, registry, read, revision=TARGET.revision, evaluated_at_s=now, policy=policy,
    )


def test_reproducible_partial_evidence_and_policy_boundary():
    report = evaluate()
    assert report == evaluate()
    assert report.identity.target == TARGET
    assert report.identity.utc_date == date(2026, 12, 20)
    assert report.identity.snapshot.retrieved_at is None
    assert report.identity.live_verification == "not_evaluated"
    assert report.policy == POLICY
    assert report.observation == READ
    assert report.metadata.heartbeat_s == 3600
    assert report.timestamp.clock == "pinned_block"
    assert report.timestamp.reference_s == NOW
    assert report.timestamp.age_s == report.freshness.limit_s == 4500
    assert report.freshness.outcome == "observed"
    assert report.freshness.reason == "within_expectation"
    assert report.value.decimal_text == "1.23456789"
    assert report.value.outcome == "observed"
    evidence = asdict(report)
    assert evidence["schema_version"] == 1
    for field, rule_id in [
        ("timestamp", "ORACLE_TIMESTAMP"), ("freshness", "ORACLE_FRESHNESS"),
        ("value", "ORACLE_VALUE_SANITY"),
    ]:
        assert evidence[field]["rule_version"] == 1
        assert evidence[field]["rule_id"] == rule_id


def test_older_than_expectation_by_one_second():
    report = evaluate(replace(READ, updated_at_s=NOW - 4501))
    assert report.timestamp.age_s == 4501
    assert report.freshness.limit_s == 4500
    assert (report.freshness.outcome, report.freshness.reason) == ("attention", "older_than_expectation")


def test_address_case_is_insignificant_but_path_case_is_not():
    mixed = replace(TARGET, proxy="0x" + "aB" * 20)
    assert evaluate(replace(READ, target=mixed)).value.outcome == "observed"
    other = replace(mixed, path=TARGET.path.upper())
    assert evaluate(replace(READ, target=other)).value.reason == "observation_target_mismatch"


def test_update_at_reference_has_zero_age():
    block = PinnedBlock(0, NOW, "0x" + "Ac" * 32)
    report = evaluate(replace(READ, pinned_block=block, updated_at_s=NOW))
    assert report.timestamp.age_s == 0
    assert report.freshness.reason == "within_expectation"


@pytest.mark.parametrize("block_hash", ["0x12", "0x" + "zz" * 32, "ab" * 32, 42])
def test_invalid_block_hash_is_not_a_trusted_reference(block_hash):
    report = evaluate(replace(READ, pinned_block=PinnedBlock(100, NOW, block_hash)))
    assert report.timestamp.reason == "invalid_block_hash"
    assert report.freshness.outcome == "unknown"


@pytest.mark.parametrize("rid", ["0", "01", "-2", 42, str(2**80)])
def test_invalid_historical_request_is_distinct_from_round_mismatch(rid):
    report = evaluate(replace(READ, requested_round_id=rid))
    assert report.value.reason == "invalid_requested_round_id"


def test_rates_are_signed_but_missing_apr_units_are_not_inferred():
    policy = replace(POLICY, profile="signed_rate")
    assert evaluate(replace(READ, raw_integer="-1"), policy=policy, product_type="Rates").value.outcome == "observed"
    assert evaluate(policy=policy, product_type="Rates", base=None, quote=None).value.reason == "missing_units"
    assert evaluate(product_type="Rates").value.reason == "product_mismatch"


@pytest.mark.parametrize(("updated", "reason"), [
    (None, "missing_updated_at"), (0, "invalid_updated_at"), (-1, "invalid_updated_at"),
    (True, "invalid_updated_at"), (NOW * 1000, "invalid_updated_at"),
    (NOW + 1, "future_updated_at"),
])
def test_unusable_update_is_never_clamped_to_zero(updated, reason):
    report = evaluate(replace(READ, updated_at_s=updated))
    assert (report.timestamp.outcome, report.timestamp.reason) == ("unknown", reason)
    assert report.timestamp.age_s is None
    assert report.freshness.outcome == "unknown"
    assert report.value.decimal_text == "1.23456789"


def test_pinned_clock_wins_and_disagreement_cannot_fall_back():
    policy = replace(POLICY, allow_service_clock=True)
    report = evaluate(replace(READ, pinned_block=PinnedBlock(100, NOW - 2)), policy=policy)
    assert report.timestamp.age_s == 4498
    assert report.timestamp.clock == "pinned_block"
    for block, reason in [
        (PinnedBlock(100, NOW + 1), "clock_disagreement"),
        (PinnedBlock(100, 0), "invalid_block_reference"),
        (PinnedBlock(-1, NOW), "invalid_block_reference"),
    ]:
        report = evaluate(replace(READ, pinned_block=block), policy=policy)
        assert report.timestamp.reason == reason
        assert report.freshness.outcome == "unknown"


def test_estimate_is_opt_in_and_cache_does_not_rewrite_observation_time():
    read = replace(READ, pinned_block=None)
    assert evaluate(read).timestamp.reason == "no_clock_reference"
    policy = replace(POLICY, allow_service_clock=True)
    cached = evaluate(read, now=NOW + 5, policy=policy)
    assert cached.timestamp.clock == "service_utc_estimate"
    assert cached.timestamp.reference_s == cached.observation.observed_at_s == NOW
    assert cached.cache_age_s == 5
    assert cached.evaluated_at_s == NOW + 5
    assert cached.timestamp.age_s == 4500
    assert cached.freshness.reason == "within_expectation"
    expired = evaluate(read, now=NOW + 6, policy=policy)
    assert (expired.freshness.outcome, expired.freshness.reason) == ("unknown", "observation_expired")
    lagging = evaluate(replace(READ, pinned_block=PinnedBlock(100, NOW - 6)))
    assert lagging.cache_age_s == 0
    assert lagging.freshness.reason == "observation_expired"


def test_historical_round_is_not_a_current_outage():
    historical = replace(READ, requested_round_id=READ.round_id, updated_at_s=NOW - 86400)
    report = evaluate(historical)
    assert report.timestamp.age_s == 86400
    assert (report.freshness.outcome, report.freshness.reason) == ("not_applicable", "historical_round")
    assert evaluate(historical, policy=None).freshness.reason == "historical_round"
    assert report.value.decimal_text == "1.23456789"
    assert evaluate(replace(READ, answered_in_round="1")).freshness.outcome == "observed"


@pytest.mark.parametrize("heartbeat", [None, 0, -1, True, 1.5, "3600"])
def test_no_default_heartbeat(heartbeat):
    report = evaluate(heartbeat=heartbeat)
    assert report.freshness.reason == "invalid_heartbeat"
    assert report.freshness.limit_s is None


@pytest.mark.parametrize("hours", ["NYSE", "24/5", "Forex"])
def test_session_products_wait_for_calendar_review(hours):
    report = evaluate(market_hours=hours)
    assert report.freshness.outcome == "not_evaluated"
    assert report.freshness.reason == "session_calendar_unsupported"


def test_no_display_or_policy_defaults():
    assert evaluate(market_hours=None).freshness.reason == "unknown_schedule"
    assert evaluate(market_hours="unrecognized").freshness.reason == "unknown_schedule"
    assert evaluate(market_hours="24/7").freshness.reason == "within_expectation"
    assert evaluate(policy=None).freshness.reason == "missing_policy"
    assert evaluate(policy=replace(POLICY, tolerance_s=-1)).freshness.reason == "invalid_time_policy"
    assert evaluate(policy=replace(POLICY, tolerance_s=0)).freshness.limit_s == 3600
    assert evaluate(policy=replace(POLICY, max_observation_age_s=False)).freshness.outcome == "unknown"
    assert evaluate(policy=replace(POLICY, version=0)).freshness.reason == "invalid_policy"


def test_unrecognized_policy_cannot_authorize_an_estimated_clock():
    report = evaluate(
        replace(READ, pinned_block=None),
        policy=replace(POLICY, profile="unsupported", allow_service_clock=True),
    )
    assert report.timestamp.reason == "no_clock_reference"
    assert report.freshness.reason == "unsupported_profile"
    assert report.value.outcome == "not_evaluated"


def test_observation_requires_a_provider_label_not_a_url():
    with pytest.raises(ValueError, match="provider_id"):
        replace(READ, provider_id="https://example.test/rpc")


def test_evaluation_clock_must_be_unix_seconds():
    with pytest.raises(ValueError, match="evaluated_at_s"):
        evaluate(now=NOW * 1000)


@pytest.mark.parametrize(("raw", "scale", "text"), [
    ("123456789", 8, "1.23456789"),
    ("9007199254740993", 0, "9007199254740993"),
    ("90071992547409931234567890123456789", 18, "90071992547409931.234567890123456789"),
    ("1", 18, "0.000000000000000001"),
    ("1", 255, "0." + "0" * 254 + "1"),
    (str(2**255 - 1), 0, str(2**255 - 1)),
])
def test_exact_text_without_float_or_context_rounding(raw, scale, text):
    report = evaluate(replace(READ, raw_integer=raw, decimals=scale), decimals=scale)
    assert report.observation.raw_integer == raw
    assert report.value.decimal_text == text


@pytest.mark.parametrize("raw", ["0", "-1", str(-(2**255))])
def test_only_positive_price_profile_rejects_nonpositive_values(raw):
    read = replace(READ, raw_integer=raw)
    assert evaluate(read).value.reason == "nonpositive_price"
    rate = evaluate(read, policy=replace(POLICY, profile="signed_rate"), product_type="Rate")
    assert rate.value.outcome == "observed"
    if raw == "-1":
        assert rate.value.decimal_text == "-0.00000001"


@pytest.mark.parametrize("raw", [True, 123, "01", "1.0", "1e8", "-0", str(2**255), str(-2**255 - 1)])
def test_invalid_int256_input(raw):
    report = evaluate(replace(READ, raw_integer=raw))
    assert (report.value.reason, report.value.decimal_text) == ("invalid_raw_integer", None)


@pytest.mark.parametrize(("changes", "reason"), [
    ({"decimals": 18}, "decimals_mismatch"),
    ({"decimals": None}, "invalid_decimals"),
    ({"decimals": 256}, "invalid_decimals"),
    ({"decimals": True}, "invalid_decimals"),
    ({"quote": "EUR"}, "units_mismatch"),
    ({"base": None}, "missing_units"),
    ({"product_type": "Flag"}, "product_mismatch"),
])
def test_missing_or_conflicting_value_context(changes, reason):
    report = evaluate(**changes)
    assert report.value.outcome == "unknown"
    assert report.value.reason == reason
    assert report.value.decimal_text is None


def test_missing_read_decimals_does_not_erase_valid_time_evidence():
    assert evaluate(replace(READ, decimals=None)).value.reason == "invalid_decimals"
    assert evaluate(replace(READ, decimals=None)).freshness.reason == "within_expectation"


@pytest.mark.parametrize(("read", "outcome", "reason"), [
    (None, "not_evaluated", "not_observed"),
    (ReadFailure.TIMEOUT, "unavailable", "rpc_timeout"),
    (ReadFailure.RATE_LIMITED, "unavailable", "rpc_rate_limited"),
    (ReadFailure.UNAVAILABLE, "unavailable", "rpc_unavailable"),
    (replace(READ, observed_chain_id=2), "unknown", "provider_chain_mismatch"),
    (replace(READ, observed_chain_id=True), "unknown", "provider_chain_mismatch"),
    (replace(READ, target=replace(TARGET, revision="other")), "unknown", "observation_target_mismatch"),
    (replace(READ, target=replace(TARGET, environment="testnet")), "unknown", "observation_target_mismatch"),
    (replace(READ, target=replace(TARGET, proxy="0x" + "cd" * 20)), "unknown", "observation_target_mismatch"),
    (replace(READ, observed_at_s=NOW + 1), "unknown", "invalid_observation_time"),
    (replace(READ, requested_round_id="42"), "unknown", "round_mismatch"),
    (replace(READ, round_id=str(2**80)), "unknown", "invalid_round_id"),
])
def test_incomplete_or_mismatched_read_is_not_interpreted(read, outcome, reason):
    report = evaluate(read)
    for check in (report.timestamp, report.freshness, report.value):
        assert (check.outcome, check.reason) == (outcome, reason)
    assert report.timestamp.age_s is report.value.decimal_text is None


def test_recheck_identity_before_interpreting_a_cached_observation():
    report = evaluate(shutdown_date="2026-12-20", now=NOW + 86400)
    assert report.identity.reason == "inactive"
    assert report.freshness.outcome == "not_evaluated"
    assert report.value.decimal_text is None
    mismatch = evaluate(address="0x" + "cd" * 20)
    assert mismatch.freshness.reason == "proxy_mismatch"
    assert mismatch.timestamp.age_s is None
