'use client';
// 6.1 Proposal & approval. Reads the open project's current spec and scope report (GET /sessions/{id}/scope).
// Send: review checkbox, then a lock warning, then POST /submit freezes the version as an immutable
// submission (the lock is enforced by the API: any edit returns 409). Withdraw works until the studio
// starts its review. The studio's decision and its pinned comments show here; export as JSON or print.
import {useEffect, useState} from 'react';
import {ApiError, downloadMyExport, getMySubmission, reopenProposal, submitProposal, withdrawProposal, type MySubmission} from '../../lib/api';
import AppShell from '../../components/platform/AppShell';
import Icon from '../../components/platform/Icon';
import ProjectJourney from '../../components/platform/ProjectJourney';
import {EmptyState, PageHeader, ProjectGate, StateBadge, appName} from '../../components/platform/PageParts';
import type {Feature} from '../../lib/contracts';
import {useCurrentProject} from '../../lib/projects';
import {fitTone, getScope, num, type ScopeReport} from '../../lib/scope';
import {useShellLang} from '../../lib/usePlatformLang';
import {LoadingBlock} from '../../components/platform/Loading';
import {byImportance, featureName} from '../../lib/features';

function Proposal() {
  const {t, f, p, lang} = useShellLang();
  const r = f.proposal, L = f.labels;
  const {session, setSession, status, error} = useCurrentProject();
  const [scope, setScope] = useState<ScopeReport | null>(null);
  const [scopeError, setScopeError] = useState(false);
  const [sub, setSub] = useState<MySubmission | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const spec = session?.spec ?? null;
  const state = session?.state ?? '';
  const canSend = (state === 'editing' || state === 'ready') && !session?.pending;
  const sent = sub && sub.status !== 'withdrawn' && !canSend ? sub : null;

  useEffect(() => {
    if (!session?.id) return;
    getMySubmission(session.id).then(setSub).catch(() => setSub(null));
  }, [session?.id, session?.state]);
  useEffect(() => {
    if (!confirming) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setConfirming(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirming]);

  async function act(run: () => Promise<void>) {
    setBusy(true); setFailure('');
    try { await run(); }
    catch (e) { setFailure(e instanceof ApiError ? e.detail : String(e)); }
    finally { setBusy(false); setConfirming(false); }
  }
  const send = () => act(async () => {
    const r = await submitProposal(session!.id, session!.version!);
    setSession(r.session); setSub(r.submission); setReviewed(false);
  });
  const withdraw = () => act(async () => {
    const r = await withdrawProposal(session!.id, session!.version!);
    setSession(r.session); setSub(r.submission);
  });
  const reopen = () => act(async () => { setSession(await reopenProposal(session!.id, session!.version!)); });
  const targetName = (type: string, id: string) =>
    type === 'feature' ? (spec?.features.find(x => x.id === id) ? featureName(spec.features.find(x => x.id === id)!) : id)
    : type === 'screen' ? spec?.screens.find(x => x.id === id)?.title || id : r.general;

  useEffect(() => {
    if (!session?.spec) return;
    getScope(session.id).then(setScope).catch(() => setScopeError(true));
  }, [session?.id, session?.version, session?.spec]);

  const feasibility = new Map(scope?.feasibility.map(x => [x.feature_id, x]) ?? []);
  const groups: [string, Feature[], string][] = spec ? [
    [r.included, byImportance(spec.features.filter(x => (x.status ?? 'included') === 'included')), 'approved'],
    [r.review, byImportance(spec.features.filter(x => x.status === 'needs_review')), 'review'],
    [r.excluded, byImportance(spec.features.filter(x => x.status === 'excluded')), 'closed'],
  ] : [];
  const c = spec?.constraints ?? {};
  const budget = c.budget_sar_max ? `${c.budget_sar_min ? num(c.budget_sar_min, lang) + '–' : ''}${num(c.budget_sar_max, lang)} ${r.sar}` : r.notSet;

  return (
    <div className="mk-page">
      <PageHeader title={t.nav.proposal} subtitle={r.subtitle} actions={spec && (
        <>
          {canSend && <a className="mk-btn mk-btn-ghost mk-btn-sm" href="/editor"><Icon name="pen" size={18} />{r.edit}</a>}
          {sub && <button type="button" className="mk-btn mk-btn-ghost mk-btn-sm mk-no-print" onClick={() => downloadMyExport(session!.id).catch(e => setFailure(String(e)))}><Icon name="doc" size={18} />{r.exportJson}</button>}
          <button type="button" className="mk-btn mk-btn-ghost mk-btn-sm mk-no-print" onClick={() => window.print()}><Icon name="doc" size={18} />{r.exportPdf}</button>
        </>
      )} />
      <ProjectGate status={status} error={error}>
        {!spec || !session ? (
          <EmptyState icon="doc" title={p.projects.unnamed} body={p.common.noPrototype}>
            <a className="mk-btn mk-btn-primary mk-btn-sm" href="/workspace"><Icon name="chat" size={18} />{p.common.goChat}</a>
          </EmptyState>
        ) : (
          <>
            <ProjectJourney state={session.state} />
            {sub && (sent || sub.status === 'withdrawn' || sub.decision) && (
              <section className={`mk-card mk-banner mk-banner-${sub.status}`} role="status">
                <h2 className="mk-card-title"><Icon name={sub.status === 'approved' ? 'check' : sub.status === 'declined' ? 'close' : 'doc'} size={18} />{r.status[sub.status]}</h2>
                {sent && <p className="mk-muted">{r.sentVersion(sub.version)}</p>}
                {sub.decision?.reason && <p><strong>{r.reason}: </strong><bdi>{sub.decision.reason}</bdi></p>}
                {sub.comments.length > 0 && (
                  <div>
                    <p className="mk-label">{r.comments} · {sub.comments.length}</p>
                    <ul className="mk-comments">
                      {sub.comments.map(c => (
                        <li key={c.id}>
                          <span className="mk-badge">{r.target[c.target_type]}{c.target_type !== 'general' && <>: <bdi>{targetName(c.target_type, c.target_id)}</bdi></>}</span>
                          <bdi>{c.text}</bdi>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {(state === 'changes_requested' || state === 'declined') && (
                  <div className="mk-submit-actions">
                    <button type="button" className="mk-btn mk-btn-primary mk-btn-sm" disabled={busy} onClick={reopen}><Icon name="pen" size={16} />{r.reopen}</button>
                    <small className="mk-muted">{r.reopenNote}</small>
                  </div>
                )}
              </section>
            )}
            {failure && <p className="mk-card mk-error" role="alert">{r.failed} <bdi>{failure}</bdi></p>}
            <div className="mk-proposal">
              <div className="mk-proposal-main">
                <section className="mk-card">
                  <div className="mk-proposal-title">
                    <div>
                      <p className="mk-label">{r.summary}</p>
                      <h2>{appName(spec)}</h2>
                    </div>
                    <div className="mk-meta-row">
                      <StateBadge state={session.state} />
                      <span className="mk-badge">{p.common.version} <bdi>v{session.version}</bdi></span>
                      {session.studio && <span className="mk-badge"><Icon name="building" size={14} /><bdi>{session.studio.name}</bdi></span>}
                    </div>
                  </div>
                  <dl className="mk-facts">
                    <div><dt>{r.purpose}</dt><dd><bdi>{spec.meta.purpose}</bdi></dd></div>
                    <div><dt>{r.category}</dt><dd>{L.category[spec.meta.category] ?? spec.meta.category}</dd></div>
                    <div><dt>{r.platforms}</dt><dd><bdi>{spec.meta.platforms.join(' · ')}</bdi></dd></div>
                    {!!spec.meta.users?.length && <div><dt>{r.users}</dt><dd><bdi>{spec.meta.users.join('، ')}</bdi></dd></div>}
                  </dl>
                </section>

                <section className="mk-card">
                  <h2 className="mk-card-title">{r.features} · {spec.features.length}</h2>
                  <div className="mk-feature-cols">
                    {groups.map(([title, list, tone]) => (
                      <div key={title} className="mk-feature-col">
                        <p className="mk-label"><span className={`mk-badge mk-badge-${tone}`}>{title} · {list.length}</span></p>
                        {list.length === 0 ? <p className="mk-muted">{r.noneHere}</p> : (
                          <ul className="mk-flist">
                            {list.map(x => {
                              const fe = feasibility.get(x.catalog_id ?? x.title ?? '');
                              return (
                                <li key={x.id}>
                                  <strong><bdi>{featureName(x)}</bdi></strong>
                                  <span className="mk-flist-tags">
                                    {x.priority && <span className="mk-badge">{L.priority[x.priority]}</span>}
                                    {x.source && x.source !== 'client' && <span className="mk-badge">{L.source[x.source]}</span>}
                                    {fe && fe.status !== 'supported' && (
                                      <span className={`mk-badge mk-badge-${fitTone(fe.status)}`} title={fe.reason}>{L.feasibility[fe.status] ?? fe.status}</span>
                                    )}
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                </section>

                <section className="mk-card">
                  <h2 className="mk-card-title">{r.screens} · {spec.screens.length}</h2>
                  <ul className="mk-chips">{spec.screens.map(s => <li key={s.id}><bdi>{s.title || s.id}</bdi></li>)}</ul>
                </section>

                {(!!spec.assumptions?.length || !!spec.open_questions?.length) && (
                  <div className="mk-two">
                    {!!spec.assumptions?.length && (
                      <section className="mk-card"><h2 className="mk-card-title">{r.assumptions}</h2>
                        <ul className="mk-bullets">{spec.assumptions.map(a => <li key={a}><bdi>{a}</bdi></li>)}</ul></section>
                    )}
                    {!!spec.open_questions?.length && (
                      <section className="mk-card"><h2 className="mk-card-title">{r.questions}</h2>
                        <ul className="mk-bullets">{spec.open_questions.map(a => <li key={a}><bdi>{a}</bdi></li>)}</ul></section>
                    )}
                  </div>
                )}
              </div>

              <aside className="mk-proposal-side">
                <section className="mk-card mk-budget">
                  <h2 className="mk-card-title">{r.budget}</h2>
                  <dl className="mk-facts">
                    <div><dt>{r.clientBudget}</dt><dd><bdi>{budget}</bdi></dd></div>
                    <div><dt>{r.deadline}</dt><dd>{c.deadline_weeks ? `${c.deadline_weeks} ${r.weeks}` : r.notSet}</dd></div>
                  </dl>
                  {scope ? (
                    <>
                      <p className="mk-label">{r.estimate}</p>
                      <p className="mk-big"><bdi>{num(scope.estimate.sar_min, lang)}–{num(scope.estimate.sar_max, lang)}</bdi> <small>{r.sar}</small></p>
                      <p className="mk-muted">{r.hours}: <bdi>{num(scope.estimate.hours_min, lang)}–{num(scope.estimate.hours_max, lang)}</bdi></p>
                      <p className="mk-meta-row"><span className={`mk-badge mk-badge-${fitTone(scope.budget_fit)}`}>{L.fit[scope.budget_fit] ?? scope.budget_fit}</span></p>
                      {scope.estimate.unpriced.length > 0 && (
                        <div><p className="mk-label">{r.unpriced}</p>
                          <ul className="mk-bullets">{scope.estimate.unpriced.map(u => <li key={u}><bdi>{u}</bdi></li>)}</ul></div>
                      )}
                      <p className="mk-note"><Icon name="gauge" size={14} />
                        {r.estimateNote} ({L.estimateSource[scope.estimate.source] ?? scope.estimate.source})</p>
                    </>
                  ) : scopeError ? <p className="mk-muted" role="status">{r.scopeError}</p> : <LoadingBlock label={p.common.loading} lines={3} />}
                </section>

                <section className="mk-card mk-submit mk-no-print">
                  <h2 className="mk-card-title">{r.submitTitle}</h2>
                  {canSend ? (
                    <>
                      <label className="mk-check">
                        <input type="checkbox" checked={reviewed} onChange={e => setReviewed(e.target.checked)} />
                        <span>{r.reviewed}</span>
                      </label>
                      <p className="mk-note"><Icon name="settings" size={14} />{r.lockNote}</p>
                      <div className="mk-submit-actions">
                        <button type="button" className="mk-btn mk-btn-primary mk-btn-sm" disabled={!reviewed || busy}
                          onClick={() => setConfirming(true)}><Icon name="arrow" size={16} />{r.send}</button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="mk-muted">{sub ? r.status[sub.status] : ''}</p>
                      {state === 'submitted' && (
                        <button type="button" className="mk-btn mk-btn-ghost mk-btn-sm" disabled={busy} onClick={withdraw}>{r.withdraw}</button>
                      )}
                      {state === 'in_review' && <p className="mk-note"><Icon name="eye" size={14} />{r.withdrawLocked}</p>}
                    </>
                  )}
                  <p className="mk-note"><Icon name="layers" size={14} />{r.notified}</p>
                </section>
              </aside>
            </div>
          </>
        )}
      </ProjectGate>
      {confirming && (
        <div className="mk-modal-scrim" onClick={() => setConfirming(false)}>
          <div className="mk-card mk-modal" role="alertdialog" aria-modal="true" aria-labelledby="mk-lock-title"
            aria-describedby="mk-lock-body" onClick={e => e.stopPropagation()}>
            <h2 id="mk-lock-title"><Icon name="settings" size={20} />{r.confirmTitle}</h2>
            <p id="mk-lock-body">{r.confirmBody}</p>
            <div className="mk-modal-actions">
              <button type="button" className="mk-btn mk-btn-primary mk-btn-sm" autoFocus disabled={busy} onClick={send}>
                {busy ? r.sending : r.confirm}</button>
              <button type="button" className="mk-btn mk-btn-ghost mk-btn-sm" onClick={() => setConfirming(false)}>{r.cancel}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ProposalPage() {
  return <AppShell active="proposal" requires="client"><Proposal /></AppShell>;
}
