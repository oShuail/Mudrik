"""Public demo data: three demo app studios, one demo design office, their accounts, and example projects.

Everything here is labelled demo data: invented studios and an invented office ("Mudrik Demo ..."), the
team's own test estimates, sample past projects. No real company, price or person.

Step 1, database (studios, the office, catalogs, AI context, accounts). Needs the database URL in the
environment (the Render "External Database URL" for the public site). Safe to run again: studios are
refreshed in place, existing accounts and their passwords are kept.

    DATABASE_URL=... python -m scripts.seed_demo db

New passwords are generated and written only to the git-ignored file .env.demo-accounts (mode 600);
they are never printed. Restart the API afterwards so it reads the new studios.

Step 2, example projects through the public API: four app projects (real LLM calls on the server; a few
cents) and two villa briefs (no LLM):

    python -m scripts.seed_demo projects --api https://mudrik-api.onrender.com

Signs in as the shared visitor client and the reviewers from .env.demo-accounts and leaves one app
project in each state (approved, changes requested with pinned comments, waiting, draft), a villa brief
to play with and a villa brief waiting in the office's inbox. Skipped when the visitor already has projects.

Before a demo session (testers change the shared examples), start them over:

    DATABASE_URL=... python -m scripts.seed_demo reset --api https://mudrik-api.onrender.com

It deletes the shared visitor's projects (and what was sent from them) in the database, then builds the
examples again. Accounts, studios and anything other people created are not touched.
"""
from __future__ import annotations

import argparse
import json
import os
import secrets
import string
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ACCOUNTS_FILE = ROOT / '.env.demo-accounts'
DOMAIN = 'mudrik.demo'  # not a real top-level domain: no real person's mailbox
VISITOR = f'visitor@{DOMAIN}'
MUDRIK_ADMIN = f'admin@{DOMAIN}'
LABEL = 'Demo data for the public Mudrik demo; team test estimates, not a real company'

STUDIOS = {
    'demo-food': {
        'name': 'Mudrik Demo Studio · Food & Coffee',
        'context': {
            'summary': ('Demo studio (invented for the Mudrik demo). Builds customer ordering apps for coffee shops, '
                        'bakeries and restaurants: menu with options, order ahead for pickup or delivery, Saudi '
                        'payments, loyalty, and the staff and owner dashboards behind them. Arabic first with English.'),
            'can_do': [
                'Coffee shop, bakery, juice bar and restaurant ordering apps, one branch or many',
                'Drink and meal customization with a price per option',
                'Order ahead with a pickup time, curbside pickup, delivery with our driver app or a delivery partner',
                'mada, Apple Pay and STC Pay through a Saudi payment gateway',
                'Loyalty points or stamps, wallet top-up, gift cards, push notifications',
                'Branch finder, staff order screen, owner dashboard for menu, offers and sales reports',
                'Saudi integrations: Nafath, National Address, ZATCA e-invoicing',
            ],
            'cannot_do': [
                'Multi-seller marketplaces with seller payouts',
                'Booking apps (salons, clinics, classes) and property listing apps',
                'Games, social networks, video streaming, AR or VR',
                'Hardware such as POS terminals, printers or kiosks',
            ],
            'notes': 'Payments need the client\'s merchant account with a Saudi gateway. Typical project: 6 to 14 weeks.',
        },
        'food_catalog': True,
    },
    'demo-booking': {
        'name': 'Mudrik Demo Studio · Booking & Services',
        'context': {
            'summary': ('Demo studio (invented for the Mudrik demo). Builds booking apps for salons, barbers, clinics, '
                        'gyms and home services: services and prices, staff choice, time slots, reminders, deposits.'),
            'can_do': [
                'Appointment booking with services, staff, calendar and time slots',
                'Reminders by push notification, cancellation and rescheduling rules',
                'Deposits or full payment with mada, Apple Pay or STC Pay',
                'Class schedules and memberships for gyms and studios',
                'Staff app and owner dashboard with bookings and revenue reports',
                'Arabic and English, iOS and Android',
            ],
            'cannot_do': [
                'Food ordering and delivery apps',
                'Medical records or e-prescriptions (needs health regulator approval)',
                'Video consultations',
            ],
            'notes': 'Typical project: 6 to 12 weeks.',
        },
    },
    'demo-listings': {
        'name': 'Mudrik Demo Studio · Listings & Marketplaces',
        'context': {
            'summary': ('Demo studio (invented for the Mudrik demo). Builds listing apps for rentals, cars and '
                        'offices: search, filters, maps, photo galleries, favourites and contact the owner.'),
            'can_do': [
                'Property, car and office space listings with search and filters',
                'Listing details with photo gallery and map, favourites, saved searches',
                'Contact the owner by call or WhatsApp, in-app chat',
                'Owner accounts to add and manage listings, admin review of new listings',
                'Arabic and English, iOS, Android and web',
            ],
            'cannot_do': [
                'Online payments for rent or deposits between users (escrow)',
                'Food ordering and appointment booking apps',
                'Property valuation or price prediction',
            ],
            'notes': 'Typical project: 8 to 16 weeks.',
        },
    },
}

