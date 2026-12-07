"""Scope changes, priced from the demo studio catalog under its documented budget rule."""
from backend.rules.feasibility import check_feasibility
from scripts.check_gold import OVERHEAD, mean_rate


def estimate_scope(spec, catalog, rate=None):
    """``rate``: the studio's mean hourly rate. Default: the catalog's own ``rate`` (a studio catalog
    from backend/services/company.py carries it), else the sample rates in data/demo_company."""
    by_id = {r['id']: r for r in catalog}
    rows, unpriced = [], []
    for feature in spec['features']:
        if feature['status'] == 'excluded' or feature['source'] == 'suggested':
            continue
        row = by_id.get(feature['catalog_id'])
        if feature['status'] != 'included' or row is None or row['status'] in ('unknown', 'not_offered'):
            unpriced.append(feature.get('title') or feature['id'])
        else:
            rows.append(row)
    low = sum(float(r['effort_hours_min']) for r in rows)
    high = sum(float(r['effort_hours_max']) for r in rows) * OVERHEAD
    rate = rate if rate is not None else getattr(catalog, 'rate', None)
    rate = mean_rate() if rate is None else rate
    return dict(hours_min=round(low, 2), hours_max=round(high, 2), sar_min=round(low*rate, 2),
                sar_max=round(high*rate, 2), unpriced=unpriced, source='studio catalog and rates')


def budget_fit(estimate, budget):
    if budget is None:
        return 'no_budget'
    if estimate['sar_min'] > budget:
        return 'over_budget'
    if estimate['unpriced']:
        return 'needs_review'
    return 'within_budget' if estimate['sar_max'] <= budget else 'may_exceed'


def build_impact(before: dict, candidate: dict, estimate: dict) -> dict:
    """Estimate carries the before and after ranges; deltas compare corresponding bounds."""
    prior, current = estimate['before'], estimate['after']
    result = {}
    for key in ('features', 'screens'):
        old, new = ({row['id']: row for row in spec[key]} for spec in (before, candidate))
        def name(row):
            return row.get('title') or row.get('catalog_id') or row['id']
        result['added_' + key] = [name(row) for i, row in new.items() if i not in old]
        result['removed_' + key] = [name(row) for i, row in old.items() if i not in new]
        result['changed_' + key] = [name(row) for i, row in new.items() if i in old and row != old[i]]
    budget = candidate['constraints']['budget_sar_max']
    return dict(**result, estimate=current, previous_estimate=prior, budget_sar=budget,
                effort_change={k: round(current[k] - prior[k], 2) for k in ('hours_min', 'hours_max')},
                budget_fit=budget_fit(current, budget))


def scope_report(spec, catalog, rate=None):
    estimate = estimate_scope(spec, catalog, rate)
    ids = [f['catalog_id'] or f['title'] for f in spec['features'] if f['status'] != 'excluded']
    return dict(estimate=estimate, budget_fit=budget_fit(estimate, spec['constraints']['budget_sar_max']),
                feasibility=check_feasibility(ids, catalog, spec['meta']['platforms']))


def scope_options(spec, catalog):
    """Compare only priced features, with explicit limits for anything awaiting review."""
    from ml.inference.optimizer import optimize_scope
    rows = {r['id']: r for r in catalog}
    included = [f for f in spec['features'] if f['status'] == 'included' and f['source'] != 'suggested']
    by_catalog = {f['catalog_id']: f['id'] for f in included}
    priced_ids = set(by_catalog.values())
    budget = spec['constraints']['budget_sar_max']
    if budget is None:
        return {'status': 'no_budget'}
    rate = getattr(catalog, 'rate', None) or mean_rate()
    inputs = []
    for f in included:
        row = rows.get(f['catalog_id'])
        if row is None or set(f['requires']) - priced_ids or any(d not in by_catalog for d in row['requires']):
            return {'status': 'unresolved_dependencies'}
        requires = sorted(set(f['requires']) | {by_catalog[d] for d in row['requires']})
        inputs.append(dict(id=f['id'], priority=f['priority'], requires=requires,
                           cost_max_sar=float(row['effort_hours_max'])*rate*OVERHEAD,
                           variant_group=row['variant_group']))
    options = optimize_scope(inputs, budget)
    options['unpriced'] = estimate_scope(spec, catalog)['unpriced']
    return options
