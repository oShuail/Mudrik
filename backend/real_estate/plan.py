"""The illustrative house: an outside view and a plan per floor, built only from the brief and the rules.

Deterministic: the same brief always gives the same house, inside the allowed envelope, so the client
and the office look at one shared picture. It is an illustration for expectations, not the office's
design: the office designs the real plan, and approves this picture as a starting direction (RE-O7).

Per floor: the footprint is the envelope's width by area / width, aligned to the back setback (a front
yard for parking and garden, as in most Riyadh villas). A central corridor runs front to back; the stair
sits at the back of the corridor on every floor, so floors line up. Rooms fill the two sides from the
street backwards in zone order (guests at the front, then family, private, service); small rooms share
a row. Each room keeps its net area from the brief as its label; its drawn rectangle also holds its share
of walls (the floor's gross area is drawn in full). Doors face the corridor, windows sit on outside walls.
"""
from __future__ import annotations

import math

from backend.real_estate.brief_schemas import BriefSpec

ZONE_ORDER = {'guest': 0, 'family': 1, 'private': 2, 'service': 3, 'circulation': 4, 'parking': 5}
STAIR_W, STAIR_D = 3.0, 3.6         # U-shaped stair with landing, m
CORRIDOR = 1.8                       # m, 1.2 on narrow floors
SMALL_ROW = 2.4                      # m: rooms shallower than this share a row
CAR_W, CAR_D = 2.6, 5.5              # m, one parking space
FURNITURE = {  # what the 3D view draws inside each room type
    'majlis_men': 'majlis', 'majlis_women': 'majlis', 'dining_men': 'dining', 'family_living': 'living',
    'upper_living': 'living', 'kitchen': 'kitchen', 'prep_kitchen': 'kitchen', 'wc': 'wc', 'bathroom': 'bath',
    'master_suite': 'master', 'bedroom': 'bed', 'guest_room': 'bed', 'maid_room_with_bath': 'single',
    'maid_room': 'single', 'driver_room': 'single', 'laundry': 'laundry', 'storage': 'storage',
}


def _r(v: float) -> float:
    return round(v, 3)


def _rooms_of(floor, lang_ar=True) -> list[dict]:
    """One entry per room (a space with count 3 gives 3 rooms), in zone order, biggest first."""
    out = []
    for s in sorted(floor.spaces, key=lambda s: (ZONE_ORDER.get(s.zone, 9), -s.each_m2)):
        for i in range(s.count):
            n = f' {i + 1}' if s.count > 1 else ''
            out.append({'space': s.id, 'id': f'{s.id}#{i + 1}', 'room': s.room, 'zone': s.zone,
                        'label_ar': s.label_ar + n, 'label_en': (s.label_en or s.label_ar) + n,
                        'net_m2': s.each_m2, 'furniture': FURNITURE.get(s.room, 'none')})
    return out


def _items(rooms: list[dict], width: float, scale: float) -> list[list[dict]]:
    """Group consecutive small rooms into rows that share the width."""
    items, row = [], []
    for r in rooms:
        depth = r['net_m2'] * scale / width
        if depth < SMALL_ROW:
            row.append(r)
            if sum(x['net_m2'] for x in row) * scale / width >= SMALL_ROW or len(row) == 3:
                items.append(row)
                row = []
        else:
            if row:
                items.append(row)
                row = []
            items.append([r])
    if row:
        items.append(row)
    # a small room left on its own joins its neighbour's row (side by side) when it stays at least
    # 1.2 m wide; otherwise it keeps its own strip (made at least MIN_DEPTH deep in _fill)
    i = 0
    while i < len(items) and len(items) > 1:
        tot = sum(x['net_m2'] for x in items[i])
        if tot * scale / width < SMALL_ROW and len(items[i]) == 1:
            j = i - 1 if i > 0 else i + 1
            both = items[min(i, j)] + items[max(i, j)]
            share = min(x['net_m2'] for x in both) / sum(x['net_m2'] for x in both)
            if share * width >= 1.2 and len(both) <= 3:
                items[min(i, j)] = both
                del items[max(i, j)]
                i = max(0, i - 1)
                continue
        i += 1
    return items


