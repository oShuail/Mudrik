"""Create a company (accepted at once) and its admin account, made by the Mudrik team. Companies can
also apply from the app (/register-company) and wait for a Mudrik admin. The studio starts from the sample catalog, rates and past projects in
data/demo_company, labelled as samples; its admin edits or replaces them from the dashboard.

Uses the same database as the API (DATABASE_URL, or the local SQLite file when it is not set).
Run from the repo root:

    python -m scripts.create_studio --name "Riyadh Apps" --slug riyadh-apps --email admin@riyadhapps.sa
    python -m scripts.create_studio --add-user --slug riyadh-apps --email pm@riyadhapps.sa --role reviewer

The password is asked for without echo (or read from MUDRIK_NEW_PASSWORD for scripted runs).
"""
from __future__ import annotations

import argparse
import getpass
import os
import sys

from backend.settings import load_env_file

load_env_file()

from backend.db.schema import make_engine  # noqa: E402
from backend.services.auth import AccountError, Accounts  # noqa: E402
from backend.services.company import CompanyStore  # noqa: E402


def _password() -> str:
    pw = os.getenv('MUDRIK_NEW_PASSWORD')
    if pw:
        return pw
    pw = getpass.getpass('Password for the new account (8+ characters): ')
    if pw != getpass.getpass('Repeat it: '):
        sys.exit('The two passwords differ.')
    return pw


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description='Create a Mudrik studio and its admin, or add a user to a studio.')
    p.add_argument('--name', help='Studio name shown to clients (new studio only)')
    p.add_argument('--slug', required=True, help='Link name: /start/<slug> (lowercase, digits, dashes)')
    p.add_argument('--email', required=True)
    p.add_argument('--sector', choices=['app_maker'], default='app_maker',
                   help='One sector per company; only app_maker for now (real estate later)')
    p.add_argument('--add-user', action='store_true', help='Add a user to an existing studio')
    p.add_argument('--role', choices=['admin', 'reviewer'], default='admin')
    args = p.parse_args(argv)

    engine = make_engine()
    companies, accounts = CompanyStore(engine), Accounts(engine)
    if args.add_user:
        company_id = companies.by_slug(args.slug)['id']
    else:
        if not args.name:
            p.error('--name is required for a new studio')
        try:
            company_id = companies.create_company(args.name, args.slug, args.sector)
        except ValueError as exc:
            sys.exit(str(exc))
    try:
        who = accounts.create_user(args.email, _password(), args.role, company_id=company_id)
    except AccountError as exc:
        sys.exit(str(exc))
    print(f'Studio "{companies.get(company_id)["name"]}" ({company_id}), {who.role} {who.email}. '
          f'Database: {engine.dialect.name}. Client link: /start/{company_id}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
