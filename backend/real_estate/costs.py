"""RE-O5: build cost range, permit fee, occupancy certificate, design fee and the budget check.

Every line points to one row of clean/brief_cost_lines.json (RE-H3). Costs are ranges, never one number,
and construction only: no land, no design fee, no furniture. The design fee is the office's own setting
(per m2 or a % of the build cost); Mudrik shows the office's number, never one of its own. Developer
items (sale tax, brokerage, Wafi, financing) are excluded on purpose (see excluded_items in the file)."""
from __future__ import annotations

from backend.real_estate.data import Data


def _line(data: Data, line_id: str) -> dict:
    return next(x for x in data.cost_lines['lines'] if x['id'] == line_id)


def budget_check(low: float, high: float, budget: int | None) -> str:
    if budget is None:
        return 'unknown'
    if high <= budget:
        return 'within'
    return 'may_exceed' if low <= budget else 'over'


def compute(data: Data, total_m2: float, finish: str, budget: int | None, design_fee: dict | None) -> dict:
    build = _line(data, 'build_cost')
    rate = build['finishes'][finish]
    low, high = round(total_m2 * rate['low_sar_m2']), round(total_m2 * rate['high_sar_m2'])
    permit = _line(data, 'permit_fee')
    occupancy = _line(data, 'occupancy_certificate')
    fee_line = _line(data, 'design_fee')
    permit_value = round(total_m2 * permit['value'], 1)
    out = {
        'total_m2': total_m2, 'finish': finish,
        'build': {'low': low, 'high': high, 'rate_low': rate['low_sar_m2'], 'rate_high': rate['high_sar_m2'],
                  'label_ar': build['label_ar'], 'label_en': build['label_en'],
                  'source': f"{rate['source']} ({rate['table']}, {rate['row']['type']} {rate['row']['finish']} {rate['row']['year']})",
                  'working': f"{total_m2:g} x {rate['low_sar_m2']:,} = {low:,}; {total_m2:g} x {rate['high_sar_m2']:,} = {high:,}"},
        'permit_fee': {'value': permit_value, 'label_ar': permit['label_ar'], 'label_en': permit['label_en'],
                       'source': permit['source'], 'working': f"{total_m2:g} x {permit['value']:g} SAR/m2 = {permit_value:,}"},
        'occupancy_certificate': {'value': occupancy['value'], 'label_ar': occupancy['label_ar'],
                                  'label_en': occupancy['label_en'], 'source': occupancy['source']},
        'design_fee': None,
        'design_fee_line': {'label_ar': fee_line['label_ar'], 'label_en': fee_line['label_en']},
        'excludes_ar': data.cost_lines['_meta']['screen_text_ar'], 'excludes_en': data.cost_lines['_meta']['screen_text_en'],
        'budget_sar_max': budget, 'budget_check': budget_check(low, high, budget),
    }
    if design_fee and design_fee.get('rate'):
        r = float(design_fee['rate'])
        if design_fee.get('method') == 'per_m2':
            v = round(total_m2 * r)
            out['design_fee'] = {'low': v, 'high': v, 'method': 'per_m2', 'rate': r,
                                 'working': f'{total_m2:g} x {r:g} SAR/m2 = {v:,}', 'source': 'set by the office'}
        else:
            lo, hi = round(low * r / 100), round(high * r / 100)
            out['design_fee'] = {'low': lo, 'high': hi, 'method': 'percent_of_build', 'rate': r,
                                 'working': f'{r:g}% x {low:,} to {high:,} = {lo:,} to {hi:,}', 'source': 'set by the office'}
    if budget is not None:
        out['budget_working'] = f"budget {budget:,}: low {low:,}, high {high:,} -> {out['budget_check']}"
        out['over_by'] = max(0, high - budget)
    return out
