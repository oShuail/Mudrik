# 7.3 Live demo script (3 minutes): the coffee app from chat to studio approval

Speaker: whoever owns the live part (suggested: Rawan drives the mouse, Omar talks). Slow down: let each change land on screen before you speak.

## Before the talk (10 minutes before)
- [ ] API (`uvicorn`) and app (`npm run dev`) started in two terminals; http://localhost:3000 loads.
- [ ] Two browser windows side by side: **left = client** (normal window), **right = studio** (private window, so the studio sign-in does not mix with the client).
- [ ] Studio window already signed in (`dev@mudrik.studio` / `MudrikDev2026`, from `python -m scripts.seed_dev_studio`) on **Company dashboard**.
- [ ] Decide the start: **A. live chat** only if the LLM provider is set and the 3.3 run passed; otherwise **B. demo project**. Never switch mid-demo.
- [ ] Backup video open in a paused player (7.4). If anything hangs for 10 seconds, switch to it and keep talking.
- [ ] Zoom the browser to 125% so the back row can read it.

## The script
| Time | On screen (client = left, studio = right) | Say |
|---|---|---|
| 0:00 | Left: **AI chat**. A: type *"أبي تطبيق لمقهى عندنا ثلاث فروع، العميل يطلب ويستلم من الفرع، ميزانيتي ثلاثين ألف"*. B: click **Demo project (café)**. | "This is the client. A coffee shop owner with three branches. He just describes what he wants, in his own words." |
| 0:25 | The prototype appears. Tap through login, menu, a product, the cart. | "Within seconds he has a clickable app. This is not a picture: he can tap through it. And every screen is linked to a feature the studio actually builds." |
| 0:50 | **Editor**: select the main button, change its colour; then **Undo**. | "He doesn't like the colour. He changes it himself. Every change is saved as a version, so nothing is ever lost." |
| 1:10 | Ask for a bigger change, e.g. *"add live order tracking on a map"* (A) or show the impact card from a structural edit (B). | "Now a bigger request. Mudrik does not just do it. It shows the cost: more hours, and now he is over budget. He decides with the price in front of him." |
| 1:35 | **Proposal**: scroll features (included / needs review / out of scope), the estimate and the budget fit. Tick the box, press **Send**, show the lock warning, confirm. | "This is the agreement: what is in, what is out, and what it will cost. He confirms he reviewed it, and he sends it. From this moment the version is locked." |
| 2:00 | Try one edit: the API refuses it (red message). | "If he tries to change anything now, the server refuses. The lock is in the backend, not just a hidden button." |
| 2:10 | Right: **Studio dashboard** → refresh → the proposal is in the inbox with budget fit and risk flags → open it. | "Now we switch sides. This is the studio. The proposal arrives with the estimate, the risks and similar past projects." |
| 2:30 | **Request changes**: pin a comment to the music playlist feature: *"Not in phase 1"*. Confirm. | "The studio disagrees about one feature. It pins a comment right on that feature. Argue now, not after building." |
| 2:45 | Left: **Proposal** → the pinned comment is there → **Back to editing**. | "The client sees exactly what to change, fixes it, and sends it again. One more round, and both sides approve the same locked version." |
| 3:00 | (Optional if time) Right: **Approve**. | "That's Mudrik: an agreement on the app, before anyone writes code." |

## If something breaks
| Problem | Do this |
|---|---|
| Chat answers "no AI model is enabled" | Say "we'll use the prepared project", click **Demo project (café)**, continue from 0:25. |
| Page spins more than 10 s | Switch to the backup video at the same step. Keep talking. |
| Studio inbox empty | Refresh once. Still empty: the API restarted (memory). Use the video. |
| Studio asks to sign in | Sign in again (`dev@mudrik.studio`); the token lasts 7 days. |
