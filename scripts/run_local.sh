#!/usr/bin/env bash
# 6.3: one command from a fresh clone to a running app on macOS / Linux.
# Run from the repo root:  bash scripts/run_local.sh        (--dev for hot reload, --skip-install to reuse deps)
set -euo pipefail
cd "$(dirname "$0")/.."
DEV=0; INSTALL=1
for a in "$@"; do case "$a" in --dev) DEV=1 ;; --skip-install) INSTALL=0 ;; esac; done

PY=$(command -v python3.11 || command -v python3 || true)
[ -n "$PY" ] || { echo "Python 3.10+ not found"; exit 1; }
"$PY" -c 'import sys; sys.exit(sys.version_info < (3, 10))' || { echo "Python 3.10+ needed"; exit 1; }
node -e 'process.exit(+process.versions.node.split(".")[0] < 20)' || { echo "Node 20+ needed"; exit 1; }

if [ "$INSTALL" = 1 ]; then
  [ -x .venv/bin/python ] || "$PY" -m venv .venv
  .venv/bin/python -m pip install -q --upgrade pip
  .venv/bin/python -m pip install -q -r backend/requirements.txt
  (cd frontend && npm ci --no-audit --no-fund)
fi
[ "$DEV" = 1 ] || (cd frontend && npm run build)

.venv/bin/python -m uvicorn backend.main:app --port 8000 & API=$!
trap 'kill $API $WEB 2>/dev/null' EXIT INT TERM
if [ "$DEV" = 1 ]; then (cd frontend && npm run dev) & WEB=$!; else (cd frontend && npm run start) & WEB=$!; fi
echo "API http://localhost:8000/docs   App http://localhost:3000   (Ctrl+C stops both)"
wait
