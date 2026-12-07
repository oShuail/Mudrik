'use client';
// Settings on this device: language, sidebar default, server status (GET /health), and clearing the
// project list kept in this browser. There are no accounts in this prototype, and the page says so.
import {useEffect, useState} from 'react';
import AppShell, {COLLAPSE_KEY_NAME} from '../../components/platform/AppShell';
import Icon from '../../components/platform/Icon';
import {PageHeader} from '../../components/platform/PageParts';
import {forgetAllProjects, listProjects} from '../../lib/projects';
import {useShellLang} from '../../lib/usePlatformLang';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000'; // same default as lib/api.ts

function Settings() {
  const {p, t, lang, setLang} = useShellLang();
  const [health, setHealth] = useState<{status: string; storage?: string} | null | 'down'>(null);
  const [sidebar, setSidebar] = useState<'0' | '1'>('0');
  const [count, setCount] = useState(0);
  const [cleared, setCleared] = useState(false);

  useEffect(() => {
    fetch(`${API}/health`).then(r => r.json()).then(setHealth).catch(() => setHealth('down'));
    setSidebar(window.localStorage.getItem(COLLAPSE_KEY_NAME) === '1' ? '1' : '0');
    setCount(listProjects().length);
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
          {health && health !== 'down' && health.storage === 'memory' && <p className="mk-muted">{p.settings.storage}: {p.settings.memory}</p>}
        </div>
        {health === null ? <span className="mk-badge">{p.common.loading}</span>
          : health === 'down' ? <span className="mk-badge mk-badge-closed">{p.settings.serverDown}</span>
          : <span className="mk-badge mk-badge-approved"><Icon name="check" size={14} />{p.settings.serverOk}</span>}
      </section>
      <section className="mk-card mk-setting">
        <div><h2>{p.settings.data}</h2><p className="mk-muted">{p.settings.dataBody}</p></div>
        <button type="button" className="mk-btn mk-btn-ghost mk-btn-sm" disabled={!count || cleared}
          onClick={() => { forgetAllProjects(); setCount(0); setCleared(true); }}>
          {cleared ? p.settings.cleared : `${p.settings.clear} (${count})`}
        </button>
      </section>
      <section className="mk-card mk-setting">
        <div><h2>{p.settings.account}</h2><p className="mk-muted">{p.settings.accountBody}</p></div>
        <span className="mk-avatar"><Icon name="user" size={18} /></span>
      </section>
    </div>
  );
}

export default function SettingsPage() {
  return <AppShell active="settings"><Settings /></AppShell>;
}
