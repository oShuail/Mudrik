# 6.3 Deploy, export and run instructions

## Run locally
1. **Database (once).** Copy your Supabase connection string into a file named `.env` in the repo root (git-ignored):
   ```
   DATABASE_URL=postgresql://postgres.<project-ref>:<your-db-password>@aws-0-<region>.pooler.supabase.com:5432/postgres
   ```
   Supabase dashboard: **Connect** (top bar) → **Session pooler** → copy the URI, put your database password in place of `[YOUR-PASSWORD]` (forgot it: Project Settings → Database → Reset database password). Without `.env` the API uses a local SQLite file, `data/local/mudrik.db`, which also keeps data between runs. The API creates its tables on first start (private schema `mudrik`, row level security on).
2. **Start** from two terminals in the repo folder (first time only: `python -m venv .venv`,
   `.venv\Scripts\python -m pip install -r backend/requirements.txt`, and `npm ci` inside `frontend`):
   ```
   .venv\Scripts\python -m uvicorn backend.main:app --port 8000      # terminal 1: API
   cd frontend; npm run dev                                     # terminal 2: app on http://localhost:3000
   ```
   For a faster production build instead of `npm run dev`: `npm run build; npm run start`.
3. **First Mudrik admin (once).** The platform dashboard `/admin` is for the Mudrik team:
   ```
   .venv\Scripts\python -m scripts.create_mudrik_admin --email you@mudrik.sa --name "Your name"
   ```
   It asks for the password. More admins are added from the dashboard (**Mudrik admins → Add admin**).
4. **Companies** register at `/register-company` (link on the sign-in page): company details, **one** sector
   (app development; real estate shows "coming soon" and cannot be picked) and the first admin account. The
   company signs in at once and sees "waiting for review"; it can set up its catalog, rates and its
   **AI context** (what it builds and does not build), but clients cannot see it until a Mudrik admin opens
   `/admin` → the company → **Accept** (or **Reject** with a reason the company sees). The Mudrik admin can also
   correct the company's AI context there. The team can still create an accepted company from the command
   line: `python -m scripts.create_studio --name "Riyadh Apps" --slug riyadh-apps --email admin@riyadhapps.sa`
   (add a reviewer with `--add-user --slug riyadh-apps --email pm@riyadhapps.sa --role reviewer`).
5. **Team test company:** `python -m scripts.seed_dev_studio` creates or refreshes the team's test studio, shown as
   *محماس للحلول الرقمية* (an invented name; slug `mudrik-dev`), a coffee-shop app builder in Arabic (Starbucks-style ordering, Apple Pay, mada, loyalty, wallet, government
   integrations) with its AI context filled in. Sign in as `dev@mudrik.studio` / `MudrikDev2026`. Safe to rerun.
6. **Team test design office (real estate):** `python -m scripts.seed_dev_office` creates or refreshes
   the team's test office, shown as *دار العارض للاستشارات الهندسية* (an invented name; villas in Riyadh, six
   villas of its own work, design fee 3% of the build cost as a test value). Restart the API after a seed. Sign in as
   `office@mudrik.studio` / `MudrikDev2026`; its client link is `/start/mudrik-dev-office`. Design offices can
   also register themselves at `/register-company` (sector: engineering design office) and wait for a Mudrik admin.
7. **Clients** sign up at `/signup`, or open a company's link `http://localhost:3000/start/<slug>`. On the AI chat
   page the **App | Villa** switch picks the side: an app studio starts an app project, a design office a villa brief.