# One demo engineering design office (real estate): villa needs briefs and the house preview.
OFFICES = {
    'demo-villas': {
        'name': 'Mudrik Demo Office · Villas',
        'settings': {'design_fee': {'method': 'percent_of_build', 'rate': 3.0},
                     'services': 'Demo office (invented for the Mudrik demo): villa needs brief, concept design, '
                                 'permit drawings, supervision. Team test values.'},
        'context': {
            'summary': ('Demo design office (invented for the Mudrik demo). Designs single-family villas in Riyadh: '
                        'it starts from the client\'s needs brief and the preliminary house preview, then does the '
                        'concept, the engineering drawings and the building permit.'),
            'can_do': ['Single-family villas in Riyadh, one plot', 'Villas with a basement, an upper annex and a lift',
                       'Separate men\'s and women\'s majlis, a ground-floor room for elderly parents',
                       'Modern, Najdi and classic facades', 'Standard and premium finishes'],
            'cannot_do': ['Apartment buildings and commercial buildings', 'Plots outside Riyadh',
                          'Interior design and furniture', 'Selling or financing the house'],
            'notes': 'Design fee: 3% of the construction cost (team test value). The office confirms every number '
                     'at the first meeting.',
        },
    },
}

# Two example villa briefs: (key, office, final state, the client's message, house look). No LLM needed.
VILLAS = [
    ('narjis', 'demo-villas', 'draft',
     'عندي أرض 600 م² في النرجس، 20 في 30، على شارع 20. أبي فلة لعائلتي، سبعة أشخاص، مجلس رجال ونساء، '
     'والميزانية حدود مليونين و200 ألف.', None),
    ('malqa', 'demo-villas', 'waiting',
     'عندي أرض 625 م² في الملقا، 25 في 25، زاوية على شارعين 20 و15. عائلة ستة أشخاص، مجلس رجال ونساء، '
     'وأبي قبو 250 متر، والميزانية 3 مليون', 'najdi'),
]

# Four example projects: (key, studio, final state, messages). Clear briefs; Arabic and English.
PROJECTS = [
    ('coffee', 'demo-food', 'approve', [
        'أبي تطبيق لمقهى مختص عندنا ٣ فروع في الرياض. العميل يشوف قائمة المشروبات ويخصص الحجم ونوع الحليب، '
        'يطلب مسبقاً ويستلم من الفرع، يدفع بمدى أو آبل باي، يجمع نقاط ولاء، ويوصله إشعار لما يجهز طلبه. '
        'الميزانية ٨٠ ألف ريال والمدة ٣ شهور. التطبيق عربي وإنجليزي على آيفون وأندرويد.']),
    ('salon', 'demo-booking', 'request_changes', [
        'We run a women\'s salon in Jeddah. We want an app where clients sign in with their phone number, browse '
        'services with prices, choose a stylist, book a time slot, get a reminder before the appointment and pay a '
        'deposit with mada. Budget around 60,000 SAR, launch in 10 weeks. Arabic and English, iOS and Android.']),
    ('rentals', 'demo-listings', 'waiting', [
        'تطبيق لعرض شقق للإيجار في الرياض: بحث وفلاتر حسب الحي والسعر وعدد الغرف، صفحة تفاصيل فيها صور وخريطة، '
        'زر اتصال وواتساب بالمالك، وقائمة المفضلة. الميزانية ١٠٠ ألف ريال، عربي فقط، آيفون وأندرويد.']),
    ('burger', 'demo-food', 'draft', [
        'A burger restaurant app with delivery: menu with meal options, cart, delivery address on a map, live order '
        'tracking and payment with Apple Pay or mada. Budget 90,000 SAR, about 3 months. Arabic and English.']),
]
FOLLOW_UP = 'عربي وإنجليزي، آيفون وأندرويد، والميزانية والمدة مثل ما ذكرت. جهز النموذج الأول.'


