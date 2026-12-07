# M1 · 7.3 presentation

Deck (draft, 10 slides, speaker notes inside): https://claude.ai/artifact/A3GsS9AAkAZzMEMWBdbg3T (Omar's account; share it with the team from the deck's Share menu). This file stays the source for the speaker scripts.

Timing: problem 1.5 min, solution 2 min, results 1.5 min, demo 3 min, close 0.5 min. Each member presents their own work. Use only real measured results and consented interview quotes.

## Slide 1: The problem (draft, task 1.1)
**On the slide**
- Title: *"A week of building, then: this isn't what I meant."*
- Left: a WhatsApp chat with screenshots and notes. Right: an app screen with a red "rejected" stamp. One arrow between them labelled "1 week of development".
- Bottom line: *Small app studios find out what the client wanted after they've built it.*
- Evidence line: *"Nearly half of failed projects fail mainly because of inaccurate requirements." PMI Pulse of the Profession, 2014 (2,000+ practitioners)*. Global data, not Saudi studios: say so if asked.
- Space for one real interview quote (task 1.2). Leave it out if we have none; never invent one.

**Speaker script (about 45 seconds)**
> A client asks a small studio in Riyadh for a coffee app. The owner meets them three times, takes notes and WhatsApp screenshots, and starts building.
> A week later the client sees the first screens and says: this isn't what I meant.
> The studio built exactly what it understood. Now it reworks for free, or loses the client.
> And many clients don't even know what they want at the start. They come with a goal, not a feature list.
> Today the only tool a small studio has for this is a Figma mockup and WhatsApp.

**Why this slide works:** one client, one wasted week, no statistics we can't back up.

## Slide 2: The pitch (draft)
> Mudrik lets a small app studio and its client agree on the app through a clickable prototype, linked to what the studio actually builds and what it costs, before anyone writes code.

## Slide 3: The solution, spec first (draft, task 7.3, about 1 min)
**On the slide**
- One line across the slide: **Chat → App Spec (JSON) → clickable prototype → edits with prices → locked proposal → studio decision**.
- Under it, in small text: *The AI only writes a draft. Fixed rules and trained models decide. Fixed components draw the app. No generated code.*

**Speaker script**
> The client chats in his own words. The AI turns that into a draft, and our backend builds one structured file, the App Spec. Everything else reads that file.
> The prototype is drawn by fixed components, so it never breaks. Every change is a new version of the same file.
> At the end, the client sends one locked version, and the studio approves it or asks for changes.

## Slide 4: The routing table (about 1 min, suggested speaker: Abdulrhman)
| The client writes | Our classifier says | What happens |
|---|---|---|
| "make the button green" | cosmetic | changed at once, saved as a version |
| "rename it to monthly plan" | content | changed at once |
| "add live tracking on a map" | feature / structural | impact card: hours, cost, budget fit; client confirms or cancels |
| "make it better" | vague | Mudrik asks what exactly |
| "do you deliver outside Riyadh?" | question | answered, nothing changes |
| low confidence | | one clarifying question |

**Speaker script**
> The important rule: a new feature can never slip in as a small change. In our test, that mistake happened zero times out of forty feature requests.

## Slide 5: Results (1.5 min, suggested speaker: Omar)
**On the slide** (numbers from `ml/results/results.md`, nothing else)
| Model | Score | Baseline |
|---|---|---|
| Change classifier (240 held-out messages) | macro F1 0.875 | 0.048 |
| Requirement classifier (64 Arabic clauses) | macro F1 0.83 | 0.42 |
| UI detector (modern iPhone screens) | mAP50 0.68 | |
| Scope optimizer (30 over-budget scenarios) | 0 rule violations | same value as greedy |
| Effort estimator | MAE 2.997 | **2.978: it loses** |

End-to-end line: *100/100 scripted edits applied correctly, median 14 ms. Proposal lock and studio review pass 14/14 browser checks.*

**Speaker script**
> Our change classifier routes edits well above the baseline, and the costly mistake never happened.
> And one honest mistake: our effort model did not beat simply guessing the project's median. So we don't use it. The price comes from the studio's own catalog. We expected text to predict effort; it didn't, because issue text rarely explains size.

## Slide 6: Live demo (3 min, suggested: Rawan drives)
Follow `docs/demo_script.md`. No slide text: the app is the slide.

## Slide 7: Close (30 seconds)
**On the slide:** *Second sector: villas with engineering design offices.* Same engine: the family and the office agree on the needs brief, the budget and a preliminary massing preview before any drawing (live: see the real estate close in `docs/demo_script.md`).

**Speaker script**
> We built this for app studios, but the idea is general: agree on a plan, linked to real costs, before anyone builds. Our second sector is villas: the family describes the house, Mudrik checks the building rules and prices it, and the design office approves the brief and the preview, in the same dashboard with the same lock.
> Mudrik: an agreement on the app, before anyone writes code.

## Who presents what (suggested, change by PR)
| Section | Time | Speaker |
|---|---|---|
| Problem + pitch | 1.5 min | Reham |
| Solution + routing | 2 min | Abdulrhman |
| Results | 1.5 min | Omar |
| Live demo | 3 min | Rawan (mouse) + Omar (voice) |
| Close | 0.5 min | Omar |
