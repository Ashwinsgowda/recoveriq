"""
Deterministic Mulberry32 PRNG and helpers.
All seed generators share ONE instance created from GLOBAL_SEED so the full
dataset is reproducible from a single constant.
"""
from __future__ import annotations

import math
from typing import Sequence, TypeVar

GLOBAL_SEED: int = 0xDEADBEEF

T = TypeVar("T")


class PRNG:
    """Mulberry32 PRNG — fast, simple, fully deterministic."""

    def __init__(self, seed: int = GLOBAL_SEED) -> None:
        self._state = seed & 0xFFFFFFFF

    def next(self) -> float:
        """Return a float in [0, 1)."""
        s = (self._state + 0x6D2B79F5) & 0xFFFFFFFF
        self._state = s
        t = ((s ^ (s >> 15)) * (1 | s)) & 0xFFFFFFFF
        t = (t + ((t ^ (t >> 7)) * (61 | t))) & 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296.0

    def int(self, lo: int, hi: int) -> int:
        """Inclusive integer in [lo, hi]."""
        return lo + int(self.next() * (hi - lo + 1))

    def pick(self, seq: Sequence[T]) -> T:
        """Pick one element uniformly."""
        return seq[int(self.next() * len(seq))]

    def weighted(self, seq: Sequence[T], weights: Sequence[float]) -> T:
        """Pick one element using relative weights."""
        total = sum(weights)
        r = self.next() * total
        cumulative = 0.0
        for item, w in zip(seq, weights):
            cumulative += w
            if r < cumulative:
                return item
        return seq[-1]

    def sample(self, seq: Sequence[T], k: int) -> list[T]:
        """Sample k elements without replacement (Fisher-Yates)."""
        lst = list(seq)
        n = len(lst)
        k = min(k, n)
        for i in range(k):
            j = i + int(self.next() * (n - i))
            lst[i], lst[j] = lst[j], lst[i]
        return lst[:k]

    def bool(self, probability: float = 0.5) -> bool:
        return self.next() < probability


# Module-level shared instance — reset between test runs if needed.
rng = PRNG(GLOBAL_SEED)


def reset(seed: int = GLOBAL_SEED) -> None:
    """Reset the shared PRNG to a known state."""
    global rng
    rng = PRNG(seed)
