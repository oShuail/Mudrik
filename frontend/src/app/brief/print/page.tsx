'use client';
// RE-O4: the brief as a PDF (the browser's "Save as PDF"). One document the office files and the client
// keeps: land, family, the space table per floor with the allowed areas, cost and fees with ranges and
// sources, the house (front elevation and a plan per floor) and the office's approval stamp. ?id=<brief> for the client, ?sub=<id>
// for the office (the frozen submitted version).
import {useEffect, useState} from 'react';
import NeedsBoard from '../../../components/realestate/NeedsBoard';
import {HousePrint} from '../../../components/realestate/house/HouseViewer';
import Logo from '../../../components/platform/Logo';
import {ApiError} from '../../../lib/api';
import {getBrief, type Board, type BriefSpec, type PreviewStatus} from '../../../lib/brief';
import {BRIEF_TEXT} from '../../../lib/briefText';
import {call} from '../../../lib/studio';
import {ShellLangContext, usePlatformLang} from '../../../lib/usePlatformLang';

interface Doc { title: string; office: string; spec: BriefSpec; board: Board; status: PreviewStatus; version: number | null }

export default function PrintBrief() {
  const shell = usePlatformLang();
  const b = BRIEF_TEXT[shell.lang];
  const [doc, setDoc] = useState<Doc | null>(null);
  const [failure, setFailure] = useState('');
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const id = q.get('id'), sub = q.get('sub');
    const load = id
      ? getBrief(id).then(v => ({title: v.spec?.meta.title ?? '', office: v.office?.name ?? '', spec: v.spec!, board: v.board!, status: v.preview, version: v.version}))
      : call<{brief: BriefSpec; board: Board; version: number; status: string; decision: {at: string; by: string} | null}>(`/company/submissions/${sub}`).then(s => ({
          title: s.brief.meta.title, office: '', spec: s.brief, board: s.board, version: s.version,
          status: (s.status === 'approved' && s.decision ? {status: 'approved', stamp: {office: '', at: s.decision.at, version: s.version, by: s.decision.by}} : {status: s.status === 'submitted' || s.status === 'in_review' ? 'sent' : 'draft', stamp: null}) as PreviewStatus}));
    load.then(d => { setDoc(d); setTimeout(() => window.print(), 600); })
      .catch(e => setFailure(e instanceof ApiError ? e.detail : String(e)));
  }, []);
  return (
    <ShellLangContext.Provider value={shell}>
      <main className="mk mk-print" dir={shell.dir} lang={shell.lang}>
        {failure && <p role="alert">{failure}</p>}
        {doc && (
          <article>
            <header className="mk-print-head">
              <Logo size={28} />
              <div><h1>{doc.title || b.pageTitle}</h1><p>{doc.office}{doc.version ? ` · v${doc.version}` : ''} · {new Date().toLocaleDateString(shell.lang === 'ar' ? 'ar-SA' : 'en-GB')}</p></div>
              <button type="button" className="mk-btn mk-btn-primary mk-btn-sm mk-no-print" onClick={() => window.print()}>{b.print}</button>
            </header>
            <p className="mk-print-banner">{b.preliminary} {b.dataDate}: {doc.board.data_date}.</p>
            {doc.board.house?.available && <section><h2>{b.preview}</h2><HousePrint house={doc.board.house} status={doc.status} /></section>}
            <section><h2>{b.board}</h2><NeedsBoard board={doc.board} spec={doc.spec} sourcesOpen /></section>
          </article>
        )}
      </main>
    </ShellLangContext.Provider>
  );
}
