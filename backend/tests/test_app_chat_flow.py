"""App Maker chat after the first prototype: replies in the client's language, theme changes in words, the
clarify buttons, the LLM label when the classifier can't load, variant swaps, the chat history, and the
change classifier rebuilding itself on a machine without the published weights."""
import json

import pytest
from fastapi.testclient import TestClient

from backend import orchestrator
from backend.main import app
from backend.services.scope_change import Edit, change_candidate
from backend.services.spec_builder import load_catalog

client = TestClient(app)
EXAMPLE = json.load(open('contracts/example_spec.json', encoding='utf-8'))


def label(name, confidence=0.9, ask=False):
    return {'label': name, 'confidence': confidence, 'model_version': 'test', 'ask_question': ask}


class Draft:
    """A fake LLM: scope edits for impact messages, a label when asked for one."""
    name = 'fake'

    def __init__(self, edits=None, label=None):
        self.edits, self.label, self.calls = edits or [{'op': 'add_feature', 'target': 'reorder'}], label, []

    def extract(self, messages, schema):
        self.calls.append(schema)
        if 'label' in schema.get('properties', {}):
            return {'label': self.label}
        if 'edits' in schema.get('properties', {}):
            return {'edits': self.edits}
        return {}

    def patch(self, component, instruction, allowed):
        return []


def session():
    return client.post('/sessions').json()['id']


def say(sid, text, **kw):
    return client.post(f'/sessions/{sid}/messages', json={'text': text, **kw}).json()


def test_theme_in_words_without_selecting_anything(monkeypatch):
    monkeypatch.setattr('backend.orchestrator.predict_change', lambda t: label('cosmetic'))
    monkeypatch.setattr('backend.main.llm_factory', Draft)
    sid = session()
    body = say(sid, 'خل اللون كحلي والتصميم داكن')
    assert body['route'] == 'patch' and body['version'] == 2 and body['reply'].startswith('تم')
    assert body['spec']['theme']['primary'] == '#1F3A5F' and body['spec']['theme']['mode'] == 'dark'
    body = say(sid, 'make the corners rounded')
    assert body['spec']['theme']['radius'] == 20 and body['reply'].startswith('Done')
    body = say(sid, 'غير النص اللي فوق')                     # not about the theme: select the component first
    assert body['route'] == 'select_component' and body['version'] == 3


def test_clarify_buttons_read_the_first_message_again(monkeypatch):
    monkeypatch.setattr('backend.orchestrator.predict_change', lambda t: label('feature', .3, ask=True))
    fake = Draft()
    monkeypatch.setattr('backend.main.llm_factory', lambda: fake)
    sid = session()
    body = say(sid, 'ابي اقدر اعيد الطلب القديم')
    assert body['route'] == 'clarify' and body['choices'] == ['الشكل', 'النصوص', 'ترتيب الشاشات', 'ميزة']
    body = say(sid, 'ميزة')                                  # the button: the first message, read as a feature
    assert body['route'] == 'impact_pending' and body['pending']['kind'] == 'impact'
    said = client.get(f'/sessions/{sid}/messages').json()['messages']
    assert [m['role'] for m in said[-4:]] == ['client', 'assistant', 'client', 'assistant']
    assert said[-3]['choices'] == ['الشكل', 'النصوص', 'ترتيب الشاشات', 'ميزة'] and said[-3]['route'] == 'clarify'


def test_selected_component_skips_the_clarify_question(monkeypatch):
    monkeypatch.setattr('backend.orchestrator.predict_change', lambda t: label('content', .3, ask=True))
    monkeypatch.setattr('backend.main.llm_factory', Draft)
    sid = session()
    button = next(c for s in EXAMPLE['screens'] for c in s['components'] if c['type'] == 'PrimaryButton')
    body = say(sid, 'خله اطلب الحين', selected_component_id=button['id'])
    assert body['route'] == 'rejected' and 'الخانات' in body['reply']   # Draft returns no patch: told how instead


