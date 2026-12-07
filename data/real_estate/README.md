# Riyadh real estate data (R1–R2)

Data for the real estate side of Mudrik: what a plot in Riyadh is worth, what can be built on it, what it costs to build, and what it rents for. Kept apart from the App Maker data in `data/`.

Owner: Reham. Models that read these files: Omar (R3). Built 6 Dec 2026.

Plan and task list: `docs/real_estate_plan.html`; workflow: `docs/real_estate_workflow.html`. On 7 Dec 2026 the real estate module changed customer to engineering design offices (a needs brief and a design preview before the concept). The brief reads `zoning_rules.json`, `build_costs.csv`, `dev_assumptions.json` (permit fee) and the gold plots; the market data files (MOJ, REGA prices and rents, unit sizes, districts) are kept but not used by it. Open data tasks are now RE-H1 to RE-H5 (RE-H2 was R2.12, RE-H4 was R2.15, RE-H5 was R2.16); this README still uses the older numbers below.

## Read this first: the three biggest data problems

1. **MOJ has no property type after 2023-Q3.** One MOJ price per m² mixes land, villas and apartments (two separate price clusters in some busy districts; notebook finding 2). Type-specific prices come from REGA (`district_prices.csv`), not MOJ.
2. **Riyadh fades out of MOJ after 2025-Q1, and REGA districts stop at 2025-Q3.** Riyadh was 22–32% of all MOJ deals until 2025-Q1 (15,626 deals), then 15% in 2025-Q2, 9% in 2026-Q1, 5% in 2026-Q2 and one deal in 2026-Q3, while other cities keep reporting (notebook finding 7). The cause is unknown (one guess, not checked: Riyadh deeds moving to the Real Estate Registry), so every MOJ trend after 2025-Q2 carries this caveat. REGA's 2025-Q4 and 2026-Q1 sales files have no district column. So there is no good district-level Riyadh price data after 2025-Q3; finding one is the main data gap. (The mirror's `MOJ-Sales-2025-Q2.csv` was a copy of 2024-Q2; it was replaced by the real file from open.data.gov.sa and kept in `raw/moj/excluded/`.)
3. **Thin cells.** 22% of REGA district × type × quarter cells have fewer than 3 deeds, and 33% of MOJ district × quarter cells have fewer than 10 deals. They are marked `thin`, not dropped or silently averaged.

Also: **Bayut listings are paused.** bayut.sa answered HTTP 401 to the scraper on the first request, so it stopped and we do not work around it (see `listings_riyadh.csv` below). Unit sizes will come from REGA rent data instead (R5.4). Zoning rules are `verified: false` until a second person checks them.

## Folder

```
raw/                  downloaded files, unchanged (tracked in Git)
  moj/                MOJ deals, one CSV per quarter, 2023-Q1 to 2026-Q3
  moj/excluded/       the mirror's bad 2025-Q2 file (a copy of 2024-Q2), kept for the record, not read
  rega/sales/         REGA sales indicators, Riyadh region, 2024-Q1 to 2026-Q1
  rega/rental/        REGA rental indicators, Riyadh region, 2025-Q1 to 2026-Q1
  kapsarc/            GASTAT price and construction cost indices (via KAPSARC)
  geo/                national address districts, cities, regions (CC0)
  docs/               MOMAH 2024 building conditions PDF, Riyadh Amanah villa audit form
  roshn/              room dimensions typed from 5 ROSHN villa floor plans (RE-H1; PDFs not stored)
  bayut/              items.jsonl: scrubbed Bayut records (empty until pages are saved)
  bayut_html/         Bayut pages: IGNORED by Git (agent names and phone numbers)
clean/                the 8 outputs below (tracked)
reports/              audit and intermediate tables written by the scripts
scripts/              01–05 build everything in clean/; scrape_bayut.py, parse_bayut.py
notebooks/            01_eda_riyadh.ipynb: seven findings, one chart each
figures/              charts from the notebook (local only: data/**/*.png is git-ignored; slide PNGs are in docs/slides/real_estate/)
raw_checksums.txt     sha256 of every raw file
clean_checksums.txt   sha256 of every clean file
```