## Try the whole loop
The AI chat is on hold (Abdulrhman is finishing it), so a new project stays in intake until the chat makes its first prototype. To test everything after the chat today, run the browser tests (they use a test-only fixture project): see `frontend/tests/e2e/README.md`.
1. Client: sign up → **AI chat** → choose the studio → **New chat** (project saved to the account; **My projects** lists it from any browser).
2. Client, once a project has a prototype: edit in **Editor** → **Proposal** → tick *I reviewed…* → **Send** → confirm the lock warning. Any edit now answers 409.
3. Studio: sign in at `/login` with the studio account → the proposal is in the inbox → open it (review starts; the client can no longer withdraw) → **Request changes** with a comment pinned to a feature.
4. Client: **Proposal** shows the pinned comment → **Back to editing** → send again → the studio approves.
5. Export: **Download JSON** or **Print / save as PDF** on the proposal or review page.

## What 6.3 covers and what it does not
| Item | Status |
|---|---|
| Fresh clone to running app in ≤ 5 commands | Done: `git clone`, `.env`, the two terminal commands, `create_mudrik_admin`. Needs a teammate run on another machine. |
| Real estate (RE-O10) | Same API image and URL: the image copies the 4 small files the brief reads (`backend/Dockerfile`), checked against `clean_checksums.txt` at start; a missing file answers 503 on `/briefs/*` only and App Maker keeps working. `GET /real-estate/health` says whether it is available. |
| Accounts | Clients sign up (`POST /auth/signup`); companies apply (`POST /companies/apply`, pending until a Mudrik admin accepts them at `/admin`); Mudrik admins come from `scripts/create_mudrik_admin.py`, then the dashboard. PBKDF2 passwords, HMAC-signed 7-day tokens (`MUDRIK_SECRET`). |
| Each client's and each studio's data isolated | Every project route checks the project belongs to the signed-in client; every `/company` route filters by the signed-in studio. Someone else's project or submission answers 404 (tested). Only studio admins change the catalog, rates, profile and past projects. |
| Persistence | Done: Supabase Postgres through `DATABASE_URL` (SQLite file when unset). Sessions, versions, messages, pending changes, submissions, decisions, studios, catalogs, rates, past projects and users. A restart loses nothing (tested). |
| Proposal export: JSON and PDF | JSON from the API for client and studio; PDF through the print stylesheet. |
| HTTPS | From the host (Vercel and Render serve HTTPS only). |
| Email to the studio on submit | **Not done** (no mail provider). The studio sees new proposals in its inbox. |
| Rate limits on sign-in and the LLM routes | **Not done.** Keep the Anthropic key on a spending limit. |
| Password reset | **Not done.** The team resets a studio password by re-creating the user; clients have no reset yet. |
| Backup video of the demo | To record (7.4). |

## Deploy (frontend on Vercel, backend on Render)
**Live demo (Abdulrhman, 7 Dec 2026):** frontend https://mudrik-frontend-puce.vercel.app (Vercel), API https://mudrik-api.onrender.com (Render free, `WITH_DETECTOR=0`, about 140 MB of 512 MB), Render free Postgres in Frankfurt (expires 6 Jan 2027). It was deployed from the fork `Abdulrhman3333/Mudrik`, branch `demo/public`, which predates the real estate module: **redeploy it from `main`** (or sync the fork to `main`) so the villa side is live, then run the seed below.

**Demo data (`scripts/seed_demo.py`):**
1. `python -m scripts.seed_demo db` with `DATABASE_URL` set to the Render External Database URL (kept in the git-ignored `.env.render`, never in chat or Git). It creates three app studios and one design office, all labelled "Mudrik Demo", a reviewer and an admin for each, a shared visitor client and a Mudrik admin. Generated passwords go only to the git-ignored `.env.demo-accounts` and are never printed. Restart the API afterwards.
2. `python -m scripts.seed_demo projects --api https://mudrik-api.onrender.com` builds the examples for the visitor: four app projects through the live LLM (approved, changes requested with pinned comments, waiting, draft) and two villa briefs without the LLM (one to edit, one waiting in the office inbox with the Najdi look).
3. Before each demo session: `python -m scripts.seed_demo reset --api https://mudrik-api.onrender.com` (with `DATABASE_URL`). Testers share the visitor and reviewer logins and change the examples; reset deletes the visitor's projects and what was sent from them, then builds the examples again. Accounts, studios and other people's projects stay.

