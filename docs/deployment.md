# 6.3 Deploy, export and run instructions

## Run locally (one command)
| | Command | What it does |
|---|---|---|
| Windows | `start.bat` (double-click) | venv + `backend/requirements.txt`, `npm ci`, `next build`, starts API :8000 and app :3000, opens the browser |
| macOS / Linux | `bash scripts/run_local.sh` | same |
| Docker | `docker compose up --build` | production images of both, same ports |

Flags: `-Dev` / `--dev` hot reload, `-SkipInstall` / `--skip-install` reuse packages. The first build needs internet (next/font downloads the Arabic fonts). Data is in memory: restarting the API clears all projects and submissions.

## Try the whole loop (about 3 minutes)
1. http://localhost:3000/workspace → **Demo project (café)**.
2. Edit something in **Editor**, then open **Proposal** → tick *I reviewed…* → **Send** → confirm the lock warning. Try to edit: the API answers 409.
3. **Studio dashboard** → sign in `studio@demo.sa` / `mudrik-demo` (local demo account only) → open the proposal (review starts, the client can no longer withdraw) → **Request changes** with a comment pinned to a feature → confirm.
4. Back to **Proposal**: the pinned comment is there → **Back to editing** → edit → send again → approve it as the studio.
5. Export: **Download JSON** (spec + proposal) or **Print / save as PDF** on the proposal or review page.

## What 6.3 covers and what it does not
| Item | Status |
|---|---|
| Fresh clone to running app in ≤ 5 commands | Done: 2 commands (`git clone`, `start.bat`). Needs a teammate run on another machine (the 6.3 test). |
| Proposal export: JSON | `GET /sessions/{id}/submission/export.json` (client), `GET /company/submissions/{id}/export.json` (studio, adds similar projects and estimate overrides) |
| Proposal export: PDF | Browser print of the proposal or review page (print stylesheet: white page, no menus). Chosen over a server PDF so Arabic shapes correctly with no font stack on the server. |
| Studio sign-in | `POST /auth/login`, PBKDF2-hashed passwords from `MUDRIK_COMPANY_USERS`, HMAC-signed 12-hour bearer token. Clients have no accounts: the random session id is the key to their project. |
| Each company's data isolated | Every `/company/*` route filters by the signed-in reviewer's company; another company's submission answers 404 (tested). |
| HTTPS | From the host (Vercel and Render serve HTTPS only). |
| Persistence | **Not done.** In memory. Postgres drafts: `backend/db/001_initial.sql`, `002_company.sql`. A restart of the free Render instance (sleep after 15 min idle) loses everything: warm it up before the demo and do not rely on it for the user study. |
| Email to the studio on submit | **Not done** (no mail provider). The studio sees new proposals in its inbox. |
| Rate limits, upload size limits on the LLM routes | Not done. Keep the Anthropic key on a spending limit. |
| Backup video of the demo | To record (7.4). |

## Deploy (frontend on Vercel, backend on Render)
Nothing is deployed yet; these are the steps.

**Backend (Render, Docker):**
1. Render → New → Blueprint → this repo. It reads `render.yaml` (service `mudrik-api`, `backend/Dockerfile`, health check `/health`).
2. Set the secret variables in the dashboard: `MUDRIK_COMPANY_USERS` (`email:password:demo-studio`), `FRONTEND_ORIGIN` (the Vercel URL), and `MUDRIK_LLM_PROVIDER` + `ANTHROPIC_API_KEY` if chat should work live. `MUDRIK_SECRET` is generated.
3. The image installs CPU torch and ultralytics for the reference-screenshot detector (about 2 GB). On a 512 MB instance (Render free) set the build argument / environment variable `WITH_DETECTOR=0`: the image skips torch, idles at about 70 MB, and screenshot uploads still apply measured colors with the visible warning "UI detector unavailable". If the free instance runs out of memory, use Hugging Face Spaces (Docker, port 7860: set `PORT=7860`) or a paid Render instance.

**Frontend (Vercel):**
1. Vercel → Add New Project → this repo → Root Directory `frontend`, framework Next.js.
2. Environment variable `NEXT_PUBLIC_API_URL` = the Render URL (e.g. `https://mudrik-api.onrender.com`). It is baked in at build time: redeploy after changing it.
3. Put the Vercel URL into Render's `FRONTEND_ORIGIN` (CORS) and redeploy the backend.

**Check after deploying:** `/health` answers `"demo_login": false`; the studio dashboard refuses `studio@demo.sa / mudrik-demo`; the 3-minute loop above works on the public URL; a second browser signed in as nobody gets 401 on `/company/submissions`.

## API added in phase 6
| Method and path | Who | Notes |
|---|---|---|
| `POST /sessions/{id}/submit` `{expected_version, reviewed: true}` | client | 422 without `reviewed`; 409 stale version, pending change or wrong state. Freezes the version as an immutable submission. |
| `POST /sessions/{id}/withdraw` `{expected_version}` | client | Only while `submitted` (before the studio opens it); back to `editing`. |
| `POST /sessions/{id}/reopen` `{expected_version}` | client | From `changes_requested` or `declined` back to `editing`. |
| `GET /sessions/{id}/submission` | client | Latest submission: status, decision, pinned comments (no estimate overrides). |
| `POST /auth/login` `{email, password}` | studio | Returns `{token, email, company_id, role}`. |
| `GET /company/profile`, `/company/catalog` | studio | Onboarding data. |
| `POST /company/catalog/import` (multipart `file`) | studio | Validated against `CatalogRow`; any bad row rejects the whole file (422 with row errors). |
| `POST /company/rates` `{rates: [{role, hourly_rate_sar}]}` | studio | Used to price new submissions. |
| `GET /company/submissions?sector=app_maker\|real_estate` | studio | Inbox: budget fit, risk flags, days waiting, status. |
| `GET /company/submissions/{id}` | studio | Locked spec, scope, history, similar past projects, decision, comments, overrides. |
| `POST /company/submissions/{id}/start` | studio | `submitted → in_review` (the client can no longer withdraw). |
| `POST /company/submissions/{id}/decision` | studio | `approve` / `request_changes` (≥ 1 comment pinned to a feature, screen or general) / `decline` (reason required); optional `estimate_override` stored with the original estimate. |
