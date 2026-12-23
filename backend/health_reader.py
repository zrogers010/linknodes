"""Bounded latest-round reads for one already resolved catalog target."""

import asyncio
import time
from collections import OrderedDict
from collections.abc import Callable
from dataclasses import dataclass

from web3 import AsyncWeb3

from build_registry import MAINNET_CHAINS, TESTNET_CHAINS
from feed_health import PinnedBlock, ReadFailure, RoundObservation
from feed_identity import FeedIdentity
from health_budget import BudgetExceeded, HealthBudget


class Busy(Exception):
    """No capacity for another observation. Callers should not queue or retry automatically."""


@dataclass
class _Flight:
    task: asyncio.Task
    waiters: int = 0


class HealthReader:
    """One per API process/event loop. Neither aliases nor legacy response caches are used."""

    max_concurrent = 4
    max_waiters = 32
    cache_size = 256
    ttl_s = 5
    attempt_s = 4
    deadline_s = 8

    def __init__(self, contract: Callable, *, clock=time.time, monotonic=time.monotonic,
                 budget: HealthBudget | None = None):
        self._contract = contract
        self._clock = clock
        self._monotonic = monotonic
        self._budget = budget
        self._cache: OrderedDict[FeedIdentity, tuple[float, RoundObservation]] = OrderedDict()
        self._flights: dict[FeedIdentity, _Flight] = {}

    async def latest(self, target: FeedIdentity) -> RoundObservation | ReadFailure:
        cached = self._cache.get(target)
        if cached and self._monotonic() < cached[0]:
            if self._budget:
                self._budget.record_reuse(cache=True)
            return cached[1]

        # No await between capacity check and admission. A cancelled waiter
        # must not cancel the shared task while someone else still needs it.
        flight = self._flights.get(target)
        if flight is None:
            reserved = False
            if self._budget:
                if not self._budget.allow_read():
                    raise BudgetExceeded
                reserved = True
            if len(self._flights) >= self.max_concurrent:
                if reserved:
                    self._budget.release_read()
                raise Busy
            if self._budget:
                self._budget.record_start()
            flight = _Flight(asyncio.create_task(self._load(target)))
            self._flights[target] = flight
        elif self._budget:
            self._budget.record_reuse(cache=False)
        if flight.waiters >= self.max_waiters:
            raise Busy
        flight.waiters += 1
        try:
            return await asyncio.shield(flight.task)
        finally:
            flight.waiters -= 1
            if not flight.waiters:
                del self._flights[target]
                if not flight.task.done():
                    flight.task.cancel()
                    await asyncio.gather(flight.task, return_exceptions=True)

    async def _load(self, target: FeedIdentity) -> RoundObservation | ReadFailure:
        # Only the builder's fixed provider configuration is authoritative.
        # Neither query parameters nor mutable catalog rows can supply a URL.
        try:
            chains = MAINNET_CHAINS if target.environment == "mainnet" else TESTNET_CHAINS
            network = chains.get(target.network)
            if not network or network[2] != target.chain_id:
                if self._budget:
                    self._budget.record_outcome(ReadFailure.WRONG_CHAIN.value)
                return ReadFailure.WRONG_CHAIN
            failure = ReadFailure.UNAVAILABLE
            try:
                async with asyncio.timeout(self.deadline_s):
                    for slot, url in enumerate(network[4][:2], 1):
                        try:
                            async with asyncio.timeout(self.attempt_s):
                                result = await self._attempt(target, url, f"{target.network}-{slot}")
                        except TimeoutError:
                            failure = ReadFailure.TIMEOUT
                            continue
                        except Exception as exc:
                            # Never include provider exceptions, URLs or response bodies in a report.
                            failure = (ReadFailure.RATE_LIMITED if getattr(exc, "status", None) == 429
                                       else ReadFailure.UNAVAILABLE)
                            continue
                        if isinstance(result, ReadFailure):
                            failure = result
                            continue
                        self._cache[target] = (self._monotonic() + self.ttl_s, result)
                        self._cache.move_to_end(target)
                        if len(self._cache) > self.cache_size:
                            self._cache.popitem(last=False)
                        if self._budget:
                            self._budget.record_outcome("observed")
                        return result
            except TimeoutError:
                failure = ReadFailure.TIMEOUT
            if self._budget:
                self._budget.record_outcome(failure.value)
            return failure
        finally:
            if self._budget:
                self._budget.release_read()

    async def _attempt(self, target: FeedIdentity, url: str, label: str) -> RoundObservation | ReadFailure:
        provider = AsyncWeb3.AsyncHTTPProvider(
            url, exception_retry_configuration=None,
            request_kwargs={"timeout": self.attempt_s, "allow_redirects": False},
        )
        try:
            w3 = AsyncWeb3(provider, middleware=[])
            chain_id = await self._rpc(label, "eth_chainId", w3.eth.chain_id)
            if chain_id != target.chain_id:
                return ReadFailure.WRONG_CHAIN
            block = await self._rpc(label, "eth_getBlockByNumber", w3.eth.get_block("latest"))
            number = block["number"]
            contract = self._contract(w3, target.proxy)
            # Sequential calls keep the wire concurrency bound equal to the admission limit.
            decimals = await self._rpc(label, "eth_call", contract.functions.decimals().call(block_identifier=number))
            data = await self._rpc(label, "eth_call", contract.functions.latestRoundData().call(block_identifier=number))
            confirmed = await self._rpc(label, "eth_getBlockByNumber", w3.eth.get_block(number))
            if confirmed["number"] != number or confirmed["hash"] != block["hash"]:
                return ReadFailure.BLOCK_CHANGED
            rid, answer, started, updated, answered = data
            return RoundObservation(
                target=target, provider_id=label, observed_chain_id=chain_id,
                observed_at_s=int(self._clock()), round_id=str(rid), raw_integer=str(answer),
                decimals=decimals, started_at_s=started, updated_at_s=updated,
                answered_in_round=str(answered),
                pinned_block=PinnedBlock(number, block["timestamp"], w3.to_hex(block["hash"])),
            )
        finally:
            await provider.disconnect()

    async def _rpc(self, slot: str, method: str, result):
        if self._budget:
            self._budget.record_call(method, slot)
        return await result
