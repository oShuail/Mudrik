# Mudrik | مدرك — capstone starter
Mudrik lets small studios and their clients agree on an app through a simulated, clickable prototype before real development. The JSON App Spec is the single source of truth. This is a **starter scaffold**, not a completed MVP: the runnable API uses memory and a coffee fixture; frontend includes a basic three-screen fixture, and ML modules/notebooks are intentionally unfinished. No trained weights, datasets, real auth, persistence, live LLM or actual estimates are included. Local only until security and deployment tasks are finished. 

## The problem
**Mudrik lets a small app studio and its client agree on the app through a clickable prototype, linked to what the studio actually builds and what it costs, before anyone writes code.**

Small app studios (about 3 to 50 people) and freelancers gather requirements in meetings that produce notes and WhatsApp screenshots, not a shared picture. The client sees the app for the first time after a week or more of building, and often it isn't what they imagined. For a small studio that means unpaid rework, an argument about what was agreed, or a lost client. Many clients also arrive without a clear idea: a business goal, no feature list, so the studio's guesses become the next disagreement.

Their real alternative today is a free Figma mockup plus WhatsApp. Mudrik beats it by linking every screen to the studio's own feature catalog, showing an effort range, tracking every change, and ending in one locked version both sides approved. The client app's database, security and payments stay out of scope: the prototype simulates them. These claims are still the team's view; interviews (task 1.2) will confirm or correct them. Full statement: `docs/problem.md`.

## Team, deadline and plan
- **M1 Reham** (lead, backend), **M2 Rawan** (frontend), **M3 Omar** (computer vision), **M4 Abdulrhman** (NLP and ML).
- **Final deadline: 9 Dec 2026.** Scope: the full plan, all 35 tasks. Order of work, data decisions and working rules: `docs/kickoff.md`.

## Start here
1. Read `TASK_ASSIGNMENTS.md` (all 35 original tasks, owners, dependencies and paths).
2. Read your brief: `docs/members/M1.md`, `M2.md`, `M3.md` or `M4.md`; upload that Markdown to your AI coding agent. Agents read `AGENTS.md` and `docs/INTEGRATION.md` before editing.
3. Read `docs/kickoff.md` for scope, the day plan and working rules. Datasets and weights live in the shared Drive folder `mudrik_data/`.

## Repository layout
- `backend/` FastAPI, Pydantic, state machine, services/rules, DB drafts and tests.
- `frontend/` Next.js TypeScript, fixed renderer, mock runtime placeholders, proposal/company screens.
- `ml/` notebooks, training scripts, inference adapters, metrics and results.
- `contracts/` exported JSON schemas and shared example spec.
- `data/` small starter templates and dataset guides; store real data outside Git.
- `models/` artifact instructions only; `docs/` member briefs and project deliverables.

## Run it
Needs Python 3.10+ (3.11 recommended) and Node 20+ (22 recommended), and internet the first time.
Run it from two terminals (PowerShell shown; on macOS / Linux use `.venv/bin/python` and `source`):
```bash
git clone https://github.com/oShuail/Mudrik.git && cd Mudrik
# optional: a .env file with DATABASE_URL=<Supabase Session pooler URI> (else a local SQLite file is used)
python -m venv .venv                                         # once
.venv\Scripts\python -m pip install -r backend/requirements.txt  # once
.venv\Scripts\python -m uvicorn backend.main:app --port 8000      # terminal 1: API on :8000
cd frontend; npm ci; npm run dev                             # terminal 2: app on http://localhost:3000 (npm ci once)
.venv\Scripts\python -m scripts.create_mudrik_admin --email you@mudrik.sa --name "Your name"   # first Mudrik admin, once
```
Companies register at `/register-company` (one sector each: app development, or an engineering design office for villas) and wait as *pending* until a Mudrik admin accepts them in the Mudrik dashboard `/admin`. Each company writes what it builds and does not build for the AI chat; clients sign up and start projects with accepted companies, or through a company's link `/start/<slug>`. The team's test companies: `python -m scripts.seed_dev_studio` (coffee-shop apps) and `python -m scripts.seed_dev_office` (a villa design office). The public demo has its own seed: `python -m scripts.seed_demo` (see `docs/deployment.md`; testers follow `docs/demo_test_guide.md`). **Real estate:** a design office's clients describe the villa they want; Mudrik checks the Riyadh building rules, builds the needs brief and an illustrative house in three looks (modern, Najdi, classic), prices it, and the office approves it (`backend/real_estate`, `/brief`). Details: `docs/deployment.md`.

## Local quick start, step by step (fixture mode)
Requires Python 3.11 and Node 22, or Docker Compose. From the repo root:
```bash
python -m venv .venv
source .venv/bin/activate  # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
python -m uvicorn backend.main:app --reload
```
In a second terminal from the repo root:
```bash
cd frontend && npm install && npm run dev
```
Open http://localhost:3000 and http://localhost:8000/docs. Use Create fixture session, then send a message (explicit fixture response). Click through the sample phone screens. Alternatively `docker compose up --build` from root. Backend tests: `python -m pytest backend/tests -q`. Frontend validation: `cd frontend && npm run typecheck && npm run build`. Frontend dependencies are proposed pins; M2 must verify installation/security updates and commit the generated lockfile. Docker and frontend build require dependency installation and are not pre-verified here.

