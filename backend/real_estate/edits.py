"""RE-R3, RE-A3, RE-A4: the client edits the brief in words.

The reader turns a message into operations on the Brief Spec (never free text into the spec). Then the
diff guard decides, not the wording: any change to a floor's area, the floors, the basement, the finish
or the parking goes to the impact card (area and cost before and after, the allowed check, the budget)
and waits for the client's confirmation. Everything else (a room's name, an arrangement wish, the
budget) applies at once as a new version. A vague message gets 2 or 3 concrete options built from the
brief's own numbers, and nothing changes until the client picks one.

Labels (the change classifier's six): cosmetic, content, structural, feature, vague, unknown. The real
estate classifier is not trained yet (RE-H4 needs ~300 messages written by people, RE-O8), so routing
here is rule based, and the diff guard is the safety net either way."""
from __future__ import annotations

import re
from copy import deepcopy

from backend.real_estate import board as board_mod
from backend.real_estate import program
from backend.real_estate.brief_schemas import BriefSpec, Floor, Note, Street
from backend.real_estate.data import Data
from backend.real_estate.intake import NUM, _money, _n, extract, language, norm

ADD = r'(?:زيد|زود|زوّد|أضف|اضف|ضيف|نبي|أبي|ابي|بغيت|حط|خل فيه|add|another|one more|extra|i want|we want|we need)'
REMOVE = r'(?:شيل|احذف|حذف|الغ|ألغ|الغي|ألغي|بدون|ما ?نبي|ما ?ابي|ما ?أبي|نقص|remove|drop|delete|no need for|without)'
ROOMS = (  # (pattern, room key, floor); specific rooms first, a plain "room" means a bedroom
    (r'غرف(?:ة|ه) (?:ال)?ضيوف|guest room', 'guest_room', 'upper_annex'),
    (r'غرف(?:ة|ه) (?:ال)?(?:سائق|سواق)|driver.s room|driver room', 'driver_room', 'ground'),
    (r'غرف(?:ة|ه) (?:ال)?(?:عامل[ةه]|خادم[ةه]|شغال[ةه])|maid.s room|maid room', 'maid_room_with_bath', 'upper_annex'),
    (r'مطبخ تحضيري|prep kitchen', 'prep_kitchen', 'ground'),
    (r'مستودع|غرف(?:ة|ه) (?:ال)?تخزين|مخزن|storage', 'storage', 'ground'),
    (r'مجلس (?:ال)?نساء|مجلس (?:ال)?حريم|مجلس للنساء|women.s majlis', 'majlis_women', 'ground'),
    (r'دورة مياه|دورات مياه|toilets?|\bwc\b', 'wc', 'ground'),
    (r'صال[ةه] علوي[ةه]|upper living', 'upper_living', 'first'),
    (r'حمام|حمامات|bathrooms?', 'bathroom', 'first'),
    (r'غرف(?:ة|ه|ت)? ?نوم|غرفة|غرف\b|bedrooms?|\broom\b', 'bedroom', 'first'),
)
ROOM_ORDER = [r[1] for r in ROOMS]
FLOOR_WORDS = ((r'(?:ال)?[أا]رضي|ground|downstairs', 'ground'), (r'(?:ال)?[أا]ول\b|(?:ال)?علوي|first|upstairs', 'first'),
               (r'(?:ال)?ملحق|(?:ال)?سطح|annex|roof', 'upper_annex'), (r'(?:ال)?قبو|basement', 'basement'))
LAND_WORD = re.compile(r'[أا]رض(?!ي)|plot|\bland\b|شارع|street|زاوي|ركني|corner|\bحي\b|district', re.I)
DESIGN_AR = {'modern': 'حديث', 'najdi': 'نجدي', 'classic': 'كلاسيك'}
VAGUE = re.compile(r'مو حاس|مو حاسة|ما حسيت|مو عاجب|ما عجبني|مو مريح|ضيق|ناقص شي|احس فيه شي|أحسه|احسه|'
                   r'something (?:is |feels )?off|not right|doesn.t feel|feels small|too small|cramped|not homely|'
                   r'بيت عائلة|عائلي أكثر|أوسع|اوسع|bigger', re.I)
