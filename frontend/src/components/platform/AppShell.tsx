'use client';
// Platform shell: collapsible sidebar + top bar. Laptop: full sidebar, collapsible to icons.
// iPad: icons by default. Mobile: hidden, opened as a drawer from the top bar.
// A page that does not exist yet is listed as "soon" and is not a link: nothing pretends to work.
import {useEffect, useState, type ReactNode} from 'react';
import Icon from './Icon';
import Logo from './Logo';
import {isMudrik, isStudio, loginUrl, signOut, useUser} from '../../lib/auth';
import {ShellLangContext, usePlatformLang} from '../../lib/usePlatformLang';
import type {PlatformText} from '../../lib/platformText';
import {LoadingBlock, TopProgress} from './Loading';
import {GUIDE_TEXT} from '../../lib/guideText';
import {STAGE_TEXT} from '../../lib/stageText';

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
const STUDIO_NAV: typeof CLIENT_NAV = [
  {key: 'company', icon: 'dashboard', href: '/company'},
  {key: 'companyClients', icon: 'user', href: '/company/clients'},
  {key: 'companyWorks', icon: 'layers', href: '/company/works'},
  {key: 'companyAi', icon: 'spark', href: '/company/ai'},
  {key: 'companyPricing', icon: 'gauge', href: '/company/pricing'},
  {key: 'companyLink', icon: 'arrow', href: '/company/link'},
];
const MUDRIK_NAV: typeof CLIENT_NAV = [{key: 'admin', icon: 'gauge', href: '/admin'}];
const STUDIO_HIDDEN = new Set<NavKey>(['home', 'projects', 'chat', 'preview', 'editor', 'versions', 'proposal']);
const PROJECT_PAGES = new Set<NavKey>(['chat', 'preview', 'editor', 'versions', 'proposal']);
const FOOT_NAV: typeof CLIENT_NAV = [{key: 'settings', icon: 'settings', href: '/settings'}];

export const COLLAPSE_KEY_NAME = 'mudrik.platform.sidebar';

/** ``requires``: who may see the page. Without the right account the page shows a sign-in prompt
 * instead (the API refuses the data anyway: this is only so nobody sees a broken page). */
/** ``stage``: the client's full-screen dark workspace (no sidebar): a slim top bar whose middle is filled
 * by the page (StageBar), and the page below it. */
