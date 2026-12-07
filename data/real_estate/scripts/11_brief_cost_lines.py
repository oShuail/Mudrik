"""RE-H3: which table row each cost and fee line in the needs brief reads.

Reads
  clean/build_costs.csv        construction cost per m2 by type, finish and year
  clean/dev_assumptions.json   fees, taxes and timings (R2.14)
Writes
  clean/brief_cost_lines.json  one entry per line the brief shows, with its value copied from
                               exactly one table row, the formula, and the source; plus the
                               items the brief must not show, with the reason

The values are copied by this script, never typed, so the brief can't drift from the tables.
Run: python data/real_estate/scripts/11_brief_cost_lines.py
"""
import json
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
COSTS = ROOT / "clean" / "build_costs.csv"
DEV = ROOT / "clean" / "dev_assumptions.json"
OUT = ROOT / "clean" / "brief_cost_lines.json"

YEAR = 2026          # latest Knight Frank year; 2025 rows stay in build_costs.csv for the price index
FINISHES = ["standard", "premium"]

# dev_assumptions items a family's brief must not show, and why
EXCLUDED = {
    "rett": "Real estate transaction tax is paid on a sale. A family building its own home on its own plot doesn't sell anything.",
    "rett_first_home": "Relief on the sale tax for first-home buyers; no sale in a self-build brief.",
    "rer_transfer_fee": "Title transfer fee; the plot is already the client's.",
    "white_land_fee": "Applies to undeveloped land of 5,000 m2 or more per plot or owner; a villa plot is far below that.",
    "brokerage_commission": "Broker fee on a sale; developers only.",
    "sales_marketing": "Selling units; developers only.",
    "offplan_escrow": "Wafi off-plan sales; developers only.",
    "offplan_reservation_cap": "Wafi off-plan sales; developers only.",
    "offplan_payment_stages": "Wafi off-plan sales; developers only.",
    "financing_base_rate": "Developer financing. A family's home loan is a different product and is not in the brief.",
    "financing_margin": "Developer financing; same reason.",
    "build_time_project": "Contractor durations for projects, not one villa.",
    "build_time_villa": "Not a cost. Low confidence (one developer article); can be shown later as information, not in the cost lines.",
}


def main() -> None:
    costs = pd.read_csv(COSTS)
    dev = {it["id"]: it for it in json.loads(DEV.read_text(encoding="utf-8"))["items"]}

    finishes = {}
    for f in FINISHES:
        row = costs[(costs["type"] == "villa") & (costs["finish"] == f) & (costs["year"].astype(str) == str(YEAR))]
        assert len(row) == 1, f"expected one villa/{f}/{YEAR} row, got {len(row)}"
        r = row.iloc[0]
        finishes[f] = {"low_sar_m2": int(r["low_sar_m2"]), "high_sar_m2": int(r["high_sar_m2"]),
                       "table": "clean/build_costs.csv", "row": {"type": "villa", "finish": f, "year": YEAR},
                       "source": r["source"], "note": r["note"] if isinstance(r["note"], str) else ""}
    economy = costs[(costs["type"] == "villa") & (costs["finish"] == "economy")]
    assert economy[["low_sar_m2", "high_sar_m2"]].isna().all().all(), "economy now has numbers: add it to FINISHES"

    permit = dev["building_permit_fee"]
    design = dev["design_supervision_fee"]
    assert set(EXCLUDED) | {"building_permit_fee", "design_supervision_fee"} == set(dev), \
        "a dev_assumptions item is neither used nor excluded: decide which"

    out = {
        "_meta": {
            "what": "RE-H3: every cost and fee line in the needs brief, each pointing to one table row. Built by scripts/11_brief_cost_lines.py; values are copied from the tables, never typed.",
            "area": "total_built_m2 = gross area of all floors: ground, first, upper annex and basement (the permit fee counts all of them, dev_assumptions building_permit_fee).",
            "screen_text_ar": "التكلفة للبناء فقط بدون الأرض، وبدون أتعاب التصميم. الأرقام تقديرية والمكتب يعتمدها.",
            "screen_text_en": "Construction only, without land and without the design fee. Estimates; the office confirms them.",
        },
        "lines": [
            {"id": "build_cost", "label_ar": "تكلفة البناء التقريبية", "label_en": "Construction cost (estimate)",
             "formula": "total_built_m2 x low_sar_m2 to total_built_m2 x high_sar_m2 of the brief's finish",
             "default_finish": "standard", "finishes": finishes,
             "not_offered": {"economy": "No published source (build_costs.csv row left empty); ask the offices in RE-E1. Until then the brief offers standard and premium only."},
             "includes": "construction only: no land, no design fee, no furniture",
             "basement": "priced at the same rate as the floors above; the office sets the real basement cost"},
            {"id": "permit_fee", "label_ar": "رسوم رخصة البناء", "label_en": "Building permit fee",
             "formula": "total_built_m2 x value", "value": permit["value"], "unit": permit["unit"],
             "table": "clean/dev_assumptions.json", "item": "building_permit_fee",
             "source": permit["source"], "source_url": permit.get("source_url"), "confidence": permit.get("confidence"),
             "applies_to": permit["applies_to"]},
            {"id": "occupancy_certificate", "label_ar": "شهادة إتمام البناء", "label_en": "Occupancy certificate",
             "formula": "flat", "value": 200, "unit": "SAR",
             "table": "clean/dev_assumptions.json", "item": "building_permit_fee (note)",
             "source": permit["source"], "source_url": permit.get("source_url"),
             "check": "Read from the note of building_permit_fee, not its own item."},
            {"id": "design_fee", "label_ar": "أتعاب التصميم", "label_en": "Design fee",
             "formula": "set by the office", "value": design.get("value"), "unit": design.get("unit"),
             "table": "clean/dev_assumptions.json", "item": "design_supervision_fee",
             "set_by": "Each office enters its own method and rate in its workspace (RE-O3). Mudrik shows the office's number, not one of ours.",
             "open": "Interviews (RE-E1) ask whether offices charge per m2 or a % of build cost; until then no default."},
        ],
        "excluded_items": [{"item": k, "reason": v} for k, v in EXCLUDED.items()],
    }
    assert "200 SAR" in permit["note"], "occupancy certificate fee moved: re-check the permit note"
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"{len(out['lines'])} lines, {len(out['excluded_items'])} excluded; standard {finishes['standard']['low_sar_m2']}-{finishes['standard']['high_sar_m2']}, "
          f"premium {finishes['premium']['low_sar_m2']}-{finishes['premium']['high_sar_m2']} SAR/m2; permit {permit['value']} SAR/m2")


if __name__ == "__main__":
    main()
