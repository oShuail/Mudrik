-- 6.2 / 6.3 Postgres draft for the company side. Runtime still uses the in-memory stores
-- (backend/services/company.py, backend/services/proposals.py); this mirrors them for the Postgres
-- repository. Tenant isolation: every company_* table carries company_id and every API query filters
-- on the signed-in reviewer's company_id (and RLS can enforce the same rule in the database).

CREATE TABLE companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sectors TEXT[] NOT NULL DEFAULT '{app_maker}',          -- app_maker, real_estate (real estate plan R6.1)
  profile JSONB NOT NULL,                                  -- CompanyProfile
  catalog_source TEXT NOT NULL DEFAULT ''
);

CREATE TABLE company_users (
  email TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  password_hash BYTEA NOT NULL,                            -- pbkdf2-sha256, per-user salt
  password_salt BYTEA NOT NULL,
  role TEXT NOT NULL DEFAULT 'reviewer' CHECK (role IN ('reviewer', 'admin'))
);

CREATE TABLE catalog_rows (
  company_id TEXT NOT NULL REFERENCES companies(id),
  id TEXT NOT NULL,
  row JSONB NOT NULL,                                      -- CatalogRow
  PRIMARY KEY (company_id, id)
);

CREATE TABLE rates (
  company_id TEXT NOT NULL REFERENCES companies(id),
  role TEXT NOT NULL,
  hourly_rate_sar NUMERIC NOT NULL CHECK (hourly_rate_sar > 0),
  PRIMARY KEY (company_id, role)
);

CREATE TABLE past_projects (
  company_id TEXT NOT NULL REFERENCES companies(id),
  id TEXT NOT NULL,
  project JSONB NOT NULL,                                  -- PastProject
  PRIMARY KEY (company_id, id)
);

-- Immutable snapshot of one spec version, taken when the client sends the proposal (6.1).
CREATE TABLE submissions (
  id UUID PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES sessions(id),
  company_id TEXT NOT NULL REFERENCES companies(id),
  sector TEXT NOT NULL DEFAULT 'app_maker' CHECK (sector IN ('app_maker', 'real_estate')),
  version INTEGER NOT NULL,
  spec JSONB NOT NULL,
  scope JSONB NOT NULL,
  similar_projects JSONB NOT NULL DEFAULT '[]',
  status TEXT NOT NULL CHECK (status IN ('submitted','in_review','approved','changes_requested','declined','withdrawn')),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  review_started_at TIMESTAMPTZ,
  withdrawn_at TIMESTAMPTZ,
  FOREIGN KEY (session_id, version) REFERENCES spec_versions(session_id, version)
);
CREATE INDEX submissions_inbox ON submissions (company_id, sector, submitted_at DESC);

CREATE TABLE decisions (
  submission_id UUID PRIMARY KEY REFERENCES submissions(id),
  decision TEXT NOT NULL CHECK (decision IN ('approve','request_changes','decline')),
  reason TEXT NOT NULL DEFAULT '',
  decided_by TEXT NOT NULL REFERENCES company_users(email),
  decided_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE review_comments (
  id BIGSERIAL PRIMARY KEY,
  submission_id UUID NOT NULL REFERENCES submissions(id),
  target_type TEXT NOT NULL CHECK (target_type IN ('feature','screen','general')),
  target_id TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES company_users(email),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Every reviewer override of an estimate, with the original: future training data (6.2 tip).
CREATE TABLE estimate_overrides (
  id BIGSERIAL PRIMARY KEY,
  submission_id UUID NOT NULL REFERENCES submissions(id),
  original JSONB NOT NULL,
  sar_min NUMERIC NOT NULL,
  sar_max NUMERIC NOT NULL,
  reason TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES company_users(email),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
