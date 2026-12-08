"""The real estate brief flow on the shared session machinery (same states, versions, undo, impact
staging, submissions and office inbox as App Maker; sessions carry sector='real_estate').

intake/clarifying -> (questions, at most 2 rounds) -> generating -> editing (v1, the first brief)
editing: small edits apply as a new version; area or cost changes go to impact_confirm (the card);
vague messages get options; nothing in the spec is ever free text from the LLM.
editing -> ready -> submitted -> in_review -> approved | changes_requested | declined (office side).
approved -> editing (the client reopens): the preview is a draft again and needs a new approval."""
from __future__ import annotations

import re
from uuid import uuid4

from sqlalchemy import delete, insert, select

from backend.db import schema as db
from backend.real_estate import board as board_mod
from backend.real_estate import edits, intake
from backend.real_estate.brief_schemas import BriefSpec, Upload
from backend.real_estate.data import load
from backend.repository import VersionConflict, _now
from backend.services.clients import main_style, similar_works
from backend.state_machine import LOCKED, State, TransitionError

MAX_UPLOAD = 5 * 1024 * 1024
TYPES = {'sketch': {'image/jpeg', 'image/png', 'image/webp', 'application/pdf'},
         'photo': {'image/jpeg', 'image/png', 'image/webp'}}
PERSONAL = re.compile(r'صك|هوي[ةه]|بطاق[ةه]|إقام[ةه]|اقام[ةه]|deed|passport|iqama|national.?id|id.?card', re.I)
HELP_AR = ('تقدر تقول مثلًا: "زيد غرفتين نوم"، "خل المجلس 40 متر"، "الأرض 1000 متر 25 في 40"، "شيل الملحق"، '
           '"تشطيب فاخر"، "المجلس جنب المدخل"، "خله نجدي". وتقدر تكتب أكثر من طلب في رسالة وحدة.')
HELP_EN = ('You can say, for example: "add two bedrooms", "make the majlis 40 m2", "the plot is 1000 m2, 25 by 40", '
           '"remove the annex", "premium finish", "majlis next to the entrance". Several requests in one message work too.')


class UploadRejected(ValueError):
    """422: wrong type or size, or it looks like a personal document (deed, ID)."""


def _fmt(n) -> str:
    return f'{n:,.0f}' if n is not None else '?'