MIN_DEPTH = 1.6


def _depths(want: list[float], total: float) -> list[float]:
    """Scale item depths to fill ``total`` exactly, none below MIN_DEPTH (others give way)."""
    s = sum(want) or 1
    d = [w * total / s for w in want]
    small = [i for i, x in enumerate(d) if x < MIN_DEPTH]
    if small and len(small) < len(d):
        rest = total - MIN_DEPTH * len(small)
        big = [i for i in range(len(d)) if i not in small]
        bs = sum(d[i] for i in big)
        for i in range(len(d)):
            d[i] = MIN_DEPTH if i in small else d[i] * rest / bs
    return d


def _fill(segments: list[dict], rooms: list[dict], balanced: bool = False) -> list[dict]:
    """Place rooms front to back into the segments (rectangles), filling each exactly. Sequential: the
    room list flows through the segments in order (a guest wing on one side). Balanced: each room goes to
    the least filled segment, so both sides start with the guests at the front."""
    if not rooms or not segments:
        return []
    cap = [(s['x1'] - s['x0']) * (s['y1'] - s['y0']) for s in segments]
    total_cap = sum(cap)
    total_net = sum(r['net_m2'] for r in rooms) or 1
    scale = total_cap / total_net
    groups, si, used = [[] for _ in segments], 0, 0.0
    fill = [0.0 for _ in segments]
    for r in rooms:
        a = r['net_m2'] * scale
        if balanced:
            k = min(range(len(segments)), key=lambda i: (fill[i] + a / 2) / cap[i])
            groups[k].append(r)
            fill[k] += a
            continue
        while si < len(segments) - 1 and used + a / 2 > cap[si]:
            si, used = si + 1, 0.0
        groups[si].append(r)
        used += a
    placed = []
    for seg, group in zip(segments, groups):
        if not group:
            continue
        w = seg['x1'] - seg['x0']
        d = seg['y1'] - seg['y0']
        if d < 0.8 * w and d < 5:   # a shallow strip (the annex): rooms side by side, each full depth
            widths = _depths([r['net_m2'] for r in group], w)
            x = seg['x0']
            for m, room in enumerate(group):
                x1 = seg['x1'] if m == len(group) - 1 else x + widths[m]
                placed.append({**room, 'x0': _r(x), 'y0': _r(seg['y0']), 'x1': _r(x1), 'y1': _r(seg['y1']), 'segment': seg['name']})
                x = x1
            continue
        items = _items(group, w, scale)
        depths = _depths([sum(x['net_m2'] for x in it) for it in items], d)
        y = seg['y0']
        for n, it in enumerate(items):
            y1 = seg['y1'] if n == len(items) - 1 else y + depths[n]
            x, tot = seg['x0'], sum(x_['net_m2'] for x_ in it)
            for m, room in enumerate(it):
                x1 = seg['x1'] if m == len(it) - 1 else x + w * room['net_m2'] / tot
                placed.append({**room, 'x0': _r(x), 'y0': _r(y), 'x1': _r(x1), 'y1': _r(y1), 'segment': seg['name']})
                x = x1
            y = y1
    return placed


def _openings(rooms, fp, corridor):
    """Doors toward the corridor (else the front edge), windows on outside walls."""
    for r in rooms:
        doors, wins = [], []
        cx = corridor and (abs(r['x1'] - corridor['x0']) < 1e-6 or abs(r['x0'] - corridor['x1']) < 1e-6)
        if cx:
            x = r['x1'] if abs(r['x1'] - corridor['x0']) < 1e-6 else r['x0']
            doors.append({'axis': 'v', 'x': x, 'at': _r((r['y0'] + r['y1']) / 2), 'w': 0.9})
        else:
            doors.append({'axis': 'h', 'y': r['y0'] if r['y0'] > fp['y0'] + 1e-6 else r['y1'], 'at': _r((r['x0'] + r['x1']) / 2), 'w': 0.9})
        small = r['room'] in ('wc', 'bathroom', 'storage', 'laundry')
        for edge, on in (('front', abs(r['y0'] - fp['y0']) < 1e-6), ('back', abs(r['y1'] - fp['y1']) < 1e-6),
                         ('left', abs(r['x0'] - fp['x0']) < 1e-6), ('right', abs(r['x1'] - fp['x1']) < 1e-6)):
            if not on:
                continue
            length = (r['x1'] - r['x0']) if edge in ('front', 'back') else (r['y1'] - r['y0'])
            if length < 1.2:
                continue
            w = 0.6 if small else min(2.4, max(1.0, 0.45 * length))
            mid = (r['x0'] + r['x1']) / 2 if edge in ('front', 'back') else (r['y0'] + r['y1']) / 2
            wins.append({'edge': edge, 'at': _r(mid), 'w': _r(w), 'high': small})
        r['doors'], r['windows'] = doors, wins


