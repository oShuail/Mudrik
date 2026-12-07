"""RE-A1: what a family may build on its plot, per floor, with the stricter values.

Every number is read from clean/zoning_rules.json; nothing is typed here. Until the Riyadh Amanah
answers which source a villa permit uses today, the engine uses the stricter of MOMAH 2024 and the
Amanah audit form, and every result carries both values and their pages (_meta.stricter_until_answered).

Floors: ground = min(setback envelope, ground coverage x plot); first = min(envelope, first coverage x
plot); upper annex = annex share x the allowed first floor; basement allowed on the whole plot and not
counted in the coverage. Setbacks: a street side takes street width / 5 with the rule's minimum (front 3 m,
other street sides 2 m, 6 m on streets of 30 m or more); neighbour sides take the stricter neighbour
setback. Parking: 1 space up to the plot threshold, 2 above. Height: the stricter maximum."""
from __future__ import annotations

import re

from backend.real_estate.brief_schemas import Land
from backend.real_estate.data import Data

MOMAH = 'MOMAH residential building conditions 2024'
AMANAH = 'Riyadh Amanah villa audit form'


def _ratio(text: str) -> tuple[float, float]:
    """'street_width / 5, min 3' -> (5, 3)."""
    m = re.search(r'/\s*([\d.]+)\s*,\s*min\s*([\d.]+)', text)
    if not m:
        raise ValueError(f'cannot read setback rule {text!r}')
    return float(m.group(1)), float(m.group(2))


def _rule(data: Data) -> dict:
    z = data.zoning
    villa, amanah = z['villa'], z['villa_riyadh_amanah_form']
    strict = z['_meta']['stricter_until_answered']
    sb = villa['setbacks_m']
    front_div, front_min = _ratio(sb['street_lt_30m']['front'])
    side_div, side_min = _ratio(sb['street_lt_30m']['side_and_rear_streets'])
    threshold = float(re.search(r'<=\s*([\d.]+)', villa['parking_rule']['value']).group(1))
    return {
        'ground_pct': strict['villa_ground_coverage_pct'], 'first_pct': strict['villa_first_floor_coverage_pct'],
        'annex_pct': strict['villa_upper_annex_pct'], 'height': strict['villa_max_height_m'],
        'neighbour': strict['villa_neighbour_setback_m'], 'front_div': front_div, 'front_min': front_min,
        'side_div': side_div, 'side_min': side_min, 'wide_street_m': 30.0, 'wide_front_min': float(sb['street_ge_30m']['front_min']),
        'parking_threshold': threshold, 'pages': {
            'coverage': villa['coverage_pct']['page'], 'setbacks': sb['street_lt_30m']['page'], 'height': villa['max_height_m']['page'],
            'parking': villa['parking_rule']['page'], 'basement': villa['basement']['page'],
            'amanah_coverage': amanah['coverage_pct']['page'], 'amanah_setbacks': amanah['setbacks_m']['page'],
            'amanah_height': amanah['max_height_m']['page']},
        'floor_height_m': float(amanah['floor_clear_height_m']['max']), 'floor_height_page': amanah['floor_clear_height_m']['page'],
        'question': strict['question'], 'verified': bool(villa.get('verified')),
    }


def _both(entry: dict) -> dict:
    return {'momah_2024': entry['momah_2024'], 'amanah_form': entry['amanah_form']}


def plot_area(land: Land) -> float | None:
    if land.area_m2:
        return land.area_m2
    if land.frontage_m and land.depth_m:
        return round(land.frontage_m * land.depth_m, 2)
    return None


def setbacks(land: Land, data: Data) -> dict | None:
    """Setback per side in metres with the rule behind it, or None while the front street is unknown."""
    r = _rule(data)
    streets = {s.side: s.width_m for s in land.streets}
    if 'front' not in streets:
        return None
    out = {}
    for side in ('front', 'left', 'right', 'rear'):
        if side in streets:
            w = streets[side]
            if side == 'front' and w >= r['wide_street_m']:
                value, how = r['wide_front_min'], f"street {w:g} m >= {r['wide_street_m']:g} m: {r['wide_front_min']:g} m"
            elif side == 'front':
                value = max(r['front_min'], w / r['front_div'])
                how = f"max({r['front_min']:g}, {w:g} / {r['front_div']:g})"
            else:
                value = max(r['side_min'], min(w / r['side_div'], r['wide_front_min']))
                how = f"max({r['side_min']:g}, {w:g} / {r['side_div']:g})"
            out[side] = {'m': round(value, 2), 'kind': 'street', 'street_width_m': w, 'working': how,
                         'source': f"{MOMAH}, page {r['pages']['setbacks']}"}
        else:
            out[side] = {'m': r['neighbour']['use'], 'kind': 'neighbour', 'working': 'neighbour side, stricter value',
                         'source': f"{MOMAH} page {r['pages']['setbacks']} ({r['neighbour']['momah_2024']} m); "
                                   f"{AMANAH} page {r['pages']['amanah_setbacks']} ({r['neighbour']['amanah_form']} m)",
                         'values': _both(r['neighbour'])}
    return out


