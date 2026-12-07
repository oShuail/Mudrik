'use client';
// Settings on this device: language, sidebar default, server status and storage (GET /health), and the
// signed-in account.
import {useEffect, useState} from 'react';
import AppShell, {COLLAPSE_KEY_NAME} from '../../components/platform/AppShell';
import Icon from '../../components/platform/Icon';
import {PageHeader} from '../../components/platform/PageParts';
import {loginUrl, signOut, useUser} from '../../lib/auth';
import {useShellLang} from '../../lib/usePlatformLang';
import {Spinner} from '../../components/platform/Loading';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000'; // same default as lib/api.ts

function Settings() {
  const {p, t, a, lang, setLang} = useShellLang();
  const {user} = useUser();
  const [health, setHealth] = useState<{status: string; storage?: string} | null | 'down'>(null);
  const [sidebar, setSidebar] = useState<'0' | '1'>('0');

  useEffect(() => {
    fetch(`${API}/health`).then(r => r.json()).then(setHealth).catch(() => setHealth('down'));
    setSidebar(window.localStorage.getItem(COLLAPSE_KEY_NAME) === '1' ? '1' : '0');
  }, []);

  const pickSidebar = (v: '0' | '1') => { window.localStorage.setItem(COLLAPSE_KEY_NAME, v); setSidebar(v); window.location.reload(); };

  return (
    <div className="mk-page mk-page-narrow">
      <PageHeader title={t.nav.settings} subtitle={p.settings.subtitle} />
      <section className="mk-card mk-setting">
        <div><h2>{p.settings.language}</h2><p className="mk-muted">{p.settings.languageBody}</p></div>
        <div className="mk-segment" role="group" aria-label={p.settings.language}>
          <button type="button" aria-pressed={lang === 'ar'} onClick={() => setLang('ar')} lang="ar">العربية</button>
          <button type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')} lang="en">English</button>
        </div>
      </section>
      <section className="mk-card mk-setting">
        <div><h2>{p.settings.sidebar}</h2><p className="mk-muted">{p.settings.sidebarBody}</p></div>
        <div className="mk-segment" role="group" aria-label={p.settings.sidebar}>
          <button type="button" aria-pressed={sidebar === '0'} onClick={() => pickSidebar('0')}>{p.settings.expanded}</button>
          <button type="button" aria-pressed={sidebar === '1'} onClick={() => pickSidebar('1')}>{p.settings.collapsed}</button>
        </div>
      </section>
      <section className="mk-card mk-setting">
        <div>
          <h2>{p.settings.server}</h2>
          <p className="mk-muted"><bdi>{API}</bdi></p>
          {health && health !== 'down' && health.storage && <p className="mk-muted">{p.settings.storage}: {a.storage[health.storage] ?? health.storage}</p>}
        </div>
        {health === null ? <span className="mk-badge"><Spinner size={14} />{p.common.loading}</span>
          : health === 'down' ? <span className="mk-badge mk-badge-closed">{p.settings.serverDown}</span>
          : <span className="mk-badge mk-badge-approved"><Icon name="check" size={14} />{p.settings.serverOk}</span>}
      </section>
      <section className="mk-card mk-setting">
        <div>
          <h2>{p.settings.account}</h2>
          {user ? <p className="mk-muted"><bdi dir="ltr">{user.email}</bdi> · {a.roles[user.role]}{user.studio ? <> · <bdi>{user.studio}</bdi></> : null}</p>
            : <p className="mk-muted">{a.needSignInBody}</p>}
        </div>
        {user ? <button type="button" className="mk-btn mk-btn-ghost mk-btn-sm" onClick={() => { signOut(); window.location.assign('/login'); }}>{a.signOut}</button>
          : <a className="mk-btn mk-btn-primary mk-btn-sm" href={loginUrl('/settings')}>{a.signIn}</a>}
      </section>
    </div>
  );
}

export default function SettingsPage() {
  return <AppShell active="settings"><Settings /></AppShell>;
}
