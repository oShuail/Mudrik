"""RE-H1: typical room sizes and zones for Riyadh villas, with a source per number.

Reads
  raw/roshn/roshn_villa_rooms.csv   room dimensions typed from 5 ROSHN villa floor plans
Writes
  clean/room_sizes.csv              one row per room type used by the needs brief
  reports/room_sizes_by_plan.csv    the per-plan values behind every range, and the
                                    share of each plan's floor area that no room covers

Ranges come from ROSHN plans only where at least 2 plans have the room. A room in
one plan gets typical_m2 only, marked as an example. A room in no plan stays empty
with a note (a gap, not a guess). Minimums come from MOMAH 2024 section 5-1-4.

Run: python data/real_estate/scripts/10_room_sizes.py
"""
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "raw" / "roshn" / "roshn_villa_rooms.csv"
OUT = ROOT / "clean" / "room_sizes.csv"
REPORT = ROOT / "reports" / "room_sizes_by_plan.csv"

ROSHN = "ROSHN villa floor plans V2B, C20, VS1, VT1, VT2 (raw/roshn/SOURCE.md), indicative only"
MOMAH = "MOMAH residential building conditions 2024, section 5-1-4, printed page 25 = PDF page 26, same numbering as zoning_rules.json (raw/docs/momah_residential_conditions_2024.pdf)"

# MOMAH 2024 section 5-1-4: minimum area (m2) and minimum width (m)
MIN_LIVING = (11.2, 2.8)    # majlis, dining or living rooms
MIN_BEDROOM = (6.5, 2.1)
MIN_KITCHEN = (5.0, 1.8)
MIN_BATH = (2.8, 1.4)       # bathroom
MIN_WC = (1.5, 1.0)         # toilet only
MIN_STAFF = (6.5, 2.1)      # guard, driver or maid room, without its bathroom

# room key, Arabic name, zone, usual floor, how to pick it from the ROSHN table, MOMAH minimum, note
# pick = list of (floor or None for any, room_en values); "sum" rooms add parts per plan.
ROOMS = [
    ("majlis_men", "مجلس رجال", "guest", "ground", [(None, ["Majlis"])], MIN_LIVING,
     "ROSHN plans have one majlis, not split men and women. A traditional large house can have 40 to 60 m2 (Raghdan, not a survey); ask the offices (RE-E1)."),
    ("dining_men", "مقلط رجال", "guest", "ground", [(None, ["Dining Room"])], MIN_LIVING,
     "ROSHN's dining room is a general dining room, not a separate men's dining room (مقلط). Use as the closest published size."),
    ("majlis_women", "مجلس نساء", "guest", "ground", [], MIN_LIVING,
     "Gap: none of the 5 plans has a separate women's majlis. Ask the offices (RE-E1)."),
    ("family_living", "صالة العائلة", "family", "ground", [("ground", ["Living Room"])], MIN_LIVING, ""),
    ("upper_living", "صالة علوية", "family", "first", [("first", ["Living Room"])], MIN_LIVING, ""),
    ("kitchen", "مطبخ", "service", "ground", [(None, ["Kitchen"])], MIN_KITCHEN, ""),
    ("prep_kitchen", "مطبخ تحضيري", "service", "ground", [(None, ["Show Kitchen"])], MIN_KITCHEN,
     "One plan only (VT2 show kitchen); an example, not a range. VS1 has one without dimensions."),
    ("wc", "دورة مياه (ضيوف)", "service", "ground", [("ground", ["W/C"])], MIN_WC, "Ground floor toilet for guests."),
    ("bathroom", "حمام", "private", "first", [("first", ["Bathroom"]), ("roof", ["Bathroom"])], MIN_BATH,
     "Bathrooms next to bedrooms, first floor and roof."),
    ("master_bedroom", "غرفة النوم الرئيسية", "private", "first", [(None, ["Principal Bedroom"])], MIN_BEDROOM, ""),
    ("master_dressing", "غرفة ملابس رئيسية", "private", "first", [(None, ["Dressing Room"])], None,
     "Dressing rooms of the principal suite (VT2 also has two for other bedrooms, kept out)."),
    ("master_bathroom", "حمام رئيسي", "private", "first", [(None, ["Principal Bathroom"])], MIN_BATH, ""),
    ("master_suite", "جناح رئيسي مع حمام وغرفة ملابس", "private", "first", "suite", MIN_BEDROOM,
     "Sum per plan of principal bedroom, its dressing room and its bathroom."),
    ("bedroom", "غرفة نوم", "private", "first", [("first", ["Bedroom"])], MIN_BEDROOM, "First floor bedrooms other than the principal one."),
    ("guest_room", "غرفة ضيوف", "guest", "roof", [("roof", ["Bedroom", "Multipurpose Room / Bedroom"])], MIN_BEDROOM,
     "ROSHN's roof bedroom or multipurpose room; used as a guest room in the demo brief."),
    ("maid_room", "غرفة عاملة", "service", "roof", [(None, ["Maid's Room"])], MIN_STAFF, "Without its bathroom."),
    ("maid_room_with_bath", "غرفة عاملة مع حمام", "service", "roof", "maid", MIN_STAFF,
     "Sum per plan of maid's room and maid's bathroom (plans that have both)."),
    ("driver_room", "غرفة سائق", "service", "ground", [(None, ["Driver's Room"])], MIN_STAFF,
     "Without its bathroom. MOMAH 2024 allows its door on the outer wall."),
    ("laundry", "غرفة غسيل", "service", "roof", [(None, ["Laundry Room", "Laundry"])], None, ""),
    ("storage", "غرفة تخزين", "service", "ground", [(None, ["Storage Room"])], None, ""),
    ("entrance_hall", "ممر المدخل", "circulation", "ground", [(None, ["Hallway"])], None,
     "Only the entrance hallway is dimensioned; corridors and stairs are not (see circulation)."),
    ("circulation", "درج وممرات", "circulation", "all", [], None,
     "Gap in m2: the plans don't dimension stairs or corridors. MOMAH minimum corridor width is 0.90 m. "
     "reports/room_sizes_by_plan.csv gives the share of each plan's floor area that no room covers (stairs, corridors, lift, walls)."),
    ("parking", "مواقف", "parking", "ground", [], None,
     "Gap: no size per space found. The rules set the count (zoning_rules.json parking_rule): 1 space if plot <= 400 m2, else 2."),
    ("basement_ramp", "منحدر ودرج القبو", "circulation", "basement", [], None, "Gap: no source yet; ask the offices (RE-E1)."),
    ("pump_room", "غرفة مضخات وخزان", "service", "basement", [], None, "Gap: no source yet; ask the offices (RE-E1)."),
]