def _walls(rects: list[dict], fp: dict, doors: list[dict]) -> list[dict]:
    """Wall segments from the edges of every room, corridor and stair, merged, minus door openings."""
    lines: dict[tuple, list[list[float]]] = {}
    for r in rects:
        for axis, c, a, b in (('h', r['y0'], r['x0'], r['x1']), ('h', r['y1'], r['x0'], r['x1']),
                              ('v', r['x0'], r['y0'], r['y1']), ('v', r['x1'], r['y0'], r['y1'])):
            lines.setdefault((axis, round(c, 2)), []).append([a, b])
    out = []
    for (axis, c), ivs in lines.items():
        ivs.sort()
        merged = []
        for a, b in ivs:
            if merged and a <= merged[-1][1] + 1e-6:
                merged[-1][1] = max(merged[-1][1], b)
            else:
                merged.append([a, b])
        cuts = sorted((d['at'] - d['w'] / 2, d['at'] + d['w'] / 2) for d in doors
                      if d['axis'] == axis and abs((d['y'] if axis == 'h' else d['x']) - c) < 0.02)
        ext = (axis == 'h' and (abs(c - fp['y0']) < 0.02 or abs(c - fp['y1']) < 0.02)) or \
              (axis == 'v' and (abs(c - fp['x0']) < 0.02 or abs(c - fp['x1']) < 0.02))
        for a, b in merged:
            pieces = [[a, b]]
            for ca, cb in cuts:
                nxt = []
                for pa, pb in pieces:
                    if cb <= pa or ca >= pb:
                        nxt.append([pa, pb])
                    else:
                        if ca > pa:
                            nxt.append([pa, ca])
                        if cb < pb:
                            nxt.append([cb, pb])
                pieces = nxt
            for pa, pb in pieces:
                if pb - pa > 0.05:
                    out.append({'axis': axis, 'c': c, 'a': _r(pa), 'b': _r(pb), 'outer': ext})
    return out