# ---- step 1: database ---------------------------------------------------------------------------
def _password(n: int = 14) -> str:
    alphabet = string.ascii_letters + string.digits
    return 'Md-' + ''.join(secrets.choice(alphabet) for _ in range(n))


def _read_accounts() -> dict[str, str]:
    if not ACCOUNTS_FILE.exists():
        return {}
    out = {}
    for line in ACCOUNTS_FILE.read_text(encoding='utf-8').splitlines():
        if '=' in line and not line.startswith('#'):
            k, v = line.split('=', 1)
            out[k.strip()] = v.strip()
    return out


def _write_accounts(new: dict[str, str]) -> None:
    lines = [] if not ACCOUNTS_FILE.exists() else ACCOUNTS_FILE.read_text(encoding='utf-8').splitlines()
    if not lines:
        lines = ['# Mudrik public demo accounts (git-ignored). KEY = email, value = password.',
                 '# Shared at the booth: visitor and reviewer accounts. Private: admin accounts.']
    lines += [f'{k}={v}' for k, v in new.items()]
    ACCOUNTS_FILE.write_text('\n'.join(lines) + '\n', encoding='utf-8')
    os.chmod(ACCOUNTS_FILE, 0o600)


def seed_db() -> int:
    if not os.getenv('DATABASE_URL'):
        sys.exit('Set DATABASE_URL to the database to seed (the public one: Render External Database URL).')
    from sqlalchemy import delete, insert, update

    from backend.db import schema as db
    from backend.db.schema import make_engine
    from backend.schemas import CatalogRow, PastProject
    from backend.services.auth import Accounts
    from backend.services.company import CompanyStore
    from scripts import seed_dev_studio as food

    engine = make_engine()
    companies, accounts = CompanyStore(engine), Accounts(engine)
    existing_ids = set(companies.ids())
    have = {u['email'] for u in accounts.list_users()}
    new_passwords: dict[str, str] = {}

    def ensure_user(email: str, role: str, name: str, company_id: str | None = None) -> None:
        if email in have:
            return
        pw = _password()
        accounts.create_user(email, pw, role, name=name, company_id=company_id)
        have.add(email)
        new_passwords[email] = pw

    for slug, spec in STUDIOS.items():
        if slug not in existing_ids:
            companies.create_company(spec['name'], slug, 'app_maker', status='approved')
        source = f'{LABEL}. Sample catalog'
        with engine.begin() as conn:
            if spec.get('food_catalog'):
                sample = {r['id']: r for r in CompanyStore._sample_catalog()}
                catalog = [CatalogRow.model_validate({**r, **food.OVERRIDES.get(r['id'], {})}).model_dump()
                           for r in sample.values()]
                catalog += [CatalogRow.model_validate(r).model_dump() for r in food.ADDITIONS]
                CompanyStore._write_catalog(conn, slug, catalog)
                known = {r['id'] for r in catalog}
                past = [PastProject.model_validate({'id': i, 'title': t, 'category': c, 'description': t, 'features': f,
                                                    'platforms': ['ios', 'android'], 'actual_hours': h,
                                                    'duration_weeks': w, 'demo_data': True}).model_dump()
                        for i, t, c, _d, f, h, w in food.PAST if c == 'ordering']
                assert all(x in known for pr in past for x in pr['features'])
                conn.execute(delete(db.past_projects).where(db.past_projects.c.company_id == slug))
                for i, pr in enumerate(past):
                    conn.execute(insert(db.past_projects).values(company_id=slug, id=pr['id'], position=i, project=pr))
                source += ' plus food ordering and Saudi integration additions'
            conn.execute(update(db.companies).where(db.companies.c.id == slug).values(
                name=spec['name'], sector='app_maker', sectors=['app_maker'], status='approved',
                catalog_source=source))
        companies.set_context(slug, spec['context'])
        short = slug.removeprefix('demo-')
        ensure_user(f'admin@{short}.{DOMAIN}', 'admin', f'{spec["name"]} admin', slug)
        ensure_user(f'reviewer@{short}.{DOMAIN}', 'reviewer', f'{spec["name"]} reviewer', slug)

    for slug, spec in OFFICES.items():
        if slug not in set(companies.ids()):
            companies.create_company(spec['name'], slug, 'real_estate', status='approved')
        with engine.begin() as conn:
            conn.execute(update(db.companies).where(db.companies.c.id == slug).values(
                name=spec['name'], sector='real_estate', sectors=['real_estate'], status='approved'))
        companies.set_settings(slug, spec['settings'])
        companies.set_context(slug, spec['context'])
        short = slug.removeprefix('demo-')
        ensure_user(f'admin@{short}.{DOMAIN}', 'admin', f'{spec["name"]} admin', slug)
        ensure_user(f'reviewer@{short}.{DOMAIN}', 'reviewer', f'{spec["name"]} reviewer', slug)

    ensure_user(VISITOR, 'client', 'Demo visitor')
    ensure_user(MUDRIK_ADMIN, 'mudrik_admin', 'Mudrik admin')
    if new_passwords:
        _write_accounts(new_passwords)
    print(f'Studios ready: {", ".join([*STUDIOS, *OFFICES])}. New accounts: {len(new_passwords)} '
          f'(passwords in {ACCOUNTS_FILE.name}, not printed). Database: {engine.dialect.name}. '
          'Restart the API so it reads the studios.')
    return 0


