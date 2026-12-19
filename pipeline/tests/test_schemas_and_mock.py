"""Schema zero-drift checks and web/mock-data triple-schema validation."""

from __future__ import annotations

import json
from pathlib import Path

import jsonschema

from src.export_schemas import REPO_ROOT, SCHEMA_DIR, SCHEMA_TARGETS, build_schema
from src.exporter import load_strict_json
from src.models import ALL_HISTORY_GROUPS, DailySnapshot, HistoryGroup, Manifest, UniverseConfig


def test_universe_config_validates_131_instruments() -> None:
    cfg_path = REPO_ROOT / "config" / "etfs.json"
    cfg = UniverseConfig.model_validate(load_strict_json(cfg_path))
    assert len(cfg.etfs) == 120
    assert len(cfg.watchlist_extra) == 8
    assert len(cfg.indices) == 3
    assert sum(1 for e in cfg.etfs if e.rrg_group is not None) == 98


def test_exported_schemas_zero_drift() -> None:
    for filename, (model_cls, title) in SCHEMA_TARGETS.items():
        disk_path = SCHEMA_DIR / filename
        assert disk_path.exists(), f"Missing schema file: {disk_path}"
        on_disk = json.loads(disk_path.read_text(encoding="utf-8"))
        expected = build_schema(model_cls, title)
        assert on_disk == expected, f"Schema drift detected in {filename}"


def test_mock_data_passes_all_three_schemas_and_strict_json() -> None:
    mock_dir: Path = REPO_ROOT / "web" / "mock-data"
    manifest_schema = json.loads((SCHEMA_DIR / "manifest.schema.json").read_text(encoding="utf-8"))
    latest_schema = json.loads((SCHEMA_DIR / "latest.schema.json").read_text(encoding="utf-8"))
    history_schema = json.loads((SCHEMA_DIR / "history.schema.json").read_text(encoding="utf-8"))

    v_manifest = jsonschema.Draft202012Validator(manifest_schema)
    v_latest = jsonschema.Draft202012Validator(latest_schema)
    v_history = jsonschema.Draft202012Validator(history_schema)

    manifest_raw = load_strict_json(mock_dir / "manifest.json")
    v_manifest.validate(manifest_raw)
    manifest = Manifest.model_validate(manifest_raw)

    latest_raw = load_strict_json(mock_dir / "latest.json")
    v_latest.validate(latest_raw)
    latest = DailySnapshot.model_validate(latest_raw)
    assert len(latest.etfs) == 128

    for d in manifest.available_dates:
        arch_raw = load_strict_json(mock_dir / "archive" / f"{d}.json")
        v_latest.validate(arch_raw)
        DailySnapshot.model_validate(arch_raw)

    total_series = 0
    for grp in ALL_HISTORY_GROUPS:
        h_raw = load_strict_json(mock_dir / "history" / f"{grp}.json")
        v_history.validate(h_raw)
        hg = HistoryGroup.model_validate(h_raw)
        assert len(hg.dates) <= 252
        total_series += len(hg.series)
    assert total_series == 128