def _floor(key: str, fp: dict, rooms_src: list[dict], stair: dict | None, corridor_on: bool, entrance: bool,
           layout: str = 'side_wings') -> dict:
    W = fp['x1'] - fp['x0']
    stair = dict(stair) if stair else None   # each floor gets its own copy (mirroring edits it)
    c = (CORRIDOR if W >= 10 else 1.2) if corridor_on else 0.0
    xc = fp['x0'] + (W - c) / 2
    corridor = {'x0': _r(xc), 'x1': _r(xc + c), 'y0': fp['y0'], 'y1': fp['y1']} if c else None
    segs = []
    if not corridor and stair:   # the annex: rooms on both sides of the stair, opening to the roof
        if stair['x0'] - fp['x0'] > 1.5:
            segs.append({'name': 'left-back', 'x0': fp['x0'], 'x1': stair['x0'], 'y0': fp['y0'], 'y1': fp['y1']})
        if fp['x1'] - stair['x1'] > 1.0:
            segs.append({'name': 'right', 'x0': stair['x1'], 'x1': fp['x1'], 'y0': fp['y0'], 'y1': fp['y1']})
        if fp['y1'] - fp['y0'] - (stair['y1'] - stair['y0']) > 1.2:   # a strip in front of the stair
            segs.append({'name': 'front', 'x0': stair['x0'], 'x1': stair['x1'], 'y0': fp['y0'], 'y1': stair['y0']})
        rooms = _fill(segs, sorted(rooms_src, key=lambda r: (ZONE_ORDER.get(r['zone'], 9), -r['net_m2'])))
        _openings(rooms, fp, None)
        doors = [d for r in rooms for d in r['doors']]
        return {'key': key, 'rect': fp, 'rooms': rooms, 'corridor': None, 'stair': stair, 'entrance': None,
                'walls': _walls(rooms + [stair, fp], fp, doors), 'area_m2': _r(W * (fp['y1'] - fp['y0']))}
    if corridor:
        left, right = {'x0': fp['x0'], 'x1': xc}, {'x0': xc + c, 'x1': fp['x1']}
    else:
        left, right = {'x0': fp['x0'], 'x1': fp['x0'] + W / 2}, {'x0': fp['x0'] + W / 2, 'x1': fp['x1']}
    if stair and stair['y0'] > fp['y0'] + 0.5:
        segs.append({'name': 'left', **left, 'y0': fp['y0'], 'y1': stair['y0']})
        if stair['x0'] - left['x0'] > 1.5:
            segs.append({'name': 'left-back', 'x0': left['x0'], 'x1': stair['x0'], 'y0': stair['y0'], 'y1': fp['y1']})
    elif stair:
        if stair['x0'] - left['x0'] > 1.5:
            segs.append({'name': 'left-back', 'x0': left['x0'], 'x1': stair['x0'], 'y0': fp['y0'], 'y1': fp['y1']})
    else:
        segs.append({'name': 'left', **left, 'y0': fp['y0'], 'y1': fp['y1']})
    segs.append({'name': 'right', **right, 'y0': fp['y0'], 'y1': fp['y1']})
    # guests first on both sides: interleave the room list so both columns start with the front zones
    order = sorted(rooms_src, key=lambda r: (ZONE_ORDER.get(r['zone'], 9), -r['net_m2']))
    rooms = _fill(segs, order, balanced=layout == 'front_guests')
    _openings(rooms, fp, corridor)
    doors = [d for r in rooms for d in r['doors']]
    if entrance and corridor:
        doors.append({'axis': 'h', 'y': fp['y0'], 'at': _r((corridor['x0'] + corridor['x1']) / 2), 'w': 1.4, 'main': True})
    rects = rooms + ([corridor] if corridor else []) + ([stair] if stair else []) + [fp]
    return {'key': key, 'rect': fp, 'rooms': rooms, 'corridor': corridor, 'stair': stair,
            'entrance': ({'x': _r((corridor['x0'] + corridor['x1']) / 2), 'y': fp['y0'], 'w': 1.4} if entrance and corridor else None),
            'walls': _walls(rects, fp, doors), 'area_m2': _r(W * (fp['y1'] - fp['y0']))}


def _mirror(f: dict, x0: float, x1: float) -> None:
    """Flip a floor left to right (the guest wing on the other side of the entrance)."""
    m = lambda x: _r(x0 + x1 - x)  # noqa: E731
    f['rect']['x0'], f['rect']['x1'] = m(f['rect']['x1']), m(f['rect']['x0'])
    for r in f['rooms'] + [x for x in (f['corridor'], f.get('stair')) if x] + f.get('bays', []):
        r['x0'], r['x1'] = m(r['x1']), m(r['x0'])
    for r in f['rooms']:
        for d in r['doors']:
            if d['axis'] == 'v':
                d['x'] = m(d['x'])
            else:
                d['at'] = m(d['at'])
        for w in r['windows']:
            if w['edge'] in ('left', 'right'):
                w['edge'] = 'right' if w['edge'] == 'left' else 'left'
            else:
                w['at'] = m(w['at'])
    for w in f['walls']:
        if w['axis'] == 'v':
            w['c'] = m(w['c'])
        else:
            w['a'], w['b'] = m(w['b']), m(w['a'])
    if f.get('entrance'):
        f['entrance']['x'] = m(f['entrance']['x'])


