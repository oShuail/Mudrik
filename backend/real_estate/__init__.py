"""Real estate module (design offices): a client describes the villa they want on their plot; Mudrik
builds a needs brief (Brief Spec), checks it against the building rules, prices it, draws a preliminary
massing preview, and the design office reviews and approves it. Plan: docs/real_estate_plan.html.

Everything numeric comes from data/real_estate (zoning rules, room sizes, cost lines), read once at
startup with checksum checks (data.py). The LLM, when configured, only drafts the facts in the client's
first message; it never sets rule values, areas, costs or fees."""
