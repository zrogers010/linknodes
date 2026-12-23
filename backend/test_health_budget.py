"""Budget, pilot parsing and catalog diffs stay offline."""

from health_budget import HealthBudget
from health_pilot import parse_pilot


def test_budget_reserves_a_full_observation_and_rolls_the_window():
    now = [0.0]
    budget = HealthBudget(10, clock=lambda: now[0])
    assert budget.allow_read()
    assert not budget.allow_read()
    for _ in range(10):
        budget.record_call("eth_call", "ethereum-1")
    budget.release_read()
    assert not budget.allow_read()
    snapshot = budget.snapshot()
    assert snapshot["rejected"] == 2
    assert snapshot["used"] == 10
    now[0] = 3600
    rolled = budget.snapshot()
    assert rolled["used"] == rolled["starts"] == rolled["rejected"] == 0
    assert rolled["methods"] == {}
    assert budget.allow_read()
    assert budget.remaining() == 0


def test_pilot_requires_exact_environment_network_and_path():
    assert parse_pilot("mainnet/ethereum/eth-usd,mainnet/ethereum/btc-usd") == frozenset({
        ("mainnet", "ethereum", "eth-usd"), ("mainnet", "ethereum", "btc-usd"),
    })
    for raw in (None, "", "ethereum/eth-usd", "mainnet/ethereum/", "staging/ethereum/eth-usd",
                "mainnet/ethereum/eth usd/extra", "mainnet/ethereum/" + "x" * 129):
        assert parse_pilot(raw) is None
