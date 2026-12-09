'use client';
import {useEffect, useState} from 'react';
import Icon from '../platform/Icon';
import {useShellLang} from '../../lib/usePlatformLang';

/** The studio's client link (/start/<slug>): a client opens it, signs in or signs up, and starts a
 * project with this studio, priced with its catalog and with its AI context in the chat. */
export default function ClientLink({slug, accepted, onCopied}: {slug: string; accepted: boolean; onCopied?: () => void}) {
  const {a} = useShellLang();
  const [url, setUrl] = useState(`/start/${slug}`);
  const [copied, setCopied] = useState(false);
  useEffect(() => { setUrl(`${window.location.origin}/start/${slug}`); }, [slug]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); onCopied?.(); setTimeout(() => setCopied(false), 2000); }
    catch { /* clipboard blocked: the link is selectable */ }
  };
  return (
    <section className="mk-card mk-share mk-no-print" data-section="client-link">
      <div>
        <h2 className="mk-card-title"><Icon name="user" size={18} /> {a.share.title}</h2>
        <p className="mk-muted">{a.share.body}</p>
        {!accepted && <p className="mk-note"><Icon name="history" size={14} />{a.share.pendingNote}</p>}
      </div>
      <div className="mk-share-row">
        <input readOnly dir="ltr" value={url} aria-label={a.share.title} onFocus={e => e.currentTarget.select()} />
        <button type="button" className="mk-btn mk-btn-primary mk-btn-sm" data-action="copy-link" onClick={copy}>
          <Icon name={copied ? 'check' : 'doc'} size={16} />{copied ? a.share.copied : a.share.copy}</button>
      </div>
    </section>
  );
}

