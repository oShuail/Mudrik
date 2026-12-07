'use client';
// RE-O3 and RE-O5: a design office's own settings: its design fee (a % of the build cost or SAR per m2)
// and its services. Mudrik shows this fee in the client's brief, never a fee of its own.
import {useEffect, useState, type FormEvent} from 'react';
import Icon from '../platform/Icon';
import {saveOfficeSettings} from '../../lib/brief';
import {useBriefText} from '../../lib/briefText';
import type {CompanyProfile} from '../../lib/studio';

export default function OfficeSettings({profile, reload}: {profile: CompanyProfile; reload: () => void}) {
  const {b} = useBriefText();
  const fee = profile.settings?.design_fee;
  const [method, setMethod] = useState<'percent_of_build' | 'per_m2'>(fee?.method ?? 'percent_of_build');
  const [rate, setRate] = useState(fee ? String(fee.rate) : '');
  const [services, setServices] = useState(profile.settings?.services ?? '');
  const [msg, setMsg] = useState<{ok: boolean; text: string} | null>(null);
  useEffect(() => { setMethod(fee?.method ?? 'percent_of_build'); setRate(fee ? String(fee.rate) : ''); setServices(profile.settings?.services ?? ''); }, [profile, fee]);
  const admin = profile.role === 'admin';
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await saveOfficeSettings({design_fee: rate ? {method, rate: Number(rate)} : null, services});
      setMsg({ok: true, text: '✓'}); reload();
    } catch (err) { setMsg({ok: false, text: err instanceof Error ? err.message : String(err)}); }
  };
  return (
    <section className="mk-card" data-section="office-settings">
      <h2 className="mk-card-title"><Icon name="settings" size={18} /> {b.settings}</h2>
      <p className="mk-muted">{b.settingsNote}</p>
      {!fee && <p className="mk-note"><Icon name="layers" size={14} />{b.noFee}</p>}
      <form className="mk-form" onSubmit={save}>
        <div className="mk-field-row">
          <label className="mk-field"><span>{b.feeMethod}</span>
            <select value={method} onChange={e => setMethod(e.target.value as typeof method)} disabled={!admin} name="fee_method">
              {(['percent_of_build', 'per_m2'] as const).map(k => <option key={k} value={k}>{b.feeMethods[k]}</option>)}
            </select></label>
          <label className="mk-field"><span>{b.feeRate}</span>
            <input type="number" min="0" step="0.1" dir="ltr" value={rate} onChange={e => setRate(e.target.value)} disabled={!admin} name="fee_rate" /></label>
        </div>
        <label className="mk-field"><span>{b.services}</span>
          <textarea rows={3} dir="auto" value={services} onChange={e => setServices(e.target.value)} disabled={!admin} name="services" /></label>
        {admin && <button type="submit" className="mk-btn mk-btn-primary mk-btn-sm" data-action="save-office-settings">{b.saveSettings}</button>}
        {msg && <span className={msg.ok ? 'mk-muted' : 'mk-login-warn'} role="status">{msg.text}</span>}
      </form>
    </section>
  );
}
