"""Exercise the Web3 ABI and provider budget without network access."""

import asyncio
from dataclasses import replace
from unittest.mock import AsyncMock

import pytest
from web3 import AsyncWeb3

import main
from feed_health import ReadFailure
from feed_identity import FeedIdentity
from health_reader import Busy, HealthReader


TARGET = FeedIdentity("mainnet", "ethereum", 1, "asset-usd", "0x" + "ab" * 20, "rev1")
HASH = "0x" + "ca" * 32


@pytest.fixture
def wire(monkeypatch):
    calls = []

    async def reply(self, method, params):
        calls.append((method, params))
        if method == "eth_chainId":
            result = "0x1"
        elif method == "eth_getBlockByNumber":
            result = {"number": "0x64", "timestamp": "0x6553f100", "hash": HASH}
        elif method == "eth_call":
            assert params[0]["to"].lower() == TARGET.proxy and params[1] == "0x64"
            selector = params[0]["data"]
            if selector == "0x313ce567":  # decimals()
                result = "0x" + f"{8:064x}"
            else:
                assert selector == "0xfeaf968c"  # latestRoundData()
                result = "0x" + "".join(f"{v:064x}" for v in (2**70, 10**36 + 1, 100, 200, 2**70))
        else:
            raise AssertionError(method)
        return {"jsonrpc": "2.0", "id": 1, "result": result}

    monkeypatch.setattr(AsyncWeb3.AsyncHTTPProvider, "make_request", reply)
    return calls


def test_pinned_calls_exact_values_and_snapshot_cache(wire):
    now = [1700000001]
    reader = HealthReader(main._feed_contract, clock=lambda: now[0], monotonic=lambda: now[0])
    reader.cache_size = 1

    async def run():
        first, shared = await asyncio.gather(reader.latest(TARGET), reader.latest(TARGET))
        assert first is shared
        assert first.raw_integer == str(10**36 + 1)
        assert first.round_id == str(2**70)
        assert first.pinned_block.block_hash == HASH
        assert first.pinned_block.timestamp_s == 1700000000
        assert first.provider_id == "ethereum-1"
        assert [name for name, _ in wire] == [
            "eth_chainId", "eth_getBlockByNumber", "eth_call", "eth_call", "eth_getBlockByNumber",
        ]
        assert wire[1][1][0] == "latest" and wire[-1][1][0] == "0x64"
        now[0] += 4
        assert await reader.latest(TARGET) is first
        assert len(wire) == 5
        now[0] += 1
        assert (await reader.latest(TARGET)).observed_at_s == now[0]
        await reader.latest(replace(TARGET, revision="rev2"))
        await reader.latest(TARGET)
        assert len(wire) == 20  # expiry, revision change and eviction each miss

    asyncio.run(run())


def test_reject_wrong_provider_chain_before_contract_call(wire):
    reader = HealthReader(main._feed_contract)
    target = replace(TARGET, network="base", chain_id=8453)
    assert asyncio.run(reader.latest(target)) == ReadFailure.WRONG_CHAIN
    assert [name for name, _ in wire] == ["eth_chainId", "eth_chainId"]


def test_block_replacement_cannot_be_reported_or_cached(wire, monkeypatch):
    original = AsyncWeb3.AsyncHTTPProvider.make_request

    async def reorg(self, method, params):
        reply = await original(self, method, params)
        if method == "eth_getBlockByNumber" and params[0] != "latest":
            reply["result"]["hash"] = "0x" + "bb" * 32
        return reply

    monkeypatch.setattr(AsyncWeb3.AsyncHTTPProvider, "make_request", reorg)
    reader = HealthReader(main._feed_contract)
    assert asyncio.run(reader.latest(TARGET)) == ReadFailure.BLOCK_CHANGED
    assert len(wire) == 10
    assert not reader._cache


def test_failover_then_exhaustion_redacts_exceptions(wire, monkeypatch):
    reader = HealthReader(main._feed_contract)
    attempt = reader._attempt

    async def fail_first(target, url, label):
        if label.endswith("-1"):
            raise TimeoutError
        return await attempt(target, url, label)

    monkeypatch.setattr(reader, "_attempt", fail_first)
    assert asyncio.run(reader.latest(TARGET)).provider_id == "ethereum-2"
    assert len(wire) == 5
    failure = AsyncMock(side_effect=RuntimeError("private provider detail"))
    monkeypatch.setattr(reader, "_attempt", failure)
    other = replace(TARGET, proxy="0x" + "cd" * 20)
    assert asyncio.run(reader.latest(other)) == ReadFailure.UNAVAILABLE
    assert failure.await_count == 2
    failure.side_effect = TimeoutError()
    assert asyncio.run(reader.latest(other)) == ReadFailure.TIMEOUT
    assert failure.await_count == 4


def test_overload_and_cancelling_waiters_releases_capacity(monkeypatch):
    reader = HealthReader(main._feed_contract)
    reader.max_concurrent = 1
    reader.max_waiters = 2

    async def run():
        started, stopped = asyncio.Event(), asyncio.Event()

        async def slow(*args):
            started.set()
            try:
                await asyncio.Future()
            finally:
                stopped.set()

        monkeypatch.setattr(reader, "_attempt", slow)
        first = asyncio.create_task(reader.latest(TARGET))
        await started.wait()
        second = asyncio.create_task(reader.latest(TARGET))
        await asyncio.sleep(0)
        with pytest.raises(Busy):
            await reader.latest(TARGET)
        with pytest.raises(Busy):
            await reader.latest(replace(TARGET, revision="rev2"))
        first.cancel()
        with pytest.raises(asyncio.CancelledError):
            await first
        assert not stopped.is_set()
        second.cancel()
        with pytest.raises(asyncio.CancelledError):
            await second
        assert stopped.is_set()
        assert not reader._flights
        reader.deadline_s = 0.02
        assert await reader.latest(TARGET) == ReadFailure.TIMEOUT
        assert not reader._flights

    asyncio.run(asyncio.wait_for(run(), 2))
