"""6.3 basic platform security: studio (company) sign-in and tenant checks.

Scope, on purpose small: company reviewers sign in with an email and password and get a signed
bearer token; every /company/* route checks it and only returns that company's data. Clients do
not sign in: a client's session id (a random UUID) is the capability for their own project.

Accounts come from the environment, never from Git:
  MUDRIK_COMPANY_USERS="email:password:company_id[;email:password:company_id...]"
  MUDRIK_SECRET=<long random string>   (token signing key; random per process if unset)
Outside production (MUDRIK_ENV != "production") and with no accounts configured, one local demo
account is enabled: studio@demo.sa with password MUDRIK_DEMO_PASSWORD (default "mudrik-demo").
In production with no accounts configured, nobody can sign in (deny by default).
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from dataclasses import dataclass

TOKEN_TTL_S = 12 * 3600
DEMO_EMAIL = 'studio@demo.sa'
DEMO_COMPANY = 'demo-studio'


class AuthError(Exception):
    """401: missing, invalid or expired credentials."""


class Forbidden(Exception):
    """403: signed in, but not allowed to see this company's data."""


@dataclass(frozen=True)
class Principal:
    email: str
    company_id: str
    role: str = 'reviewer'


def _hash(password: str, salt: bytes) -> bytes:
    return hashlib.pbkdf2_hmac('sha256', password.encode(), salt, 200_000)


class Accounts:
    def __init__(self, env: dict[str, str] | None = None) -> None:
        env = dict(os.environ if env is None else env)
        self.secret = (env.get('MUDRIK_SECRET') or secrets.token_hex(32)).encode()
        self.production = env.get('MUDRIK_ENV', '').lower() == 'production'
        self._users: dict[str, tuple[bytes, bytes, str]] = {}
        spec = env.get('MUDRIK_COMPANY_USERS', '').strip()
        for entry in filter(None, (e.strip() for e in spec.split(';'))):
            email, password, company = (part.strip() for part in entry.split(':', 2))
            self._add(email, password, company)
        if not self._users and not self.production:
            self._add(DEMO_EMAIL, env.get('MUDRIK_DEMO_PASSWORD', 'mudrik-demo'), DEMO_COMPANY)
        self.demo_account = DEMO_EMAIL in self._users and not spec

    def _add(self, email: str, password: str, company: str) -> None:
        if not (email and password and company):
            raise ValueError('MUDRIK_COMPANY_USERS entries need email:password:company_id')
        salt = secrets.token_bytes(16)
        self._users[email.lower()] = (salt, _hash(password, salt), company)

    # ---- sign in ------------------------------------------------------------------------------
    def login(self, email: str, password: str) -> tuple[str, Principal]:
        user = self._users.get(email.strip().lower())
        # Hash even for unknown emails so timing does not reveal which emails exist.
        salt, digest, company = user or (b'0' * 16, b'', '')
        ok = hmac.compare_digest(_hash(password, salt), digest) and user is not None
        if not ok:
            raise AuthError('Wrong email or password')
        principal = Principal(email=email.strip().lower(), company_id=company)
        return self._sign(principal), principal

    # ---- tokens -------------------------------------------------------------------------------
    def _sign(self, p: Principal) -> str:
        body = base64.urlsafe_b64encode(json.dumps(
            {'e': p.email, 'c': p.company_id, 'r': p.role, 'x': int(time.time()) + TOKEN_TTL_S}).encode()).decode()
        mac = hmac.new(self.secret, body.encode(), hashlib.sha256).hexdigest()
        return f'{body}.{mac}'

    def verify(self, authorization: str | None) -> Principal:
        if not authorization or not authorization.startswith('Bearer '):
            raise AuthError('Sign in as a studio reviewer')
        token = authorization[7:].strip()
        body, _, mac = token.rpartition('.')
        expected = hmac.new(self.secret, body.encode(), hashlib.sha256).hexdigest()
        if not body or not hmac.compare_digest(mac, expected):
            raise AuthError('Invalid sign-in token')
        data = json.loads(base64.urlsafe_b64decode(body))
        if data['x'] < time.time():
            raise AuthError('Sign-in expired')
        return Principal(email=data['e'], company_id=data['c'], role=data['r'])


def authorize_company(principal: Principal, company_id: str) -> None:
    """Tenant isolation: a reviewer only reaches their own company's data."""
    if principal.company_id != company_id:
        raise Forbidden('This belongs to another company')