ENLARGE = re.compile(r'(?:كبر|كبّر|وسع|وسّع|بغيت .* أكبر|أكبر|اكبر|enlarge|bigger|larger|make the)\s*(.*)', re.I)


def _find_floor(t: str) -> str | None:
    for pat, key in FLOOR_WORDS:
        if re.search(pat, t, re.I):
            return key
    return None


def _count(t: str) -> int:
    m = re.search(r'(?:' + ADD + r'|' + REMOVE + r')\s*(?:لي|لنا)?\s*' + NUM, t, re.I)
    if m:
        v = int(_n(m.group(1)))
        if 1 <= v <= 6:
            return v
    if re.search(r'غرفتين|حمامين|two', t, re.I):
        return 2
    return 1


def _room_in(t: str) -> tuple[str, str] | None:
    for pat, key, floor in ROOMS:
        if re.search(pat, t, re.I):
            return key, floor
    return None


def _bare(word: str) -> str:
    return re.sub(r'^(?:ال|لل|بال|وال|the )', '', word.lower())


def _space_by_label(spec: BriefSpec, t: str):
    """The space the client named, matching its Arabic or English label (longest match wins); else the
    first space whose label's first word the client used ("المجلس" finds "مجلس رجال")."""
    best = None
    for f in spec.floors:
        for s in f.spaces:
            for label in (s.label_ar, s.label_en):
                if label and label.lower() in t.lower() and (best is None or len(label) > len(best[2])):
                    best = (f.key, s, label)
    if best:
        return best
    words = {_bare(w) for w in re.findall(r'[\w\u0600-\u06FF]+', t)}
    for f in spec.floors:
        for s in f.spaces:
            for label in (s.label_ar, s.label_en):
                head = _bare(label.split()[0]) if label else ''
                if len(head) > 2 and head in words:
                    return (f.key, s, label)
    return None


def _land_edit(t: str, spec: BriefSpec) -> dict | None:
    """The plot changed after the first message: area, dimensions, street width, district."""
    d = extract(t)
    land = spec.land
    area, fr, dp = d.get('area_m2'), d.get('frontage_m'), d.get('depth_m')
    widths = d.get('street_widths') or []
    if fr and dp and not area:
        area = round(fr * dp, 1)
    scaled = False
    if area and not (fr and dp) and land.frontage_m and land.depth_m:
        old = land.area_m2 or land.frontage_m * land.depth_m
        k = (area / old) ** .5   # same shape as before, so the plan still has a front and a depth
        fr, dp, scaled = round(land.frontage_m * k * 2) / 2, round(land.depth_m * k * 2) / 2, True
    if not (area or fr or widths or d.get('district')):
        return None
    op = {'op': 'land', 'area_m2': area, 'frontage_m': fr, 'depth_m': dp, 'street_widths': widths[:3],
          'district': d.get('district')}
    ar, en = [], []
    if area:
        ar.append(f'مساحة الأرض {area:g} م²')
        en.append(f'plot {area:g} m2')
    if fr and dp:
        ar.append(f'{fr:g} في {dp:g}' + (' (تقريبي، اكتب الطول والعرض لو تبي دقة)' if scaled else ''))
        en.append(f'{fr:g} by {dp:g}' + (' (estimated, send the exact dimensions)' if scaled else ''))
    if widths:
        ar.append('عرض الشارع ' + ' و'.join(f'{w:g}' for w in widths[:3]) + ' م')
        en.append('street ' + ' and '.join(f'{w:g}' for w in widths[:3]) + ' m')
    if d.get('district'):
        ar.append(d['district'])
        en.append(d['district'])
    return {'label': 'structural', 'ops': [op], 'summary_ar': '، '.join(ar), 'summary_en': ', '.join(en)}


