# 7.1 User study kit (6 to 8 people)

Goal: does Mudrik get a client to an agreed proposal faster, with fewer missing requirements, than the
usual way (a form plus a 20-minute call)? Results go into `docs/eval_report.md` section "User study".
Fill `data/user_study.template.csv` (save as `data/local/user_study.csv`: it holds people's answers, keep it out of Git).

## Design
- **6 to 8 participants**, not team members. Half use **Mudrik**, half the **baseline**. Alternate the order of arrival (1st Mudrik, 2nd baseline, ...), so nobody picks their group.
- Everyone gets the **same brief** (one of the gold scenarios, the same one for all): read it aloud, give the printed card.
- One team member plays **the studio** in both groups and uses the same checklist.
- Friends are polite: we measure **time and errors**, not only opinions.

## Brief card (read aloud, then hand it over)
> You own a coffee shop with 3 branches in Riyadh. You want customers to order ahead and pick up. Your budget is about 30,000 SAR and you want it in 10 weeks. Get an agreed app proposal from the studio.

(Uses gold scenario `G01`-style content; the studio's checklist is the scenario's must-have list in `data/gold_scenarios.json`.)

## Procedure
| Step | Mudrik group | Baseline group |
|---|---|---|
| 1. Consent (below) | 1 min | 1 min |
| 2. Start timer | Opens http://localhost:3000/workspace (live LLM provider on) | Gets a Google Form with app questions |
| 3. Work | Chats, clicks the prototype, edits, sends the proposal | Fills the form, then a 20-minute call with "the studio" |
| 4. Stop timer | When the proposal is **sent** (state `submitted`) | When the studio reads back a written summary and the participant says "yes, that's it" |
| 5. Studio review | Studio checks the sent proposal against the must-have checklist | Studio checks the written summary against the same checklist |
| 6. Revision rounds | Count each request-changes + resend until approved | Count each "no, I meant..." correction until agreed |
| 7. SUS questionnaire | 2 min | 2 min |

## What to record per person
| Measure | How |
|---|---|
| Time to first proposal (minutes) | Timer from step 2 to step 4 |
| Missing requirements | Must-haves from the checklist that are not in the proposal |
| Revision rounds | Step 6 |
| SUS score (0 to 100) | Questionnaire below: odd items score − 1, even items 5 − score, sum × 2.5 |
| One quote (optional) | Only with consent; write it exactly |

Report medians per group, all individual rows, and say n is small (no significance claims with 3 vs 3).

## Consent (read aloud)
> We are testing a student project, not you. It takes about 30 minutes. We record the time, your answers to 10 questions, and notes on what the proposal contained. No name is stored. If we want to quote you on a slide, we will ask first. You can stop at any time.

## SUS questionnaire (1 = strongly disagree, 5 = strongly agree)
| # | English | العربية |
|---|---|---|
| 1 | I think that I would like to use this system frequently. | أتوقع إني بستخدم هذا النظام كثير. |
| 2 | I found the system unnecessarily complex. | حسيت النظام معقّد بدون داعي. |
| 3 | I thought the system was easy to use. | النظام سهل الاستخدام. |
| 4 | I think that I would need the support of a technical person to be able to use this system. | أحتاج أحد تقني يساعدني عشان أستخدمه. |
| 5 | I found the various functions in this system were well integrated. | أجزاء النظام مترابطة مع بعض بشكل جيد. |
| 6 | I thought there was too much inconsistency in this system. | فيه تناقض كثير في النظام. |
| 7 | I would imagine that most people would learn to use this system very quickly. | أغلب الناس بيتعلمونه بسرعة. |
| 8 | I found the system very cumbersome to use. | استخدامه متعب وثقيل. |
| 9 | I felt very confident using the system. | كنت واثق وأنا أستخدمه. |
| 10 | I needed to learn a lot of things before I could get going with this system. | احتجت أتعلم أشياء كثيرة قبل ما أبدأ. |

SUS: Brooke (1996), free to use with attribution. The baseline group answers the same 10 items about "the form and the call".

## Before the first session
- [ ] LLM provider set and the 3.3 gold run done (otherwise chat-to-spec answers `not_configured` and the Mudrik group cannot start from chat).
- [ ] Laptop charged, API and app started in two terminals, a test run of the full loop done.
- [ ] Google Form for the baseline group with the same topics the chat asks (purpose, users, features, platforms, budget, deadline).
- [ ] Printed brief cards, consent text, SUS sheets, stopwatch.
