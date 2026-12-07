"""Create or refresh "Mudrik Dev Office": the team's test engineering design office for the real estate
side. It takes villa briefs in Riyadh; its design fee (3% of the build cost) and its description are the
team's own test values, labelled as such, not a real office's prices.

Run from the repo root (uses DATABASE_URL from .env, like the API). Safe to run again.

    python -m scripts.seed_dev_office

Fixed test sign-in (team use only; change it or delete the office before a public deployment):
    email office@mudrik.studio   password MudrikDev2026
Client link: /start/mudrik-dev-office
"""
from __future__ import annotations

import argparse
import sys

from backend.settings import load_env_file

load_env_file()

from backend.db.schema import make_engine  # noqa: E402
from backend.services.auth import AccountError, Accounts  # noqa: E402
from backend.services.company import CompanyStore  # noqa: E402

SLUG, NAME = 'mudrik-dev-office', 'Mudrik Dev Office'
DEV_EMAIL, DEV_PASSWORD = 'office@mudrik.studio', 'MudrikDev2026'  # test account, see the docstring
SETTINGS = {'design_fee': {'method': 'percent_of_build', 'rate': 3.0},
            'services': 'Team test values: villa needs brief, concept design, permit drawings, supervision (Riyadh).'}
CONTEXT = {
    'summary': ('Mudrik Dev Office is the team\'s test engineering design office in Riyadh. It designs single-family '
                'villas: it starts from the client\'s needs brief and the preliminary massing preview, then does the '
                'concept, the engineering drawings and the building permit.'),
    'can_do': ['Single-family villas in Riyadh, one plot', 'Villas with a basement, an upper annex and a lift',
               'Separate men\'s and women\'s majlis, a ground-floor room for elderly parents',
               'Standard and premium finishes'],
    'cannot_do': ['Apartment buildings and commercial buildings', 'Plots outside Riyadh',
                  'Interior design and furniture', 'Selling or financing the house'],
    'notes': 'Design fee: 3% of the construction cost (team test value). The office confirms every number at the first meeting.',
}


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description='Create or refresh Mudrik Dev Office (real estate).')
    p.add_argument('--email', default=DEV_EMAIL)
    p.add_argument('--password', default=DEV_PASSWORD)
    args = p.parse_args(argv)
    engine = make_engine()
    companies, accounts = CompanyStore(engine), Accounts(engine)
    created = SLUG not in companies.ids()
    if created:
        companies.create_company(NAME, SLUG, 'real_estate', status='approved')
    companies.set_settings(SLUG, SETTINGS)
    companies.set_context(SLUG, CONTEXT)
    have = {u['email'] for u in accounts.list_users(company_id=SLUG)}
    if args.email.lower() not in have:
        try:
            accounts.create_user(args.email, args.password, 'admin', name='Dev office admin', company_id=SLUG)
        except AccountError as exc:
            sys.exit(f'{exc} (that email belongs to another account)')
        login = f'Sign in: {args.email} / {args.password}'
    else:
        login = f'Sign in: {args.email} (existing account, password unchanged)'
    print(f"{NAME} {'created' if created else 'updated'}: design fee 3% of build cost (test value), AI context set. "
          f'{login}. Database: {engine.dialect.name}. Client link: http://localhost:3000/start/{SLUG}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