def parse(text: str, spec: BriefSpec, data: Data) -> dict:
    """Message -> {'label', 'ops', 'summary_ar', 'summary_en'} or a clarify/unknown result."""
    t = norm(text).strip()
    lang = language(text)
    floor_hint = _find_floor(t)

    # the house option (facade and arrangement): applies at once, it changes no area or cost
    for design, pat in (('najdi', r'نجدي|طابع نجدي|najdi'), ('classic', r'كلاسيك|كلاسيكي|classic'),
                        ('modern', r'حديث|مودرن|عصري|modern|contemporary')):
        if re.search(pat, t, re.I) and not re.search(r'مطبخ|kitchen', t, re.I):
            return {'label': 'cosmetic', 'ops': [{'op': 'design', 'design': design}],
                    'summary_ar': f"التصميم: {DESIGN_AR[design]}", 'summary_en': f'Design: {design}'}
    # budget changes apply directly (they don't change area or cost)
    if re.search(r'ميزاني|budget', t, re.I):
        money = _money(t)
        if money:
            return {'label': 'content', 'ops': [{'op': 'budget', 'max_sar': money}],
                    'summary_ar': f'الميزانية صارت {money:,} ريال', 'summary_en': f'Budget is now {money:,} SAR'}
    # finish
    if re.search(r'تشطيب|فاخر|فخم|لوكس|finish|premium|luxury|standard', t, re.I):
        if re.search(r'فاخر|فخم|لوكس|راقي|premium|luxury|high.end', t, re.I):
            return {'label': 'feature', 'ops': [{'op': 'finish', 'finish': 'premium'}],
                    'summary_ar': 'تشطيب فاخر', 'summary_en': 'Premium finish'}
        if re.search(r'عادي|standard|normal', t, re.I):
            return {'label': 'feature', 'ops': [{'op': 'finish', 'finish': 'standard'}],
                    'summary_ar': 'تشطيب عادي', 'summary_en': 'Standard finish'}
    # basement
    if re.search(r'قبو|بدروم|سرداب|basement', t, re.I):
        if re.search(REMOVE, t, re.I):
            return {'label': 'feature', 'ops': [{'op': 'basement', 'm2': None}], 'summary_ar': 'بدون قبو', 'summary_en': 'No basement'}
        d = extract(t)
        if d.get('basement_m2'):
            return {'label': 'feature', 'ops': [{'op': 'basement', 'm2': d['basement_m2'], 'use': d.get('basement_use', '')}],
                    'summary_ar': f"قبو {d['basement_m2']:g} م²", 'summary_en': f"Basement {d['basement_m2']:g} m2"}
        return clarify_basement(spec, data, lang)
    # family size
    m = re.search(r'(?:صرنا|صار عددنا|عددنا|we are now|now we are|family of)\s*' + NUM, t, re.I)
    if m:
        people = int(_n(m.group(1)))
        if 1 <= people <= 40:
            return {'label': 'feature', 'ops': [{'op': 'people', 'people': people}],
                    'summary_ar': f'العائلة صارت {people} أشخاص', 'summary_en': f'Family is now {people} people'}
    if re.search(r'مصعد|اصنصير|elevator|lift', t, re.I):
        return {'label': 'content', 'ops': [{'op': 'elevator', 'value': not re.search(REMOVE, t, re.I)}],
                'summary_ar': 'مصعد (المكتب يحدد مساحته)', 'summary_en': 'Lift (the office sets its size)'}
    # the plot itself (area, dimensions, street width): changes what is allowed, so it goes to the impact card
    if LAND_WORD.search(t) and not _room_in(t):
        hit = _land_edit(t, spec)
        if hit:
            return hit
    # rename: "سمّ X Y" / "rename X to Y" / "غير اسم X إلى Y"
    m = re.search(r'(?:سم[ّي]?|غير اسم|غيّر اسم|rename)\s+(.+?)\s+(?:إلى|الى|ل|to|:)\s*(.+)$', t, re.I)
    if m:
        hit = _space_by_label(spec, m.group(1))
        if hit:
            return {'label': 'cosmetic', 'ops': [{'op': 'rename', 'space': hit[1].id, 'label': m.group(2).strip()[:80]}],
                    'summary_ar': f'تغيير اسم {hit[1].label_ar} إلى {m.group(2).strip()}',
                    'summary_en': f'Rename {hit[1].label_en or hit[1].label_ar} to {m.group(2).strip()}'}
    # move a room to another floor
    m = re.search(r'(?:نزل|نزّل|طلع|طلّع|انقل|حط|move)\s+(.+?)\s+(?:لل|إلى|الى|في|على|to the|to)\s*(.+)$', t, re.I)
    if m:
        target = _find_floor(m.group(2))
        room = _room_in(m.group(1))
        hit = _space_by_label(spec, m.group(1))
        src = None
        if hit:
            src = (hit[0], hit[1].room, hit[1].id)
        elif room:
            for f in spec.floors:
                s = next((s for s in f.spaces if s.room == room[0]), None)
                if s and f.key != target:
                    src = (f.key, s.room, s.id)
                    break
        if target and src and target != src[0] and target != 'basement':
            return {'label': 'structural', 'ops': [{'op': 'move', 'space': src[2], 'to': target}],
                    'summary_ar': f'نقل غرفة إلى {board_mod.FLOOR_LABELS[target][0]}', 'summary_en': f'Move a room to the {board_mod.FLOOR_LABELS[target][1]}'}
    # add / remove rooms
    room = _room_in(t)
    if room and re.search(ADD, t, re.I) and not re.search(r'أكبر|اكبر|كبر|وسع|bigger|larger', t, re.I):
        n = _count(t)
        floor = floor_hint if floor_hint in ('ground', 'first', 'upper_annex') else room[1]
        label = data.rooms[room[0]].label_ar
        return {'label': 'feature', 'ops': [{'op': 'add', 'room': room[0], 'floor': floor, 'count': n}],
                'summary_ar': f'إضافة {n} × {label}', 'summary_en': f'Add {n} × {program.EN.get(room[0], room[0])}'}
    if room and re.search(REMOVE, t, re.I):
        n = _count(t)
        return {'label': 'feature', 'ops': [{'op': 'remove', 'room': room[0], 'floor': floor_hint, 'count': n}],
                'summary_ar': f'حذف {n} × {data.rooms[room[0]].label_ar}', 'summary_en': f'Remove {n} × {program.EN.get(room[0], room[0])}'}
    # enlarge / shrink a named room
    m = re.search(r'(?:كبر|كبّر|وسع|وسّع|enlarge|make (?:the )?(.+?) bigger)|أكبر|اكبر|bigger|larger', t, re.I)
    hit = _space_by_label(spec, t)
    if m and hit:
        amount = re.search(r'(\d+(?:\.\d+)?)\s*(?:م²|م2|متر|m2|m²|sqm|m\b)', t, re.I)
        if amount:
            add = float(amount.group(1))
            return {'label': 'feature', 'ops': [{'op': 'resize', 'space': hit[1].id, 'each_m2': round(hit[1].each_m2 + add, 1)}],
                    'summary_ar': f'{hit[1].label_ar} أكبر بـ {add:g} م²', 'summary_en': f'{hit[1].label_en or hit[1].label_ar} {add:g} m2 bigger'}
        return clarify_resize(spec, data, hit[1], lang)
    m = re.search(r'(?:صغر|صغّر|smaller|shrink)', t, re.I)
    if m and hit:
        amount = re.search(r'(\d+(?:\.\d+)?)\s*(?:م²|م2|متر|m2|m²|sqm|m\b)', t, re.I)
        r = data.rooms.get(hit[1].room)
        low = r.low_m2 if r and r.low_m2 else hit[1].each_m2 * .85
        new = round(max(hit[1].each_m2 - float(amount.group(1)), r.min_m2 or 1) if amount else max(low, (r.min_m2 or 0)), 1) if r else round(hit[1].each_m2 * .85, 1)
        return {'label': 'feature', 'ops': [{'op': 'resize', 'space': hit[1].id, 'each_m2': new}],
                'summary_ar': f'{hit[1].label_ar} {new:g} م²', 'summary_en': f'{hit[1].label_en or hit[1].label_ar} {new:g} m2'}
    # arrangement wishes (no area change): kept as notes for the office
    if re.search(r'جنب|قريب|بعيد|جهة|عند المدخل|مدخل مستقل|خصوصي|على الشارع|يطل|near|next to|close to|away from|separate entrance|fac(?:e|es|ing)|toward|privacy', t, re.I):
        hit = _space_by_label(spec, t)
        return {'label': 'structural', 'ops': [{'op': 'note', 'text': text.strip()[:300], 'target': hit[1].id if hit else ''}],
                'summary_ar': 'ملاحظة ترتيب للمكتب', 'summary_en': 'Arrangement note for the office'}
    if VAGUE.search(t):
        return clarify_vague(spec, data, lang)
    return {'label': 'unknown', 'ops': [], 'summary_ar': '', 'summary_en': ''}


