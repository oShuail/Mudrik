"""Mudrik's own database: users, studios, their catalogs, client sessions, spec versions and
submissions. Postgres (Supabase) in production through DATABASE_URL; a local SQLite file when it is
not set, so a laptop run keeps its data between restarts too.

On Postgres every table lives in the private schema ``mudrik`` (not exposed by Supabase's REST API)
with row level security turned on and no policies: only the backend's own database user reaches it.
"""
from __future__ import annotations

import os
from pathlib import Path

from sqlalchemy import (JSON, Column, Float, ForeignKey, Integer, LargeBinary, MetaData, String, Table, Text, create_engine,
                        event, text)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.engine import Engine

SCHEMA = 'mudrik'
ROOT = Path(__file__).resolve().parents[2]
LOCAL_DB = ROOT / 'data' / 'local' / 'mudrik.db'  # data/local/ is git-ignored

Json = JSON().with_variant(JSONB(), 'postgresql')
meta = MetaData(schema=SCHEMA)


def _now_col(name='created_at'):
    return Column(name, String(40), nullable=False)


companies = Table(
    'companies', meta,
    Column('id', String(64), primary_key=True),
    Column('slug', String(64), nullable=False, unique=True),
    Column('name', String(200), nullable=False),
    Column('sectors', Json, nullable=False),  # kept for older rows; a company has exactly one ``sector``
    Column('profile', Json, nullable=False),
    Column('catalog_source', Text, nullable=False, default=''),
    _now_col(),
    # Added after the first release (init_db adds them to existing databases):
    Column('sector', String(30), nullable=True),       # app_maker (real_estate later)
    Column('status', String(20), nullable=True),       # pending, approved, rejected (Mudrik admins decide)
    Column('context', Json, nullable=True),            # what the company can and cannot do, for the AI chat
    Column('application', Json, nullable=True),        # what the company sent when it applied
    Column('review', Json, nullable=True),             # Mudrik admin decision: by, at, reason
    Column('settings', Json, nullable=True),           # design office: design fee and services (real estate)
)

users = Table(
    'users', meta,
    Column('id', String(36), primary_key=True),
    Column('email', String(200), nullable=False, unique=True),
    Column('name', String(200), nullable=False, default=''),
    Column('role', String(20), nullable=False),  # client, reviewer, admin (company), mudrik_admin (platform)
    Column('company_id', String(64), ForeignKey(f'{SCHEMA}.companies.id'), nullable=True),
    Column('password_hash', String(128), nullable=False),
    Column('password_salt', String(64), nullable=False),
    _now_col(),
)

catalog_rows = Table(
    'catalog_rows', meta,
    Column('company_id', String(64), ForeignKey(f'{SCHEMA}.companies.id'), primary_key=True),
    Column('id', String(100), primary_key=True),
    Column('position', Integer, nullable=False),
    Column('row', Json, nullable=False),
)

rates = Table(
    'rates', meta,
    Column('company_id', String(64), ForeignKey(f'{SCHEMA}.companies.id'), primary_key=True),
    Column('role', String(60), primary_key=True),
    Column('position', Integer, nullable=False),
    Column('hourly_rate_sar', Float, nullable=False),
)

past_projects = Table(
    'past_projects', meta,
    Column('company_id', String(64), ForeignKey(f'{SCHEMA}.companies.id'), primary_key=True),
    Column('id', String(64), primary_key=True),
    Column('position', Integer, nullable=False),
    Column('project', Json, nullable=False),
)

sessions = Table(
    'sessions', meta,
    Column('id', String(36), primary_key=True),
    Column('client_id', String(36), ForeignKey(f'{SCHEMA}.users.id'), nullable=True),
    Column('company_id', String(64), ForeignKey(f'{SCHEMA}.companies.id'), nullable=True),
    Column('state', String(30), nullable=False),
    Column('mode', String(10), nullable=False),
    Column('sector', String(30), nullable=True),  # app_maker (App Spec) or real_estate (Brief Spec); NULL = app_maker
    Column('pending', Json, nullable=True),
    Column('candidate', Json, nullable=True),
    _now_col(),
    Column('updated_at', String(40), nullable=False),
)

spec_versions = Table(
    'spec_versions', meta,
    Column('session_id', String(36), ForeignKey(f'{SCHEMA}.sessions.id'), primary_key=True),
    Column('version', Integer, primary_key=True),
    Column('spec', Json, nullable=False),
    Column('parent_version', Integer, nullable=True),
    Column('undo_to', Integer, nullable=True),
    Column('restored_from', Integer, nullable=True),
    Column('change_summary', Text, nullable=False),
    Column('change_type', String(30), nullable=False),
    Column('created_by', String(30), nullable=False),
    _now_col(),
)

messages = Table(
    'messages', meta,
    Column('session_id', String(36), ForeignKey(f'{SCHEMA}.sessions.id'), primary_key=True),
    Column('id', Integer, primary_key=True, autoincrement=False),
    Column('role', String(20), nullable=False),
    Column('text', Text, nullable=False),
    Column('selected_component_id', String(100), nullable=True),
    Column('extra', Json, nullable=False),
    _now_col(),
)

submissions = Table(
    'submissions', meta,
    Column('id', String(36), primary_key=True),
    Column('session_id', String(36), ForeignKey(f'{SCHEMA}.sessions.id'), nullable=False),
    Column('company_id', String(64), ForeignKey(f'{SCHEMA}.companies.id'), nullable=False),
    Column('sector', String(30), nullable=False),
    Column('version', Integer, nullable=False),
    Column('status', String(30), nullable=False),
    Column('data', Json, nullable=False),  # spec, scope, history, similar projects, decision, comments, overrides
    Column('submitted_at', String(40), nullable=False),
)

