'use client';
// The app's features as a calm list, grouped (included, needs review, out of scope; empty groups hidden),
// one line each: the name, how important it is, and only the notes that matter (who asked for it, or a
// feasibility problem with its reason). Used on the proposal and in the studio's review.
import type {AppSpec} from '../../lib/contracts';
import {byImportance, featureName} from '../../lib/features';
import {fitTone, type ScopeReport} from '../../lib/scope';
import {usePanelText} from '../../lib/usePlatformLang';
import Icon from './Icon';

type Feature = AppSpec['features'][number];

export default function FeatureList({features, feasibility}: {features: Feature[]; feasibility?: ScopeReport['feasibility']}) {
  const {f} = usePanelText();
  const r = f.proposal, L = f.labels;
  const fe = new Map((feasibility ?? []).map(x => [x.feature_id, x]));
  const groups: [string, Feature[], string][] = [
    [r.included, byImportance(features.filter(x => (x.status ?? 'included') === 'included')), 'approved'],
    [r.review, byImportance(features.filter(x => x.status === 'needs_review')), 'review'],
    [r.excluded, byImportance(features.filter(x => x.status === 'excluded')), 'closed'],
  ];
  return (
    <div className="mk-features">
      {groups.filter(([, list]) => list.length).map(([title, list, tone]) => (
        <section key={title} className="mk-features-group" data-tone={tone}>
          <h3><span className="mk-features-dot" />{title}<span className="mk-count">{list.length}</span></h3>
          <ul>
            {list.map(x => {
              const issue = fe.get(x.catalog_id ?? x.title ?? '') ?? fe.get(x.id);
              const bad = issue && issue.status !== 'supported';
              return (
                <li key={x.id} data-priority={x.priority ?? 'should'} data-issue={bad || undefined}>
                  <span className="mk-features-name"><bdi>{featureName(x)}</bdi></span>
                  <span className="mk-features-meta">
                    {x.priority && <span>{L.priority[x.priority]}</span>}
                    {x.source && x.source !== 'client' && <span>{L.source[x.source]}</span>}
                  </span>
                  {bad && (
                    <span className={`mk-features-issue mk-tone-${fitTone(issue.status)}`} title={issue.reason}>
                      <Icon name="layers" size={12} />{L.feasibility[issue.status] ?? issue.status}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
