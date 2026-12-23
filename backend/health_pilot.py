"""Exact environment/network/path allowlist for the opt-in health pilot."""

_TOKEN = frozenset("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.+[] -")


def parse_pilot(raw: str | None) -> frozenset[tuple[str, str, str]] | None:
    if not isinstance(raw, str) or not raw.strip() or len(raw) > 2048:
        return None
    selected: set[tuple[str, str, str]] = set()
    for item in raw.split(","):
        parts = item.strip().split("/")
        if len(parts) != 3:
            return None
        environment, network, path = parts
        if environment not in ("mainnet", "testnet"):
            return None
        if not network or len(network) > 64 or any(ch not in _TOKEN or ch == " " for ch in network):
            return None
        if not path or len(path) > 128 or any(ch not in _TOKEN for ch in path):
            return None
        selected.add((environment, network, path))
    return frozenset(selected) if selected else None