re_uploads = Table(
    're_uploads', meta,  # RE-R4: the plot sketch and photos of houses the client likes (display only)
    Column('id', String(36), primary_key=True),
    Column('session_id', String(36), ForeignKey(f'{SCHEMA}.sessions.id'), nullable=False),
    Column('kind', String(10), nullable=False),
    Column('name', String(200), nullable=False),
    Column('content_type', String(60), nullable=False),
    Column('size', Integer, nullable=False),
    Column('data', LargeBinary, nullable=False),
    _now_col(),
)

company_clients = Table(
    'company_clients', meta,  # a company's own record of a client: access ended or active, and a note
    Column('company_id', String(64), ForeignKey(f'{SCHEMA}.companies.id'), primary_key=True),
    Column('client_id', String(36), ForeignKey(f'{SCHEMA}.users.id'), primary_key=True),
    Column('access', String(10), nullable=False),  # active, ended
    Column('note', Text, nullable=False, default=''),
    Column('changed_by', String(200), nullable=False, default=''),
    Column('changed_at', String(40), nullable=False),
)

portfolio = Table(
    'portfolio', meta,  # a design office's own villas (its work): shown to clients, used for the concept
    Column('company_id', String(64), ForeignKey(f'{SCHEMA}.companies.id'), primary_key=True),
    Column('id', String(64), primary_key=True),
    Column('position', Integer, nullable=False),
    Column('item', Json, nullable=False),
    Column('image', LargeBinary, nullable=True),
    Column('image_type', String(60), nullable=True),
)

app_secrets = Table(
    'app_secrets', meta,
    Column('name', String(60), primary_key=True),
    Column('value', String(200), nullable=False),
)

TABLES = [companies, users, catalog_rows, rates, past_projects, sessions, spec_versions, messages, submissions,
          re_uploads, company_clients, portfolio, app_secrets]


def database_url() -> str:
    url = os.getenv('DATABASE_URL', '').strip()
    if not url:
        if os.getenv('MUDRIK_ENV', '').lower() == 'production':
            raise RuntimeError('DATABASE_URL is required in production')
        LOCAL_DB.parent.mkdir(parents=True, exist_ok=True)
        return f'sqlite:///{LOCAL_DB.as_posix()}'
    # Supabase shows postgres:// or postgresql:// URLs; SQLAlchemy needs the psycopg driver named.
    for prefix in ('postgres://', 'postgresql://'):
        if url.startswith(prefix):
            return 'postgresql+psycopg://' + url[len(prefix):]
    return url


def make_engine(url: str | None = None) -> Engine:
    url = url or database_url()
    if url.startswith('sqlite'):
        engine = create_engine(url, connect_args={'check_same_thread': False}, future=True)
        engine = engine.execution_options(schema_translate_map={SCHEMA: None})

        @event.listens_for(engine.engine, 'connect')
        def _fk_on(dbapi_conn, _):
            dbapi_conn.execute('PRAGMA foreign_keys=ON')
            dbapi_conn.execute('PRAGMA journal_mode=WAL')
    else:
        # prepare_threshold=None: no server-side prepared statements, so Supabase's poolers work too.
        engine = create_engine(url, pool_pre_ping=True, pool_size=5, max_overflow=5, future=True,
                               connect_args={'prepare_threshold': None})
    init_db(engine)
    return engine


ADDED_COLUMNS = {'companies': ['sector', 'status', 'context', 'application', 'review', 'settings'],
                 'sessions': ['sector']}


def init_db(engine: Engine) -> None:
    """Create missing tables and add columns introduced later (never drops anything). On Postgres:
    the private schema and RLS too."""
    from sqlalchemy import inspect
    postgres = engine.dialect.name == 'postgresql'
    with engine.begin() as conn:
        if postgres:
            conn.execute(text(f'CREATE SCHEMA IF NOT EXISTS {SCHEMA}'))
        meta.create_all(conn, checkfirst=True)
        prefix = f'{SCHEMA}.' if postgres else ''
        for table, names in ADDED_COLUMNS.items():
            have = {c['name'] for c in inspect(conn).get_columns(table, schema=SCHEMA if postgres else None)}
            for name in names:
                if name not in have:
                    col = meta.tables[f'{SCHEMA}.{table}'].c[name]
                    kind = col.type.compile(dialect=engine.dialect)
                    conn.execute(text(f'ALTER TABLE {prefix}{table} ADD COLUMN {name} {kind}'))
        # Companies made before sectors and approval existed: their first sector, already approved.
        for cid, sectors, sector, status in conn.execute(text(
                f'SELECT id, sectors, sector, status FROM {prefix}companies')).all():
            if sector is None or status is None:
                first = (sectors if isinstance(sectors, list) else __import__('json').loads(sectors or '[]')) or ['app_maker']
                conn.execute(text(f'UPDATE {prefix}companies SET sector = :s, status = COALESCE(status, :st) WHERE id = :i'),
                             {'s': sector or first[0], 'st': 'approved', 'i': cid})
        if postgres:
            for t in TABLES:
                conn.execute(text(f'ALTER TABLE {SCHEMA}.{t.name} ENABLE ROW LEVEL SECURITY'))
