"""Create a Mudrik admin: the platform team that accepts or rejects companies (dashboard /admin).
Run once for the first admin; after that, admins add each other from the dashboard.

    python -m scripts.create_mudrik_admin --email you@example.com --name "Omar"

The password is asked for without echo (or read from MUDRIK_NEW_PASSWORD).
"""
from __future__ import annotations

import argparse
import sys

from backend.settings import load_env_file

load_env_file()

from backend.db.schema import make_engine  # noqa: E402
from backend.services.auth import AccountError, Accounts  # noqa: E402
from scripts.create_studio import _password  # noqa: E402


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description='Create a Mudrik platform admin.')
    p.add_argument('--email', required=True)
    p.add_argument('--name', default='')
    args = p.parse_args(argv)
    engine = make_engine()
    try:
        who = Accounts(engine).create_user(args.email, _password(), 'mudrik_admin', args.name)
    except AccountError as exc:
        sys.exit(str(exc))
    print(f'Mudrik admin {who.email} created ({engine.dialect.name}). Sign in, then open /admin.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