# ---- clarifying options (RE-A4): built from the brief's own numbers -------------------------------------
def _option(oid: str, ops: list[dict], ar: str, en: str) -> dict:
    return {'id': oid, 'ops': ops, 'text_ar': ar, 'text_en': en}


def clarify_vague(spec: BriefSpec, data: Data, lang: str) -> dict:
    opts = []
    for f in spec.floors:
        for s in f.spaces:
            if s.room in ('family_living', 'upper_living'):
                r = data.rooms[s.room]
                if r.high_m2 and s.each_m2 < r.high_m2:
                    opts.append(_option(f'grow-{s.id}', [{'op': 'resize', 'space': s.id, 'each_m2': r.high_m2}],
                                        f'{s.label_ar} أوسع: من {s.each_m2:g} إلى {r.high_m2:g} م² (أعلى المعتاد)',
                                        f'A larger {s.label_en or s.label_ar}: {s.each_m2:g} to {r.high_m2:g} m2 (top of the usual range)'))
                    break
        if len(opts) >= 1:
            break
    if spec.floor('first') and any(s.room == 'bedroom' for s in spec.floor('first').spaces):
        opts.append(_option('bedrooms-apart', [{'op': 'note', 'text': 'غرف النوم بعيدة عن بعض، والجناح الرئيسي بعيد عن غرف العيال', 'target': ''}],
                            'غرف النوم بعيدة عن بعض والجناح الرئيسي على جهة (ملاحظة للمكتب، بدون تغيير مساحة)',
                            'Bedrooms apart, master suite on its own side (a note for the office, no area change)'))
    ground = spec.floor('ground')
    if ground:
        guest = sum(s.m2 for s in ground.spaces if s.zone == 'guest')
        fam = sum(s.m2 for s in ground.spaces if s.zone == 'family')
        if guest > fam:
            opts.append(_option('family-over-guests', [{'op': 'note', 'text': 'العائلة أهم من الضيافة في الأرضي: صالة العائلة جهة الحديقة', 'target': ''}],
                                f'الضيافة في الأرضي {guest:g} م² والعائلة {fam:g} م²: نخلي صالة العائلة هي الأساس (ملاحظة للمكتب)',
                                f'Guests take {guest:g} m2 on the ground floor and the family {fam:g} m2: make the family room the heart (a note)'))
    return {'label': 'vague', 'ops': [], 'options': opts[:3],
            'summary_ar': 'وش تقصد بالضبط؟ اختر واحد:', 'summary_en': 'What do you mean exactly? Pick one:'}


