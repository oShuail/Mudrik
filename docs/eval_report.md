# 7.1 End-to-end evaluation

Status: **partly measured.** Every number below was produced by a run recorded in this file. Anything
not yet run says **Not run**, with what it needs. Do not add numbers that were not measured.

## Environment of the recorded runs
| Item | Value |
|---|---|
| Date | 2026-12-06 |
| Machine | Windows 11, Intel i7-1255U, 16 GB RAM, no GPU |
| Backend | Python 3.11.4, FastAPI app `backend.main`, in-memory repository, no LLM provider set |
| Frontend | Node 26.14.0, Next 15.5.29 (`next build` + `next start`), React 19.1.4 |
| Browser | Chrome 158 headless, driven over DevTools (`frontend/tests/e2e/cdp.mjs`) |
| Code | branch `m2/task-3.3-chat-to-spec` (base `fa15e45`) plus uncommitted 7.1 work |
| Data | `data/scripted_edits.json` sha256 `f90c085249a9…`, `data/gold_scenarios.json` `b2c9458edb10…`, `contracts/example_spec.json` `ce01eef9d102…` |

## 1. 100 scripted edits: applied correctly, and how fast
Tool: `python -m scripts.replay_edits` (`--in-process` or `--base-url`).
Data: `data/scripted_edits.json`, 100 edits on the coffee fixture: 50 cosmetic, 40 content,
10 structural; 62 Arabic, 33 English, 5 mixed.

Protocol, per edit: new fixture session → `POST /sessions/{id}/patch` with the edit's reference patch
(timed: the request round trip) → check (a) the expected props are set, (b) nothing else in the spec
changed, (c) the new version records the edit's `change_type`, (d) Undo restores the component. An edit
counts as correct only if all four hold.

| Run | Correct | Cosmetic | Content | Structural | Under 3 s | Median | p90 | Max |
|---|---|---|---|---|---|---|---|---|
| HTTP, live API on :8000 | 100/100 | 50/50 | 40/40 | 10/10 | 100/100 | 14.1 ms | 40.6 ms | 111.4 ms |
| In-process (TestClient) | 100/100 | 50/50 | 40/40 | 10/10 | 100/100 | 15.4 ms | 17.1 ms | 69.9 ms |

What this measures: the edit pipeline (allowlist, validation, versioning, change label, undo) applied
to known-correct patches. What it does **not** measure: whether an LLM turns the edit's text into the
right patch. That needs a provider and is listed under section 5.

Browser check of the same path (`edit.e2e.mjs`, live frontend + backend): a colour edit re-rendered in
172 ms and a text edit in 170 ms after the request, recorded as `cosmetic` and `content`.

## 2. Browser tests (3.2–3.5)
Run: `npm run test:e2e` from `frontend/` against `next start` on :3000. Details:
`frontend/tests/e2e/README.md`.

| File | What it covers | Result |
|---|---|---|
| `renderer.e2e.mjs` | Example spec renders RTL with theme tokens and the Arabic font; 3+ clickable screens; English toggle | PASS |
| `components.e2e.mjs` | All 19 component types render; tabs and product card respond; cosmetic props show | PASS (19/19) |
| `order.e2e.mjs` | Backend stopped: login with any number, OTP 1234, cart total 36, demo payment, static map, timed order status, orders list, bidi order id, toast never blocks taps; same flow in English, toast cleared on toggle | PASS (16 + 7 checks) |
| `edit.e2e.mjs` | Select-to-edit, colour and text edits under 3 s with labels, NL edit without a provider is explicit, Undo, restore, bidi on platform text | PASS |
| `chat.e2e.mjs` | Chat without a provider answers `not_configured`; no prototype is invented | PASS |

## 3. Automated tests
| Suite | Command | Result |
|---|---|---|
| Backend | `python -m pytest backend/tests -q` | 366 passed, 1 skipped (M4 placeholder test) |
| Frontend unit | `npm run test:unit` (Node 26) | 13/13 pass |
| Frontend unit on Node 22 | `npx -y node@22 --experimental-strip-types --test "tests/*.test.ts"` (Node 22.23.5) | 13/13 pass |
| Typecheck | `npm run typecheck` | no errors |
| Build | `npm run build` | success, Next 15.5.29 |
| Dependencies | `npm audit` (no `--force`) | 0 vulnerabilities (before: 1 critical, 2 high) |

The backend tests include `test_replay_scripts.py`. It runs `replay_edits` over all 100 edits. It also
runs `replay_gold` against a scripted test LLM that returns the gold answer, which checks the
pipeline and the scoring code. **Those are not model results**; the scripted answers are the
expected ones.

## 4. 40 gold scenarios: spec F1, must-haves, time to first prototype
Tool: `python -m scripts.replay_gold` (`--base-url` or `--in-process`, `--mode joined|sequential`).
It reports valid App Spec, feature precision/recall/F1 (every included feature with a catalog id,
dependencies too, because `expected_feature_ids` include them), must-haves captured, unsupported
requests flagged as `needs_review`, seconds and rounds to the first prototype.

**Not run.** Running it without a provider gives "Not run: the API has no LLM provider … Nothing was
measured." (exit 2), and the script writes no numbers. Needs: a provider and its credentials
(`MUDRIK_LLM_PROVIDER`, see README), then a run of all 40 in `joined` mode. Run `sequential` mode once
the slot checker (5.1) decides when to generate.

