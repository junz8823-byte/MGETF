"""Export Pydantic v2 JSON Schemas to `config/schemas/*.schema.json`.

Usage:
    cd pipeline && uv run python -m src.export_schemas
"""

from __future__ import annotations

import json
from pathlib import Path

from pydantic import BaseModel

from src.models import DailySnapshot, HistoryGroup, Manifest

REPO_ROOT = Path(__file__).resolve().parents[2]
SCHEMA_DIR = REPO_ROOT / "config" / "schemas"
JSON_SCHEMA_DRAFT = "https://json-schema.org/draft/2020-12/schema"

SCHEMA_TARGETS: dict[str, tuple[type[BaseModel], str]] = {
    "manifest.schema.json": (Manifest, "MGETF Manifest Contract (v2.0.1)"),
    "latest.schema.json": (DailySnapshot, "MGETF Daily Snapshot Contract (v2.0.1)"),
    "history.schema.json": (HistoryGroup, "MGETF 1Y History Group Contract (v2.0.1)"),
}


def build_schema(model_cls: type[BaseModel], title: str) -> dict:
    schema = model_cls.model_json_schema(by_alias=True, mode="validation")
    ordered = {
        "$schema": JSON_SCHEMA_DRAFT,
        "title": title,
        **{k: v for k, v in schema.items() if k != "title"},
    }
    return ordered


def export_all(output_dir: Path = SCHEMA_DIR) -> list[Path]:
    output_dir.mkdir(parents=True, exist_ok=True)
    written: list[Path] = []
    for filename, (model_cls, title) in SCHEMA_TARGETS.items():
        schema = build_schema(model_cls, title)
        out_path = output_dir / filename
        payload = json.dumps(schema, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
        out_path.write_text(payload, encoding="utf-8")
        written.append(out_path)
    return written


def main() -> None:
    paths = export_all()
    for p in paths:
        print(f"Exported: {p.relative_to(REPO_ROOT)} ({p.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