export default function AppShell({active, requires, stage, children}: {active: NavKey; requires?: 'client' | 'studio' | 'mudrik'; stage?: boolean; children: ReactNode}) {
  const shellLang = usePlatformLang();
  const {lang, dir, t, a, toggle} = shellLang;
  const {user, ready} = useUser();
  const [here, setHere] = useState('/');  // read after mount, so server and browser render the same HTML
  useEffect(() => { setHere(window.location.pathname + window.location.search); }, []);
  const gate = !ready ? 'wait'
    : requires && !user ? 'signin'
    : requires === 'mudrik' && !isMudrik(user) ? 'mudrik'
    : requires === 'studio' && !isStudio(user) ? 'studio'
    : requires === 'client' && (isStudio(user) || isMudrik(user)) ? 'client' : null;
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

  const content = (<>
          {gate === 'wait' ? <div className="mk-page"><LoadingBlock /></div>
            : gate ? (
              <div className="mk-page mk-page-narrow">
                <section className="mk-card mk-empty" data-gate={gate}>
                  <span className="mk-feature-icon"><Icon name="user" size={24} /></span>
                  <h2>{gate === 'signin' ? a.needSignIn : gate === 'studio' ? a.studioOnly : gate === 'mudrik' ? a.mudrikOnly : a.clientOnly}</h2>
                  <p>{gate === 'signin' ? a.needSignInBody : gate === 'studio' ? a.studioOnlyBody : gate === 'mudrik' ? a.mudrikOnlyBody : a.clientOnlyBody}</p>
                  <div className="mk-empty-actions">
                    {gate === 'client' ? <a className="mk-btn mk-btn-primary mk-btn-sm" href={isMudrik(user) ? '/admin' : '/company'}>{isMudrik(user) ? t.nav.admin : a.goCompany}</a> : (
                      <>
                        <a className="mk-btn mk-btn-primary mk-btn-sm" href={loginUrl(here)}>{a.signIn}</a>
                        {gate === 'signin' && requires === 'client' && <a className="mk-btn mk-btn-ghost mk-btn-sm" href={`/signup?next=${encodeURIComponent(here)}`}>{a.signUp}</a>}
                      </>
                    )}
                  </div>
                </section>
              </div>
            ) : children}
</>);

  if (stage) {
    const st = STAGE_TEXT[lang];
    return (
      <div className="mk mk-shell mk-stage-theme" dir={dir} lang={lang} data-stage="true">
        <a className="mk-skip" href="#mk-main">{t.skip}</a>
        <TopProgress />
        <header className="mk-stage-top">
          <a href="/projects" className="mk-stage-logo" aria-label={st.projects}><Logo size={30} /></a>
          <div id="mk-stage-slot" className="mk-stage-slot" />
          <nav className="mk-stage-tools" aria-label={t.menu}>
            <a href="/projects" className="mk-stage-tool" aria-current={active === 'projects' ? 'page' : undefined}><Icon name="folder" size={17} /><span>{st.projects}</span></a>
            <button type="button" className="mk-stage-tool" onClick={toggle} lang={lang === 'ar' ? 'en' : 'ar'} data-action="toggle-lang"><Icon name="globe" size={17} /><span>{t.toLang}</span></button>
            {!ready ? null : user ? (
              <button type="button" className="mk-stage-avatar" title={`${user.name || user.email} · ${st.signOut}`} aria-label={st.signOut}
                onClick={() => { signOut(); window.location.assign('/login'); }}>{(user.name || user.email).trim().slice(0, 1)}</button>
            ) : <a className="mk-stage-tool" href={loginUrl(here)}><Icon name="user" size={17} /><span>{a.signIn}</span></a>}
          </nav>
        </header>
        <div id="mk-main" className="mk-stage-main"><ShellLangContext.Provider value={shellLang}>{content}</ShellLangContext.Provider></div>
      </div>
    );
  }

  return (
    <div className="mk mk-shell" dir={dir} lang={lang} data-collapsed={collapsed} data-drawer={drawer}>
      <a className="mk-skip" href="#mk-main">{t.skip}</a>
      <aside className="mk-sidebar" aria-label={t.menu} data-ready={ready ? 'true' : 'false'}>
        <div className="mk-sidebar-head">
          <a href="/" className="mk-sidebar-logo" aria-label={t.nav.home}><Logo size={34} compact={collapsed && !drawer} /></a>
          <button type="button" className="mk-icon-btn mk-only-mobile" onClick={() => setDrawer(false)} aria-label={t.close}>
            <Icon name="close" />
          </button>
        </div>
        <nav className="mk-nav">
          <ul>{CLIENT_NAV.filter(n => !PROJECT_PAGES.has(n.key) && !((isStudio(user) || isMudrik(user)) && STUDIO_HIDDEN.has(n.key))).map(item)}</ul>
          {!(isStudio(user) || isMudrik(user)) && <><p className="mk-nav-group">{GUIDE_TEXT[lang].navProject}</p>
            <ul>{CLIENT_NAV.filter(n => PROJECT_PAGES.has(n.key)).map(item)}</ul></>}
          {(!user || isStudio(user)) && <><p className="mk-nav-group">{t.companyGroup}</p><ul>{STUDIO_NAV.filter(n => (user && isStudio(user)) || n.key === 'company').map(item)}</ul></>}
          {isMudrik(user) && <><p className="mk-nav-group">{t.mudrikGroup}</p><ul>{MUDRIK_NAV.map(item)}</ul></>}
          <ul className="mk-nav-foot">{FOOT_NAV.map(item)}</ul>
        </nav>
        {user ? (
          <div className="mk-account" title={user.email}>
            <span className="mk-avatar"><Icon name="user" size={18} /></span>
            <span className="mk-account-text"><strong><bdi>{user.name || user.email}</bdi></strong>
              <small>{a.roles[user.role]}{user.studio ? <> · <bdi>{user.studio}</bdi></> : null}</small></span>
            <button type="button" className="mk-icon-btn mk-icon-btn-sm mk-account-out" title={a.signOut} aria-label={a.signOut}
              onClick={() => { signOut(); window.location.assign('/login'); }}><Icon name="close" size={16} /></button>
          </div>
        ) : (
          <a className="mk-account" href={loginUrl(here)} title={a.signIn}>
            <span className="mk-avatar"><Icon name="user" size={18} /></span>
            <span className="mk-account-text"><strong>{a.signIn}</strong><small>{a.signUp}</small></span>
          </a>
        )}
        <button type="button" className="mk-collapse mk-hide-mobile" onClick={flip}
          aria-label={collapsed ? t.expand : t.collapse} aria-expanded={!collapsed} title={collapsed ? t.expand : t.collapse}>
          <Icon name="collapse" />
          <span className="mk-nav-label">{collapsed ? t.expand : t.collapse}</span>
        </button>
      </aside>
      <div className="mk-scrim" onClick={() => setDrawer(false)} aria-hidden="true" />
      <div className="mk-body">
        <TopProgress />
        <header className="mk-topbar">
          <button type="button" className="mk-icon-btn mk-only-mobile" onClick={() => setDrawer(true)}
            aria-label={t.menu} aria-expanded={drawer}><Icon name="menu" /></button>
          <p className="mk-page-title">{t.nav[active]}</p>
          <button type="button" className="mk-chip" onClick={toggle} lang={lang === 'ar' ? 'en' : 'ar'}>
            <Icon name="globe" size={16} />{t.toLang}
          </button>
        </header>
        <div id="mk-main" className="mk-content"><ShellLangContext.Provider value={shellLang}>{content}        </ShellLangContext.Provider></div>
      </div>
    </div>
  );
}