def load() -> pd.DataFrame:
    df = pd.read_csv(RAW)
    df["area_m2"] = (df["width_m"] * df["length_m"]).round(2)
    return df


def pick(df: pd.DataFrame, how) -> pd.DataFrame:
    """Rows for one room type, one value per room (several per plan are kept)."""
    if how == "suite":
        part = df[df["room_en"].isin(["Principal Bedroom", "Principal Bathroom"])]
        # the principal dressing room is the first dressing room listed in each plan
        dress = df[df["room_en"] == "Dressing Room"].groupby("plan").head(1)
        part = pd.concat([part, dress])
        out = part.groupby("plan", as_index=False)["area_m2"].sum()
        return out[out["plan"].isin(df.loc[df["room_en"] == "Principal Bedroom", "plan"])]
    if how == "maid":
        part = df[df["room_en"].isin(["Maid's Room", "Maid's Bathroom"])]
        both = part.groupby("plan")["room_en"].nunique()
        part = part[part["plan"].isin(both[both == 2].index)]
        return part.groupby("plan", as_index=False)["area_m2"].sum()
    rows = []
    for floor, names in how:
        m = df["room_en"].isin(names)
        if floor:
            m &= df["floor"] == floor
        rows.append(df[m])
    out = pd.concat(rows) if rows else df.iloc[0:0]
    if how and how[0][1] == ["Dressing Room"]:
        out = out.groupby("plan").head(1)  # principal suite dressing only
    return out[["plan", "area_m2"]]


def main() -> None:
    df = load()
    out, per_plan = [], []
    for key, ar, zone, floor, how, minimum, note in ROOMS:
        vals = pick(df, how) if how else df.iloc[0:0][["plan", "area_m2"]]
        n_plans = vals["plan"].nunique()
        row = {"room": key, "room_ar": ar, "zone": zone, "usual_floor": floor,
               "low_m2": None, "typical_m2": None, "high_m2": None,
               "min_m2": minimum[0] if minimum else None,
               "min_width_m": minimum[1] if minimum else None,
               "n_plans": n_plans, "n_rooms": len(vals), "source": "", "note": note}
        src = []
        if n_plans >= 2:
            row.update(low_m2=round(vals["area_m2"].min(), 1),
                       typical_m2=round(vals["area_m2"].median(), 1),
                       high_m2=round(vals["area_m2"].max(), 1))
            src.append(ROSHN)
        elif n_plans == 1:
            row["typical_m2"] = round(vals["area_m2"].median(), 1)
            src.append(ROSHN + " (one plan: example only)")
        if minimum:
            src.append(MOMAH)
            below = int((vals["area_m2"] < minimum[0]).sum())
            if below:
                plans_below = ", ".join(sorted(vals.loc[vals["area_m2"] < minimum[0], "plan"].unique()))
                row["note"] = (note + " " if note else "") + (
                    f"{below} of {len(vals)} ROSHN rooms are under the MOMAH 2024 minimum ({plans_below}); "
                    f"the brief should never suggest less than min_m2.")
        row["source"] = "; ".join(src) if src else "none"
        out.append(row)
        for _, v in vals.iterrows():
            per_plan.append({"room": key, "plan": v["plan"], "area_m2": v["area_m2"]})

    clean = pd.DataFrame(out)
    for c in ["low_m2", "typical_m2", "high_m2", "min_m2", "min_width_m"]:
        clean[c] = clean[c].astype("Float64")
    clean.to_csv(OUT, index=False, encoding="utf-8", lineterminator="\n")

    # floor area that no dimensioned room covers, per plan (stairs, corridors, lift, walls, unlabelled)
    plans = df.groupby("plan").agg(gfa_m2=("gfa_m2", "first"), plot_m2=("plot_m2", "first"),
                                   rooms_m2=("area_m2", "sum")).reset_index()
    plans["uncovered_m2"] = (plans["gfa_m2"] - plans["rooms_m2"]).round(1)
    plans["uncovered_pct"] = (100 * plans["uncovered_m2"] / plans["gfa_m2"]).round(1)
    rep = pd.DataFrame(per_plan)
    rep.to_csv(REPORT, index=False, encoding="utf-8", lineterminator="\n")
    plans.to_csv(REPORT.with_name("room_sizes_uncovered.csv"), index=False, encoding="utf-8", lineterminator="\n")

    print(clean[["room", "zone", "low_m2", "typical_m2", "high_m2", "min_m2", "n_plans"]].to_string(index=False))
    print()
    print(plans.to_string(index=False))
    gaps = clean[clean["typical_m2"].isna()]["room"].tolist()
    print(f"\n{len(clean)} rooms, {len(gaps)} gaps: {', '.join(gaps)}")


if __name__ == "__main__":
    main()
