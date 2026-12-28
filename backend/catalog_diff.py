"""Compare two catalog snapshots by exact network and path. No RPC."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

FIELDS = (
    "address", "aggregator", "svr_proxy", "contract_version",
    "decimals", "heartbeat", "deviation_threshold_pct",
    "shutdown_date", "category", "market_hours",
    "feed_type", "product_type", "attribute_type", "product_type_code",
    "base", "quote", "base_path",
)
ADDRESS_FIELDS = frozenset({"address", "aggregator", "svr_proxy"})


def _revision(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def load_snapshot(path: Path) -> tuple[dict, str]:
    raw = path.read_bytes()
    registry = json.loads(raw)
    if not isinstance(registry, dict) or registry.get("environment") not in ("mainnet", "testnet"):
        raise ValueError("invalid snapshot")
    networks = registry.get("networks")
    if not isinstance(networks, dict) or not networks:
        raise ValueError("invalid snapshot")
    generated = registry.get("generated_at")
    if type(generated) is not int or generated <= 0:
        raise ValueError("invalid snapshot")
    return registry, _revision(raw)


def _rows(registry: dict) -> dict[tuple[str, str], dict]:
    rows = {}
    for network, meta in registry["networks"].items():
        feeds = meta.get("feeds") if isinstance(meta, dict) else None
        if not isinstance(feeds, dict):
            raise ValueError("invalid snapshot")
        for path, feed in feeds.items():
            if not isinstance(feed, dict) or feed.get("path") != path:
                raise ValueError("invalid snapshot")
            rows[(network, path)] = feed
    return rows


def _value(feed: dict, field: str):
    value = feed.get(field)
    return value.lower() if field in ADDRESS_FIELDS and isinstance(value, str) else value


def diff_snapshots(before: dict, after: dict, *, before_revision: str, after_revision: str) -> dict:
    if before.get("environment") != after.get("environment"):
        raise ValueError("environment mismatch")
    old, new = _rows(before), _rows(after)
    added = [
        {
            "network": network, "path": path,
            "proxy": new[(network, path)].get("address"),
            "aggregator": new[(network, path)].get("aggregator"),
            "svr_proxy": new[(network, path)].get("svr_proxy"),
            "contract_version": new[(network, path)].get("contract_version"),
        }
        for network, path in sorted(new.keys() - old.keys())
    ]
    absent = [
        {
            "network": network, "path": path,
            "proxy": old[(network, path)].get("address"),
            "aggregator": old[(network, path)].get("aggregator"),
            "svr_proxy": old[(network, path)].get("svr_proxy"),
            "contract_version": old[(network, path)].get("contract_version"),
        }
        for network, path in sorted(old.keys() - new.keys())
    ]
    changed = []
    for key in sorted(old.keys() & new.keys()):
        fields = {
            field: [_value(old[key], field), _value(new[key], field)]
            for field in FIELDS
            if _value(old[key], field) != _value(new[key], field)
        }
        if fields:
            changed.append({
                "network": key[0], "path": key[1],
                "proxy": new[key].get("address"),
                "aggregator": new[key].get("aggregator"),
                "svr_proxy": new[key].get("svr_proxy"),
                "contract_version": new[key].get("contract_version"),
                "fields": fields,
            })
    return {
        "environment": after["environment"],
        "before": {"generated_at": before["generated_at"], "revision": before_revision, "entries": len(old)},
        "after": {"generated_at": after["generated_at"], "revision": after_revision, "entries": len(new)},
        "added": added,
        "absent": absent,
        "changed": changed,
        "note": "A difference is a catalog edit between snapshots, not an on-chain effective time. Absence is not proof of shutdown.",
    }


def _content(registry: dict) -> dict:
    return {key: value for key, value in registry.items() if key != "generated_at"}


def catalogs_unchanged(before_main: Path, after_main: Path, before_test: Path, after_test: Path) -> bool:
    pairs = ((before_main, after_main), (before_test, after_test))
    return all(_content(load_snapshot(before)[0]) == _content(load_snapshot(after)[0]) for before, after in pairs)


def build_diff(before_main: Path, after_main: Path, before_test: Path, after_test: Path) -> dict:
    main_before, main_before_rev = load_snapshot(before_main)
    main_after, main_after_rev = load_snapshot(after_main)
    test_before, test_before_rev = load_snapshot(before_test)
    test_after, test_after_rev = load_snapshot(after_test)
    return {
        "schema_version": 1,
        "kind": "linknodes-catalog-diff",
        "mainnet": diff_snapshots(main_before, main_after, before_revision=main_before_rev, after_revision=main_after_rev),
        "testnet": diff_snapshots(test_before, test_after, before_revision=test_before_rev, after_revision=test_after_rev),
    }


def main() -> int:
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--before-mainnet", type=Path, required=True)
    parser.add_argument("--after-mainnet", type=Path, required=True)
    parser.add_argument("--before-testnet", type=Path, required=True)
    parser.add_argument("--after-testnet", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--keep-if-unchanged", action="store_true")
    args = parser.parse_args()
    if args.keep_if_unchanged and args.out.exists() and catalogs_unchanged(
        args.before_mainnet, args.after_mainnet, args.before_testnet, args.after_testnet,
    ):
        return 0
    artifact = build_diff(args.before_mainnet, args.after_mainnet, args.before_testnet, args.after_testnet)
    args.out.write_text(json.dumps(artifact, indent=2) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
