# Real estate kickoff (RE-O6): Mudrik for engineering design offices

Status: proposed by Omar (phase owner) on 7 Dec 2026 and built the same day; a teammate who disagrees changes it by PR.

## The problem in 3 lines
A family comes to a design office and says "I want a villa" without knowing what exactly. The office spends meetings pulling out the needs, the budget turns out too small after the concept, and redesigns pile up.
Nobody writes down, before the concept, what the family needs, what the plot allows and roughly what it costs.

## The customer
- **The office pays; its client uses Mudrik free.** The office sets up its workspace once (design fee, services), sends its link to clients, and reviews and approves their briefs.
- One sector per company: a company is an app studio or a design office, never both.

## What Mudrik does, and doesn't
- Does (stage 1, the idea): the needs brief (space program per floor against the allowed area), the building rules for the plot with the stricter values, the cost range and fees with sources, and a preliminary massing preview (blocks and zones inside the allowed envelope). The office approves the brief and the preview together, as a direction to start the concept from.
- Doesn't: architectural drawings, structural or MEP work, permits, anything sent to Balady, generated images, floor plans or facades. Riyadh single-family villas only in v1.

## Built (7 Dec)
`backend/real_estate` (Brief Spec, rules engine, room program, costs, preview layout, chat, edits with the impact card, uploads), the `/brief` page, the PDF, the office review and settings in the same dashboard, the App | Villa switch, and `scripts/seed_dev_office.py`. Evidence: `docs/eval_report.md` section 8.

## Still needs people
- RE-E1: interview 3 to 5 design offices (fee method, room sizes, whether they would pay, whether they accept approving a preview).
- RE-H4: ~300 real estate edit messages written by people, a blind second labelling of 100, and kappa; then RE-O8 retrains the change classifier.
- RE-H5: a second person checks the 42 rule values against the PDFs, and someone asks the Riyadh Amanah which values apply.
- RE-H2 review: Abdulrhman checks every `working` line of the 3 demo briefs.
