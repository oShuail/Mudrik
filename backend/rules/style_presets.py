"""Ready-made look directions for "I don't like it" (4.2), one set per thing the client can pick.

These are hand-made presets, not model output, and they say so (``source: 'preset'``). The learned style
clusters (ml/inference/style.py) replace the colour set when their artifact is published; layout and
navigation always come from here (the clusters only learned colours and fonts).

For each area Mudrik offers up to three directions that differ from the app's current look and from each
other (farthest first), so the client always sees real alternatives, never the look they already have.
Every preset keeps the prototype readable: the renderer picks the text colour by WCAG contrast."""
from __future__ import annotations

AREAS = ('colors', 'layout', 'navigation')

COLORS = [
    {'style_id': 'calm', 'title_ar': 'هادئ وطبيعي', 'title_en': 'Calm and natural',
     'theme': {'mode': 'light', 'primary': '#416A51', 'background': '#F6F6F2', 'font': 'default'}},
    {'style_id': 'trusted', 'title_ar': 'رسمي وموثوق', 'title_en': 'Formal and trusted',
     'theme': {'mode': 'light', 'primary': '#1F3A5F', 'background': '#F4F6FA', 'font': 'default'}},
    {'style_id': 'night', 'title_ar': 'ليلي فخم', 'title_en': 'Dark and premium',
     'theme': {'mode': 'dark', 'primary': '#8F6B24', 'background': '#15171D', 'font': 'serif'}},
    {'style_id': 'warm', 'title_ar': 'دافئ وودود', 'title_en': 'Warm and friendly',
     'theme': {'mode': 'light', 'primary': '#B0541A', 'background': '#FFF8F1', 'font': 'rounded'}},
    {'style_id': 'bold', 'title_ar': 'جريء ومميز', 'title_en': 'Bold and distinctive',
     'theme': {'mode': 'light', 'primary': '#7A2638', 'background': '#FBF6F7', 'font': 'serif'}},
    {'style_id': 'fresh', 'title_ar': 'منعش وحيوي', 'title_en': 'Fresh and lively',
     'theme': {'mode': 'light', 'primary': '#187878', 'background': '#F2FAF9', 'font': 'rounded'}},
    {'style_id': 'minimal', 'title_ar': 'بسيط وأنيق', 'title_en': 'Minimal',
     'theme': {'mode': 'light', 'primary': '#1E1E1E', 'background': '#FFFFFF', 'font': 'default'}},
]
LAYOUT = [
    {'style_id': 'airy', 'title_ar': 'مريح وواسع', 'title_en': 'Airy and roomy', 'theme': {'density': 'comfortable', 'radius': 18}},
    {'style_id': 'compact', 'title_ar': 'مضغوط يعرض أكثر', 'title_en': 'Compact, shows more', 'theme': {'density': 'compact', 'radius': 8}},
    {'style_id': 'sharp', 'title_ar': 'حواف حادة وبسيطة', 'title_en': 'Sharp and simple', 'theme': {'density': 'comfortable', 'radius': 2}},
    {'style_id': 'soft', 'title_ar': 'ناعم ومتوازن', 'title_en': 'Soft and balanced', 'theme': {'density': 'comfortable', 'radius': 12}},
]
NAVIGATION = [
    {'style_id': 'bottom_tabs', 'title_ar': 'شريط تبويبات تحت', 'title_en': 'Tabs at the bottom', 'theme': {'nav': 'bottom_tabs'}},
    {'style_id': 'top_tabs', 'title_ar': 'شريط تبويبات فوق', 'title_en': 'Tabs at the top', 'theme': {'nav': 'top_tabs'}},
    {'style_id': 'no_tabs', 'title_ar': 'بدون شريط، التنقل بالأزرار', 'title_en': 'No tab bar, buttons only', 'theme': {'nav': 'none'}},
]
SETS = {'colors': COLORS, 'layout': LAYOUT, 'navigation': NAVIGATION}


def _rgb(hex_: str) -> tuple[int, int, int]:
    n = int(hex_[1:], 16)
    return (n >> 16) & 255, (n >> 8) & 255, n & 255


def distance(a: dict, b: dict) -> float:
    """How different two looks feel, on the keys a preset sets (0 = the same)."""
    d = 0.0
    for key in set(a) & set(b):
        if key in ('primary', 'background'):
            d += sum((x - y) ** 2 for x, y in zip(_rgb(a[key]), _rgb(b[key]))) ** .5 / 441.7 * (1.0 if key == 'primary' else .5)
        elif key == 'radius':
            d += abs(a[key] - b[key]) / 32
        else:
            d += 0.0 if a[key] == b[key] else (0.6 if key == 'mode' else 0.3)
    return d


def directions(area: str, current: dict, n: int = 3) -> list[dict]:
    """Up to n presets of one area that differ from the current theme, the most different first, each next
    one as far as possible from those already picked. Each carries both titles and the theme it sets."""
    pool = [p for p in SETS[area] if distance(p['theme'], current) > 0.05]
    picked: list[dict] = []
    while pool and len(picked) < n:
        best = max(pool, key=lambda p: min([distance(p['theme'], current)] +
                                           [distance(p['theme'], q['theme']) for q in picked]))
        picked.append(best)
        pool.remove(best)
    return [{**p, 'area': area, 'source': 'preset'} for p in picked]
