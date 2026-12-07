# Browser tests (3.2–3.5, 6.1–6.2)

Plain Node scripts that drive a headless Chrome, Edge or Chromium over the DevTools protocol. No test
package to install. They are not picked up by `npm run test:unit` (file names end in `.e2e.mjs`).

| File | Checks | Needs |
|---|---|---|
| `shell.e2e.mjs` | Platform design: landing page (Arabic RTL, English LTR), language kept across pages, collapsible sidebar, every sidebar item opens a real page, prototype keeps its own theme | frontend |
| `renderer.e2e.mjs` | 3.2: example spec renders RTL with theme tokens and the Arabic font, clickable across 3+ screens, English toggle | frontend |
| `components.e2e.mjs` | 3.2: all 19 component types render from `all_components.spec.json` (ProductCard, BottomTabs and TabBar included), tabs and card respond, 3.4 cosmetic props show | frontend |
| `order.e2e.mjs` | 3.5: login with any number, OTP 1234, cart, demo payment, static map, timed order status, orders list; then the same flow in English | frontend, backend **stopped** |
| `edit.e2e.mjs` | 3.4: select-to-edit, cosmetic and text edits re-render in under 3 s and are recorded as `cosmetic` / `content`, NL edit without a provider is explicit, Undo, restore | frontend + backend, no LLM provider |
| `chat.e2e.mjs` | 3.3 UI path without a provider: explicit `not_configured`, no invented prototype | frontend + backend, no LLM provider |
| `pages.e2e.mjs` | Platform pages on a real session: projects (live state), preview (screens, tablet frame), editor (pick from the element list, colour edit re-renders), versions (restore v1 saved as v3), settings (server status) | frontend + backend, no LLM provider |
| `proposal.e2e.mjs` | 6.1 + 6.2: review checkbox, lock warning, submit, API refuses edits (409), withdraw before review, studio sign-in, inbox, opening starts the review (withdraw then refused), request changes with a pinned comment, client sees it and reopens editing | frontend + backend, local demo studio account |

## Run
```bash
cd frontend
npm run build && npm run start            # frontend on :3000
# other terminal, from the repo root, only for edit/chat (no MUDRIK_LLM_PROVIDER set):
python -m uvicorn backend.main:app --port 8000
# from frontend/
npm run test:e2e -- shell renderer components order   # stop the backend first for order
npm run test:e2e -- edit chat pages
```
Environment: `E2E_BASE_URL` (default `http://localhost:3000`, the backend's default allowed origin),
`E2E_API_URL` (default `http://127.0.0.1:8000`), `CHROME_PATH` (browser executable). If the frontend runs on
another origin, start the backend with `FRONTEND_ORIGIN` set to that origin.

Each file prints one `ok:` line per check and `PASS`/`FAIL`; the runner exits non-zero if any file fails.
The live LLM check for 3.3 is not here: it is `scripts/chat_to_spec_gold.py` with a real key.
