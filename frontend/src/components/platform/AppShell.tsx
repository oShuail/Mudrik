'use client';
// Platform shell: collapsible sidebar + top bar. Laptop: full sidebar, collapsible to icons.
// iPad: icons by default. Mobile: hidden, opened as a drawer from the top bar.
// A page that does not exist yet is listed as "soon" and is not a link: nothing pretends to work.
import {useEffect, useState, type ReactNode} from 'react';
import Icon from './Icon';
import Logo from './Logo';
import {ShellLangContext, usePlatformLang} from '../../lib/usePlatformLang';
import type {PlatformText} from '../../lib/platformText';

export type NavKey = keyof PlatformText['nav'];

const CLIENT_NAV: {key: NavKey; icon: string; href: string | null}[] = [
  {key: 'home', icon: 'home', href: '/'},
  {key: 'projects', icon: 'folder', href: '/projects'},
  {key: 'chat', icon: 'chat', href: '/workspace'},
  {key: 'preview', icon: 'phone', href: '/app-preview'},
  {key: 'editor', icon: 'pen', href: '/editor'},
  {key: 'versions', icon: 'history', href: '/versions'},
  {key: 'proposal', icon: 'doc', href: '/proposal'},
];
const STUDIO_NAV: typeof CLIENT_NAV = [{key: 'company', icon: 'dashboard', href: '/company'}];
const FOOT_NAV: typeof CLIENT_NAV = [{key: 'settings', icon: 'settings', href: '/settings'}];

export const COLLAPSE_KEY_NAME = 'mudrik.platform.sidebar';

export default function AppShell({active, children}: {active: NavKey; children: ReactNode}) {
  const shellLang = usePlatformLang();
  const {lang, dir, t, toggle} = shellLang;
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem(COLLAPSE_KEY_NAME);
    setCollapsed(saved ? saved === '1' : window.innerWidth < 1200);
  }, []);
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawer(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);

  const flip = () => setCollapsed(c => {
    window.localStorage.setItem(COLLAPSE_KEY_NAME, c ? '0' : '1');
    return !c;
  });

  const item = ({key, icon, href}: (typeof CLIENT_NAV)[number]) => {
    const label = t.nav[key];
    const body = (
      <>
        <Icon name={icon} />
        <span className="mk-nav-label">{label}</span>
        {!href && <span className="mk-soon">{t.soon}</span>}
      </>
    );
    return (
      <li key={key}>
        {href ? (
          <a href={href} className="mk-nav-item" aria-current={key === active ? 'page' : undefined} title={label}
            onClick={() => setDrawer(false)}>{body}</a>
        ) : (
          <span className="mk-nav-item" aria-disabled="true" title={`${label} · ${t.soon}`}>{body}</span>
        )}
      </li>
    );
  };

  return (
    <div className="mk mk-shell" dir={dir} lang={lang} data-collapsed={collapsed} data-drawer={drawer}>
      <a className="mk-skip" href="#mk-main">{t.skip}</a>
      <aside className="mk-sidebar" aria-label={t.menu}>
        <div className="mk-sidebar-head">
          <a href="/" className="mk-sidebar-logo" aria-label={t.nav.home}><Logo size={34} compact={collapsed && !drawer} /></a>
          <button type="button" className="mk-icon-btn mk-only-mobile" onClick={() => setDrawer(false)} aria-label={t.close}>
            <Icon name="close" />
          </button>
        </div>
        <nav className="mk-nav">
          <ul>{CLIENT_NAV.map(item)}</ul>
          <p className="mk-nav-group">{t.companyGroup}</p>
          <ul>{STUDIO_NAV.map(item)}</ul>
          <ul className="mk-nav-foot">{FOOT_NAV.map(item)}</ul>
        </nav>
        <a className="mk-account" href="/login" title={t.accountNote}>
          <span className="mk-avatar"><Icon name="user" size={18} /></span>
          <span className="mk-account-text"><strong>{t.account}</strong><small>{t.accountNote}</small></span>
        </a>
        <button type="button" className="mk-collapse mk-hide-mobile" onClick={flip}
          aria-label={collapsed ? t.expand : t.collapse} aria-expanded={!collapsed} title={collapsed ? t.expand : t.collapse}>
          <Icon name="collapse" />
          <span className="mk-nav-label">{collapsed ? t.expand : t.collapse}</span>
        </button>
      </aside>
      <div className="mk-scrim" onClick={() => setDrawer(false)} aria-hidden="true" />
      <div className="mk-body">
        <header className="mk-topbar">
          <button type="button" className="mk-icon-btn mk-only-mobile" onClick={() => setDrawer(true)}
            aria-label={t.menu} aria-expanded={drawer}><Icon name="menu" /></button>
          <p className="mk-page-title">{t.nav[active]}</p>
          <button type="button" className="mk-chip" onClick={toggle} lang={lang === 'ar' ? 'en' : 'ar'}>
            <Icon name="globe" size={16} />{t.toLang}
          </button>
        </header>
        <div id="mk-main" className="mk-content"><ShellLangContext.Provider value={shellLang}>{children}</ShellLangContext.Provider></div>
      </div>
    </div>
  );
}