# The design options the client chooses between: a facade style with a room arrangement.
OPTIONS = (
    {'id': 'modern', 'facade': 'modern', 'layout': 'side_wings', 'label_ar': 'حديث', 'label_en': 'Modern',
     'note_ar': 'واجهة حديثة بنوافذ كبيرة، والضيافة جناح كامل على جهة', 'note_en': 'Modern facade with large windows; guests in a wing on one side'},
    {'id': 'najdi', 'facade': 'najdi', 'layout': 'mirrored', 'label_ar': 'نجدي', 'label_en': 'Najdi',
     'note_ar': 'طابع نجدي بلون الطين والشرفات المثلثة، والضيافة على الجهة الثانية', 'note_en': 'Najdi character, mud colours and triangular crenellations; guests on the other side'},
    {'id': 'classic', 'facade': 'classic', 'layout': 'front_guests', 'label_ar': 'كلاسيك', 'label_en': 'Classic',
     'note_ar': 'واجهة كلاسيكية بحجر فاتح وكورنيش، والمجالس كلها في الواجهة', 'note_en': 'Classic light stone and cornice; all the majlis rooms at the front'},
)


def build(spec: BriefSpec | dict, board: dict, design: str | None = None) -> dict:
    """The house for one brief. ``board`` is board.compute()'s result (floors, allowed, preview);
    ``design`` one of OPTIONS (default: the brief's own choice)."""
    spec = spec if isinstance(spec, BriefSpec) else BriefSpec.model_validate(spec)
    opt = next((o for o in OPTIONS if o['id'] == (design or spec.style.design)), OPTIONS[0])
    allowed = board['allowed']
    env = allowed.get('envelope')
    land = spec.land
    if env is None or not land.frontage_m or not land.depth_m:
        return {'available': False}
    fh = allowed['floor_height_m']
    W = env['x1'] - env['x0']
    depth_cap = env['y1'] - env['y0']
    y_end = env['y1']
    gross = {f['key']: f['gross_m2'] for f in board['floors']}
    floors_spec = {f.key: f for f in spec.floors}
    depth = {k: min(gross[k] / W, depth_cap) for k in ('ground', 'first', 'upper_annex') if gross.get(k)}
    stair = None
    if 'first' in depth or 'upper_annex' in depth:
        sx1 = env['x0'] + (W - (CORRIDOR if W >= 10 else 1.2)) / 2
        stair = {'x0': _r(max(env['x0'], sx1 - STAIR_W)), 'x1': _r(sx1), 'y0': _r(y_end - STAIR_D), 'y1': _r(y_end)}
    floors = []
    for level, key in enumerate(('ground', 'first', 'upper_annex')):
        if key not in depth or key not in floors_spec:
            continue
        d = max(depth[key], STAIR_D + 0.3 if stair else 2.0)
        fp = {'x0': _r(env['x0']), 'x1': _r(env['x1']), 'y0': _r(y_end - d), 'y1': _r(y_end)}
        if key == 'upper_annex' and stair and d * W > gross[key] + 0.5:
            # a small annex: only as wide as its area needs, starting at the stair it is reached by
            w = max(STAIR_W + 1.6, gross[key] / d)
            x0 = min(stair['x0'], env['x1'] - w)
            fp = {'x0': _r(x0), 'x1': _r(min(env['x1'], x0 + w)), 'y0': _r(y_end - d), 'y1': _r(y_end)}
        f = _floor(key, fp, _rooms_of(floors_spec[key]), stair, corridor_on=key != 'upper_annex', entrance=key == 'ground',
                   layout=opt['layout'])
        f.update(level=level, z0=_r(level * fh), height=fh, label_ar={'ground': 'الدور الأرضي', 'first': 'الدور الأول',
                 'upper_annex': 'الملحق العلوي'}[key], label_en={'ground': 'Ground floor', 'first': 'First floor',
                 'upper_annex': 'Upper annex'}[key])
        floors.append(f)
    if opt['layout'] == 'mirrored':
        for f in floors:
            _mirror(f, env['x0'], env['x1'])
    if floors and floors[0].get('stair'):
        stair = dict(floors[0]['stair'])   # the basement stair lines up with the floors above
    bsm = floors_spec.get('basement')
    if bsm and gross.get('basement'):
        bd = min(land.depth_m, gross['basement'] / land.frontage_m)
        fp = {'x0': 0.0, 'x1': _r(land.frontage_m), 'y0': _r(max(0.0, y_end - bd)), 'y1': _r(min(land.depth_m, max(y_end, bd)))}
        fp['y0'] = _r(fp['y1'] - bd)
        bays = []
        n = int((fp['x1'] - fp['x0'] - 0.6) // CAR_W)
        if fp['y1'] - fp['y0'] >= CAR_D + 3:
            bays = [{'x0': _r(0.3 + i * CAR_W), 'x1': _r(0.3 + (i + 1) * CAR_W), 'y0': _r(fp['y1'] - CAR_D), 'y1': fp['y1']}
                    for i in range(max(0, min(n, 8)))]
            if stair:
                bays = [b for b in bays if b['x1'] <= stair['x0'] or b['x0'] >= stair['x1']]
        floors.insert(0, {'key': 'basement', 'level': -1, 'z0': _r(-fh), 'height': fh, 'rect': fp, 'rooms': [],
                          'corridor': None, 'stair': dict(stair) if stair else None, 'entrance': None, 'bays': bays, 'use': bsm.use,
                          'walls': _walls([fp] + ([stair] if stair else []), fp, []), 'area_m2': _r((fp['x1'] - fp['x0']) * (fp['y1'] - fp['y0'])),
                          'label_ar': 'القبو', 'label_en': 'Basement'})
    # the site: front yard with parking and garden, trees along the sides
    ground = next((f for f in floors if f['key'] == 'ground'), None)
    front = ground['rect']['y0'] if ground else env['y0']
    spaces = allowed.get('parking_spaces') or 0
    parking = []
    if front >= CAR_D + 0.6:
        parking = [{'x0': _r(0.6 + i * CAR_W), 'x1': _r(0.6 + (i + 1) * CAR_W), 'y0': 0.6, 'y1': _r(0.6 + CAR_D)}
                   for i in range(spaces) if 0.6 + (i + 1) * CAR_W <= land.frontage_m - 0.6]
    gx0 = parking[-1]['x1'] + 1.0 if parking else 0.8
    garden = {'x0': _r(gx0), 'x1': _r(land.frontage_m - 0.8), 'y0': 0.8, 'y1': _r(max(0.8, front - 1.0))} if front > 2.6 and land.frontage_m - gx0 > 2.5 else None
    trees = []
    for i in range(int(land.depth_m // 6)):
        y = 3 + i * 6
        if y < land.depth_m - 1:
            trees += [{'x': 0.9, 'y': _r(y), 'kind': 'palm' if i % 2 == 0 else 'tree'},
                      {'x': _r(land.frontage_m - 0.9), 'y': _r(y + 3) if y + 3 < land.depth_m - 1 else _r(y), 'kind': 'tree' if i % 2 == 0 else 'palm'}]
    trees = [t for t in trees if not any(p['x0'] - 0.5 <= t['x'] <= p['x1'] + 0.5 and p['y0'] - 0.5 <= t['y'] <= p['y1'] + 0.5 for p in parking)]
    return {
        'available': True, 'design': opt['id'], 'style': opt['facade'], 'layout': opt['layout'],
        'label_ar': opt['label_ar'], 'label_en': opt['label_en'], 'note_ar': opt['note_ar'], 'note_en': opt['note_en'], 'finish': spec.style.finish, 'floor_height_m': fh,
        'plot': {'w': land.frontage_m, 'd': land.depth_m},
        'streets': [{'side': s.side, 'width_m': s.width_m} for s in land.streets],
        'envelope': {k: env[k] for k in ('x0', 'x1', 'y0', 'y1')}, 'max_height_m': allowed['max_height_m'],
        'floors': floors, 'site': {'parking': parking, 'garden': garden, 'trees': trees,
                                   'gate': {'x0': 0.6, 'x1': _r(parking[-1]['x1']) if parking else 4.0}},
        'top_m': _r(max((f['z0'] + f['height'] for f in floors if f['key'] != 'basement'), default=0)),
    }
