"""Catalog diffs compare exact keys and reject partial snapshots."""

import json
from pathlib import Path

import pytest

from catalog_diff import build_diff, diff_snapshots, load_snapshot


def _write(path: Path, environment: str, feeds: dict, generated_at: int = 100) -> None:
    path.write_text(json.dumps({
        "environment": environment, "generated_at": generated_at, "version": "3.0.0",
        "networks": {"ethereum": {"chain_id": 1, "feeds": feeds}},
    }))


def test_added_absent_and_changed_rows_are_exact(tmp_path):
    before = tmp_path / "before.json"
    after = tmp_path / "after.json"
    _write(before, "mainnet", {
        "eth-usd": {"path": "eth-usd", "address": "0x" + "aa" * 20, "market_hours": "NYSE", "decimals": 8},
        "old-usd": {"path": "old-usd", "address": "0x" + "bb" * 20},
    })
    _write(after, "mainnet", {
        "eth-usd": {"path": "eth-usd", "address": "0x" + "AA" * 20, "market_hours": "Crypto", "decimals": 8},
        "new-usd": {"path": "new-usd", "address": "0x" + "cc" * 20},
    }, generated_at=200)
    old, old_rev = load_snapshot(before)
    new, new_rev = load_snapshot(after)
    diff = diff_snapshots(old, new, before_revision=old_rev, after_revision=new_rev)
    assert [row["path"] for row in diff["added"]] == ["new-usd"]
    assert [row["path"] for row in diff["absent"]] == ["old-usd"]
    assert diff["changed"] == [{
        "network": "ethereum", "path": "eth-usd",
        "fields": {"market_hours": ["NYSE", "Crypto"]},
    }]
    assert "Absence is not proof of shutdown" in diff["note"]


def test_invalid_or_partial_snapshots_are_rejected(tmp_path):
    bad = tmp_path / "bad.json"
    bad.write_text("{}")
    with pytest.raises(ValueError):
        load_snapshot(bad)
    good = tmp_path / "good.json"
    _write(good, "mainnet", {"eth-usd": {"path": "eth-usd", "address": "0x" + "aa" * 20}})
    test_before = tmp_path / "tb.json"
    test_after = tmp_path / "ta.json"
    _write(test_before, "testnet", {"eth-usd": {"path": "eth-usd", "address": "0x" + "aa" * 20}})
    _write(test_after, "testnet", {"eth-usd": {"path": "eth-usd", "address": "0x" + "aa" * 20}})
    artifact = build_diff(good, good, test_before, test_after)
    assert artifact["schema_version"] == 1
    assert artifact["mainnet"]["added"] == artifact["mainnet"]["absent"] == artifact["mainnet"]["changed"] == []


def test_unchanged_catalogs_keep_the_previous_diff(tmp_path):
    before = tmp_path / "before.json"
    after = tmp_path / "after.json"
    test_before = tmp_path / "tb.json"
    test_after = tmp_path / "ta.json"
    _write(before, "mainnet", {"eth-usd": {"path": "eth-usd", "address": "0x" + "aa" * 20}}, generated_at=100)
    _write(after, "mainnet", {"eth-usd": {"path": "eth-usd", "address": "0x" + "aa" * 20}}, generated_at=200)
    _write(test_before, "testnet", {"eth-usd": {"path": "eth-usd", "address": "0x" + "aa" * 20}}, generated_at=100)
    _write(test_after, "testnet", {"eth-usd": {"path": "eth-usd", "address": "0x" + "aa" * 20}}, generated_at=200)
    from catalog_diff import catalogs_unchanged
    assert catalogs_unchanged(before, after, test_before, test_after)
    out = tmp_path / "catalog_diff.json"
    out.write_text('{"kept": true}\n')
    import subprocess, sys
    result = subprocess.run(
        [sys.executable, "catalog_diff.py",
         "--before-mainnet", str(before), "--after-mainnet", str(after),
         "--before-testnet", str(test_before), "--after-testnet", str(test_after),
         "--out", str(out), "--keep-if-unchanged"],
        cwd=Path(__file__).parent, capture_output=True, text=True,
    )
    assert result.returncode == 0
    assert out.read_text() == '{"kept": true}\n'
