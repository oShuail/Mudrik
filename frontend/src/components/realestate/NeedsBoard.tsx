'use client';
// RE-R2: the needs board. It only draws: every number comes from the backend's board (the Brief Spec run
// through the rules engine, the room sizes and the cost lines). Title block, a space table per floor
// with its allowed bar, flags, and the cost and fee lines with their sources.
import type {Board, BriefSpec, Flag} from '../../lib/brief';
import {fmt} from '../../lib/brief';
import {useBriefText} from '../../lib/briefText';
import Icon from '../platform/Icon';

export default function NeedsBoard({board, spec, state, pinnable, pinned, onPin, sourcesOpen}: {
  board: Board; spec: BriefSpec; state?: string; pinnable?: boolean; pinned?: string | null; sourcesOpen?: boolean;
  onPin?: (type: 'floor' | 'space', id: string) => void;
}) {
  const {b, lang} = useBriefText();
  const n = (x: number | null | undefined) => fmt(x, lang);
  const c = board.cost;
  const land = spec.land, fam = spec.family;
  const text = (f: Flag) => (lang === 'ar' ? f.text_ar : f.text_en);
  const label = (ar: string, en: string) => (lang === 'ar' ? ar : en || ar);
  return (
    <section className="mk-board" data-section="needs-board">
      <dl className="mk-board-title">
        <div><dt>{b.land}</dt><dd>
          {land.area_m2 ? b.plot(n(land.area_m2), n(land.frontage_m), n(land.depth_m)) : '—'}
          {land.district ? <> · <bdi>{land.district}</bdi></> : null}
          {land.streets.length ? <small>{land.streets.map(s => `${b.street(n(s.width_m))} (${b.sides[s.side]})`).join('، ')}</small> : null}
        </dd></div>
        <div><dt>{b.family}</dt><dd>
          {fam.people ? b.people(fam.people) : '—'}{fam.elderly ? ` · ${b.elderly(fam.elderly)}` : ''}
          <small>{[fam.majlis ? b.majlis[fam.majlis] : '', ...fam.staff.map(x => b.staff[x])].filter(Boolean).join(' · ')}</small>
        </dd></div>
        <div data-cell="required"><dt>{b.required} / {b.allowed}</dt>
          <dd><strong><bdi>{n(board.total_m2)}</bdi></strong> {b.m2}{board.allowed_total_m2 !== null && <> {b.of} <bdi>{n(board.allowed_total_m2)}</bdi> {b.m2}</>}</dd></div>
        <div><dt>{b.parking} · {b.height}</dt><dd>{board.allowed.parking_spaces ?? '—'} · <bdi>{n(board.allowed.max_height_m)}</bdi> {b.meter}</dd></div>
        <div data-cell="cost"><dt>{b.cost}</dt>
          <dd>{c ? <><bdi>{n(c.build.low)}</bdi> {b.to} <bdi>{n(c.build.high)}</bdi> {b.sar}</> : '—'}
            {c && <small>{b.finish}: {b.finishes[c.finish]}</small>}</dd></div>
        <div><dt>{b.budget}</dt><dd>{spec.budget.max_sar ? <><bdi>{n(spec.budget.max_sar)}</bdi> {b.sar}</> : '—'}
          {c && <small className={`mk-budget-${c.budget_check}`}>{b.budgetCheck[c.budget_check]}</small>}</dd></div>
        <div><dt>{b.permit}</dt><dd>{c ? <><bdi>{n(c.permit_fee.value)}</bdi> {b.sar}</> : '—'}</dd></div>
        <div><dt>{b.designFee}</dt><dd>{c?.design_fee ? <><bdi>{n(c.design_fee.low)}</bdi>{c.design_fee.high !== c.design_fee.low && <> {b.to} <bdi>{n(c.design_fee.high)}</bdi></>} {b.sar}</> : b.designFeeUnset}</dd></div>
        {state && <div><dt>{b.state}</dt><dd>{state}</dd></div>}
      </dl>
      {c && <p className="mk-note mk-board-excl">{lang === 'ar' ? c.excludes_ar : c.excludes_en}</p>}

      <ul className="mk-flags" aria-label="flags">
        {board.flags.filter(f => f.level !== 'office').map(f => <li key={f.id} data-level={f.level} data-flag={f.id}>{text(f)}</li>)}
      </ul>

      {board.floors.map(f => {
        const pct = f.allowed_m2 ? Math.min(100, (f.gross_m2 / f.allowed_m2) * 100) : 100;
        return (
          <div key={f.key} className="mk-board-floor" data-floor={f.key} data-pinned={pinned === f.key || undefined}>
            <div className="mk-board-floor-h">
              <h3>{label(f.label_ar, f.label_en)}{pinnable && <button type="button" className="mk-pin" onClick={() => onPin?.('floor', f.key)} aria-label={`${b.pinTo} ${f.label_ar}`}><Icon name="chat" size={14} /></button>}</h3>
              <span className={f.over ? 'mk-over' : undefined}><bdi>{n(f.gross_m2)}</bdi> {b.m2}
                {f.allowed_m2 !== null ? <> {b.of} <bdi>{n(f.allowed_m2)}</bdi> {b.m2} {b.allowed}</> : f.outside_coverage ? ` · ${b.outside}` : ''}
                {f.over && ` · ${b.overAllowed}`}</span>
            </div>
            <div className={`mk-bar${f.over ? ' mk-bar-over' : ''}`} aria-hidden><i style={{width: `${pct}%`}} /></div>
            {f.spaces.length > 0 && (
              <table className="mk-board-table">
                <thead><tr><th>{b.room}</th><th>{b.area}</th></tr></thead>
                <tbody>
                  {f.spaces.map(s => (
                    <tr key={s.id} data-space={s.id} data-zone={s.zone} data-pinned={pinned === s.id || undefined}>
                      <td><span className={`mk-zone-dot mk-zone-${s.zone}`} />{label(s.label_ar, s.label_en)}{s.count > 1 && <small> × {s.count}</small>}
                        {pinnable && <button type="button" className="mk-pin" onClick={() => onPin?.('space', s.id)} aria-label={`${b.pinTo} ${s.label_ar}`}><Icon name="chat" size={14} /></button>}</td>
                      <td title={s.source}><bdi>{n(s.m2)}</bdi> {b.m2}</td>
                    </tr>
                  ))}
                  <tr className="mk-board-circ"><td>{b.circulation}</td><td><bdi>{n(f.circulation_m2)}</bdi> {b.m2}</td></tr>
                  <tr className="mk-board-sum"><td>{b.floorTotal}</td><td title={f.working}><bdi>{n(f.gross_m2)}</bdi> {b.m2}</td></tr>
                </tbody>
              </table>
            )}
            {!f.spaces.length && f.use && <p className="mk-muted">{f.use}</p>}
          </div>
        );
      })}

      {spec.notes.length > 0 && (
        <div className="mk-board-notes"><h3>{b.notes}</h3><ul>{spec.notes.map(x => <li key={x.id} dir="auto">{x.text}</li>)}</ul></div>
      )}
      {(spec.assumptions.length > 0 || spec.open_questions.length > 0) && (
        <div className="mk-board-notes">
          {spec.open_questions.length > 0 && <><h3>{b.open}</h3><ul>{spec.open_questions.map(q => <li key={q.slot}>{lang === 'ar' ? q.text_ar : q.text_en}</li>)}</ul></>}
          <h3>{b.assumptions}</h3><ul>{spec.assumptions.map(x => <li key={x.id}>{lang === 'ar' ? x.text_ar : x.text_en}</li>)}</ul>
        </div>
      )}

      <details className="mk-board-sources" open={sourcesOpen}>
        <summary>{b.sources}</summary>
        <ul>
          {board.allowed.setbacks && <li>{b.setbacks}: {Object.entries(board.allowed.setbacks).map(([side, v]) => `${b.sides[side]} ${v.m} m (${v.working})`).join('؛ ')}</li>}
          {board.allowed.envelope && <li>{b.envelope}: {board.allowed.envelope.working} m²</li>}
          {Object.entries(board.allowed.floors).map(([k, v]) => <li key={k}>{b.floors[k]}: {v.working} · {v.values ? `${b.both}: ${String(v.values.momah_2024)} / ${String(v.values.amanah_form)}` : ''} · {v.source}</li>)}
          {board.allowed.parking && <li>{b.parking}: {board.allowed.parking.working} · {board.allowed.parking.source}</li>}
          <li>{b.height}: {board.allowed.height.use} m ({b.both}: {board.allowed.height.momah_2024} / {board.allowed.height.amanah_form}) · {board.allowed.height.source}</li>
          {board.floors.map(f => <li key={f.key}>{label(f.label_ar, f.label_en)}: {f.working}</li>)}
          {c && <li>{b.cost}: {c.build.working} · {c.build.source}</li>}
          {c && <li>{b.permit}: {c.permit_fee.working} · {c.permit_fee.source}</li>}
          {c && <li>{b.occupancy}: {n(c.occupancy_certificate.value)} {b.sar} · {c.occupancy_certificate.source}</li>}
          {c?.design_fee && <li>{b.designFee}: {c.design_fee.working} ({c.design_fee.source})</li>}
          <li>{b.stricter}. {board.allowed.amanah_question}</li>
          <li>{b.dataDate}: {board.data_date}</li>
        </ul>
      </details>
    </section>
  );
}