# ---- step 2: example projects through the API ---------------------------------------------------
class Api:
    """JSON over HTTP with a bearer token. ``http`` swaps the transport (tests pass a TestClient)."""

    def __init__(self, base: str, http=None) -> None:
        self.base, self.token, self.http = base.rstrip('/'), None, http

    def call(self, method: str, path: str, body: dict | None = None) -> dict | list:
        headers = {'Content-Type': 'application/json'}
        if self.token:
            headers['Authorization'] = f'Bearer {self.token}'
        if self.http is not None:
            r = self.http.request(method, path, json=body, headers=headers)
            if r.status_code >= 300:
                raise RuntimeError(f'{method} {path} -> {r.status_code}: {r.text[:300]}')
            return r.json()
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(self.base + path, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=180) as r:
                return json.loads(r.read() or b'null')
        except urllib.error.HTTPError as e:
            detail = e.read().decode(errors='replace')[:300]
            raise RuntimeError(f'{method} {path} -> {e.code}: {detail}') from None

    def login(self, email: str, password: str) -> None:
        self.token = None
        self.token = self.call('POST', '/auth/login', {'email': email, 'password': password})['token']


def _build(api: Api, studio: str, messages: list[str]) -> dict:
    session = api.call('POST', '/sessions/intake', {'studio': studio})
    sid, queue = session['id'], list(messages)
    for _ in range(5):
        text = queue.pop(0) if queue else FOLLOW_UP
        body = api.call('POST', f'/sessions/{sid}/messages', {'text': text})
        if body.get('route') == 'not_configured':
            raise RuntimeError('The API has no LLM provider configured')
        if body.get('route') == 'generated' and body.get('spec'):
            return body
    raise RuntimeError(f'No prototype after 5 messages (last route {body.get("route")}: {body.get("reply", "")[:120]})')


def _villa(client: Api, slug: str, final: str, message: str, look: str | None, key: str) -> dict:
    brief = client.call('POST', '/briefs', {'studio': slug})
    view = client.call('POST', f"/briefs/{brief['id']}/messages", {'text': message, 'expected_version': None})
    if view['state'] != 'editing':
        raise RuntimeError(f"{key}: the brief still asks questions (state {view['state']})")
    if look:
        view = client.call('POST', f"/briefs/{brief['id']}/design", {'design': look, 'expected_version': view['version']})
    if final == 'waiting':
        client.call('POST', f"/briefs/{brief['id']}/submit", {'expected_version': view['version'], 'reviewed': True})
    print(f"{key}: villa brief, {view['board']['total_m2']} m2, {view['board']['house']['design']} look, "
          f"{'sent to the ' + slug + ' inbox' if final == 'waiting' else 'left to edit'}")
    return view


