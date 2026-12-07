# RE-H2 worksheet: the arithmetic behind re_demo_briefs.json, kept apart from the rules engine so the engine tests can catch its bugs.
# Every step is printed. Run from the repo root:
#   python data/real_estate/gold/re_demo_briefs_worksheet.py data/real_estate/clean/room_sizes.csv out.json
# out.json holds the briefs without _meta and review fields; compare it with re_demo_briefs.json.
import csv, json, sys
sys.stdout.reconfigure(encoding="utf-8")
R = {r["room"]: r for r in csv.DictReader(open(sys.argv[1], encoding="utf-8"))}
UNC = [41.8, 33.8, 37.8, 36.7, 33.0]          # reports/room_sizes_uncovered.csv
unc = sorted(UNC)[2] / 100                   # median 36.7 %
F = round(1 / (1 - unc), 4)
LO, HI, FEE = 4100, 4800, 3.0
STAND_IN = {"majlis_women": "majlis_men"}
def room(key, n=1, label=None):
    src = STAND_IN.get(key, key)
    t = float(R[src]["typical_m2"])
    return {"room": key, "room_ar": label or R[key]["room_ar"], "count": n, "each_m2": t,
            "m2": round(t * n, 1), "min_m2": float(R[key]["min_m2"]) if R[key]["min_m2"] else None,
            "stand_in": src if src != key else None}
def brief(b):
    p = b["plot"]; W, Dp = p["frontage_m"], p["depth_m"]
    sb = b["setbacks_m"]
    env = (W - sb["left"] - sb["right"]) * (Dp - sb["front"] - sb["rear"])
    g = min(env, 0.60 * p["area_m2"]); f1 = min(env, 0.65 * p["area_m2"]); a = 0.5 * f1
    out = {"allowed": {"envelope_m2": round(env, 2), "ground_m2": round(g, 2), "first_m2": round(f1, 2), "upper_annex_m2": round(a, 2),
                       "total_m2": round(g + f1 + a, 2), "parking_spaces": 1 if p["area_m2"] <= 400 else 2, "max_height_m": 12},
           "floors": {}}
    out["allowed"]["working"] = (f"envelope = ({W} - {sb['left']} - {sb['right']}) x ({Dp} - {sb['front']} - {sb['rear']}) = {env:g}; "
        f"ground = min({env:g}, 60% x {p['area_m2']} = {0.6*p['area_m2']:g}) = {g:g}; first = min({env:g}, 65% x {p['area_m2']} = {0.65*p['area_m2']:g}) = {f1:g}; "
        f"upper annex = 50% x {f1:g} = {a:g}; total = {g+f1+a:g}; parking: plot {p['area_m2']} m2 -> {out['allowed'] if False else (1 if p['area_m2']<=400 else 2)}")
    tot = 0; checks = []
    for fl, rooms in b["rooms"].items():
        net = round(sum(r["m2"] for r in rooms), 1); gross = round(net * F, 1); tot += gross
        out["floors"][fl] = {"rooms": rooms, "net_m2": net, "gross_m2": gross,
                             "working": " + ".join(f"{r['m2']:g}" for r in rooms) + f" = {net:g} net; x {F} = {gross:g} gross"}
        cap = {"ground": g, "first": f1, "upper_annex": a}.get(fl)
        if cap is not None: checks.append(f"{fl} {gross:g} <= {cap:g}: {'ok' if gross <= cap else 'OVER'}")
    if "basement_m2" in b:
        out["floors"]["basement"] = {"rooms": [], "gross_m2": b["basement_m2"], "working": "area given by the client; basement is allowed on the whole plot and is not in the coverage"}
        tot += b["basement_m2"]
    tot = round(tot, 1)
    out["total_built_m2"] = tot
    out["checks"] = checks
    lo, hi = round(tot * LO), round(tot * HI)
    out["build_cost_sar"] = {"low": lo, "high": hi, "working": f"{tot:g} x 4,100 = {lo:,}; {tot:g} x 4,800 = {hi:,} (villa, standard finish, Knight Frank 2026, construction only)"}
    fee = round(tot * FEE, 1)
    out["permit_fee_sar"] = {"value": fee, "working": f"{tot:g} x 3 SAR/m2 = {fee:,}"}
    bud = b["budget_sar_max"]
    out["budget_check"] = ("within" if hi <= bud else "may_exceed" if lo <= bud else "over")
    out["budget_check_working"] = f"budget {bud:,}: low {lo:,}, high {hi:,} -> {out['budget_check']}"
    return out
print("gross factor", F, "from median uncovered share", unc)

