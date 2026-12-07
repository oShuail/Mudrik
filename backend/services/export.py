"""6.3 proposal export. JSON here (the spec plus the proposal it was sent in); the PDF is the
frontend's print view of the same submission (/proposal/print, "Save as PDF" in the browser), so
Arabic text shapes correctly without a server-side PDF font stack."""
from __future__ import annotations

from datetime import datetime, timezone

EXPORT_FORMAT = 'mudrik.proposal/v1'


def export_proposal(sub: dict, audience: str) -> dict:
    """``audience``: 'client' or 'company'. Estimate overrides are internal to the company."""
    body = {
        'format': EXPORT_FORMAT, 'exported_at': datetime.now(timezone.utc).isoformat(),
        'submission': {k: sub.get(k) for k in ('id', 'session_id', 'sector', 'version', 'status', 'submitted_at',
                                               'review_started_at', 'decision', 'comments')},
        'spec': sub['spec'], 'scope': sub['scope'], 'history': sub['history'],
        'notes': ['Estimates come from the demo studio catalog and rates (invented demo data).'],
    }
    if audience == 'company':
        body['company_id'] = sub['company_id']
        body['similar_projects'] = sub['similar_projects']
        body['estimate_overrides'] = sub['estimate_overrides']
    return body
