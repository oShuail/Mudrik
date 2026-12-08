'use client';
// The client link (/start/<slug>): copy it, send it by WhatsApp, or open the page as a client sees it.
import {useEffect, useState} from 'react';
import ClientLink from '../../../components/company/ClientLink';
import CompanyFrame from '../../../components/company/CompanyFrame';
import Icon from '../../../components/platform/Icon';
import {COMPANY_TEXT} from '../../../lib/companyText';
import type {CompanyProfile} from '../../../lib/studio';
import {useShellLang} from '../../../lib/usePlatformLang';

function Link({profile}: {profile: CompanyProfile}) {
  const {lang} = useShellLang();
  const k = COMPANY_TEXT[lang].link;
  const [url, setUrl] = useState(`/start/${profile.slug}`);
  useEffect(() => { setUrl(`${window.location.origin}/start/${profile.slug}`); }, [profile.slug]);
  const mark = () => window.localStorage.setItem(`mudrik.linkShared.${profile.slug}`, '1');
  return (
    <div className="mk-narrow mk-link-page">
      <ClientLink slug={profile.slug} accepted={profile.status === 'approved'} onCopied={mark} />
      <ol className="mk-how mk-link-steps">{k.steps.map((s, i) => <li key={s}><span>{i + 1}</span>{s}</li>)}</ol>
      <div className="mk-row-actions">
        <a className="mk-btn mk-btn-ghost mk-btn-sm" href={`https://wa.me/?text=${encodeURIComponent(k.message(profile.name, url))}`}
          target="_blank" rel="noreferrer" onClick={mark}><Icon name="chat" size={16} />{k.whatsapp}</a>
        <a className="mk-btn mk-btn-ghost mk-btn-sm" href={`/start/${profile.slug}`} target="_blank" rel="noreferrer"><Icon name="eye" size={16} />{k.open}</a>
      </div>
    </div>
  );
}

export default function LinkPage() {
  return <CompanyFrame active="companyLink" page="link">{({profile}) => <Link profile={profile} />}</CompanyFrame>;
}