All three steps are safe to rerun. The test guide for testers is `docs/demo_test_guide.md`.

The steps for a new deployment:

**Backend (Render, Docker):**
1. Render → New → Blueprint → this repo. It reads `render.yaml` (service `mudrik-api`, `backend/Dockerfile`, health check `/health`).
2. The Blueprint also creates a free Render Postgres and wires `DATABASE_URL` to it (to use Supabase instead, see the comment in `render.yaml`). Set the secret variables in the dashboard: `FRONTEND_ORIGIN` (the Vercel URL), and `MUDRIK_LLM_PROVIDER=openai` + `OPENAI_API_KEY` if chat should work live (or `anthropic` + `ANTHROPIC_API_KEY`). `MUDRIK_SECRET` is generated. Then create the first Mudrik admin from your laptop with the same `DATABASE_URL` in `.env` (`python -m scripts.create_mudrik_admin ...`).
3. The image installs CPU torch and ultralytics for the reference-screenshot detector (about 2 GB). On a 512 MB instance (Render free) set the build argument / environment variable `WITH_DETECTOR=0`: the image skips torch, idles at about 70 MB, and screenshot uploads still apply measured colors with the visible warning "UI detector unavailable". If the free instance runs out of memory, use Hugging Face Spaces (Docker, port 7860: set `PORT=7860`) or a paid Render instance.

**Frontend (Vercel):**
1. Vercel → Add New Project → this repo → Root Directory `frontend`, framework Next.js.
2. Environment variable `NEXT_PUBLIC_API_URL` = the Render URL (e.g. `https://mudrik-api.onrender.com`). It is baked in at build time: redeploy after changing it.
3. Put the Vercel URL into Render's `FRONTEND_ORIGIN` (CORS) and redeploy the backend.

**Check after deploying:** `/health` answers `"storage": "postgresql"`; a signed-out browser gets 401 on `/me/sessions` and `/company/submissions`; the loop above works on the public URL.

## API: accounts, projects, proposal and studio
| Method and path | Who | Notes |
|---|---|---|
| `POST /auth/signup` `{email, password, name}` | anyone | Client accounts only (8+ character password). Returns `{token, user}`. |
| `POST /auth/login` `{email, password}`, `GET /auth/me` | anyone / signed in | Same form for clients and studios; `user.role` is client, reviewer or admin. |
| `GET /studios`, `GET /studios/{slug}` | anyone | Studio names and links. |
| `GET /me/sessions` | client | The client's projects with studio, state and version. |
| `POST /sessions/intake` `{studio}` | client | New project with that studio. |
| every `/sessions/{id}/...` route | owner client | 404 for anyone else's project. |
| `POST /sessions/{id}/submit` `{expected_version, reviewed: true}` | client | 422 without `reviewed`; 409 stale version, pending change or wrong state. Sends to the project's studio. |
| `POST /sessions/{id}/withdraw`, `/reopen` `{expected_version}` | client | Withdraw only while `submitted`; reopen after changes requested or decline. |
| `GET /sessions/{id}/submission`, `/submission/export.json` | client | Status, decision, pinned comments; JSON export. |
| `GET /company/profile`, `/company/catalog`, `/company/submissions?sector=`, `/company/submissions/{id}` | studio | Scoped to the signed-in studio. |
| `POST /company/submissions/{id}/start`, `/decision` | studio | Review start; approve / request changes (comments pinned to features or screens) / decline (reason). |
| `POST /company/catalog/import`, `/company/rates`, `/company/profile`, `/company/past-projects`; `DELETE /company/past-projects/{id}` | studio admin | Onboarding edits. |
| `POST /sessions` | tests only | Coffee fixture project; off unless `MUDRIK_ENABLE_FIXTURE=1`. |
