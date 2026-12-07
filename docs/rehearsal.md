# 7.4 Rehearse twice and prepare Q&A

## Rehearsals (fill in)
| # | Date | Total time | Over by | Demo worked live? | What to cut or fix |
|---|---|---|---|---|---|
| 1 | | | | | |
| 2 | | | | | |
Rule: if over time, cut slides, never the demo.

## Every member: the whole system in 1 minute
> A client chats about the app he wants. The AI writes a draft, and our backend turns it into one structured file, the App Spec. Fixed components draw a clickable prototype from it. When the client asks for a change, a trained classifier decides if it's small, a new feature, vague or a question. Small changes apply at once; features show the cost and budget impact first. Every change is a version. When he's happy he sends one locked version; the studio signs in, sees the estimate, the risks and similar past projects, and approves or pins comments on what to change.

## Q&A: short answers
**How is this different from Lovable (or v0, Bolt)?**
> They generate code. We generate an agreement, checked against what the studio can actually build and what it costs. Our output is a locked proposal both sides approved, not an app.

**Why not let the LLM do everything?**
> Because then the price, the scope and the lock would depend on a model that can make things up. The LLM only writes a draft or a small edit. Fixed rules and our trained models decide the route, the cost and the state, and the server checks every change against the schema.

**Where is your data from?**
> Public datasets for training: RICO, CLAY and VINS screenshots for the detector, PROMISE for requirements, Deep-SE for effort, real Arabic app reviews for change messages. Some training text is synthetic and we report its share: about 20% for the requirement classifier, about 78% for the change classifier. That is why we test only on text the model never trained on, including real app reviews. The demo studio's catalog and past projects are invented demo data, and we say so on screen.

**Are the estimates reliable?**
> They are ranges from the studio's own catalog and rates, not a binding quote. We tried to predict effort with a model and it did not beat the median, so we don't use it. The studio can override any estimate, and every override is saved next to the original: that is the training data a real estimator needs.

**Why would a studio pay for this?**
> Rework they can't charge for. One disputed feature can cost a week. Mudrik gives them an approved scope before building, an inbox with budget fit and risks, and a record of exactly what the client agreed to.

**What if the client asks for something the studio doesn't offer?**
> It's marked "not in catalog" and priced as "awaiting review", never invented. The studio sees it flagged in the review.

**Is it secure? Can one studio see another's proposals?**
> Studios sign in, and every studio route returns only that studio's data: we test that another studio gets "not found". Passwords are hashed. What's not done yet: a database (data is in memory) and email notifications.

**How accurate is the change classifier in real life?**
> 0.875 macro F1 on 240 held-out prototype-style messages, 0.52 on real Arabic app reviews, which are messier. The important number: a new feature was never treated as a small change.

**Did you test it with real users?**
> (Say what is true on the day: the study results from `docs/eval_report.md`, or "not yet; the kit is ready and here is the protocol".) Never quote a number we did not measure.

**Why real estate next?**
> Same problem: a developer and a landowner agree on what to build before the money is spent. We already have public Riyadh deal and rent data, and the dashboard was built with a sector switch from the start.

## Final check (day of the talk)
- [ ] Laptop charged, charger in the bag
- [ ] API and app started in two terminals, full demo loop run once that morning
- [ ] Studio window signed in, client window on the AI chat page
- [ ] Backup video on the desktop, opened in a player
- [ ] Slides on the laptop **and** a USB stick
- [ ] Phone hotspot ready if the venue Wi-Fi fails (the app runs locally; only the LLM needs internet)
