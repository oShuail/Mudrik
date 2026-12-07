"""RE-O10: load the small data files the brief reads, with checksum checks.

A missing or changed file makes only the real estate side unavailable (503); App Maker keeps running.
Files: clean/zoning_rules.json (RE-A1), clean/room_sizes.csv (RE-H1), clean/brief_cost_lines.json (RE-H3)
and reports/room_sizes_uncovered.csv (the walls, stairs and corridors share used for gross area)."""
from __future__ import annotations

import csv
import hashlib
import json
import os
import statistics
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

ROOT = Path(os.getenv('MUDRIK_RE_DATA', Path(__file__).resolve().parents[2] / 'data' / 'real_estate'))
CHECKED = ('clean/zoning_rules.json', 'clean/room_sizes.csv', 'clean/brief_cost_lines.json')


class RealEstateUnavailable(RuntimeError):
    """503: a data file the brief needs is missing or does not match clean_checksums.txt."""


@dataclass(frozen=True)
class RoomType:
    key: str
    label_ar: str
    zone: str
    usual_floor: str
    low_m2: float | None
    typical_m2: float | None
    high_m2: float | None
    min_m2: float | None
    source: str
    note: str


@dataclass(frozen=True)
class Data:
    zoning: dict
    rooms: dict[str, RoomType]
    cost_lines: dict
    uncovered_share: float       # median share of floor area no room covers (stairs, corridors, walls)
    gross_factor: float          # gross = net x gross_factor
    data_date: str               # shown on the brief: the date of the rules and cost sources


def _num(v: str) -> float | None:
    v = (v or '').strip()
    return float(v) if v else None


def _checksums(root: Path) -> dict[str, str]:
    path = root / 'clean_checksums.txt'
    if not path.exists():
        raise RealEstateUnavailable('data/real_estate/clean_checksums.txt is missing')
    out = {}
    for line in path.read_text(encoding='utf-8').splitlines():
        if line.strip():
            digest, name = line.split(maxsplit=1)
            out[name.strip()] = digest
    return out


@lru_cache(maxsize=1)
def load(root: Path = ROOT) -> Data:
    root = Path(root)
    sums = _checksums(root)
    for name in CHECKED:
        path = root / name
        if not path.exists():
            raise RealEstateUnavailable(f'data/real_estate/{name} is missing')
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        if sums.get(name) != digest:
            raise RealEstateUnavailable(f'data/real_estate/{name} does not match clean_checksums.txt')
    zoning = json.loads((root / 'clean/zoning_rules.json').read_text(encoding='utf-8'))
    cost_lines = json.loads((root / 'clean/brief_cost_lines.json').read_text(encoding='utf-8'))
    rooms = {}
    with open(root / 'clean/room_sizes.csv', encoding='utf-8') as f:
        for r in csv.DictReader(f):
            rooms[r['room']] = RoomType(r['room'], r['room_ar'], r['zone'], r['usual_floor'], _num(r['low_m2']),
                                        _num(r['typical_m2']), _num(r['high_m2']), _num(r['min_m2']), r['source'], r['note'])
    unc_path = root / 'reports/room_sizes_uncovered.csv'
    if not unc_path.exists():
        raise RealEstateUnavailable('data/real_estate/reports/room_sizes_uncovered.csv is missing')
    with open(unc_path, encoding='utf-8') as f:
        shares = [float(r['uncovered_pct']) for r in csv.DictReader(f)]
    unc = statistics.median(shares) / 100           # same as the RE-H2 worksheet: median of the 5 plans
    factor = round(1 / (1 - unc), 4)
    return Data(zoning, rooms, cost_lines, unc, factor,
                data_date='MOMAH residential building conditions 2024; Riyadh Amanah villa audit form; '
                          'Knight Frank construction costs 2026; MOMAH municipal fees 2025')


def available() -> tuple[bool, str]:
    try:
        load()
        return True, ''
    except RealEstateUnavailable as exc:
        return False, str(exc)
