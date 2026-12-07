"""The default space program: which rooms a family's villa starts with, per floor.

The client never has to list rooms. From the family (people, children, elderly, majlis, staff) the
program below picks rooms and takes each room's typical area from clean/room_sizes.csv (RE-H1). These are
defaults the client then edits by chat, and each one says where its area came from. They reproduce the
3 hand-worked demo briefs (data/real_estate/gold/re_demo_briefs.json, RE-H2).

Rules (from the demo briefs):
- Ground: majlis and dining; a women's majlis when the client wants them separate; family living;
  kitchen; a prep kitchen and a storage room for 6 people or more; guest toilets (2 with two majlis);
  a ground-floor bedroom and bathroom per elderly person (no stairs); a driver's room with a driver.
- First: master suite; bedrooms = children (two or fewer) or children - 1 (two youngest share);
  bathrooms = bedrooms - 1, at least 1; upper living room.
- Upper annex: maid's room with bath with a maid; laundry; a guest room and bathroom for 6 people or more.
- Basement: only when the client asks for one, with the area they give."""
from __future__ import annotations

from backend.real_estate.brief_schemas import Assumption, Family, Floor, Space
from backend.real_estate.data import Data

STAND_IN = {'majlis_women': 'majlis_men'}   # no published size for a women's majlis (RE-H1 gap)
EN = {
    'majlis_men': "Men's majlis", 'dining_men': "Men's dining", 'majlis_women': "Women's majlis",
    'family_living': 'Family living room', 'upper_living': 'Upper living room', 'kitchen': 'Kitchen',
    'prep_kitchen': 'Prep kitchen', 'wc': 'Guest toilet', 'bathroom': 'Bathroom', 'master_suite': 'Master suite',
    'bedroom': 'Bedroom', 'guest_room': 'Guest room', 'maid_room': "Maid's room",
    'maid_room_with_bath': "Maid's room with bath", 'driver_room': "Driver's room", 'laundry': 'Laundry',
    'storage': 'Storage', 'entrance_hall': 'Entrance hall', 'master_bedroom': 'Master bedroom',
    'master_dressing': 'Dressing room', 'master_bathroom': 'Master bathroom',
}
SINGLE_MAJLIS = {'majlis_men': ('مجلس', 'Majlis'), 'dining_men': ('مقلط', 'Dining room')}
BIG_FAMILY = 6
PREFIX = {'basement': 'b', 'ground': 'g', 'first': 'f', 'upper_annex': 'a'}


def room_area(data: Data, key: str) -> tuple[float, str]:
    """Typical area of a room type and where it came from."""
    src = STAND_IN.get(key, key)
    r = data.rooms[src]
    if r.typical_m2 is None:
        raise KeyError(f'{key} has no typical area in room_sizes.csv')
    where = f'room_sizes.csv typical_m2 ({r.source.split(";")[0].strip()})'
    if src != key:
        where = f'stand-in: {src} typical size; no published size for {key} (room_sizes.csv gap)'
    return r.typical_m2, where


def make_space(data: Data, floor: str, key: str, count: int = 1, label_ar: str | None = None,
               label_en: str | None = None, suffix: str = '') -> Space:
    each, where = room_area(data, key)
    r = data.rooms[key]
    min_note = f'MOMAH 2024 minimum {r.min_m2:g} m2' if r.min_m2 else ''
    return Space(id=f'{PREFIX[floor]}-{key}{suffix}', room=key, label_ar=label_ar or r.label_ar, label_en=label_en or EN.get(key, key.replace('_', ' ')),
                 zone=r.zone, count=count, each_m2=each, source=where, note=min_note)


def resolve_family(f: Family) -> tuple[Family, list[Assumption]]:
    """Fill adults, children and staff from the family size, and say what was assumed."""
    out, notes = f.model_copy(deep=True), []
    if out.people is not None:
        if out.adults is None:
            out.adults = min(2, max(out.people - out.elderly, 1))
            notes.append(Assumption(id='adults', text_ar=f'افترضنا {out.adults} من الوالدين، والباقي أطفال',
                                    text_en=f'Assumed {out.adults} parents; the rest are children'))
        if out.children is None:
            out.children = max(out.people - out.adults - out.elderly, 0)
    if not out.staff and out.people is not None:
        out.staff = ['maid', 'driver'] if out.people >= BIG_FAMILY else ['maid']
        notes.append(Assumption(id='staff', text_ar='افترضنا ' + ('عاملة وسائق' if 'driver' in out.staff else 'عاملة') + '؛ عدّلها إذا تختلف',
                                text_en='Assumed ' + ('a maid and a driver' if 'driver' in out.staff else 'a maid') + '; change it if not'))
    if out.majlis is None:
        out.majlis = 'one'
        notes.append(Assumption(id='majlis', text_ar='افترضنا مجلس واحد', text_en='Assumed one majlis'))
    return out, notes


def default_floors(data: Data, family: Family, basement_m2: float | None = None, basement_use: str = '') -> list[Floor]:
    people = family.people or 0
    big = people >= BIG_FAMILY
    separate = family.majlis == 'separate'
    children = family.children or 0
    staff = set(family.staff)

    def s(floor, key, count=1, **kw):
        return make_space(data, floor, key, count, **kw)

    ground = []
    if separate:
        ground += [s('ground', 'majlis_men'), s('ground', 'dining_men'), s('ground', 'majlis_women')]
    else:
        ground += [s('ground', k, label_ar=SINGLE_MAJLIS[k][0], label_en=SINGLE_MAJLIS[k][1]) for k in ('majlis_men', 'dining_men')]
    ground += [s('ground', 'family_living'), s('ground', 'kitchen')]
    if big:
        ground.append(s('ground', 'prep_kitchen'))
    ground.append(s('ground', 'wc', 2 if separate else 1))
    if family.elderly:
        ground += [s('ground', 'bedroom', family.elderly, label_ar='غرفة نوم لكبير السن (أرضي)',
                     label_en='Bedroom for the elderly (ground floor)', suffix='-elderly'),
                   s('ground', 'bathroom', family.elderly, suffix='-elderly')]
    if 'driver' in staff:
        ground.append(s('ground', 'driver_room'))
    if big:
        ground.append(s('ground', 'storage'))

    bedrooms = max(1, children if children <= 2 else children - 1)
    first = [s('first', 'master_suite'), s('first', 'bedroom', bedrooms), s('first', 'bathroom', max(1, bedrooms - 1)),
             s('first', 'upper_living')]

    annex = []
    if 'maid' in staff:
        annex.append(s('upper_annex', 'maid_room_with_bath'))
    annex.append(s('upper_annex', 'laundry'))
    if big:
        annex += [s('upper_annex', 'guest_room'), s('upper_annex', 'bathroom')]

    floors = []
    if basement_m2:
        floors.append(Floor(key='basement', gross_m2=basement_m2, use=basement_use))
    floors += [Floor(key='ground', spaces=ground), Floor(key='first', spaces=first), Floor(key='upper_annex', spaces=annex)]
    return floors