def test_llm_labels_the_message_when_the_classifier_cannot_load(monkeypatch):
    def missing(_):
        raise FileNotFoundError('no model')
    monkeypatch.setattr('backend.orchestrator.predict_change', missing)
    fake = Draft(label='question')
    monkeypatch.setattr('backend.main.llm_factory', lambda: fake)
    body = say(session(), 'كم التكلفة الحين؟')
    assert body['route'] == 'answer' and 'ريال' in body['reply'] and '[' not in body['reply']


def test_a_new_variant_replaces_the_old_one():
    catalog = load_catalog()
    after = change_candidate(EXAMPLE, [Edit(op='add_feature', target='email_login')], catalog)
    ids = {f['catalog_id'] for f in after['features']}
    assert 'email_login' in ids and 'phone_otp_login' not in ids
    added = next(f for f in after['features'] if f['catalog_id'] == 'email_login')
    assert added['title'] == 'Email + password login'          # names, not ids, for the client and the studio


def test_vague_then_diagnosis_choices_in_arabic(monkeypatch):
    monkeypatch.setattr('backend.orchestrator.predict_change', lambda t: label('vague'))
    sid = session()
    body = say(sid, 'مو عاجبني')
    assert body['route'] == 'diagnosis' and body['choices'] == orchestrator.DIAGNOSIS_AR
    body = say(sid, 'إلغاء')
    assert body['route'] == 'cancelled' and body['state'] == 'editing'


def test_history_is_only_what_was_said(monkeypatch):
    monkeypatch.setattr('backend.orchestrator.predict_change', lambda t: label('question'))
    sid = session()
    say(sid, 'how much is it now?')
    said = client.get(f'/sessions/{sid}/messages').json()['messages']
    assert said[-2]['text'] == 'how much is it now?' and said[-1]['route'] == 'answer'
    assert set(said[-1]) == {'role', 'text', 'route', 'choices', 'directions', 'selected_component_id', 'created_at'}


def test_the_change_classifier_rebuilds_itself(tmp_path, monkeypatch):
    from ml import change_pipeline
    from ml.inference import change
    out = change_pipeline.build_local(tmp_path / 'clf')
    manifest = json.loads((out / 'manifest.json').read_text(encoding='utf-8'))
    assert manifest['threshold'] == json.loads(change_pipeline.COMMITTED.read_text(encoding='utf-8'))['threshold']
    got = change.predict_change('ابي اضيف الدفع بأبل باي', str(out))
    assert got['label'] == 'feature' and got['model_version'].startswith('change_clf-local-')
    assert change.predict_change('make the button green', str(out))['label'] == 'cosmetic'


@pytest.mark.parametrize('text,expect', [
    ('خل اللون أخضر', {'primary': '#2F7D4F'}), ('الأزرق احسن', {'primary': '#2563A6'}), ('dark mode please', {'mode': 'dark'}),
    ('ابي الزوايا حادة', {'radius': 2}), ('خله #AA3344', {'primary': '#AA3344'}), ('غير اسم الزر', {}),
])
def test_theme_words(text, expect):
    assert orchestrator.theme_change(text, None) == expect


# ---- "I don't like it": colours, layout, navigation ---------------------------------------------------------
from backend.rules import style_presets  # noqa: E402


def _diag(monkeypatch):
    monkeypatch.setattr('backend.orchestrator.predict_change', lambda t: label('vague'))
    monkeypatch.setattr('backend.orchestrator.style_directions', lambda: (_ for _ in ()).throw(FileNotFoundError('no clusters')))
    sid = session()
    assert say(sid, 'مو عاجبني')['route'] == 'diagnosis'
    return sid


@pytest.mark.parametrize('area_ar,key', [('الألوان والخطوط', 'primary'), ('الترتيب والكثافة', 'radius'), ('التنقل', 'nav')])
def test_each_part_offers_its_own_directions(monkeypatch, area_ar, key):
    sid = _diag(monkeypatch)
    current = client.get(f'/sessions/{sid}/spec').json()['theme']
    body = say(sid, area_ar)
    assert body['route'] == 'directions' and body['choices'][-2:] == ['رجوع', 'إلغاء']
    dirs = body['directions']
    assert 2 <= len(dirs) <= 3 and all(d['source'] == 'preset' and key in d['theme'] for d in dirs)
    assert all(style_presets.distance(d['theme'], current) > 0.05 for d in dirs)     # never the look it already has
    assert [d['title_ar'] for d in dirs] == body['choices'][:-2]


