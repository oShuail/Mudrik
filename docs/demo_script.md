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

## The real estate close (RE-E3, about 1 minute 40)
Second sector, same core: a client and an engineering design office agree on the villa's needs before any drawing. Prepare a third window signed in as the office (`office@mudrik.studio` / `MudrikDev2026`, from `python -m scripts.seed_dev_office`) on **Company dashboard**, and a client window on **AI chat** with the **Villa** side picked and **Mudrik Dev Office** chosen.

| Time | On screen | Say |
|---|---|---|
| 0:00 | Client: **New brief**, paste *"عندي أرض 600 م² في النرجس، 20 في 30، على شارع 20. أبي فلة لعائلتي، سبعة أشخاص، مجلس رجال ونساء، والميزانية حدود مليونين و200 ألف."* | "The same idea for houses. A family tells the design office what they need, in their own words." |
| 0:15 | The board and the preview appear: 522.3 m² needed of 936 allowed, 2.14 to 2.51 million SAR, "may exceed the budget". | "Mudrik checks the building rules for this exact plot, builds the rooms they need, and prices it. Every number has a source: the ministry's rules, the room sizes, the cost per square metre." |
| 0:35 | Point at the preview: guests by the street, family behind, service at the back, the dashed envelope. | "And this is how big the house is on the plot. Blocks and zones only, never a design: the licensed office designs." |
| 0:50 | Type *"زيد غرفة نوم"*: the impact card shows +25.9 m² and the new cost. Confirm. | "One more bedroom. Before anything changes, the family sees what it costs." |
| 1:05 | Tick the box, **Send to the office**, confirm. | "They send it, and it locks." |
| 1:15 | Office window: refresh, open the brief, **Approve the brief and the preview**. | "The office reviews it, with the items the Amanah still has to confirm, and approves it as the starting point for the concept." |
| 1:30 | Client: the green stamp on the preview; **Download PDF**. | "Same core, a new spec and board, and the office approves. An agreement before anyone draws." |

Fallbacks: if the brief page fails, show `docs/real_estate_workflow.html` and say it is the concept. Numbers to say: 522.3 m² (not the 450 on the workflow page, which has no stairs, corridors or walls).

Prepared answers:
- *Why would an office pay?* Fewer first meetings and fewer redesigns after the concept; the client arrives with a written brief and a realistic budget. Still to confirm in the office interviews (RE-E1).
- *Why a massing preview and not AI images?* An image promises a facade nobody agreed to. Blocks from the rules engine show only size and zones, the same every time, and the office approves them.
- *Why the stricter values?* MOMAH 2024 and the Riyadh Amanah form disagree (75% vs 60% coverage, 14 vs 12 m). Until the Amanah confirms, the brief uses the stricter one and shows both.

