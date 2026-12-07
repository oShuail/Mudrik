"""The needs board (RE-R2), computed from a Brief Spec. Nothing here is stored: every number on the
board, the preview and the PDF comes from this function, so the board and the engines can't disagree.

Floor areas: room areas are net; a floor's gross area = net x the walls, stairs and corridors factor
(1 / (1 - median uncovered share of the ROSHN plans), RE-H2). The allowed areas, the permit fee and the
cost use gross area. A basement's area is what the client gave."""
from __future__ import annotations

from backend.real_estate import costs, layout, plan, zoning
from backend.real_estate.brief_schemas import FLOOR_ORDER, BriefSpec
from backend.real_estate.data import Data, load

FLOOR_LABELS = {'basement': ('القبو', 'Basement'), 'ground': ('الدور الأرضي', 'Ground floor'),
                'first': ('الدور الأول', 'First floor'), 'upper_annex': ('الملحق العلوي', 'Upper annex')}
ZONE_LABELS = {'guest': ('ضيافة', 'Guests'), 'family': ('عائلة', 'Family'), 'private': ('نوم وخاص', 'Private'),
               'service': ('خدمات', 'Service'), 'circulation': ('مداخل ودرج وممرات', 'Entrance, stairs, corridors'),
               'parking': ('مواقف', 'Parking')}


def _flag(fid: str, level: str, ar: str, en: str, **extra) -> dict:
    return {'id': fid, 'level': level, 'text_ar': ar, 'text_en': en, **extra}