def clarify_resize(spec, data, space, lang) -> dict:
    r = data.rooms.get(space.room)
    opts = []
    if r and r.high_m2 and space.each_m2 < r.high_m2:
        opts.append(_option(f'high-{space.id}', [{'op': 'resize', 'space': space.id, 'each_m2': r.high_m2}],
                            f'{space.label_ar} {r.high_m2:g} م² (أعلى المعتاد)', f'{space.label_en or space.label_ar} {r.high_m2:g} m2 (top of the usual range)'))
    step = 5 if not (r and r.high_m2 and abs(space.each_m2 + 5 - r.high_m2) < 1) else 10
    new = round(space.each_m2 + step, 1)
    opts.append(_option(f'plus{step}-{space.id}', [{'op': 'resize', 'space': space.id, 'each_m2': new}],
                        f'{space.label_ar} +{step} م² ({new:g} م²)', f'{space.label_en or space.label_ar} +{step} m2 ({new:g} m2)'))
    return {'label': 'vague', 'ops': [], 'options': opts, 'summary_ar': 'كم تبيه أكبر؟', 'summary_en': 'How much bigger?'}


def clarify_basement(spec, data, lang) -> dict:
    b = board_mod.compute(spec, data=data)
    ground = next((f['gross_m2'] for f in b['floors'] if f['key'] == 'ground'), None)
    plot = b['allowed']['plot_m2']
    opts = []
    if ground:
        opts.append(_option('basement-ground', [{'op': 'basement', 'm2': ground, 'use': ''}],
                            f'قبو بمساحة الدور الأرضي ({ground:g} م²)', f'A basement the size of the ground floor ({ground:g} m2)'))
    if plot:
        half = round(plot / 2)
        opts.append(_option('basement-half', [{'op': 'basement', 'm2': half, 'use': ''}],
                            f'قبو بنص مساحة الأرض ({half:g} م²)', f'A basement of half the plot ({half:g} m2)'))
    return {'label': 'vague', 'ops': [], 'options': opts, 'summary_ar': 'كم مساحة القبو؟ اختر أو اكتب المساحة',
            'summary_en': 'How big should the basement be? Pick one or type the area'}


