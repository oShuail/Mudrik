# Real estate gold scenarios (R5.3)

`re_gold_scenarios.json`: 12 demo plots with known answers for the rules engine and the land price lookup, shaped like `data/gold_scenarios.json` (list of scenarios: `id`, `category`, `brief_type`, `language`, `messages`, `budget_sar_max`, `tags`) plus `plot`, `request`, `expected_rules`, `expected_violations` and `expected_land_price`.

**Synthetic plots in real districts.** Every plot is made up (area, frontage, street widths, budget), but the district, its id and its land prices are real (`clean/district_prices.csv`). Synthetic share: 100% of the plots, 0% of the prices.

| Group | Scenarios | What it tests |
|---|---|---|
| Busy districts | RE001–RE004 | normal villas, interior and corner plots, high-confidence prices |
| Thin districts | RE005–RE008 | 1–3 deeds: the engine must flag a weak price |
| Edge cases | RE009–RE012 | street 36 m (front setback 6 m), 400 vs 410 m² parking boundary (with RE005), apartment building, a district with no REGA land deals |
| Illegal requests | RE003, RE006, RE009, RE012 | coverage above 75%, front setback under the minimum (twice), a second full floor on a villa |

How the answers were made:
- **By hand from `clean/zoning_rules.json`** (MOMAH 2024, pages 17, 21, 25), not with engine code, so the test can catch engine bugs. Each scenario has a `working` line with the arithmetic.
- Rectangular plots. Envelope = (frontage − side setbacks) × (depth − front − rear). Max ground footprint = min(envelope, coverage cap × area). Upper annex = 70% of the first or typical floor.
- Setbacks: street side = street width ÷ 5, minimum 3 m (front) or 2 m (side street); 6 m minimum on streets 30 m or wider; neighbours 1.5 m for villas, 2 m for apartment buildings up to 5 floors.
- Parking: villas 1 space up to 400 m², 2 above; apartment buildings 1.5 per apartment, rounded up.
- Ground-floor annexes inside the setbacks (allowed up to 70% of the perimeter, 4.5 m high) are left out on purpose.
- Land price: `district_prices.csv`, type land, the district's last 4 quarters with data. `confidence` is `high` for busy districts and `low` when cells are thin or quarters disagree a lot (RE011, Al Narjis: 170 to 8,475 SAR/m²).

Open points for the reviewer (Abdulrhman):
- RE009: for streets 30 m or wider, is the front setback "at least 6 m" or "street ÷ 5 (7.2 m), at least 6 m"? The answer here uses 6 m.
- The rules are still `verified: false` (R5.7). If a number in `zoning_rules.json` changes, update the scenarios that use it.

# Demo needs briefs (RE-H2)

`re_demo_briefs.json`: 3 needs briefs for the demo and the rules engine tests, built on 3 of the plots above. Each has the client's message, the family, the budget, the room list per floor, the allowed area per floor, the built area, the cost range, the permit fee and the budget check. Every number has a `working` line. `_meta` says where each input comes from.

| Brief | Plot | Family | Built | Cost (SAR) | Budget | Check |
|---|---|---|---|---|---|---|
| BR01 | RE003 shape in Al Narjis: 600 m², 20 × 30, 20 m street | 7, two majlis | 522.3 m² of 936 allowed | 2,141,430 to 2,507,040 | 2,200,000 | may exceed |
| BR02 | RE005: 400 m², 20 × 20, 12 m street, 1 parking space | 5, grandmother on the ground floor | 355.3 m² of 600 | 1,456,730 to 1,705,440 | 1,300,000 | over |
| BR03 | RE004: corner, 625 m², 25 × 25, streets 20 and 15 m | 9, two majlis, 250 m² basement | 839.6 m² (589.6 + basement) of 945 | 3,442,360 to 4,030,080 | 4,200,000 | within |

How the numbers were made:
- Allowed areas use the **stricter values** (60%, 65%, annex 50% of the first floor, 2 m neighbours, 12 m), not the MOMAH values in `re_gold_scenarios.json`. That's why RE003's `max_ground_footprint_m2` (416.5) differs from BR01's ground (360).
- Rooms are `typical_m2` from `clean/room_sizes.csv`. The women's majlis has no source and uses the men's majlis size (`stand_in`).
- Rooms are net; floors are gross = net × 1.5798 (36.7% of a ROSHN plan's area is stairs, corridors and walls). Allowed area, cost and fee use gross.
- Arithmetic is in `re_demo_briefs_worksheet.py`, separate from the engine. Rerun it and compare.

Open points for the reviewer (Abdulrhman):
- Check every `working` line and set `reviewed_by` and `reviewed_on`.
- BR01 isn't one of the 12 plots: it's RE003's plot moved to Al Narjis so it matches the workflow page. The workflow page shows 450 m² and 1.85 to 2.16 M for that family; BR01 gives 522.3 m² and 2.14 to 2.51 M, because the page's rooms are net and have no walls or stairs share, and some of its rooms are above the RE-H1 ranges.
- Is "upper annex = 50% of the first floor" of the allowed first floor or of the first floor as built? Both pass here (BR01: 61.8 m² against 192 or 105.3).