## Rebuild from a fresh clone

```bash
pip install pandas pyarrow matplotlib requests nbconvert ipykernel
python data/real_estate/scripts/01_audit_moj.py      # file audit + raw checksums
python data/real_estate/scripts/02_rega.py           # REGA long tables
python data/real_estate/scripts/03_districts.py      # district names map + geojson
python data/real_estate/scripts/04_clean_moj.py      # sales_riyadh.parquet
python data/real_estate/scripts/05_model_tables.py   # district_prices, rents, price_index, ppm2_today
python data/real_estate/scripts/07_unit_sizes.py     # unit_sizes (R2.13)
python data/real_estate/scripts/10_room_sizes.py     # room_sizes (RE-H1)
python data/real_estate/scripts/11_brief_cost_lines.py   # brief_cost_lines (RE-H3)
jupyter nbconvert --to notebook --execute --inplace data/real_estate/notebooks/01_eda_riyadh.ipynb
cd data/real_estate && sha256sum -c raw_checksums.txt clean_checksums.txt   # every line should say OK
```

On Windows, if you get `FileNotFoundError` from long paths, map the repo to a drive letter first (`subst R: <repo path>`) and run from `R:\`.

## Data cards

Every card: synthetic share **0%** (all rows are real published data or read from official documents). Checksums are in `raw_checksums.txt` (raw) and `clean_checksums.txt` (clean). All CSVs are written with Unix line endings (`lineterminator`), so the checksums verify on Windows, Mac and Linux.

### 1. `clean/sales_riyadh.parquet`

| | |
|---|---|
| One row | one MOJ registered sale (deal) |
| Source | Ministry of Justice open data (open.data.gov.sa). 2023-Q1 to 2026-Q1 came via the unmodified mirror github.com/civillizard/Saudi-Real-Estate-Data (commit b3530b6); 2025-Q2, 2026-Q2 and 2026-Q3 were downloaded from open.data.gov.sa directly |
| License | KSA Open Data License; cite MOJ as the source (see `raw/LICENSE-DATA.md`) |
| Downloaded | Dec 2026 |
| Period | 2023-01-01 to 2026-09-30 (Riyadh coverage thin after 2025-Q1, see problem 2) |
| Rows | 145,495 (Riyadh city, residential), from 732,276 rows nationwide |
| Columns | ref_no, date, quarter, district_id, district_raw, class, type_2023, n_props, price_sar, area_m2, ppm2, flag, source_file, ppm2_today |
| Built by | `scripts/04_clean_moj.py`, then `05_model_tables.py` adds `ppm2_today` |

Issues and how they were handled:
- The mirror's `MOJ-Sales-2025-Q2.csv` (47,518 rows, all dated April–June 2024; 47,211 reference numbers also in 2024-Q2) was replaced by the official 2025-Q2 file and moved to `raw/moj/excluded/`. `reports/moj_file_audit.csv` now shows every file as ok. 5 repeated reference numbers dropped.
- Rows per quarter: 2023Q1 6,480 · Q2 8,316 · Q3 12,380 · Q4 15,185 · 2024Q1 17,239 · Q2 12,841 · Q3 18,976 · Q4 18,417 · 2025Q1 14,600 · Q2 5,832 · Q3 6,765 · Q4 4,367 · 2026Q1 2,597 · Q2 1,500 · Q3 0. The low 2023 counts and the drop after 2025-Q1 are as published, not fixed.
- `ppm2` only when `n_props == 1` and area > 0. Flags (rows kept): multi_property 1,650 · price_lt_10k 68 · area_le_0 1 · ppm2_outlier 3,476 (outside the 1st–99th percentile of its own district and year). `flag` is an empty string when the row is clean; several flags are joined with `;`.
- `district_id` match rate 95.2%. `type_2023` exists only up to 2023-Q3.
- Plan check reproduced exactly: 2025-Q1 has 65,729 rows nationwide, 14,425 Riyadh single-property residential deals, median 2,272 SAR/m².
- **Checked against the official portal (6 Dec 2026):** the 2024-Q1 and 2025-Q1 CSVs downloaded from open.data.gov.sa (MOJ datasets "الصفقات العقارية 2024 الربع الأول" and "2025 الربع الأول") have the same SHA256 and size as our raw files (7,737,267 and 8,629,226 bytes; 59,099 and 65,729 rows). The mirror's files are the government files, unchanged.
- **The real 2025-Q2 exists on the portal** (dataset `ad218919-2014-4917-a85d-d4ec1a43c050`): 42,518 rows dated 2025-04-01 to 2025-06-30, SHA256 `de0d53a1…8b97`. It is now `raw/moj/MOJ-Sales-2025-Q2.csv`. Also added from the portal: 2026-Q2 (34,664 rows, SHA256 `83a2f1d8…f1e4`) and 2026-Q3 (30,348 rows, `aa290f55…aff1`).

Example row:
```
ref_no=19055417, date=2023-01-16, quarter=2023Q1, district_id=10100003150, district_raw=حي/النرجس, class=سكني,
type_2023=قطعة أرض, n_props=1, price_sar=1521000, area_m2=292.5, ppm2=5200.0, flag='', ppm2_today=5907.3
```

### 2. `clean/district_prices.csv`

| | |
|---|---|
| One row | district × type × quarter (sales) |
| Source | REGA sales transaction indicators, Riyadh region (same mirror, unmodified) |
| License | KSA Open Data License; cite REGA |
| Period | 2024-Q1 to 2025-Q3 (2025-Q4 and 2026-Q1 files have no district column and are skipped) |
| Rows | 3,380; 98% have a district_id |
| Columns | district_id, district_raw, type, quarter, deeds, value_sar, area_m2, ppm2, ppm2_today, thin, source |
| Types | land (residential only), villa, apartment, floor, duplex, building |
| Built by | `02_rega.py`, `03_districts.py`, `05_model_tables.py` |

Issues: three column layouts (2024 files repeat `الربع` and call the value `مجموع سعر العقار`; 2025 files add `تصنيف العقار`). Filtered to the city of Riyadh. Dropped commercial land (518 rows), "other" (482) and agricultural (14). `ppm2` is recomputed as value ÷ area because REGA's own average is mostly empty. `thin = deeds < 3` (22% of rows). Median ppm2: land 2,698 · villa 4,937 · apartment 5,905 · floor 5,640 · duplex 5,022 · building 5,006.

Example row:
```
10100003089, الروابي, villa, 2025Q1, deeds=10, value_sar=22059900, area_m2=4787.78, ppm2=4607.5, ppm2_today=4447.9, thin=False
```

### 3. `clean/rents.csv`

| | |
|---|---|
| One row | district × type × quarter (residential rent) |
| Source | REGA rental indicators, Riyadh region (rentalrei.rega.gov.sa, via the mirror) |
| License | KSA Open Data License; cite REGA |
| Period | 2025-Q1 to 2026-Q1 |
| Rows | 3,868; 92.6% have a district_id |
| Columns | district_id, district_raw, type, quarter, contracts, avg_rent_sar, rent_ppm2, thin, source |
| Types | apartment, studio, villa, floor, duplex |

Issues: a published rent of 0.0 means "not published" and is stored as empty. 2026-Q1 column names carry a `ر.س` suffix (removed). `avg_rent_sar` and `rent_ppm2` are yearly values per contract (e.g. a floor at 33,181 SAR ÷ 175 SAR/m² ≈ 189 m²). `thin = contracts < 3`.

Example row:
```
10100003030, المنصورة, floor, 2025Q2, contracts=131, avg_rent_sar=33180.58, rent_ppm2=175.32, thin=False
```

### 4. `clean/build_costs.csv`

| | |
|---|---|
| One row | building type × finish × source year |
| Source | Knight Frank Saudi construction cost figures as reported by Zawya (2026 and the previous year), Bayut blog construction cost article (year not stated) |
| License | facts quoted from public articles, with source in every row |
| Rows | 12 |
| Columns | type, finish, low_sar_m2, high_sar_m2, source, year, note |

Issues: ranges, not single numbers. No "economy" finish figures (left empty on purpose: ask contractors in R4.1). Turner & Townsend figures were not added because they could not be verified.

Example row:
```
apartment, standard, 4700, 5800, Knight Frank via Zawya, 2025, Previous-year figure from the same article
```

### 5. `clean/zoning_rules.json`

| | |
|---|---|
| One entry | one building type: `villa`, `apartment_building`, plus `villa_riyadh_amanah_form` |
| Source | MOMAH, اشتراطات إنشاء المباني السكنية (2024), `raw/docs/momah_residential_conditions_2024.pdf` (pages 17–27); Riyadh Amanah villa audit form, `raw/docs/riyadh_villa_audit_form.pdf` (pages 1–2) |
| Fields | max_floors, coverage_pct, setbacks_m, max_height_m, parking_rule, split_floors_into_units, basement, source, page, verified |

Issues: every rule is `verified: false` until a second person checks the page and fills `verified_by`. The two sources disagree (villa ground coverage 75% vs 60%, height 14 m vs 12 m, neighbour setback 1.5 m vs 2 m); MOMAH 2024 is newer and is the main entry. The maximum floors of an apartment building is not in these documents: it depends on the plot's zoning, which the user enters in v1. Numbers were read from the rendered pages, because the PDF text layer reverses Arabic digits.

### 6. `clean/riyadh_districts.geojson` + `clean/district_names.csv`

| | |
|---|---|
| One row | a district polygon (geojson); one spelling of a district in one source (names) |
| Source | Saudi national address data, github.com/yasseralsamman/saudi-national-address (commit deedf8c) |
| License | CC0 (`raw/geo/LICENSE-DATA`) |
| Rows | 189 Riyadh districts (city_id 3); 777 name variants |
| Columns | geojson: district_id, city_id, region_id, local_seq, name_ar, name_en; names: variant, source, district_id, match, n |

Issues: match rate by row count: MOJ 95.1%, REGA sales 98.0%, REGA rent 92.6%. Names are normalized (hamza forms, ta marbuta, alif maqsura, the word حي, harakat). 15 manual aliases in `03_districts.py` (e.g. الصفاء → الصفا, المعيزيله → المعيزله): a second person should check them. Left unmatched on purpose: النسيم and ام الحمام (the map splits them east and west) and non-districts such as شرق الرياض and خارج حدود الاحياء. All unmatched names with counts: `reports/district_unmatched.csv`.

Example row (names):
```
إشبيلية, sales, 10100003137, exact, 27
```

### 7. `clean/listings_riyadh.csv` (not built yet)

| | |
|---|---|
| One row | one Bayut for-sale listing (villa, apartment or land) |
| Source | bayut.sa search result pages only (robots.txt allows them; Aqar blocks its search pages, so no Aqar) |
| Columns | listing_id, type, district_id, district_raw, area_m2, asking_price_sar, ppm2_asking, beds, scraped_at |
| Status | **Paused.** `scripts/scrape_bayut.py` got HTTP 401 on the first page on 6 Dec 2026 and stopped, as the plan requires. 401 means the site said no, so there are no workarounds (no browser headers, logins or proxies). No pages, no rows. Unit sizes come from REGA rent data instead (`unit_sizes.csv`, R2.13). **If listings come back (dropped from the design-office plan on 7 Dec):** REGA's Real Estate Indicators platform has a "Real Estate Listings" service with every licensed property ad (every ad in Saudi Arabia needs a REGA ad licence, so Bayut and Aqar ads are in it): <https://rei.rega.gov.sa/en/advanced-search/ads-supply-market>. It needs a Nafath login. A team member logs in, checks for an export, and if there is none records district-level counts and asking prices by hand. No scraper on a logged-in government service. |

How it will work once there are saved pages: `parse_bayut.py` reads `raw/bayut_html/` offline, writes `raw/bayut/items.jsonl` with every contact field and phone number removed (tested on a sample record), and writes this CSV with property fields only. The price is an **asking** price, not a sale price. Scraper settings: 4–7 s between pages, at most 30 pages per type, stops on 401/403/429.

### 8. `clean/price_index.csv`

| | |
|---|---|
| One row | quarter |
| Source | GASTAT real estate price index for the Riyadh region (2023 = 100) and the construction cost index, via KAPSARC (`raw/kapsarc/`) |
| License | GASTAT open data via the KAPSARC data portal; cite GASTAT |
| Period | 2023-Q1 to 2026-Q3 (15 rows) |
| Columns | quarter, re_index, build_cost_index, filled, source |

Issues: the real estate index ends at 2025-Q3 (110.91); later quarters carry that value forward and are marked in `filled`. The construction cost index is monthly, averaged to quarters, gaps filled forward then backward. `ppm2_today = ppm2 × index(2026-Q3) ÷ index(quarter)` (2026-Q3 carries the 2025-Q3 value, so "today" is effectively 2025-Q3 prices). Both raw `ppm2` and `ppm2_today` are kept: say which one a model uses.

Example row:
```
2024Q3, re_index=109.85, build_cost_index=101.03, filled='', source=GASTAT via KAPSARC
```

### 9. `clean/unit_sizes.csv`

| | |
|---|---|
| One row | district × unit type: typical rented unit area |
| Source | `clean/rents.csv` (REGA rental indicators, 2025-Q1 to 2026-Q1) |
| License | KSA Open Data License; cite REGA |
| Rows | 945 = 189 Riyadh districts × 5 types (apartment, studio, floor, duplex, villa) |
| Columns | district_id, name_ar, type, unit_m2, p25_m2, p75_m2, n_records, contracts, quarters, source |
| Built by | `scripts/07_unit_sizes.py` (R2.13) |

Method: `unit_m2 = avg_rent_sar ÷ rent_ppm2` on non-thin rows (both are yearly values per contract, so the ratio is the average unit area). Per district and type: median and 25th–75th percentile across quarters. A district needs at least 2 non-thin quarters of its own (`source = district`, 667 rows); otherwise it gets the city median and range (`source = city`, 278 rows), and `n_records` still shows how many own quarters it had. Studios are a separate type, never mixed into apartments.

City medians: apartment 112 m² · studio 40 · floor 203 · duplex 212 · villa 300. Districts with their own value: apartment 165, floor 151, villa 144, studio 136, duplex 71.

Issues:
- These are **rented** units, not new builds. New projects, especially in north Riyadh, may be bigger.
- Cross-check against MOJ 2023-Q1 to Q3 (the only quarters where MOJ labels apartments; 4,346 single-apartment deals): MOJ city median is 134 m², about 1.2× the REGA rent figure (deed areas likely include shares of common areas). Per district the two do not rank the same way (62 districts with ≥10 MOJ deals, rank correlation −0.11), so use this table for "typical size" only, not to compare districts finely. Table: `reports/unit_sizes_moj_check.csv`.

Example row:
```
10100003001, العمل, apartment, unit_m2=87, p25_m2=87, p75_m2=89, n_records=5, contracts=4159, source=district
```
### 10. `clean/dev_assumptions.json`

| | |
|---|---|
| One entry | one cost, fee, tax or timing item for a development project |
| Source | per item: ZATCA, MOMAH, REGA official pages first; law firm briefings, market data and commercial articles second (`source_type` and `confidence` on every item) |
| Items | 15: RETT 5% (and first-home relief), RER transfer fee, white land fee, design and supervision fees, building permit fee, brokerage 2.5%, other sales and marketing, build time (villa, projects), off-plan escrow rules and reservation cap, off-plan payment stages, SAIBOR, bank margin |
| Fields | id, item, value or low/high, unit, applies_to, source, source_url, source_type, date, confidence, note |
| Built by | hand (R2.14), sources read 7 Dec 2026 |

Issues:
- 5 items have no source and are `null` with "ask in interviews": design and supervision fees, sales and marketing beyond brokerage, off-plan payment stages, bank margin (and the white land rate below 10% for Riyadh). Their questions are in `interview_questions` for R1.2.
- Build times come from one commercial article and from contract announcements: `confidence: low`.
- Building permit fee 3 SAR/m² was read from the rendered MOMAH fee regulation (table 1 item 1-1, page 9; Riyadh is category 1, page 21).
- Two laws changed in 2025 (RETT, white land). The first-home RETT relief (SAR 1,000,000) comes from a ZATCA guide older than the new law: check it before quoting.
- Under the design-office plan the needs brief uses only `building_permit_fee` (and its occupancy certificate note) and `design_supervision_fee` (set by the office). The rest are developer items; see card 12 for why each is left out.

### 11. `clean/room_sizes.csv`

| | |
|---|---|
| One row | one room type in the needs brief: its zone, usual floor, typical area range and legal minimum |
| Source | ranges: 5 ROSHN villa floor plans (V2B, C20, VS1, VT1, VT2; plots 300 to 540 m²), room keys typed by hand into `raw/roshn/roshn_villa_rooms.csv` (122 rooms, every dimension checked against the PDF text; links in `raw/roshn/SOURCE.md`). Minimums: MOMAH 2024 residential conditions, section 5-1-4, printed page 25 (same page numbering as `zoning_rules.json`) |
| License | ROSHN brochures are not open data: only the printed dimensions are kept, not the PDFs. MOMAH: public regulation |
| Rows | 25 room types; covers every room in the demo brief (`docs/real_estate_workflow.html`) |
| Columns | room, room_ar, zone (guest, family, private, service, circulation, parking), usual_floor, low_m2, typical_m2, high_m2, min_m2, min_width_m, n_plans, n_rooms, source, note |
| Built by | `scripts/10_room_sizes.py` (RE-H1) |

Method: area = width × length as printed. With 2 or more plans: low = smallest, typical = median, high = largest room. One plan: typical only, marked "example only". No plan: empty, with a note saying it is a gap. `master_suite` and `maid_room_with_bath` add the parts per plan. `reports/room_sizes_by_plan.csv` lists every value behind a range.

Typical (m²): majlis 29 · dining 22 · family living 30 · kitchen 14 · bedroom 16 · master suite 37 · maid room with bath 11 · guest WC 3.7.

Issues:
- **5 ROSHN plans from one developer, not a survey.** ROSHN community villas are mass-market and probably smaller than a custom villa on a 600 m² plot (a traditional men's majlis can be 40 to 60 m², per a Raghdan article). Check the ranges in the office interviews (RE-E1) and add offices' numbers as a second source.
- **5 gaps:** women's majlis (no ROSHN plan splits the majlis), stairs and corridors, parking space, basement ramp, pump room. The plans don't dimension stairs or corridors; 33 to 42% of each plan's floor area is not covered by a dimensioned room (stairs, corridors, lift, walls, terraces). That share is in `reports/room_sizes_uncovered.csv`: use it to sanity-check the brief's circulation line.
- **Some ROSHN rooms are under the 2024 minimum:** 2 of 5 maid's rooms and 2 of 5 drivers' rooms are below 6.5 m² (the plans may predate the 2024 conditions). The brief must never suggest less than `min_m2`.
- ROSHN's "dining room" is a general dining room, used here for the men's مقلط; the "show kitchen" (one plan) is used for the prep kitchen.
- The demo brief in the workflow page was written before this table. Against it: family living 40 (high here 37), kitchen 20 (high 19.5), laundry 10 (high 6.6), maid room with bath 15 (high 11.9) are above the range; prep kitchen 8 is under the one example (14.3). RE-H2 builds the demo briefs from this table.

Example row:
```
bedroom, غرفة نوم, private, first, low_m2=12.7, typical_m2=16.4, high_m2=18.3, min_m2=6.5, min_width_m=2.1, n_plans=5, n_rooms=15
```

### 12. `clean/brief_cost_lines.json`

| | |
|---|---|
| One entry | one cost or fee line the needs brief shows, pointing to exactly one table row |
| Source | `clean/build_costs.csv` (villa, standard and premium, Knight Frank 2026) and `clean/dev_assumptions.json` (`building_permit_fee`, `design_supervision_fee`) |
| Lines | 4: construction cost (range × total built area), building permit fee (3 SAR/m² × total built area, annex and basement included), occupancy certificate (200 SAR), design fee (set by each office) |
| Built by | `scripts/11_brief_cost_lines.py` (RE-H3): values copied from the tables, not typed |

What the brief says on screen: "construction only, without land and without the design fee" (`_meta.screen_text_ar`).

Issues:
- **Design fee:** no published schedule. Each office enters its own method and rate (RE-O3); the interviews (RE-E1) ask per m² or % of build cost. No default until then.
- **Economy finish:** no source, so the brief offers standard and premium only. The script fails if someone fills the economy row without adding it.
- **Excluded on purpose** (`excluded_items`, with reasons): sale tax and its first-home relief, title transfer fee, white land fee, brokerage, marketing, Wafi off-plan items, developer financing, build times. They are for selling units, not for a family building its own home. The script fails if a new `dev_assumptions` item is neither used nor excluded.
- The 2025 Knight Frank rows stay in `build_costs.csv`; `price_index.csv` can move a cost between years if needed.
- The occupancy certificate fee is read from the note of `building_permit_fee`, not its own item.

## EDA

`notebooks/01_eda_riyadh.ipynb` runs top to bottom on a fresh kernel and saves seven charts to `figures/`. Headlines: thin cells need a fallback; MOJ mixes types; built units sell at about 1.7–1.8× land per m²; the city median is moved by mix, not only prices; gross rental yield is about 3–6% (apartments 4.3%, villas 4.5%); land price varies about 90-fold across districts (150 to 13,750 SAR/m²); Riyadh almost disappears from MOJ after 2025-Q1. The asking-vs-sold finding waits for Bayut data.

## Zoning rules verification (RE-H5, was R2.16)

Every rule in `clean/zoning_rules.json` stays `verified: false` until **someone other than the person who extracted it** checks it.

1. `python data/real_estate/scripts/09_zoning_checklist.py make` writes `reports/zoning_checklist.csv`: 42 rows, one per number, with the PDF and page (villa 15, apartment building 9, Amanah form 12, and 6 room minimums from MOMAH section 5-1-4 used by `room_sizes.csv`). `make` refuses to overwrite a checklist that already has checks in it.
2. A 20-minute screen share with Abdulrhman or Rawan: Reham reads the row, the checker finds it on the page, types what the page says in `page_says`, `ok` = yes or no, and their name in `checked_by`.
3. `python data/real_estate/scripts/09_zoning_checklist.py apply` sets `verified: true` and `verified_by` on a building type only when all its rows are `yes` and none were checked by the extractor. Rows marked `no` are printed: fix the JSON, then run `make` and check those rows again. Refresh the checksum after any change. The 6 `room_minimums` rows are reported but not stored in a JSON: write the result in card 11.

**MOMAH 2024 vs the Amanah form.** They disagree on villa ground coverage (75% vs 60%), first floor (75% vs 65%), upper annex, height (14 m vs 12 m) and neighbour setback (1.5 m vs 2 m). Until the Amanah answers the question in `_meta.stricter_until_answered` (by phone, or in the office interviews, RE-E1), the engine uses the **stricter** value and shows both numbers with their sources.

## Still to do by hand

- Find Riyadh deal data after 2025-Q1 (optional under the design-office plan). Best lead: the "Daily real estate sales transactions" service on REGA's Real Estate Indicators platform shows MOJ **and Real Estate Registry** deals (<https://rei.rega.gov.sa/en/advanced-search/live>). The Registry is the likely place Riyadh deeds moved to. Needs a Nafath login; check for an export first. If none, ask REGA through the open data request form.
- Second person checks `zoning_rules.json` against the PDF pages and the 15 manual district aliases.