def reset(base: str | None, http=None) -> int:
    """Delete the shared visitor's projects and what was sent from them, then (with --api) build them again."""
    if not os.getenv('DATABASE_URL'):
        sys.exit('Set DATABASE_URL to the database to reset (the public one: Render External Database URL).')
    from sqlalchemy import delete, select

    from backend.db import schema as db
    from backend.db.schema import make_engine

    engine = make_engine()
    with engine.begin() as conn:
        uid = conn.execute(select(db.users.c.id).where(db.users.c.email == VISITOR)).scalar()
        if uid is None:
            sys.exit(f'{VISITOR} does not exist: run the db step first.')
        sids = conn.execute(select(db.sessions.c.id).where(db.sessions.c.client_id == uid)).scalars().all()
        for table in (db.re_uploads, db.submissions, db.messages, db.spec_versions):
            conn.execute(delete(table).where(table.c.session_id.in_(sids)))
        conn.execute(delete(db.sessions).where(db.sessions.c.id.in_(sids)))
    print(f'{VISITOR}: {len(sids)} projects deleted.')
    return seed_projects(base, http) if base else 0


def seed_projects(base: str, http=None) -> int:
    creds = _read_accounts()
    if VISITOR not in creds:
        sys.exit(f'{VISITOR} is not in {ACCOUNTS_FILE.name}: run the db step first.')
    client, studio = Api(base, http), Api(base, http)
    client.login(VISITOR, creds[VISITOR])
    mine = client.call('GET', '/me/sessions')
    if mine:
        print(f'{VISITOR} already has {len(mine)} projects: skipped.')
        return 0
    for key, slug, final, message, look in VILLAS:
        _villa(client, slug, final, message, look, key)
    for key, slug, final, messages in PROJECTS:
        t0 = time.perf_counter()
        view = _build(client, slug, messages)
        sid = view['id']
        spec = view['spec']
        print(f'{key}: prototype v{view["version"]}, {len(spec["features"])} features, '
              f'{len(spec["screens"])} screens, {time.perf_counter() - t0:.0f} s')
        if final == 'draft':
            continue
        current = client.call('GET', f'/sessions/{sid}')
        if current.get('pending'):
            print(f'{key}: pending proposal, left as draft')
            continue
        client.call('POST', f'/sessions/{sid}/submit', {'expected_version': current['version'], 'reviewed': True})
        if final == 'waiting':
            print(f'{key}: submitted, waiting in the {slug} inbox')
            continue
        short = slug.removeprefix('demo-')
        reviewer = f'reviewer@{short}.{DOMAIN}'
        studio.login(reviewer, creds[reviewer])
        sub = next(s for s in studio.call('GET', '/company/submissions') if s.get('session_id') == sid)
        studio.call('POST', f'/company/submissions/{sub["id"]}/start')
        if final == 'approve':
            studio.call('POST', f'/company/submissions/{sub["id"]}/decision', {
                'decision': 'approve', 'reason': 'Clear scope and it fits our catalog. We will send the contract.',
                'comments': [{'target_type': 'general', 'text': 'Approved as sent. Kickoff after the contract.'}]})
        else:
            included = [f for f in spec['features'] if f.get('status') == 'included']
            comments = [{'target_type': 'general', 'text': 'Nice brief. Two changes before we can quote it.'}]
            if included:
                comments.append({'target_type': 'feature', 'target_id': included[0]['id'],
                                 'text': 'Please confirm whether this is needed in the first release.'})
            if spec['screens']:
                comments.append({'target_type': 'screen', 'target_id': spec['screens'][0]['id'],
                                 'text': 'Add the salon working hours on this screen.'})
            studio.call('POST', f'/company/submissions/{sub["id"]}/decision', {
                'decision': 'request_changes', 'reason': 'Please answer the pinned comments.', 'comments': comments})
        print(f'{key}: submitted and {final.replace("_", " ")} by {reviewer}')
    return 0


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description='Seed the public demo: studios and accounts, then example projects.')
    sub = p.add_subparsers(dest='step', required=True)
    sub.add_parser('db', help='studios, catalogs, AI context and accounts (needs DATABASE_URL)')
    pr = sub.add_parser('projects', help='example projects through the API')
    pr.add_argument('--api', required=True, help='API base URL, e.g. https://mudrik-api.onrender.com')
    rs = sub.add_parser('reset', help="delete the visitor's projects (needs DATABASE_URL), then rebuild them with --api")
    rs.add_argument('--api', help='API base URL; without it the projects are only deleted')
    args = p.parse_args(argv)
    if args.step == 'db':
        return seed_db()
    return seed_projects(args.api) if args.step == 'projects' else reset(args.api)


if __name__ == '__main__':
    sys.exit(main())