B = []
B.append(dict(id="BR01", from_gold="RE003", title="Al Narjis family villa (the workflow page's plot)",
  note="Same plot shape as RE003 (600 m2, 20 x 30, one 20 m street) placed in Al Narjis to match the workflow page. District doesn't change the rules or the brief.",
  plot=dict(district="حي النرجس", area_m2=600, frontage_m=20, depth_m=30, corner=False, streets=[dict(side="front", width_m=20)]),
  setbacks_m=dict(front=4, left=2, right=2, rear=2),
  setback_working="front = max(3, 20/5) = 4; sides and rear = 2 (neighbours, stricter Amanah value)",
  message="عندي أرض 600 م² في النرجس، 20 في 30، على شارع 20. أبي فلة لعائلتي، سبعة أشخاص، مجلس رجال ونساء، والميزانية حدود مليونين و200 ألف.",
  family=dict(people=7, adults=2, children=5, elderly=0, majlis="men and women separate", staff="maid and driver"),
  budget_sar_max=2200000,
  rooms=dict(
    ground=[room("majlis_men"), room("dining_men"), room("majlis_women"), room("family_living"), room("kitchen"), room("prep_kitchen"), room("wc", 2), room("driver_room"), room("storage")],
    first=[room("master_suite"), room("bedroom", 4), room("bathroom", 3), room("upper_living")],
    upper_annex=[room("maid_room_with_bath"), room("laundry"), room("guest_room"), room("bathroom")])))
B.append(dict(id="BR02", from_gold="RE005", title="Small plot, one parking space, over budget",
  note="RE005 plot as is (400 m2 is the 1-space boundary).",
  plot=dict(district="حي القرى", area_m2=400, frontage_m=20, depth_m=20, corner=False, streets=[dict(side="front", width_m=12)]),
  setbacks_m=dict(front=3, left=2, right=2, rear=2),
  setback_working="front = max(3, 12/5 = 2.4) = 3; sides and rear = 2 (neighbours, stricter Amanah value)",
  message="أرضي في القرى 400 متر، 20 في 20 على شارع 12. نبي فلة لنا ولعيالنا الاثنين وأمي ساكنة معنا وما تقدر تطلع درج. الميزانية مليون و300.",
  family=dict(people=5, adults=2, children=2, elderly=1, majlis="one majlis", staff="maid"),
  budget_sar_max=1300000,
  rooms=dict(
    ground=[room("majlis_men", label="مجلس"), room("dining_men", label="مقلط"), room("family_living"), room("kitchen"), room("wc"), room("bedroom", label="غرفة نوم الوالدة (أرضي)"), room("bathroom")],
    first=[room("master_suite"), room("bedroom", 2), room("bathroom"), room("upper_living")],
    upper_annex=[room("maid_room_with_bath"), room("laundry")])))
B.append(dict(id="BR03", from_gold="RE004", title="Corner plot with a basement",
  note="RE004 plot as is (corner, 20 m front street and 15 m side street).",
  plot=dict(district="حي عريض", area_m2=625, frontage_m=25, depth_m=25, corner=True, streets=[dict(side="front", width_m=20), dict(side="left", width_m=15)]),
  setbacks_m=dict(front=4, left=3, right=2, rear=2),
  setback_working="front = max(3, 20/5) = 4; left side street = max(2, 15/5) = 3; right and rear = 2 (neighbours, stricter Amanah value). The corner chamfer is not taken off the plot area (MOMAH 2024).",
  message="أرض زاوية في عريض 625 متر، 25 في 25، شارع 20 وشارع 15. عائلة كبيرة: تسعة مع الوالد. نبي مجلسين وقبو 250 متر للمواقف والنادي. الميزانية 4 ملايين و200 ألف.",
  family=dict(people=9, adults=2, children=6, elderly=1, majlis="men and women separate", staff="maid and driver"),
  budget_sar_max=4200000, basement_m2=250,
  rooms=dict(
    ground=[room("majlis_men"), room("dining_men"), room("majlis_women"), room("family_living"), room("kitchen"), room("prep_kitchen"), room("wc", 2), room("bedroom", label="غرفة نوم الوالد (أرضي)"), room("bathroom"), room("driver_room"), room("storage")],
    first=[room("master_suite"), room("bedroom", 5), room("bathroom", 4), room("upper_living")],
    upper_annex=[room("maid_room_with_bath"), room("laundry"), room("guest_room"), room("bathroom")])))
res = []
for b in B:
    o = brief(b)
    rec = {k: v for k, v in b.items() if k != "rooms"}
    rec.update(o)
    res.append(rec)
    print(b["id"], o["allowed"]["working"]); 
    for fl, v in o["floors"].items(): print("  ", fl, v["working"])
    print("  ", o["checks"], "|", o["build_cost_sar"]["working"], "|", o["permit_fee_sar"]["working"], "|", o["budget_check_working"])
json.dump(res, open(sys.argv[2], "w", encoding="utf-8", newline="\n"), ensure_ascii=False, indent=2)
