'use client';
// One company page: the shell (signed-in company accounts only), the company profile loaded once, and
// a header with the page's title and one line of what it is for (per sector where it differs).
import {useCallback, useEffect, useState, type ReactNode} from 'react';
import AppShell, {type NavKey} from '../platform/AppShell';
import {PageHeader} from '../platform/PageParts';
import {LoadingBlock} from '../platform/Loading';
import {ApiError} from '../../lib/api';
import {COMPANY_TEXT} from '../../lib/companyText';
import {getProfile, type CompanyProfile, type Sector} from '../../lib/studio';
import {useShellLang} from '../../lib/usePlatformLang';

export const errorText = (e: unknown) => (e instanceof ApiError ? e.detail : String(e));

export type CompanyPageKey = 'clients' | 'works' | 'ai' | 'pricing' | 'link';
type Body = (props: {profile: CompanyProfile; reload: () => void}) => ReactNode;

const pick = (v: string | Record<Sector, string>, s: Sector) => (typeof v === 'string' ? v : v[s]);

function Frame({page, children}: {page: CompanyPageKey; children: Body}) {
  const {lang} = useShellLang();
  const [profile, setProfile] = useState<CompanyProfile | null>(null);
  const [failure, setFailure] = useState('');
  const reload = useCallback(() => { getProfile().then(setProfile).catch(e => setFailure(errorText(e))); }, []);
  useEffect(reload, [reload]);
  if (failure) return <div className="mk-page"><p className="mk-card mk-error" role="alert">{failure}</p></div>;
  if (!profile) return <div className="mk-page"><LoadingBlock /></div>;
  const t = COMPANY_TEXT[lang].pages[page];
  return (
    <div className="mk-page mk-company-page" data-page={page} data-sector={profile.sector}>
      <PageHeader title={pick(t.title, profile.sector)} subtitle={pick(t.body, profile.sector)} />
      {children({profile, reload})}
    </div>
  );
}

export default function CompanyFrame({active, page, children}: {active: NavKey; page: CompanyPageKey; children: Body}) {
  return <AppShell active={active} requires="studio"><Frame page={page}>{children}</Frame></AppShell>;
}