class BriefService:
    def __init__(self, repo, companies, submissions, engine, clients=None) -> None:
        self.repo, self.companies, self.submissions, self.engine = repo, companies, submissions, engine
        self.clients = clients  # ClientBook: the office's own villas (portfolio) and client access

    def _works(self, company_id: str | None) -> list[dict]:
        return self.clients.works(company_id) if (self.clients and company_id) else []

    # ---- helpers --------------------------------------------------------------------------------------
    def _fee(self, sid: str) -> dict | None:
        company_id = self.repo.owner(sid)[1]
        return self.companies.get(company_id)['settings']['design_fee'] if company_id else None

    def spec(self, sid: str) -> BriefSpec | None:
        s = self.repo.get(sid)
        return s['versions'][-1]['spec'] if s['versions'] else None

    def board(self, sid: str, spec: BriefSpec | None = None) -> dict | None:
        spec = spec or self.spec(sid)
        return board_mod.compute(spec, self._fee(sid)) if spec else None

    def preview_status(self, sid: str, session: dict) -> dict:
        sub = self.submissions.for_session(sid)
        latest = session['versions'][-1]['version'] if session['versions'] else None
        state = session['state']
        if state == State.APPROVED and sub and sub['status'] == 'approved' and sub['version'] == latest:
            c = self.companies.get(session['company_id'])
            return {'status': 'approved', 'stamp': {'office': c['name'], 'at': sub['decision']['at'],
                                                    'version': sub['version'], 'by': sub['decision']['by']}}
        if state in (State.SUBMITTED, State.IN_REVIEW):
            return {'status': 'sent', 'stamp': None}
        was = sub['version'] if sub and sub['status'] == 'approved' else None
        return {'status': 'draft', 'stamp': None, 'approved_version': was}

    def view(self, sid: str) -> dict:
        s = self.repo.get(sid)
        spec = s['versions'][-1]['spec'] if s['versions'] else None
        c = self.companies.get(s['company_id']) if s.get('company_id') else None
        msgs = [{k: v for k, v in m.items() if k != 'ops'} for m in s['messages']]
        for m in msgs:
            for o in m.get('options') or []:
                o.pop('ops', None)
        from backend.services.proposals import client_view
        return {'id': sid, 'sector': 'real_estate', 'state': s['state'].value, 'mode': s['mode'],
                'version': s['versions'][-1]['version'] if s['versions'] else None,
                'spec': spec.model_dump(mode='json') if spec else None,
                'board': board_mod.compute(spec, c['settings']['design_fee'] if c else None) if spec else None,
                'pending': s.get('pending'), 'messages': msgs,
                'versions': [{k: v for k, v in e.items() if k != 'spec'} for e in s['versions']],
                'office': {'slug': c['slug'], 'name': c['name'], 'summary': c['context']['summary'],
                           'design_fee': c['settings']['design_fee']} if c else None,
                'office_works': self._similar(s.get('company_id'), spec),
                'access': self.clients.access(s.get('company_id'), s.get('client_id')) if self.clients else 'active',
                'preview': self.preview_status(sid, s), 'submission': client_view(self.submissions.for_session(sid))}

    def _similar(self, company_id: str | None, spec: BriefSpec | None) -> list[dict]:
        """Up to three of the office's own villas closest to this brief (same look, area, floors)."""
        works = self._works(company_id)
        if not works:
            return []
        if spec is None:
            return works[:3]
        b = board_mod.compute(spec, None)
        above = [f for f in spec.floors if f.key in ('ground', 'first', 'upper_annex')]
        return similar_works(works, spec.style.design, b.get('total_m2'), len(above) or None)

    # ---- start ------------------------------------------------------------------------------------------
    def start(self, client_id: str, company_id: str) -> dict:
        load()  # 503 early if the data files are missing
        s = self.repo.create(None, mode='live', client_id=client_id, company_id=company_id, sector='real_estate')
        return self.view(s['id'])

    # ---- messages -----------------------------------------------------------------------------------------
    def message(self, sid: str, text: str, expected_version: int | None) -> dict:
        text = text.strip()
        if not text:
            raise ValueError('Write a message')
        with self.repo.message_turn(sid):
            s = self.repo.get(sid)
            state = s['state']
            if state in (State.INTAKE, State.CLARIFYING):
                self._intake_turn(sid, text)
            elif state == State.EDITING:
                self._edit_turn(sid, text, expected_version)
            elif state == State.IMPACT:
                raise VersionConflict('Confirm or cancel the pending change first')
            elif state == State.APPROVED:
                raise TransitionError('The office approved this brief. Reopen it to change it; the office approves again')
            elif state in LOCKED:
                raise TransitionError('The brief is with the office; it can\'t change until the office answers')
            else:
                raise TransitionError(f'{state.value}: reopen the brief to edit it')
        return self.view(sid)

    def _draft(self, messages: list[dict]) -> tuple[dict, int, list[str]]:
        draft, asked, rounds = {}, [], 0
        for m in messages:
            if m['role'] == 'assistant' and m.get('asked'):
                asked, rounds = m['asked'], rounds + 1
            elif m['role'] == 'client':
                new = intake.extract(m['text'])
                bare = intake.answer_bare_numbers(m['text'], asked, {**draft, **new}, new) if asked else {}
                draft = intake.merge(draft, {**bare, **new})
        return draft, rounds, [m['text'] for m in messages if m['role'] == 'client']

    def _intake_turn(self, sid: str, text: str) -> None:
        self.repo.add_message(sid, 'client', text)
        s = self.repo.get(sid)
        draft, rounds, texts = self._draft(s['messages'])
        lang = intake.language(texts[0])
        if intake.missing(draft):
            for k, v in intake.llm_draft(texts).items():   # the LLM only fills what the reader didn't find
                draft.setdefault(k, v)
        ask = intake.next_questions(draft, rounds)
        if ask:
            if s['state'] == State.INTAKE:
                self.repo.set_state(sid, State.CLARIFYING)
            self.repo.add_message(sid, 'assistant', intake.question_text(ask, lang), asked=ask, round=rounds + 1)
            return
        spec = intake.build(draft, load(), lang)
        # The look: what the client asked for, else the look the office designs most, else modern.
        design = next(iter(draft.get('style_tags') or []), None) or main_style(self._works(s.get('company_id')))
        if design and design != spec.style.design:
            spec = spec.model_copy(update={'style': spec.style.model_copy(update={'design': design})})
        if s['state'] == State.INTAKE:
            self.repo.set_state(sid, State.CLARIFYING)
        self.repo.set_state(sid, State.GENERATING)
        self.repo.set_state(sid, State.EDITING)
        self.repo.append_version(sid, spec, 'First brief from the chat', 'initial', None, created_by='system')
        b = self.board(sid)
        self.repo.add_message(sid, 'assistant', self._summary(b, lang, spec), kind='brief_ready')

    @staticmethod
    def _summary(b: dict, lang: str, spec: BriefSpec) -> str:
        c = b['cost']
        allowed = b['allowed_total_m2']
        if lang == 'ar':
            out = f"جهزت كراسة الاحتياج: المطلوب {b['total_m2']:g} م²"
            out += f" من {allowed:g} م² مسموح" if allowed else ''
            if c:
                out += f"، وتكلفة البناء التقريبية من {_fmt(c['build']['low'])} إلى {_fmt(c['build']['high'])} ريال (بناء فقط بدون الأرض)"
            out += '. ' + ('ناقص: ' + '، '.join(q.text_ar for q in spec.open_questions) + '. ' if spec.open_questions else '')
            return out + HELP_AR
        out = f"Your needs brief is ready: {b['total_m2']:g} m2 needed"
        out += f" of {allowed:g} m2 allowed" if allowed else ''
        if c:
            out += f", construction roughly {_fmt(c['build']['low'])} to {_fmt(c['build']['high'])} SAR (no land)"
        out += '. ' + ('Missing: ' + '; '.join(q.text_en for q in spec.open_questions) + '. ' if spec.open_questions else '')
        return out + HELP_EN

    def _edit_turn(self, sid: str, text: str, expected_version: int | None) -> None:
        spec = self.spec(sid)
        lang = intake.language(text)
        parsed = edits.parse(text, spec, load())
        self.repo.add_message(sid, 'client', text, label=parsed['label'])
        if parsed.get('options') is not None:
            opts = parsed['options']
            msg = parsed['summary_ar' if lang == 'ar' else 'summary_en']
            if not opts:
                msg = HELP_AR if lang == 'ar' else HELP_EN
            self.repo.add_message(sid, 'assistant', msg, options=opts, kind='clarify')
            return
        if not parsed['ops']:
            if re.search(r'[؟?]\s*$|^(?:وش|ايش|إيش|كم|متى|ليش|هل|كيف|what|how|when|why|can|is|do)\b', text.strip(), re.I):
                msg = (('هذي المحادثة لتعديل الكراسة. الأسئلة عن الأسعار والتنفيذ يرد عليها المكتب بعد ما ترسل الكراسة. ' + HELP_AR)
                       if lang == 'ar' else ('This chat edits the brief; the office answers questions about prices and building '
                                             'after you send it. ' + HELP_EN))
            else:
                msg = ('ما فهمت التعديل. ' + HELP_AR) if lang == 'ar' else ("I didn't get that change. " + HELP_EN)
            self.repo.add_message(sid, 'assistant', msg, kind='help')
            return
        self._apply(sid, spec, parsed, expected_version, lang)
        if parsed.get('skipped'):
            parts = '، '.join(f'«{p}»' for p in parsed['skipped'])
            self.repo.add_message(sid, 'assistant', (f'ما فهمت هذا الجزء: {parts}. اكتبه بطريقة ثانية.' if lang == 'ar'
                                                     else f"I didn't get this part: {parts}. Try saying it another way."), kind='help')

    def _apply(self, sid, spec, parsed, expected_version, lang) -> None:
        data = load()
        try:
            new = edits.apply(spec, parsed['ops'], data)
        except edits.EditError as exc:
            self.repo.add_message(sid, 'assistant', exc.ar if lang == 'ar' else exc.en, kind='help')
            return
        except ValueError:      # the change breaks a limit of the brief (too many rooms, a size out of range)
            msg = ('هذا التعديل يطلع الكراسة عن حدودها، جرب بشكل ثاني', 'That change takes the brief out of its limits; try it another way')
            self.repo.add_message(sid, 'assistant', msg[0 if lang == 'ar' else 1], kind='help')
            return
        fee = self._fee(sid)
        before, after = board_mod.compute(spec, fee, data), board_mod.compute(new, fee, data)
        if edits.needs_impact(before, after, spec, new):
            card = edits.impact_card(before, after, parsed['summary_ar'], parsed['summary_en'])
            card['label'] = parsed['label']
            proposal = self.repo.stage(sid, 'impact', new.model_dump(mode='json'), card, expected_version)
            self.repo.add_message(sid, 'assistant', ('هذا التعديل يغير المساحة أو التكلفة. راجع الأثر وأكد:' if lang == 'ar'
                                                     else 'This change moves the area or the cost. Check the impact and confirm:'),
                                  kind='impact', proposal_id=proposal['id'])
            return
        summary = parsed['summary_en'] or parsed['summary_ar']
        self.repo.append_version(sid, new, summary, parsed['label'], expected_version)
        self.repo.add_message(sid, 'assistant', ('تم: ' + parsed['summary_ar']) if lang == 'ar' else ('Done: ' + parsed['summary_en']),
                              kind='applied')

    def choose_design(self, sid: str, design: str, expected_version: int | None) -> dict:
        """The client picks one of the house options (plan.OPTIONS). No area or cost changes: a new version."""
        with self.repo.message_turn(sid):
            if self.repo.get(sid)['state'] != State.EDITING:
                raise TransitionError('The brief is locked: the look can change while editing')
            spec = self.spec(sid)
            if spec is None:
                raise TransitionError('Describe the plot first')
            if spec.style.design != design:
                new = edits.apply(spec, [{'op': 'design', 'design': design}], load())
                self.repo.append_version(sid, new, f'Design: {design}', 'cosmetic', expected_version)
        return self.view(sid)

    def pick_option(self, sid: str, message_id: int, option_id: str, expected_version: int | None) -> dict:
        with self.repo.message_turn(sid):
            s = self.repo.get(sid)
            if s['state'] != State.EDITING:
                raise TransitionError(f"{s['state'].value}: options apply while editing")
            msg = next((m for m in s['messages'] if m['id'] == message_id and m.get('options')), None)
            opt = next((o for o in (msg or {}).get('options', []) if o['id'] == option_id), None)
            if opt is None:
                raise VersionConflict('That option is no longer available')
            lang = 'ar' if (self.spec(sid).meta.language == 'ar') else 'en'
            self.repo.add_message(sid, 'client', opt['text_ar'] if lang == 'ar' else opt['text_en'], label='picked')
            label = 'structural' if all(o['op'] == 'note' for o in opt['ops']) else 'feature'
            self._apply(sid, self.spec(sid), {'ops': opt['ops'], 'label': label, 'summary_ar': opt['text_ar'],
                                              'summary_en': opt['text_en']}, expected_version, lang)
        return self.view(sid)

    def decide_impact(self, sid: str, proposal_id: str, confirm: bool, expected_version: int | None) -> dict:
        self.repo.decide(sid, 'impact', proposal_id, expected_version, confirm)
        lang = self.spec(sid).meta.language
        self.repo.add_message(sid, 'assistant', ('تم التعديل.' if confirm else 'ألغيت التعديل، والكراسة ما تغيرت.') if lang == 'ar'
                              else ('Applied.' if confirm else 'Cancelled; the brief did not change.'), kind='impact_done')
        return self.view(sid)

    # ---- uploads (RE-R4) -----------------------------------------------------------------------------------
    def upload(self, sid: str, kind: str, name: str, content_type: str, data: bytes, expected_version: int | None) -> dict:
        if kind not in TYPES:
            raise UploadRejected('kind must be sketch or photo')
        if content_type not in TYPES[kind]:
            raise UploadRejected('Sketch: JPG, PNG, WEBP or PDF. Photos: JPG, PNG or WEBP')
        if not data or len(data) > MAX_UPLOAD:
            raise UploadRejected('Files up to 5 MB')
        if PERSONAL.search(name or ''):
            raise UploadRejected("Don't upload the deed or an ID: they carry the owner's name and ID number. The plot sketch (كروكي) is enough")
        spec = self.spec(sid)
        if spec is None:
            raise TransitionError('Describe the plot first; uploads attach to the brief')
        if kind == 'sketch' and any(u.kind == 'sketch' for u in spec.uploads):
            spec = spec.model_copy(update={'uploads': [u for u in spec.uploads if u.kind != 'sketch']})
        if kind == 'photo' and sum(u.kind == 'photo' for u in spec.uploads) >= 10:
            raise UploadRejected('Up to 10 photos')
        uid = str(uuid4())
        with self.engine.begin() as conn:
            conn.execute(insert(db.re_uploads).values(id=uid, session_id=sid, kind=kind, name=(name or kind)[:200],
                                                      content_type=content_type, size=len(data), data=data,
                                                      created_at=_now()))
        new = spec.model_copy(deep=True)
        new.uploads.append(Upload(id=uid, kind=kind, name=(name or kind)[:200], content_type=content_type, size=len(data)))
        if kind == 'photo':
            new.style.upload_ids.append(uid)
        try:
            self.repo.append_version(sid, BriefSpec.model_validate(new.model_dump()), f'Uploaded a {kind}', 'cosmetic', expected_version)
        except Exception:
            with self.engine.begin() as conn:
                conn.execute(delete(db.re_uploads).where(db.re_uploads.c.id == uid))
            raise
        return self.view(sid)

    def remove_upload(self, sid: str, uid: str, expected_version: int | None) -> dict:
        spec = self.spec(sid)
        if spec is None or not any(u.id == uid for u in spec.uploads):
            raise KeyError(uid)
        new = spec.model_copy(deep=True)
        new.uploads = [u for u in new.uploads if u.id != uid]
        new.style.upload_ids = [u for u in new.style.upload_ids if u != uid]
        self.repo.append_version(sid, BriefSpec.model_validate(new.model_dump()), 'Removed an upload', 'cosmetic', expected_version)
        return self.view(sid)

    def get_upload(self, sid: str, uid: str) -> tuple[str, bytes, str]:
        with self.engine.connect() as conn:
            row = conn.execute(select(db.re_uploads).where(db.re_uploads.c.id == uid, db.re_uploads.c.session_id == sid)).mappings().first()
        if row is None:
            raise KeyError(uid)
        return row['content_type'], bytes(row['data']), row['name']