# ---- applying operations --------------------------------------------------------------------------------
def apply(spec: BriefSpec, ops: list[dict], data: Data) -> BriefSpec:
    s = BriefSpec.model_validate(deepcopy(spec.model_dump()))
    for op in ops:
        kind = op['op']
        if kind == 'budget':
            s.budget.max_sar = op['max_sar']
        elif kind == 'finish':
            s.style.finish = op['finish']
        elif kind == 'design':
            s.style.design = op['design']
        elif kind == 'elevator':
            s.family.elevator = op['value']
        elif kind == 'note':
            s.notes.append(Note(id=f'n{len(s.notes) + 1}', text=op['text'], target=op.get('target', '')))
        elif kind == 'rename':
            for f in s.floors:
                for sp in f.spaces:
                    if sp.id == op['space']:
                        sp.label_ar = op['label'] if language(op['label']) == 'ar' else sp.label_ar
                        sp.label_en = op['label'] if language(op['label']) == 'en' else sp.label_en
        elif kind == 'resize':
            for f in s.floors:
                for sp in f.spaces:
                    if sp.id == op['space']:
                        sp.each_m2 = op['each_m2']
                        sp.source = 'client'
        elif kind == 'basement':
            s.floors = [f for f in s.floors if f.key != 'basement']
            if op.get('m2'):
                s.floors.insert(0, Floor(key='basement', gross_m2=op['m2'], use=op.get('use', '')[:200]))
        elif kind == 'add':
            floor = s.floor(op['floor'])
            if floor is None:
                floor = Floor(key=op['floor'])
                s.floors.append(floor)
                s.floors.sort(key=lambda f: ('basement', 'ground', 'first', 'upper_annex').index(f.key))
            same = next((sp for sp in floor.spaces if sp.room == op['room'] and not sp.id.endswith('-elderly')), None)
            if same:
                same.count = min(20, same.count + op['count'])
            else:
                new = program.make_space(data, op['floor'], op['room'], op['count'])
                if any(sp.id == new.id for f in s.floors for sp in f.spaces):
                    new.id = f'{new.id}-{len(floor.spaces) + 1}'
                floor.spaces.append(new)
        elif kind == 'remove':
            floors = [s.floor(op['floor'])] if op.get('floor') else [f for f in s.floors]
            left = op['count']
            for floor in [f for f in floors if f]:
                for sp in list(floor.spaces):
                    if left and sp.room == op['room']:
                        take = min(left, sp.count)
                        left -= take
                        if sp.count > take:
                            sp.count -= take
                        else:
                            floor.spaces.remove(sp)
            if left == op['count']:
                raise ValueError('no such room in the brief')
        elif kind == 'move':
            src = next(((f, sp) for f in s.floors for sp in f.spaces if sp.id == op['space']), None)
            if src is None:
                raise ValueError('no such room in the brief')
            f, sp = src
            dest = s.floor(op['to'])
            moved = sp.model_copy(update={'count': 1, 'id': f"{program.PREFIX[op['to']]}-{sp.room}-moved{len(dest.spaces) + 1}"}) if dest else None
            if dest is None:
                raise ValueError('that floor is not in the brief')
            if sp.count > 1:
                sp.count -= 1
            else:
                f.spaces.remove(sp)
            dest.spaces.append(moved)
        elif kind == 'land':
            land = s.land
            upd = {k: op[k] for k in ('area_m2', 'frontage_m', 'depth_m', 'district') if op.get(k)}
            w = op.get('street_widths') or []
            streets = land.streets
            if w:
                sides = ('front', 'left', 'right')
                kept = [x for x in land.streets if sides.index(x.side) >= len(w)]
                streets = [Street(side=sd, width_m=x) for sd, x in zip(sides, w)] + kept
            s.land = land.model_copy(update={**upd, 'streets': streets})
        elif kind == 'people':
            fam = s.family.model_copy(update={'people': op['people'], 'adults': None, 'children': None, 'staff': []})
            fam, notes = program.resolve_family(fam)
            s.family = fam
            bsm = s.floor('basement')
            s.floors = program.default_floors(data, fam, bsm.gross_m2 if bsm else None, bsm.use if bsm else '')
            s.assumptions = [a for a in s.assumptions if a.id not in {n.id for n in notes}] + notes
    return BriefSpec.model_validate(s.model_dump())


