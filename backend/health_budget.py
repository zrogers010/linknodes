"""Per-process RPC allowance and aggregate usage. No provider URLs or client identity."""

from collections import Counter
from collections.abc import Callable
from time import monotonic


class BudgetExceeded(Exception):
    """The remaining allowance cannot cover a full two-provider observation."""


class HealthBudget:
    window_s = 3600
    reserve = 10  # two full attempts of five JSON-RPC calls

    def __init__(self, limit: int, *, clock: Callable[[], float] = monotonic):
        if type(limit) is not int or limit < self.reserve:
            raise ValueError("budget must cover at least one full observation")
        self.limit = limit
        self._clock = clock
        self._started = clock()
        self.reserved = 0
        self._reset_counters()

    def _reset_counters(self) -> None:
        self.used = 0
        self.starts = 0
        self.cache_hits = 0
        self.coalesced = 0
        self.rejected = 0
        self.methods: Counter[str] = Counter()
        self.slots: Counter[str] = Counter()
        self.outcomes: Counter[str] = Counter()

    def _roll(self) -> None:
        now = self._clock()
        if now - self._started >= self.window_s:
            self._started = now
            self._reset_counters()

    def remaining(self) -> int:
        self._roll()
        return max(0, self.limit - self.used - self.reserved)

    def allow_read(self) -> bool:
        if self.remaining() < self.reserve:
            self.rejected += 1
            return False
        self.reserved += self.reserve
        return True

    def release_read(self) -> None:
        self.reserved = max(0, self.reserved - self.reserve)

    def record_start(self) -> None:
        self.starts += 1

    def record_reuse(self, *, cache: bool) -> None:
        if cache:
            self.cache_hits += 1
        else:
            self.coalesced += 1

    def record_call(self, method: str, slot: str) -> None:
        self._roll()
        self.used += 1
        self.methods[method] += 1
        self.slots[slot] += 1

    def record_outcome(self, outcome: str) -> None:
        self.outcomes[outcome] += 1

    def snapshot(self) -> dict:
        self._roll()
        return {
            "window_s": self.window_s,
            "limit": self.limit,
            "used": self.used,
            "reserved": self.reserved,
            "remaining": self.remaining(),
            "starts": self.starts,
            "cache_hits": self.cache_hits,
            "coalesced": self.coalesced,
            "rejected": self.rejected,
            "methods": dict(self.methods),
            "slots": dict(self.slots),
            "outcomes": dict(self.outcomes),
        }