def compute(spec: BriefSpec | dict, design_fee: dict | None = None, data: Data | None = None) -> dict:
    data = data or load()
    spec = spec if isinstance(spec, BriefSpec) else BriefSpec.model_validate(spec)
    allowed = zoning.allowed(spec.land, data)
    F = data.gross_factor
    floors, preview_in, flags = [], {}, []
    for f in sorted(spec.floors, key=lambda x: FLOOR_ORDER.index(x.key)):
        spaces = [{**s.model_dump(), 'm2': s.m2, 'min_m2': data.rooms[s.room].min_m2 if s.room in data.rooms else None}
                  for s in f.spaces]
        net = round(sum(s['m2'] for s in spaces), 1)
        gross = f.gross_m2 if (f.gross_m2 and not spaces) else round(net * F, 1)
        zones: dict[str, float] = {}
        for s in spaces:
            zones[s['zone']] = round(zones.get(s['zone'], 0) + s['m2'], 1)
        if spaces:
            zones['circulation'] = round(zones.get('circulation', 0) + gross - net, 1)
        elif f.key == 'basement':
            zones = {'service': gross}
        cap = allowed['floors'].get(f.key, {}).get('m2') if allowed['floors'] else None
        over = cap is not None and gross > cap + 1e-9
        floors.append({'key': f.key, 'label_ar': FLOOR_LABELS[f.key][0], 'label_en': FLOOR_LABELS[f.key][1],
                       'spaces': spaces, 'net_m2': net, 'gross_m2': gross,
                       'circulation_m2': round(gross - net, 1) if spaces else 0.0, 'use': f.use,
                       'allowed_m2': cap, 'allowed': allowed['floors'].get(f.key), 'over': over,
                       'outside_coverage': f.key == 'basement',
                       'working': (f'{net:g} net x {F} = {gross:g} gross' if spaces else f'{gross:g} m2 given by the client')})
        preview_in[f.key] = {'gross_m2': gross, 'zones': zones}
        if over:
            flags.append(_flag(f'over-{f.key}', 'warn',
                               f'{FLOOR_LABELS[f.key][0]} {gross:g} م² أكبر من المسموح {cap:g} م²',
                               f'{FLOOR_LABELS[f.key][1]} {gross:g} m2 is over the allowed {cap:g} m2', floor=f.key))
        for s in spaces:
            if s['min_m2'] and s['each_m2'] < s['min_m2']:
                flags.append(_flag(f'min-{s["id"]}', 'warn', f'{s["label_ar"]} أصغر من الحد الأدنى {s["min_m2"]:g} م²',
                                   f'{s["label_en"] or s["label_ar"]} is under the minimum {s["min_m2"]:g} m2', space=s['id']))
    total = round(sum(fl['gross_m2'] for fl in floors), 1)
    above = round(sum(fl['gross_m2'] for fl in floors if fl['key'] != 'basement'), 1)
    cost = costs.compute(data, total, spec.style.finish, spec.budget.max_sar, design_fee) if total else None
    bsm = spec.floor('basement')
    if bsm and allowed['plot_m2'] and preview_in.get('basement', {}).get('gross_m2', 0) > allowed['plot_m2']:
        flags.append(_flag('over-basement', 'warn', 'القبو أكبر من مساحة الأرض', 'The basement is larger than the plot', floor='basement'))
    if cost:
        bc = cost['budget_check']
        if bc == 'over':
            flags.append(_flag('budget', 'warn', f"التكلفة أعلى من ميزانية العميل بـ {cost['build']['low'] - spec.budget.max_sar:,} ريال على الأقل. المكتب يناقش البدائل",
                               f"The cost is over the budget by at least {cost['build']['low'] - spec.budget.max_sar:,} SAR. The office discusses options"))
        elif bc == 'may_exceed':
            flags.append(_flag('budget', 'warn', f"التكلفة ممكن تتجاوز الميزانية بحدود {cost['over_by']:,} ريال",
                               f"The cost may exceed the budget by up to {cost['over_by']:,} SAR"))
        elif bc == 'within':
            flags.append(_flag('budget', 'ok', 'التكلفة داخل الميزانية', 'The cost is within the budget'))
    if spec.family.elderly and not any(s.id.endswith('-elderly') or s.room in ('bedroom', 'master_suite')
                                       for s in (spec.floor('ground').spaces if spec.floor('ground') else [])):
        flags.append(_flag('elderly', 'info', 'فيه كبير سن وما فيه غرفة نوم في الأرضي؛ المكتب يقترح مصعد أو غرفة أرضية',
                           'An elderly family member and no ground-floor bedroom; the office suggests a lift or a ground room'))
    if spec.family.elevator:
        flags.append(_flag('elevator', 'info', 'العميل يبي مصعد؛ مساحته يحددها المكتب', 'The client wants a lift; the office sets its size'))
    flags.append(_flag('stricter', 'office', 'للمكتب: نسبة البناء والارتفاع والارتداد الجانبي محسوبة على القيم الأشد (الأمانة) لين ترد الأمانة',
                       'For the office: coverage, height and side setbacks use the stricter (Amanah form) values until the Amanah answers',
                       question=allowed['amanah_question']))
    if not allowed['verified']:
        flags.append(_flag('unverified', 'office', 'قيم الاشتراطات لسا ما تحققها شخص ثاني من الملف الأصلي (RE-H5)',
                           'The rule values are not yet checked against the PDF by a second person (RE-H5)'))
    preview = layout.blocks(spec.land, allowed, preview_in)
    if preview['clipped']:
        flags.append(_flag('preview-clipped', 'warn', 'جزء من المساحة أكبر من المسموح وما ينرسم في التصور',
                           'Part of the area is over the allowed and is not drawn in the preview'))
    if preview['available'] and preview['top_m'] > preview['max_height_m']:
        flags.append(_flag('height', 'warn', 'الارتفاع أعلى من المسموح', 'The height is over the allowed'))
    out = {
        'allowed': allowed, 'floors': floors, 'total_m2': total, 'above_ground_m2': above,
        'allowed_total_m2': allowed['total_m2'], 'gross_factor': F, 'uncovered_share': data.uncovered_share,
        'cost': cost, 'flags': flags, 'preview': preview, 'preview_inside': layout.inside(preview),
        'zone_labels': ZONE_LABELS, 'data_date': data.data_date,
    }
    out['house'] = plan.build(spec, out)   # the illustrative house: outside view and a plan per floor
    out['house_options'] = [{'id': o['id'], 'label_ar': o['label_ar'], 'label_en': o['label_en'],
                             'note_ar': o['note_ar'], 'note_en': o['note_en'],
                             'house': out['house'] if o['id'] == out['house'].get('design') else plan.build(spec, out, o['id'])}
                            for o in plan.OPTIONS]
    return out