## LLM provider (chat to spec and natural-language edits)
Without a provider, everything above still runs: chat-to-spec answers `not_configured` and no prototype is invented; direct property edits, undo and the mock runtime work as usual. To turn the LLM on (Anthropic Claude, `backend/services/llm_anthropic.py`):
1. Install the backend requirements (they pin `anthropic`).
2. Give the backend credentials in your own shell only, never in Git. Either sign in once with `ant auth login` (Claude Console account), or set a key: PowerShell `$env:ANTHROPIC_API_KEY='...'`, bash `export ANTHROPIC_API_KEY=...`. See `backend/.env.example` for every variable.
3. Select the provider and start the API: PowerShell `$env:MUDRIK_LLM_PROVIDER='anthropic'`, bash `export MUDRIK_LLM_PROVIDER=anthropic`, then `python -m uvicorn backend.main:app`. With Docker, export the same two variables before `docker compose up --build` (`compose.yaml` passes them through).
4. Optional: `MUDRIK_ANTHROPIC_MODEL` (default `claude-opus-5-5`); `MUDRIK_ANTHROPIC_FALLBACKS=0` turns off server-side refusal fallbacks.

For local Qwen, install and start Ollama on a machine with enough memory for `qwen3:8b`, then from the repo root:
```bash
ollama pull qwen3:8b
export MUDRIK_LLM_PROVIDER=qwen
export MUDRIK_QWEN_MODEL=qwen3:8b
python -m scripts.chat_to_spec_gold --n 10 --out /tmp/mudrik-qwen-gold.json
```
The Qwen adapter defaults to `http://localhost:11434/v1`; set `MUDRIK_QWEN_BASE_URL` when the server is elsewhere. Check `ollama list` and `curl http://localhost:11434/api/tags` before the live run. The adapter's unit tests use a fake endpoint; only a run against Ollama measures actual model quality. Do not commit the output JSON if it contains client text or private data.
CPU-only tests can exceed the adapter's 300-second default timeout; set `MUDRIK_QWEN_TIMEOUT_SECONDS=900` for a slow local model. This setting changes only the request timeout, not the model's quality.

The model only returns a JSON draft or a component patch; Pydantic validates it, with one repair retry, and it never changes session state. Live acceptance check for 3.3 (10 gold scenarios): `python scripts/chat_to_spec_gold.py --n 10`. Hosted APIs cost money; local Ollama has no per-call API charge. The unit tests use mock answers only and are not evidence of model quality.

## OpenAI demo integration
Select `MUDRIK_LLM_PROVIDER=openai` and configure `OPENAI_API_KEY` in the backend shell or host secrets. The model defaults to `gpt-6.2-sol`; override with `MUDRIK_OPENAI_MODEL` only after evaluating the replacement. The adapter uses the Responses API and strict structured output, then the existing validation and repair path. It returns explicit errors for missing credentials, refusal, incomplete output and provider failure. No live OpenAI quality results are claimed yet.

Run `python -m scripts.chat_to_spec_gold --n 10 --out /tmp/mudrik-openai-gold.json`, followed by `python -m scripts.replay_gold --in-process --mode sequential --out /tmp/mudrik-openai-replay.json`. These calls consume API credits. Do not commit private inputs or credentials. See [the 35-task readiness audit](docs/demo_readiness.md) for owner handoffs and remaining release gates.

## Browser tests
`frontend/tests/e2e/` holds headless-browser checks for 3.2–3.5 (Chrome, Edge or Chromium; set `CHROME_PATH` if not found). Build and start the frontend, then from `frontend/`: `npm run test:e2e -- renderer components order` (stop the backend for `order`), and with the backend running `npm run test:e2e -- edit chat`. Details in `frontend/tests/e2e/README.md`. Frontend unit tests: `cd frontend && npm run test:unit`. Evaluation replays (7.1): `python -m scripts.replay_edits --in-process` (100 scripted edits, no LLM) and `python -m scripts.replay_gold` (40 gold scenarios, needs a provider); see `frontend/tests/README.md`, results in `docs/eval_report.md`.

## ML workflow
Create a separate Python 3.11 environment if needed, install `ml/requirements.txt`, launch `jupyter notebook` from the repo root. Use `ml/requirements-gpu.txt` only for GPU notebooks; check Colab compatibility. Notebooks guide experimentation; extract reusable serving code into `ml/inference/`. Pin the actual serving/training environment and record checksums in manifests. Test sets must not enter training; record synthetic share and provenance. `data/README.md` and `models/README.md` describe storage policy.

## Git workflow
Clone your shared repo, branch from current main: `git switch -c m3/task-4.1-ui-detector` (example). Commit only your task paths, push the branch, open PR, teammate review; lead approves schema changes. No data/weights/secrets. Small text templates are tracked; place full datasets in ignored `data/local/` or approved shared storage and document paths. Track issue IDs by WBS task ID. Daily 10-minute check-in.

## Source and design decisions
Based on the supplied Mudrik Project Plan (English HTML); all 35 owners and dependencies preserved. `docs/source_plan.html` is the original plan. `docs/INTEGRATION.md` records proposed API and adapter contracts; freeze them with the team. All notebook cells are guided TODOs, not completed training. No evaluation results or real company data are included. The original plan groups multiple experiments under task IDs; confirm the headline nine-model counting convention with the team.
