"""RE-O1: the Brief Spec, the real estate version of the App Spec.

The chat, the needs board, the rules engine, the preview and the office review all read and write this
one JSON. It holds only what the client and the office said: the land, the family, the spaces per floor,
the budget and the style. Computed results (allowed areas, gross areas, cost, fees, flags, preview blocks)
are never stored; board.compute() derives them from the spec every time, so an edit can't leave stale
numbers behind. Every room has a zone from the start (the preview needs it).

Changes to this schema need a PR the lead approves; regenerate contracts with
`python -m scripts.export_brief_schema`."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

BRIEF_SCHEMA_VERSION = 'brief-1.0'

Zone = Literal['guest', 'family', 'private', 'service', 'circulation', 'parking']
FloorKey = Literal['basement', 'ground', 'first', 'upper_annex']
Side = Literal['front', 'left', 'right', 'rear']
Finish = Literal['standard', 'premium']
FLOOR_ORDER = ('basement', 'ground', 'first', 'upper_annex')


class _Model(BaseModel):
    model_config = ConfigDict(extra='forbid')


class BriefMeta(_Model):
    title: str = Field('', max_length=120)
    language: Literal['ar', 'en'] = 'ar'
    city: Literal['Riyadh'] = 'Riyadh'
    property_type: Literal['villa'] = 'villa'


class Street(_Model):
    side: Side
    width_m: float = Field(gt=0, le=120)


class Land(_Model):
    district: str | None = Field(None, max_length=80)
    area_m2: float | None = Field(None, gt=0, le=20000)
    frontage_m: float | None = Field(None, gt=0, le=200)   # along the front street
    depth_m: float | None = Field(None, gt=0, le=200)      # away from the front street
    streets: list[Street] = Field(default_factory=list, max_length=4)

    @field_validator('streets')
    @classmethod
    def _one_per_side(cls, v: list[Street]) -> list[Street]:
        sides = [s.side for s in v]
        if len(sides) != len(set(sides)):
            raise ValueError('one street per side')
        if v and 'front' not in sides:
            raise ValueError('the plot needs a front street')
        return v

    @property
    def corner(self) -> bool:
        sides = {s.side for s in self.streets}
        return bool(sides & {'left', 'right'}) and 'front' in sides


class Family(_Model):
    people: int | None = Field(None, ge=1, le=40)
    adults: int | None = Field(None, ge=0, le=40)
    children: int | None = Field(None, ge=0, le=40)
    elderly: int = Field(0, ge=0, le=10)
    majlis: Literal['separate', 'one'] | None = None   # separate men's and women's majlis, or one
    staff: list[Literal['maid', 'driver']] = Field(default_factory=list)
    elevator: bool | None = None


class Space(_Model):
    id: str = Field(min_length=1, max_length=60, pattern=r'^[a-z0-9_-]+$')
    room: str = Field(min_length=1, max_length=60)          # key in room_sizes.csv, or 'custom'
    label_ar: str = Field(min_length=1, max_length=80)
    label_en: str = Field('', max_length=80)
    zone: Zone
    count: int = Field(1, ge=1, le=20)
    each_m2: float = Field(gt=0, le=500)
    source: str = Field('', max_length=300)               # where each_m2 came from
    note: str = Field('', max_length=300)

    @property
    def m2(self) -> float:
        return round(self.each_m2 * self.count, 1)


class Floor(_Model):
    key: FloorKey
    spaces: list[Space] = Field(default_factory=list, max_length=60)
    gross_m2: float | None = Field(None, gt=0, le=20000)   # set only when the client gives the floor's area (basement)
    use: str = Field('', max_length=200)                    # what the client said it is for (basement: parking, gym)


class Budget(_Model):
    max_sar: int | None = Field(None, gt=0, le=500_000_000)


class Upload(_Model):
    id: str = Field(min_length=1, max_length=60)
    kind: Literal['sketch', 'photo']
    name: str = Field('', max_length=200)
    content_type: str = Field('', max_length=60)
    size: int = Field(0, ge=0)


class Style(_Model):
    tags: list[str] = Field(default_factory=list, max_length=10)
    finish: Finish = 'standard'
    design: Literal['modern', 'najdi', 'classic'] = 'modern'   # the house option the client chose (plan.OPTIONS)
    upload_ids: list[str] = Field(default_factory=list, max_length=11)


class Assumption(_Model):
    id: str = Field(min_length=1, max_length=60)
    text_ar: str = Field(max_length=300)
    text_en: str = Field('', max_length=300)


class OpenQuestion(_Model):
    slot: str = Field(max_length=40)
    text_ar: str = Field(max_length=300)
    text_en: str = Field('', max_length=300)


class Note(_Model):
    """Arrangement wishes that don't change any area ("majlis next to the entrance"). The office reads
    them; the preview keeps its default zone order (RE-A5)."""
    id: str = Field(min_length=1, max_length=60)
    text: str = Field(max_length=300)
    target: str = Field('', max_length=60)   # a space id, a floor key, or ''


class BriefSpec(_Model):
    schema_version: Literal['brief-1.0'] = BRIEF_SCHEMA_VERSION
    spec_version: int = Field(1, ge=1)
    meta: BriefMeta = Field(default_factory=BriefMeta)
    land: Land = Field(default_factory=Land)
    family: Family = Field(default_factory=Family)
    floors: list[Floor] = Field(default_factory=list, max_length=4)
    budget: Budget = Field(default_factory=Budget)
    style: Style = Field(default_factory=Style)
    uploads: list[Upload] = Field(default_factory=list, max_length=11)
    notes: list[Note] = Field(default_factory=list, max_length=40)
    assumptions: list[Assumption] = Field(default_factory=list, max_length=30)
    open_questions: list[OpenQuestion] = Field(default_factory=list, max_length=20)

    @model_validator(mode='after')
    def _consistent(self) -> 'BriefSpec':
        keys = [f.key for f in self.floors]
        if len(keys) != len(set(keys)):
            raise ValueError('each floor appears once')
        if keys != sorted(keys, key=FLOOR_ORDER.index):
            raise ValueError('floors are ordered basement, ground, first, upper_annex')
        ids = [s.id for f in self.floors for s in f.spaces]
        if len(ids) != len(set(ids)):
            raise ValueError('space ids must be unique')
        uploads = {u.id for u in self.uploads}
        if any(u not in uploads for u in self.style.upload_ids):
            raise ValueError('style.upload_ids must name uploads')
        if sum(u.kind == 'sketch' for u in self.uploads) > 1 or sum(u.kind == 'photo' for u in self.uploads) > 10:
            raise ValueError('one sketch and at most 10 photos')
        return self

    def floor(self, key: str) -> Floor | None:
        return next((f for f in self.floors if f.key == key), None)
