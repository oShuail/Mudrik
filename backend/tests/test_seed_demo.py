"""scripts/seed_demo.py: demo studios and accounts, then one example project in each state.

The LLM is a test double (a fixed gold draft for every brief); real prototypes come from the server's
configured provider when the script runs against the public API."""
from starlette.testclient import TestClient

import backend.main as main
from backend.services.llm import LLMService
from backend.tests.test_spec_builder import GOLD, oracle_draft
from scripts import seed_demo


class AnyBriefLLM(LLMService):
    name = 'seed-test'

    def extract(self, messages, schema):
        return oracle_draft(next(s for s in GOLD if s['id'] == 'G001'))

    def patch(self, component, instruction, allowed_props):
        raise NotImplementedError


def test_seed_db_then_projects(monkeypatch, tmp_path):
    monkeypatch.setattr(seed_demo, 'ACCOUNTS_FILE', tmp_path / '.env.demo-accounts')
    assert seed_demo.main(['db']) == 0
    creds = seed_demo._read_accounts()
    assert len(creds) == 8 and all(len(pw) >= 12 for pw in creds.values())
    assert oct((tmp_path / '.env.demo-accounts').stat().st_mode)[-3:] == '600'
    assert seed_demo.main(['db']) == 0 and seed_demo._read_accounts() == creds  # rerun keeps accounts
    for slug in seed_demo.STUDIOS:
        studio = main.companies.get(slug)
        assert studio['status'] == 'approved' and studio['context']['can_do'] and studio['catalog']
        assert 'Demo' in studio['name']

    monkeypatch.setattr(main, 'llm_factory', lambda: AnyBriefLLM())
    assert seed_demo.seed_projects('http://testserver', http=TestClient(main.app)) == 0

    client = seed_demo.Api('', TestClient(main.app))
    client.login(seed_demo.VISITOR, creds[seed_demo.VISITOR])
    projects = client.call('GET', '/me/sessions')
    assert len(projects) == 4
    flat = []
    for p in projects:
        sub = client.call('GET', f"/sessions/{p['id']}/submission") if p['state'] in (
            'submitted', 'in_review', 'approved', 'changes_requested', 'declined') else None
        flat.append((p['state'], (sub or {}).get('status'), len((sub or {}).get('comments') or [])))
    assert sum(st[1] is None for st in flat) == 1             # the draft was never sent
    assert any(st[1] == 'approved' for st in flat)
    assert any(st[1] == 'changes_requested' and st[2] >= 2 for st in flat)  # pinned comments visible to the client
    assert any(st[1] == 'submitted' for st in flat)          # waiting in the inbox
    assert seed_demo.seed_projects('http://testserver', http=TestClient(main.app)) == 0  # skipped on rerun
    assert len(client.call('GET', '/me/sessions')) == 4