| Metric | Value |
|---|---|
| Valid App Spec | Not run |
| Feature precision / recall / F1 | Not run |
| Must-haves captured | Not run |
| Unsupported requests flagged | Not run |
| Time to first prototype (median, p90) | Not run |
| Rounds to first prototype | Not run |

## 5. Natural-language edits through the LLM
**Not run.** It needs a provider. Section 1 measures the patch pipeline with reference patches only.

## 6. User study
**Not run.** The kit is ready: `docs/user_study.md` (protocol, brief card, consent text, Arabic and
English SUS, checklist) and `data/user_study.template.csv`. 6 to 8 consented participants, half Mudrik,
half a form plus a 20-minute call; time to first proposal, missing requirements, revision rounds, SUS.
The full loop (proposal lock and studio review, 6.1 and 6.2) is now in place; the Mudrik group still
needs a live LLM provider to start from chat.

## 7. Proposal lock and studio review (6.1, 6.2)
Recorded 7 Dec 2026 in the review sandbox (Linux, Python 3.13, Next dev server, Chrome headless), branch
`m3/task-6.1-6.2-company-side`.

| Check | Tool | Result |
|---|---|---|
| Editing a sent version returns an API error (messages, patch, undo, restore, second send: 409; no version appended) | `backend/tests/test_company_side.py` | pass |
| Withdraw works before review, refused (409) after the studio opens it | same + `proposal.e2e.mjs` | pass |
| Reviewer requests changes with pinned comments; the client sees them and reopens editing | same + `proposal.e2e.mjs` | pass |
| Another studio cannot read or decide on the submission (404); no default account in production | `test_company_side.py` | pass |
| Full browser flow: checkbox, lock warning, send, 409 on edit, withdraw, resend, studio sign-in, inbox, review, request changes, client sees comment, reopen | `proposal.e2e.mjs` | 14/14 checks |
| Backend + ML suites | `pytest backend/tests ml/tests` | 520 passed, 4 skipped |

## 8. Real estate: brief, preview and office approval (RE-E4)

Command: `python -m scripts.replay_briefs --out /tmp/re_replay.json` (in process, throwaway SQLite database, no LLM: the deterministic Arabic/English reader). Inputs: the 3 hand-worked demo briefs (`data/real_estate/gold/re_demo_briefs.json`, RE-H2) and the 20 scripted edits (`data/real_estate/gold/re_scripted_edits.json`). Measured on 7 Dec 2026.

| Brief | Question rounds | First message to board | Engine = hand-worked (allowed per floor, parking, floor areas, total, cost range, permit fee, budget check, preview inside) | "Add a bedroom" | Preview inside after a bedroom and a basement | Send, approve, edit after approval |
|---|---|---|---|---|---|---|
| BR01 | 0 | 24.7 ms | yes | 25.9 m², card first: yes | yes | sent → approved (stamp) → draft |
| BR02 | 0 | 14.6 ms | yes | 25.9 m², card first: yes | yes | sent → approved (stamp) → draft |
| BR03 | 0 | 20.2 ms | yes | 25.9 m², card first: yes | yes | sent → approved (stamp) → draft |

Short first messages that need questions (the client answers what was asked, one reply per round):

| First message | Rounds | Result |
|---|---|---|
| عندي أرض في النرجس وأبي أبني فلة لعائلتي | 1 | full brief |
| أبي فلة على أرض 400 متر | 1 | full brief |
| I want to build a villa for my family in Riyadh | 1 | full brief |

Scripted edits: **20/20** take the expected route (direct, impact card, or clarifying options); **0** edits that change area or cost were applied directly (the diff guard sends every area, floor, basement, finish or parking change to the impact card).

What this does not show:
- The 20 edits are team-written for the engine tests, not the RE-H4 set of ~300 messages written by people and labelled blind; the real estate change classifier is not trained (RE-O8), so routing is rule based plus the diff guard.
- The rule values are still `verified: false` (RE-H5) and use the stricter Amanah values until the Amanah answers; room sizes come from 5 ROSHN plans (RE-H1). The numbers are right against the hand-worked briefs, not against a real office's brief: no office interviews yet (RE-E1).
- No LLM in this run. With `MUDRIK_LLM_PROVIDER` set, the provider only fills facts the reader didn't find; it has not been measured here.
- The workflow page's demo numbers (450 m², 1.85 to 2.16 M SAR, fee 1,350) are hand estimates without stairs, corridors and walls; the engine and the hand-worked brief give 522.3 m², 2,141,430 to 2,507,040 SAR and a 1,566.9 SAR permit fee.

## Deferred: needs an API key or a real LLM
These are postponed, not complete. They need a provider and credentials, or a local model:
- 3.3 live acceptance on 10 gold scenarios (`scripts/chat_to_spec_gold.py --n 10`).
- Section 4: the 40 gold scenarios through `scripts/replay_gold.py`.
- Section 5: natural-language edits through the LLM (3.4).
- Any quality number for Qwen through Ollama (PR #30).

## Limitations
- All recorded runs use the coffee fixture and no LLM. They show that the deterministic parts work.
  They say nothing about model quality.
- Timings come from one laptop, with backend and frontend on the same machine.
- The repository is in memory; Postgres persistence is not part of these runs.
- Section 7 ran on the review sandbox, not the Windows laptop of the other runs; rerun `npm run test:e2e -- proposal` there before the demo.
