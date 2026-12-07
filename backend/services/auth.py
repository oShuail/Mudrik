"""Platform accounts (build spec section 5). Clients sign up themselves. A company applies with its
first admin account (``POST /companies/apply``) and waits for a Mudrik admin to accept it; the team
can also create companies with ``python -m scripts.create_studio``. Mudrik admins run the platform
dashboard; the first one is made with ``python -m scripts.create_mudrik_admin``.

Passwords: PBKDF2-SHA256, 200k rounds, per-user salt. Sign-in returns an HMAC-signed bearer token
(7 days) carrying the user id, role and studio. Signing key: MUDRIK_SECRET; outside production, when
it is not set, a random key is generated once and kept in the database so tokens survive restarts.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import insert, select
from sqlalchemy.exc import IntegrityError

from backend.db import schema as db

TOKEN_TTL_S = 7 * 24 * 3600
ROLES = ('client', 'reviewer', 'admin', 'mudrik_admin')
NO_COMPANY = ('client', 'mudrik_admin')
EMAIL = re.compile(r'^[^@\s]+@[^@\s]+\.[^@\s]+$')


class AuthError(Exception):
    """401: missing, invalid or expired credentials."""


class Forbidden(Exception):
    """403: signed in, but this role cannot do that."""


class AccountError(ValueError):
    """422: bad sign-up data (email taken, weak password)."""


@dataclass(frozen=True)
class Principal:
    user_id: str
    email: str
    role: str
    company_id: str | None = None
    name: str = ''

    @property
    def is_studio(self) -> bool:
        return self.role in ('reviewer', 'admin') and self.company_id is not None

    @property
    def is_mudrik(self) -> bool:
        return self.role == 'mudrik_admin'


def _hash(password: str, salt: bytes) -> bytes:
    return hashlib.pbkdf2_hmac('sha256', password.encode(), salt, 200_000)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


class Accounts:
    def __init__(self, engine, secret: str | None = None) -> None:
        self.engine = engine
        self.production = os.getenv('MUDRIK_ENV', '').lower() == 'production'
        self.secret = (secret or os.getenv('MUDRIK_SECRET') or self._stored_secret()).encode()

    def _stored_secret(self) -> str:
        if self.production:
            raise RuntimeError('MUDRIK_SECRET is required in production')
        with self.engine.begin() as conn:
            value = conn.execute(select(db.app_secrets.c.value).where(db.app_secrets.c.name == 'token_key')).scalar()
            if value is None:
                value = secrets.token_hex(32)
                conn.execute(insert(db.app_secrets).values(name='token_key', value=value))
        return value

    # ---- accounts -------------------------------------------------------------------------------
    def create_user(self, email: str, password: str, role: str, name: str = '', company_id: str | None = None) -> Principal:
        email = email.strip().lower()
        if not EMAIL.match(email):
            raise AccountError('Enter a valid email address')
        if len(password) < 8:
            raise AccountError('Use a password of at least 8 characters')
        if role not in ROLES or (role in NO_COMPANY) == (company_id is not None):
            raise AccountError('Company accounts need a company; client and Mudrik admin accounts have none')
        salt = secrets.token_bytes(16)
        uid = str(uuid4())
        try:
            with self.engine.begin() as conn:
                conn.execute(insert(db.users).values(
                    id=uid, email=email, name=name.strip()[:200], role=role, company_id=company_id,
                    password_hash=_hash(password, salt).hex(), password_salt=salt.hex(), created_at=_now()))
        except IntegrityError:
            raise AccountError('An account with this email already exists') from None
        return Principal(uid, email, role, company_id, name.strip())

    def signup_client(self, email: str, password: str, name: str = '') -> tuple[str, Principal]:
        who = self.create_user(email, password, 'client', name)
        return self._sign(who), who

    def login(self, email: str, password: str) -> tuple[str, Principal]:
        with self.engine.connect() as conn:
            row = conn.execute(select(db.users).where(db.users.c.email == email.strip().lower())).mappings().first()
        # Hash even for unknown emails so timing does not reveal which emails exist.
        salt = bytes.fromhex(row['password_salt']) if row else b'0' * 16
        ok = hmac.compare_digest(_hash(password, salt).hex(), row['password_hash'] if row else '')
        if not (row and ok):
            raise AuthError('Wrong email or password')
        who = Principal(row['id'], row['email'], row['role'], row['company_id'], row['name'])
        return self._sign(who), who

    # ---- tokens ---------------------------------------------------------------------------------
    def _sign(self, p: Principal) -> str:
        body = base64.urlsafe_b64encode(json.dumps(
            {'u': p.user_id, 'e': p.email, 'r': p.role, 'c': p.company_id, 'n': p.name,
             'x': int(time.time()) + TOKEN_TTL_S}).encode()).decode()
        mac = hmac.new(self.secret, body.encode(), hashlib.sha256).hexdigest()
        return f'{body}.{mac}'

    def verify(self, authorization: str | None) -> Principal:
        if not authorization or not authorization.startswith('Bearer '):
            raise AuthError('Sign in first')
        body, _, mac = authorization[7:].strip().rpartition('.')
        expected = hmac.new(self.secret, body.encode(), hashlib.sha256).hexdigest()
        if not body or not hmac.compare_digest(mac, expected):
            raise AuthError('Invalid sign-in token')
        data = json.loads(base64.urlsafe_b64decode(body))
        if data['x'] < time.time():
            raise AuthError('Sign-in expired')
        return Principal(data['u'], data['e'], data['r'], data['c'], data.get('n', ''))


    def list_users(self, company_id: str | None = None, role: str | None = None) -> list[dict]:
        q = select(db.users.c.id, db.users.c.email, db.users.c.name, db.users.c.role, db.users.c.company_id,
                   db.users.c.created_at)
        if company_id is not None:
            q = q.where(db.users.c.company_id == company_id)
        if role is not None:
            q = q.where(db.users.c.role == role)
        with self.engine.connect() as conn:
            return [dict(r) for r in conn.execute(q.order_by(db.users.c.created_at)).mappings()]


def authorize_company(principal: Principal, company_id: str) -> None:
    """Tenant isolation: a studio user only reaches their own studio's data."""
    if not principal.is_studio or principal.company_id != company_id:
        raise Forbidden('This belongs to another studio')