def needs_impact(before: dict, after: dict, old: BriefSpec, new: BriefSpec) -> bool:
    """Diff guard: area per floor, the floors, the basement, the finish or the parking changed."""
    fb = {f['key']: f['gross_m2'] for f in before['floors']}
    fa = {f['key']: f['gross_m2'] for f in after['floors']}
    return (fb != fa or old.land != new.land or old.style.finish != new.style.finish
            or before['allowed'].get('parking_spaces') != after['allowed'].get('parking_spaces'))


def impact_card(before: dict, after: dict, summary_ar: str, summary_en: str) -> dict:
    def money(b):
        c = b['cost'] or {}
        return {'low': c.get('build', {}).get('low'), 'high': c.get('build', {}).get('high'),
                'permit_fee': c.get('permit_fee', {}).get('value'), 'budget_check': c.get('budget_check')}
    floors = []
    keys = [f['key'] for f in after['floors']] + [f['key'] for f in before['floors'] if f['key'] not in {x['key'] for x in after['floors']}]
    fb = {f['key']: f for f in before['floors']}
    fa = {f['key']: f for f in after['floors']}
    for k in keys:
        a, b = fa.get(k), fb.get(k)
        floors.append({'key': k, 'label_ar': board_mod.FLOOR_LABELS[k][0], 'label_en': board_mod.FLOOR_LABELS[k][1],
                       'before_m2': b['gross_m2'] if b else 0, 'after_m2': a['gross_m2'] if a else 0,
                       'allowed_m2': (a or b).get('allowed_m2'), 'over': bool(a and a['over'])})
    return {'summary_ar': summary_ar, 'summary_en': summary_en,
            'before': {'total_m2': before['total_m2'], **money(before)},
            'after': {'total_m2': after['total_m2'], **money(after)},
            'delta_m2': round(after['total_m2'] - before['total_m2'], 1), 'floors': floors,
            'budget_sar_max': (after['cost'] or {}).get('budget_sar_max'),
            'new_flags': [f for f in after['flags'] if f['level'] == 'warn' and f['id'] not in {x['id'] for x in before['flags'] if x['level'] == 'warn'}]}