def test_choose_previews_then_confirm_applies(monkeypatch):
    sid = _diag(monkeypatch)
    dirs = say(sid, 'الألوان والخطوط')['directions']
    body = say(sid, dirs[0]['title_ar'])
    assert body['route'] == 'impact_pending' and body['pending']['kind'] == 'style'
    assert body['pending']['details']['direction']['title_ar'] == dirs[0]['title_ar']
    assert body['pending']['details']['changed'] == dirs[0]['theme'] and body['version'] == 1   # nothing applied yet
    done = client.post(f'/sessions/{sid}/style/confirm', json={'proposal_id': body['pending']['id'], 'expected_version': 1}).json()
    assert done['version'] == 2 and done['state'] == 'editing'
    assert all(done['spec']['theme'][k] == v for k, v in dirs[0]['theme'].items())


def test_cancel_keeps_the_look_and_back_returns_to_the_parts(monkeypatch):
    sid = _diag(monkeypatch)
    before = client.get(f'/sessions/{sid}/spec').json()['theme']
    assert say(sid, 'التنقل')['route'] == 'directions'
    assert say(sid, 'رجوع')['choices'] == ['الألوان والخطوط', 'الترتيب والكثافة', 'التنقل', 'إلغاء']
    dirs = say(sid, 'التنقل')['directions']
    body = say(sid, dirs[0]['title_ar'])
    done = client.post(f'/sessions/{sid}/style/cancel', json={'proposal_id': body['pending']['id'], 'expected_version': 1}).json()
    assert done['version'] == 1 and done['state'] == 'editing' and done['spec']['theme'] == before


def test_english_and_learned_clusters_when_published(monkeypatch):
    monkeypatch.setattr('backend.orchestrator.predict_change', lambda t: label('vague'))
    monkeypatch.setattr('backend.orchestrator.style_directions',
                        lambda: [{'style_id': 'c3', 'title': 'Soft pastel', 'theme': {'primary': '#C07A7A'}}])
    sid = session()
    say(sid, "I don't like it")
    body = say(sid, 'Colors and typography')
    assert body['choices'] == ['Soft pastel', 'Back', 'Cancel'] and body['directions'][0]['source'] == 'learned'


def contrast(a, b):
    def lum(h):
        c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
        c = [x / 12.92 if x <= .03928 else ((x + .055) / 1.055) ** 2.4 for x in c]
        return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]
    hi, lo = sorted([lum(a), lum(b)], reverse=True)
    return (hi + .05) / (lo + .05)


def test_presets_are_readable_and_distinct():
    from backend.schemas import Theme
    for area, items in style_presets.SETS.items():
        for p in items:
            Theme.model_validate({**Theme().model_dump(), **p['theme']})          # every preset is a valid theme
        if 'primary' in p['theme']:      # buttons have white text: WCAG AA 4.5:1, and 3:1 for the colour on the page
            assert contrast(p['theme']['primary'], '#FFFFFF') >= 4.5, p['style_id']
            assert contrast(p['theme']['primary'], p['theme']['background']) >= 3, p['style_id']
        ids = [p['style_id'] for p in items]
    for word, hex_ in orchestrator.COLORS.items():      # the colour words ("خل اللون ذهبي") too
        assert contrast(hex_, '#FFFFFF') >= 4.5, word
        assert len(ids) == len(set(ids))
    picks = style_presets.directions('colors', {'mode': 'light', 'primary': '#1F3A5F', 'background': '#F4F6FA', 'font': 'default'})
    assert 'trusted' not in [p['style_id'] for p in picks] and len({p['theme']['primary'] for p in picks}) == 3