def allowed(land: Land, data: Data) -> dict:
    """The allowed area per floor, the envelope, parking and height. Missing inputs give None values and
    a list of what is missing; nothing is guessed."""
    r = _rule(data)
    area = plot_area(land)
    sb = setbacks(land, data)
    missing = [k for k, v in (('area', area), ('frontage', land.frontage_m), ('depth', land.depth_m),
                              ('front_street', sb)) if v is None]
    out = {'missing': missing, 'plot_m2': area, 'setbacks': sb, 'envelope': None, 'floors': {}, 'total_m2': None,
           'parking_spaces': None, 'max_height_m': r['height']['use'], 'floor_height_m': r['floor_height_m'],
           'corner': land.corner, 'verified': r['verified'], 'amanah_question': r['question'],
           'height': {'use': r['height']['use'], **_both(r['height']),
                      'source': f"{MOMAH} page {r['pages']['height']}; {AMANAH} page {r['pages']['amanah_height']}"},
           'stricter_note': True}
    if area is not None:
        n = 1 if area <= r['parking_threshold'] else 2
        out['parking_spaces'] = n
        out['parking'] = {'spaces': n, 'working': f"plot {area:g} m2 {'<=' if n == 1 else '>'} {r['parking_threshold']:g} m2 -> {n}",
                          'source': f"{MOMAH}, page {r['pages']['parking']}"}
    if land.frontage_m and land.depth_m and sb is not None:
        x0, x1 = sb['left']['m'], land.frontage_m - sb['right']['m']
        y0, y1 = sb['front']['m'], land.depth_m - sb['rear']['m']
        if x1 > x0 and y1 > y0:
            env = round((x1 - x0) * (y1 - y0), 2)
            out['envelope'] = {'x0': x0, 'x1': round(x1, 2), 'y0': y0, 'y1': round(y1, 2), 'm2': env,
                               'width_m': round(x1 - x0, 2), 'depth_m': round(y1 - y0, 2),
                               'working': f"({land.frontage_m:g} - {sb['left']['m']:g} - {sb['right']['m']:g}) x "
                                          f"({land.depth_m:g} - {sb['front']['m']:g} - {sb['rear']['m']:g}) = {env:g}"}
    if area is not None and out['envelope'] is not None:
        env = out['envelope']['m2']
        g_pct, f_pct, a_pct = r['ground_pct']['use'], r['first_pct']['use'], r['annex_pct']['use']
        ground = round(min(env, g_pct / 100 * area), 2)
        first = round(min(env, f_pct / 100 * area), 2)
        annex = round(a_pct / 100 * first, 2)
        cov = f"{MOMAH} page {r['pages']['coverage']}; {AMANAH} page {r['pages']['amanah_coverage']}"
        out['floors'] = {
            'ground': {'m2': ground, 'pct_used': g_pct, 'values': _both(r['ground_pct']), 'source': cov,
                       'working': f"min({env:g}, {g_pct:g}% x {area:g} = {g_pct / 100 * area:g}) = {ground:g}"},
            'first': {'m2': first, 'pct_used': f_pct, 'values': _both(r['first_pct']), 'source': cov,
                      'working': f"min({env:g}, {f_pct:g}% x {area:g} = {f_pct / 100 * area:g}) = {first:g}"},
            'upper_annex': {'m2': annex, 'pct_used': a_pct, 'values': _both(r['annex_pct']), 'source': cov,
                            'working': f"{a_pct:g}% x {first:g} = {annex:g}"},
            'basement': {'m2': area, 'outside_coverage': True,
                         'source': f"{MOMAH}, page {r['pages']['basement']}",
                         'working': f'allowed on the whole plot ({area:g} m2), not counted in the coverage'},
        }
        out['total_m2'] = round(ground + first + annex, 2)
    return out
