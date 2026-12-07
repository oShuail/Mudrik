# App Maker readiness audit — 7 December 2026 (updated after merging main: #49, #51–#53)

Target: public App Maker demo on 8 December. Real estate is excluded. This audit separates checked-in evidence from acceptance that still needs a person, model artifact, live provider, or deployed service. No task is closed by this document alone.

## Decisions confirmed for this release

OpenAI API for intake and edits (instructor approval confirmed by the user); Vercel frontend, Render backend and Postgres; invited client/reviewer accounts; Resend submission notifications; 6–8 study participants available. Owners submit their own PRs; integration work is reviewed by the relevant owner. Keep the App Spec frozen. The 85% routing target in the implementation plan must be confirmed by the rules/data owners before final scoring; zero unsafe feature/structural direct patches is required.

## All 35 tasks

| ID | Current evidence | Remaining acceptance / owner handoff |
|---|---|---|
| 0.1 | Repository, lockfile, test suites and PR history exist | Verify each member's test PR and fresh-clone instructions. Omar |
| 0.2 | Kickoff records deadline and full scope | README/kickoff use historical roles; reconcile with current source-plan owners. Omar |
| 0.3 | Canonical schema, generated contracts, fixture and contract tests exist | Keep schema frozen; lead review required for changes. Omar/lead |
| 0.4 | Catalog, rates and past projects exist | Clearly retain invented-demo-data labels. Omar |
| 1.1 | Problem and initial pitch slides exist | Owner confirms final wording against interviews. Omar |
| 1.2 | Plan tick conflicts with docs/interviews.md: 0 of 5 done | Supply anonymized interview evidence and learning paragraph; cannot claim complete. Omar |
| 1.3 | Metrics plan records Omar approval; metric functions/tests exist | Use the recorded targets in final report. Omar |
| 2.1 | UI preparation scripts and EDA notebook exist | Reham verifies dataset provenance, counts and prepared exports in shared storage. Reham |
| 2.2 | Text EDA notebook and data guide exist | Reham verifies charts and three findings against retained outputs. Reham |
| 2.3 | Data guide records 177 double-labelled reviews, kappa 0.917 and 240 prototype tests | Original 200/300 requirements differ from revised dataset. Resolve explicitly; do not fabricate extra human rows. Reham |
| 2.4 | 40 gold scenarios and validation/replay tools exist | Verify lead review; preserve held-out set. Reham |
| 2.5 | Modern data mapping/preparation code exists | Verify external YOLO exports and license/sample review evidence. Reham |
| 3.1 | Versioned API and state tests exist; main still uses the memory repository | Persistent storage arrives with #54 (SQLAlchemy: Postgres or local SQLite, restart test included). Rawan |
| 3.2 | Fixed 19-component renderer and browser tests exist | Re-run production browser suite after integration. Rawan |
| 3.3 | OpenAI adapter (#55). **Live run 7 Dec: 10/10 valid specs**, precision 0.876, recall 0.582, F1 0.699, 8.2–16.6 s per case (`gpt-6.2-sol`) | Acceptance criterion (10 valid specs) met; owner review and tick pending. Low recall on vague briefs (G013: one screen, F1 0) is a known limitation that discovery questions (5.1) must cover. Rawan |
| 3.4 | Patch, undo, restore and scripted replay exist | Measure live natural-language edits separately from reference patches. Rawan |
| 3.5 | Simulated order runtime and browser checks exist | Re-run order flow with backend stopped. Rawan |
| 4.1 | Detector manifest, recorded results and tracked weights exist | Runtime dependency/image build unverified; move weights to approved external storage. Omar |
| 4.2 | Palette/style adapters and recorded results exist | Style clusters and manifest absent locally; verify cluster grids and palette review evidence. Omar |
| 4.3 | Requirement adapter, manifest and results exist | Trusted model.joblib absent; XLM-R comparison weights were not saved. Verify served model. Omar |
| 4.4 | Change adapter/manifest and 240-row results exist | Trusted model.joblib absent; 300-message acceptance remains open. Omar |
| 4.5 | Effort experiments and explicit catalog fallback decision recorded | Present story points and catalog SAR ranges accurately. Omar |
| 4.6 | Recommender and held-out P@5 recorded | 42 training app rows remain unverified drafts; preserve limitation. Omar |
| 5.1 | Scripted slot/discovery tests exist | Real OpenAI rounds and must-have capture unmeasured. Abdulrhman |
| 5.2 | Dependency/feasibility implementation and tests exist | Re-run with deployed company catalog. Abdulrhman |
| 5.3 | Router/diff guard/impact card implemented | Load real classifier; score 300 human messages; no unsafe direct patches. Abdulrhman + Reham |
| 5.4 | Optimizer tests cover 30 over-budget cases | Re-run constraint checks and deployed cheaper-option flow. Abdulrhman |
| 5.5 | Reference uploads and confirmation implemented | Verify three screenshots with deployed detector and palette; no silent colors-only substitution. Abdulrhman |
| 6.1 | Merged in #51 and ticked: review checkbox, lock warning, immutable submission, 409 on edits after submit, withdraw before review, reopen; `test_company_side.py` and `proposal.e2e.mjs` pass on this branch | Submission emails (Resend outbox with recorded failures) not built. Omar |
| 6.2 | Merged in #51 and ticked: studio sign-in, inbox, start review, decisions with pinned comments visible to the client, catalog CSV import, rates; cross-company 404 tested | Accounts come from an env var on main; #54 replaces them with database accounts and admin-approved studios. Omar |
| 6.3 | Main: JSON export, print-to-PDF stylesheet, Dockerfiles, `render.yaml`, `docs/deployment.md`; memory storage. #54 (open): Postgres/SQLite storage, accounts, ownership, restart test, fixture off by default | Open: invited-only accounts (#54 has public sign-up), HttpOnly session cookies and same-origin `/api` proxy (#54 keeps a 7-day bearer token in localStorage), sign-in rate limit, Resend email, server-side PDF with Arabic, public URL, fresh-clone run. Omar |
| 7.1 | Prior fixture replay/browser results recorded | Current release tests, live 40-case replay, natural-language edits and consented study. Everyone |
| 7.2 | Merged in #52 and ticked: `ml/results/results.md` has the table, baselines, confusion matrices, 3 failures per model; `python -m ml.error_analysis` reproduces them | Re-score after the gold label-noise fix noted in TODO; add the live OpenAI numbers. Everyone |
| 7.3 | `docs/demo_script.md` (3 min with fallbacks), slide scripts in `docs/presentation.md`, 10-slide draft | Final slides, speakers and measured numbers. Everyone |
| 7.4 | `docs/rehearsal.md` has Q&A, 1-minute explanation and day-of checklist | Two actual timed rehearsals and a backup recording. Everyone |

## Owner PR sequence

1. Review PR #50 dependency pins (this integration branch uses the same pins). Rawan reviews the OpenAI adapter and its protocol tests before live evaluation. Configure OPENAI_API_KEY on the backend and MUDRIK_LLM_PROVIDER=openai; no keys in Git or browser code.
2. Omar supplies checksum-matching change, requirement and style artifacts from approved storage and verifies the detector image. Reham supplies/validates remaining human routing data. Abdulrhman runs real routing and slot acceptance.
3. Omar's phase 6 PRs implement Postgres and invited login, then atomic submissions/review/comments, then exports/email/deployment. Rawan connects existing pages to those endpoints. The integration agent verifies each delivered PR rather than replacing owner work.
4. Everyone records final evaluation and rehearsals. A public URL is not accepted until unauthorized/cross-company requests fail, state survives restart, submitted edits fail, reviewer comments return to the client, and exports match the locked version.

## API handoff for phase 6 (proposed, owner review required)

Keep LLMService.extract/patch and AppSpec unchanged. Add login/logout/me, session submit/withdraw, company submissions/start-review/decision, company catalog import/settings, and authorized JSON/PDF snapshot exports. Every mutation uses expected_version or equivalent concurrency control. Clients own their sessions; reviewers access only their company's submissions. Submission and outbox insertion are atomic; email failure is recorded and retried, never called sent. Use real invited accounts, secure HttpOnly sessions and server-side role checks. Browser requests use same-origin /api proxying to Render. Public fixture creation is disabled.

## Execution evidence

Results below are from this branch on 7 December. Rows marked live used the real OpenAI API with a key loaded from the git-ignored `.env`; all other rows are tests. Python 3.11.18 in an isolated temporary environment; frontend dependencies restored from package-lock.json. Full verification results are appended after each run. No deployment secrets or live model artifacts were available in the process at audit time.

| Check | Result |
|---|---|
| Backend + ML tests after merging main | 542 passed, 4 skipped (Python 3.11.18) |
| Same with open PR #54 merged on top (scratch worktree, SQLite) | 555 passed, 4 skipped; only `TODO.md` conflicts |
| OpenAI adapter tests alone | 22 passed; mock HTTP only |
| Frontend typecheck / unit tests / production build | Passed / 13 of 13 / passed (Next 15.5.29, Node 24.22.3) |
| Browser tests | All 8 files passed: shell, renderer, components, order (backend stopped), edit, chat, pages, proposal |
| **Live OpenAI, 3.3 one-shot (10 gold scenarios, `gpt-6.2-sol`)** | 10/10 valid specs; precision 0.876, recall 0.582, F1 0.699; 8.2–16.6 s per case |
| **Live OpenAI, 7.1 sequential replay (40 gold scenarios)** | Prototype built 38/40, valid specs 38/38; precision 0.862, recall 0.677, F1 0.737; must-haves captured 28/38; unsupported requests flagged 4/4; median 19.9 s and p90 35.4 s to prototype; 2.34 rounds on average |
| Public URL, email, server PDF | Not run: no deployment yet; Resend not configured |

**Failures in the live replay (owners: 5.1 Abdulrhman, 3.3 Rawan):**
- G019 and G032 (clear English briefs): no prototype. Discovery kept asking "Which languages should the prototype support?" after the scripted messages ran out. Either the language slot should default from the message language, or the gold scripts need an answer. Decide before re-scoring; do not edit gold to pass.
- Vague briefs (G013, G025, G026, G038, G040): a prototype is built after 2 rounds with 1 screen and F1 0 to 0.29. Discovery stops asking too early on vague briefs; most of the 10 missed must-haves are here.
- `phone_otp_login` is the most common missing feature (implicit in most gold scenarios; the model only adds what the client says).
- One-shot and replay outputs were kept outside Git (`chat_to_spec_gold --out`, `replay_gold --out`); rerun the same commands to reproduce. These are single runs; LLM output varies between runs.

The pages browser test explicitly confirms submission, decisions and login are disabled. Its pass does not establish phase 6 completion. Tests ran outside restricted socket isolation after the restricted TestClient run stalled. ML test dependencies were installed separately from backend serving requirements.
