"""RE-A5: the design preview's blocks. Zones, not rooms: one block per zone per floor, inside the
allowed envelope, the same every time for the same brief. The renderer only draws these blocks.

Coordinates in metres: x along the front street (0 = left edge of the plot), y away from the street
(0 = the front boundary), z up from the ground. Per floor: block width = envelope width, depth = area /
width, starting at the front setback, zones in a fixed order from the street (guests by the entrance,
then entrance and stairs, family, private, service). The upper annex sits at the back of the first floor;
the basement is below ground on the plot. Floor height is the Amanah form's maximum clear height. A floor
larger than its allowed area is drawn only up to the envelope and flagged; no block is ever placed
outside it. These are defaults: the office can ask for another arrangement in its review (a note)."""
from __future__ import annotations

ZONE_ORDER = ('guest', 'circulation', 'family', 'private', 'service', 'parking')
LEVEL = {'ground': 0, 'first': 1, 'upper_annex': 2}


def _split(floor_key: str, zones: dict[str, float], x0: float, width: float, y0: float, depth_cap: float,
           z0: float, h: float) -> tuple[list[dict], float, bool]:
    total = sum(zones.values())
    if total <= 0 or width <= 0:
        return [], 0.0, False
    depth = total / width
    clipped = depth > depth_cap + 1e-9
    scale = depth_cap / depth if clipped else 1.0
    blocks, y = [], y0
    for zone in ZONE_ORDER:
        a = zones.get(zone, 0)
        if a <= 0:
            continue
        d = a / width * scale
        blocks.append({'id': f'{floor_key}-{zone}', 'floor': floor_key, 'zone': zone, 'x': round(x0, 3), 'y': round(y, 3),
                       'z': round(z0, 3), 'w': round(width, 3), 'd': round(d, 3), 'h': h, 'area_m2': round(a * scale, 1)})
        y += d
    return blocks, min(depth, depth_cap), clipped


def blocks(land, allowed: dict, floors: dict[str, dict]) -> dict:
    """floors: key -> {'gross_m2', 'zones': {zone: m2}} as computed by the board."""
    env = allowed.get('envelope')
    fh = allowed['floor_height_m']
    out = {'available': False, 'blocks': [], 'clipped': [], 'floor_height_m': fh,
           'max_height_m': allowed['max_height_m'], 'top_m': 0.0}
    if env is None or not land.frontage_m or not land.depth_m:
        return out
    out.update(available=True, plot={'w': land.frontage_m, 'd': land.depth_m},
               envelope={k: env[k] for k in ('x0', 'x1', 'y0', 'y1')},
               streets=[{'side': s.side, 'width_m': s.width_m} for s in land.streets])
    width, depth_cap = env['x1'] - env['x0'], env['y1'] - env['y0']
    depths = {}
    for key in ('ground', 'first'):
        f = floors.get(key)
        if not f or f['gross_m2'] <= 0:
            continue
        b, d, clipped = _split(key, f['zones'], env['x0'], width, env['y0'], depth_cap, LEVEL[key] * fh, fh)
        out['blocks'] += b
        depths[key] = d
        if clipped:
            out['clipped'].append(key)
    a = floors.get('upper_annex')
    if a and a['gross_m2'] > 0:
        base = depths.get('first') or depths.get('ground') or depth_cap
        annex_depth = a['gross_m2'] / width
        y_end = env['y0'] + base
        cap = base
        b, d, clipped = _split('upper_annex', a['zones'], env['x0'], width, y_end - min(annex_depth, cap), cap,
                               LEVEL['upper_annex'] * fh, fh)
        out['blocks'] += b
        if clipped:
            out['clipped'].append('upper_annex')
    bsm = floors.get('basement')
    if bsm and bsm['gross_m2'] > 0:
        d_plot = land.depth_m
        d = bsm['gross_m2'] / land.frontage_m
        if d > d_plot:
            out['clipped'].append('basement')
            d = d_plot
        out['blocks'].append({'id': 'basement-service', 'floor': 'basement', 'zone': 'service', 'x': 0.0, 'y': 0.0,
                              'z': -fh, 'w': land.frontage_m, 'd': round(d, 3), 'h': fh,
                              'area_m2': round(d * land.frontage_m, 1)})
    above = [b for b in out['blocks'] if b['floor'] != 'basement']
    out['top_m'] = round(max((b['z'] + b['h'] for b in above), default=0.0), 2)
    return out


def inside(preview: dict, tol: float = 1e-6) -> bool:
    """Every block above ground inside the envelope, the basement inside the plot, under the height."""
    if not preview.get('available'):
        return True
    e, p = preview['envelope'], preview['plot']
    for b in preview['blocks']:
        if b['floor'] == 'basement':
            ok = b['x'] >= -tol and b['x'] + b['w'] <= p['w'] + tol and b['y'] >= -tol and b['y'] + b['d'] <= p['d'] + tol
        else:
            ok = (b['x'] >= e['x0'] - tol and b['x'] + b['w'] <= e['x1'] + tol and b['y'] >= e['y0'] - tol
                  and b['y'] + b['d'] <= e['y1'] + tol)
        if not ok:
            return False
    return preview['top_m'] <= preview['max_height_m'] + tol
