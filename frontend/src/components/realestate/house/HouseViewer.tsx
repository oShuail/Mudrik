'use client';
// The house: three looks to pick from (the client can switch any time while editing), then a walk
// through it: the outside first, then each floor from inside (Next / Back), in 3D or as a plan. Every
// room, wall, door and window comes from the backend's plan engine (backend/real_estate/plan.py), built
// from the brief's rooms inside the allowed envelope. It is an illustration, and it says so.
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import Icon from '../../platform/Icon';
import {Spinner} from '../../platform/Loading';
import type {PreviewStatus} from '../../../lib/brief';
import {fmt} from '../../../lib/brief';
import {useBriefText} from '../../../lib/briefText';
import {Elevation, FloorPlan, floorOrder} from './Drawings';
import type {View, Viewer} from './scene';
import {ZONE_FLOOR, type Design, type House, type HouseOption, type Room} from './types';

interface Props {
  house: House; options: HouseOption[]; status?: PreviewStatus;
  onChoose?: (d: Design) => Promise<unknown>;   // absent: the look is locked (sent to the office, or the office's view)
  lockedNote?: string; pinnable?: boolean; pinned?: string | null; onPin?: (spaceId: string) => void;
}

export default function HouseViewer({house, options, status, onChoose, lockedNote, pinnable, pinned, onPin}: Props) {
  const {b, lang} = useBriefText();
  const t = b.house;
  const [pending, setPending] = useState<Design | null>(null);
  const shown = useMemo(() => (pending ? options.find(o => o.id === pending)?.house : null) ?? house, [pending, options, house]);
  useEffect(() => { if (pending && house.design === pending) setPending(null); }, [house.design, pending]);

  const floors = floorOrder(shown);
  const steps: View[] = ['outside', ...floors.map(f => f.key as View)];
  const [step, setStep] = useState(0);
  const view = steps[Math.min(step, steps.length - 1)];
  const floor = floors.find(f => f.key === view) ?? null;
  const [mode, setMode] = useState<'3d' | 'plan'>('3d');
  const [gl, setGl] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [selected, setSelected] = useState<string | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer | null>(null);
  const pickRef = useRef<(r: Room) => void>(() => {});

  const label = useCallback((r: Room): [string, string] =>
    [lang === 'ar' ? r.label_ar : r.label_en || r.label_ar, `${fmt(r.net_m2, lang)} ${b.m2}`], [lang, b.m2]);
  const pick = (r: Room) => {
    setSelected(r.space);
    if (pinnable) onPin?.(r.space);
  };
  pickRef.current = pick;

  // three.js loads on demand; a browser without WebGL gets the plans
  useEffect(() => {
    let alive = true;
    import('./scene').then(({createViewer}) => {
      if (!alive || !host.current) return;
      try {
        viewer.current = createViewer(host.current, r => pickRef.current(r));
        setGl('ready');
      } catch {
        setGl('failed');
        setMode('plan');
      }
    }).catch(() => { if (alive) { setGl('failed'); setMode('plan'); } });
    return () => { alive = false; viewer.current?.dispose(); viewer.current = null; };
  }, []);
  useEffect(() => { if (gl === 'ready') viewer.current?.show(shown, view, label); }, [gl, shown, view, label]);
  useEffect(() => { viewer.current?.highlight(pinned ?? selected); }, [pinned, selected, gl, shown, view]);
  useEffect(() => { setSelected(null); }, [view]);

  const choose = async (d: Design) => {
    if (!onChoose || d === (pending ?? house.design)) return;
    setPending(d);
    try { await onChoose(d); } catch { setPending(null); }
  };
  const go = (i: number) => setStep(Math.max(0, Math.min(steps.length - 1, i)));
  const st = status?.status ?? 'draft';
  const zones = floor ? Array.from(new Set(floor.rooms.map(r => r.zone))) : [];
  const parking = shown.site.parking.length + (shown.floors.find(f => f.key === 'basement')?.bays?.length ?? 0);

  return (
    <figure className="mk-house" data-status={st} data-design={shown.design} data-view={view}>
      <div className="mk-house-options" role="radiogroup" aria-label={t.pick}>
        {options.map(o => {
          const on = (pending ?? house.design) === o.id;
          return (
            <button key={o.id} type="button" role="radio" aria-checked={on} data-design={o.id} className="mk-house-option"
              disabled={!onChoose && !on} onClick={() => void choose(o.id)}>
              <Elevation house={o.house} className="mk-house-thumb" />
              <span className="mk-house-option-name">{lang === 'ar' ? o.label_ar : o.label_en}
                {on && (pending === o.id ? <Spinner size={14} label={t.switching} /> : <Icon name="check" size={15} />)}</span>
              <small>{lang === 'ar' ? o.note_ar : o.note_en}</small>
            </button>
          );
        })}
      </div>
      <p className="mk-house-hint">{onChoose ? t.pickHint : lockedNote ?? t.locked}</p>

      <div className="mk-house-stage">
        <nav className="mk-house-steps" aria-label={b.preview}>
          {steps.map((s, i) => (
            <button key={s} type="button" aria-current={i === step ? 'step' : undefined} data-step={s} onClick={() => go(i)}>
              {s === 'outside' ? t.outside : lang === 'ar' ? floors[i - 1].label_ar : floors[i - 1].label_en}
            </button>
          ))}
          <span className="mk-house-mode" role="group">
            <button type="button" aria-pressed={mode === '3d'} disabled={gl === 'failed'} onClick={() => setMode('3d')} data-mode="3d">{t.view3d}</button>
            <button type="button" aria-pressed={mode === 'plan'} onClick={() => setMode('plan')} data-mode="plan">{view === 'outside' ? t.front : t.plan}</button>
          </span>
        </nav>

        <div className="mk-house-view" data-mode={mode} data-floor={floor ? floor.key : undefined}>
          <div ref={host} className="mk-house-3d" hidden={mode !== '3d'} data-gl={gl} />
          {mode === '3d' && gl === 'loading' && (
            <div className="mk-house-loading" role="status"><Spinner size={34} /><span>{t.loading}</span></div>
          )}
          {mode === 'plan' && (
            <div className="mk-house-2d">
              {gl === 'failed' && <p className="mk-note">{t.noGl}</p>}
              {floor
                ? <FloorPlan house={shown} floor={floor} labels={label} highlight={pinned ?? selected} onPick={pick} streetLabel={t.street} className="mk-plan" />
                : <Elevation house={shown} className="mk-elev" />}
            </div>
          )}
          {pending && <span className="mk-house-busy" role="status"><Spinner size={16} />{t.switching}</span>}
          <div className="mk-house-nav">
            <button type="button" className="mk-btn mk-btn-ghost mk-btn-sm" data-action="house-prev" disabled={step === 0} onClick={() => go(step - 1)}>
              <Icon name="arrow" size={16} className="mk-flip-back" />{t.prev}</button>
            <span className="mk-house-count"><bdi>{t.floorOf(step + 1, steps.length)}</bdi></span>
            <button type="button" className="mk-btn mk-btn-primary mk-btn-sm" data-action="house-next" disabled={step === steps.length - 1} onClick={() => go(step + 1)}>
              {t.next}<Icon name="arrow" size={16} /></button>
          </div>
        </div>

        <aside className="mk-house-side">
          {floor ? (
            <>
              <h3>{lang === 'ar' ? floor.label_ar : floor.label_en} <small><bdi>{fmt(floor.area_m2, lang)}</bdi> {b.m2}</small></h3>
              <p className="mk-muted mk-house-tip">{pinnable ? t.tapPin : t.tap}</p>
              <ul className="mk-house-rooms">
                {floor.rooms.map(r => (
                  <li key={r.id}>
                    <button type="button" data-space={r.space} aria-pressed={(pinned ?? selected) === r.space} onClick={() => pick(r)}>
                      <i style={{background: ZONE_FLOOR[r.zone]}} /><span>{label(r)[0]}</span><bdi>{fmt(r.net_m2, lang)}</bdi>
                    </button>
                  </li>
                ))}
                {floor.use && !floor.rooms.length && <li className="mk-muted">{floor.use}</li>}
                {(floor.bays?.length ?? 0) > 0 && <li className="mk-muted">{t.parkingBays(floor.bays!.length)}</li>}
              </ul>
              <ul className="mk-house-legend">
                {zones.map(z => <li key={z}><i style={{background: ZONE_FLOOR[z]}} />{b.zones[z]}</li>)}
              </ul>
            </>
          ) : (
            <>
              <h3>{lang === 'ar' ? shown.label_ar : shown.label_en}</h3>
              <p className="mk-muted">{lang === 'ar' ? shown.note_ar : shown.note_en}</p>
              <dl className="mk-house-facts">
                {floors.map(f => <div key={f.key}><dt>{lang === 'ar' ? f.label_ar : f.label_en}</dt><dd><bdi>{fmt(f.area_m2, lang)}</bdi> {b.m2}</dd></div>)}
                <div><dt>{b.parking}</dt><dd><bdi>{parking}</bdi></dd></div>
                <div><dt>{b.height}</dt><dd><bdi>{fmt(shown.top_m, lang)}</bdi> {b.meter} {b.of} <bdi>{fmt(shown.max_height_m, lang)}</bdi></dd></div>
              </dl>
            </>
          )}
          {mode === '3d' && gl === 'ready' && <p className="mk-muted mk-house-tip">{t.drag}</p>}
        </aside>
      </div>

      <figcaption className="mk-house-caption">
        <p className={`mk-iso-state mk-iso-state-${st}`} data-preview-status={st}>{b.status[st]}</p>
        {status?.stamp && (
          <p className="mk-iso-stamp" data-stamp>
            {b.stamp(status.stamp.office, new Date(status.stamp.at).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB'), status.stamp.version)}
          </p>
        )}
        {st === 'draft' && status?.approved_version ? <p className="mk-note">{b.wasApproved(status.approved_version)}</p> : null}
        <p className="mk-muted mk-iso-note">{b.previewNote}</p>
      </figcaption>
    </figure>
  );
}

/** For the PDF: the chosen look's front elevation and a plan of every floor. */
export function HousePrint({house, status}: {house: House; status?: PreviewStatus}) {
  const {b, lang} = useBriefText();
  const label = (r: Room): [string, string] => [lang === 'ar' ? r.label_ar : r.label_en || r.label_ar, `${fmt(r.net_m2, lang)} ${b.m2}`];
  const st = status?.status ?? 'draft';
  return (
    <figure className="mk-house-print" data-status={st}>
      <div className="mk-house-print-elev">
        <h3>{b.house.front} · {lang === 'ar' ? house.label_ar : house.label_en}</h3>
        <Elevation house={house} className="mk-elev" />
      </div>
      <div className="mk-house-print-plans">
        {floorOrder(house).map(f => (
          <div key={f.key} className="mk-house-print-plan" data-floor={f.key}>
            <h3>{lang === 'ar' ? f.label_ar : f.label_en} <small><bdi>{fmt(f.area_m2, lang)}</bdi> {b.m2}</small></h3>
            <FloorPlan house={house} floor={f} labels={label} streetLabel={b.house.street} className="mk-plan" />
          </div>
        ))}
      </div>
      <figcaption>
        <p className={`mk-iso-state mk-iso-state-${st}`} data-preview-status={st}>{b.status[st]}</p>
        {status?.stamp && <p className="mk-iso-stamp" data-stamp>{b.stamp(status.stamp.office, new Date(status.stamp.at).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB'), status.stamp.version)}</p>}
        <p className="mk-muted mk-iso-note">{b.previewNote}</p>
      </figcaption>
    </figure>
  );
}
