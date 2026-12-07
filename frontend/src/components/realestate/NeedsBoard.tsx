'use client';
// RE-R2: the needs board. It only draws: every number comes from the backend's board (the Brief Spec run
// through the rules engine, the room sizes and the cost lines). Read top to bottom: the three numbers that
// decide the project (area against the allowed, cost, budget), what needs attention, the plot and the
// family, each floor's rooms, the cost and fee lines, notes for the office, and the sources.
import type {ReactNode} from 'react';
import type {Board, BriefSpec, Flag} from '../../lib/brief';
import {fmt} from '../../lib/brief';
import {useBriefText} from '../../lib/briefText';
import Icon from '../platform/Icon';

function Group({title, children, id}: {title: string; children: ReactNode; id: string}) {
  return <section className="mk-board-group" data-group={id}><h3 className="mk-board-h">{title}</h3>{children}</section>;
}
function Row({k, children, small}: {k: string; children: ReactNode; small?: ReactNode}) {
  return <div className="mk-board-row"><dt>{k}</dt><dd>{children}{small ? <small>{small}</small> : null}</dd></div>;
}

export default function NeedsBoard({board, spec, pinnable, pinned, onPin, sourcesOpen}: {
  board: Board; spec: BriefSpec; pinnable?: boolean; pinned?: string | null; sourcesOpen?: boolean;
  onPin?: (type: 'floor' | 'space', id: string) => void;
}) {
  const {b, lang} = useBriefText();
  const n = (x: number | null | undefined) => fmt(x, lang);
  const c = board.cost;
  const land = spec.land, fam = spec.family;
  const text = (f: Flag) => (lang === 'ar' ? f.text_ar : f.text_en);
  const label = (ar: string, en: string) => (lang === 'ar' ? ar : en || ar);
  const flags = board.flags.filter(f => f.level !== 'office');
  const pct = board.allowed_total_m2 ? Math.min(100, (board.total_m2 / board.allowed_total_m2) * 100) : null;
  const over = board.allowed_total_m2 !== null && board.total_m2 > board.allowed_total_m2;
  const front = board.allowed.setbacks?.front;
  const firstWithRooms = board.floors.find(f => f.spaces.length)?.key;

  return (
    <div className="mk-board" data-section="needs-board">
      <dl className="mk-board-glance">
        <div data-cell="required" className={over ? 'mk-over' : undefined}>
          <dt>{b.areaUse}</dt>
          <dd><strong><bdi>{n(board.total_m2)}</bdi></strong> {b.m2}{board.allowed_total_m2 !== null && <> {b.of} <bdi>{n(board.allowed_total_m2)}</bdi> {b.m2}</>}</dd>
          {pct !== null && <div className={`mk-bar${over ? ' mk-bar-over' : ''}`} aria-hidden><i style={{width: `${pct}%`}} /></div>}
        </div>
        <div data-cell="cost">
          <dt>{b.cost}</dt>
          <dd>{c ? <><strong><bdi>{n(c.build.low)}</bdi></strong> {b.to} <strong><bdi>{n(c.build.high)}</bdi></strong> {b.sar}</> : '—'}</dd>
          {c && <small>{b.finish}: {b.finishes[c.finish]}</small>}
        </div>
        <div data-cell="budget">
          <dt>{b.budget}</dt>
          <dd>{spec.budget.max_sar ? <><strong><bdi>{n(spec.budget.max_sar)}</bdi></strong> {b.sar}</> : '—'}</dd>
          {c && <span className="mk-budget-chip" data-check={c.budget_check}>{b.budgetCheck[c.budget_check]}</span>}
        </div>
      </dl>

      {flags.length > 0 && (
        <Group title={b.groups.alerts} id="alerts">
          <ul className="mk-flags" aria-label={b.groups.alerts}>
            {flags.map(f => <li key={f.id} data-level={f.level} data-flag={f.id}>{text(f)}</li>)}
          </ul>
        </Group>
      )}

      <div className="mk-board-pair">
        <Group title={b.groups.land} id="land">
          <dl className="mk-board-rows">
            <Row k={b.area2}>{land.area_m2 ? <><bdi>{n(land.area_m2)}</bdi> {b.m2}</> : '—'}</Row>
            <Row k={b.dims}>{land.frontage_m && land.depth_m ? <bdi>{n(land.frontage_m)} × {n(land.depth_m)} {b.meter}</bdi> : '—'}</Row>
            {land.district && <Row k={b.district}><bdi>{land.district}</bdi></Row>}
            <Row k={b.streets}>{land.streets.length ? land.streets.map(s => `${b.street(n(s.width_m))} (${b.sides[s.side]})`).join('، ') : '—'}</Row>
            {front && <Row k={b.setbackShort}><bdi>{n(front.m)}</bdi> {b.meter} ({b.sides.front})</Row>}
            <Row k={b.height}><bdi>{n(board.allowed.max_height_m)}</bdi> {b.meter}</Row>
            <Row k={b.parking}>{board.allowed.parking_spaces ?? '—'}</Row>
          </dl>
        </Group>
        <Group title={b.groups.family} id="family">
          <dl className="mk-board-rows">
            <Row k={b.famK.people}>{fam.people ? b.people(fam.people) : '—'}</Row>
            {fam.elderly > 0 && <Row k={b.famK.elderly}>{b.elderly(fam.elderly)}</Row>}
            {fam.majlis && <Row k={b.famK.majlis}>{b.majlis[fam.majlis]}</Row>}
            {fam.staff.length > 0 && <Row k={b.famK.staff}>{fam.staff.map(x => b.staff[x]).join('، ')}</Row>}
          </dl>
        </Group>
      </div>

      <Group title={b.groups.floors} id="floors">
        <div className="mk-board-floors">
          {board.floors.map(f => {
            const p = f.allowed_m2 ? Math.min(100, (f.gross_m2 / f.allowed_m2) * 100) : 100;
            return (
              <details key={f.key} className="mk-board-floor" data-floor={f.key} data-pinned={pinned === f.key || undefined}
                open={sourcesOpen || f.key === firstWithRooms || pinned === f.key || undefined}>
                <summary>
                  <span className="mk-board-floor-name">{label(f.label_ar, f.label_en)}
                    {f.spaces.length > 0 && <small>{b.rooms(f.spaces.reduce((s, x) => s + x.count, 0))}</small>}</span>
                  <span className={`mk-board-floor-area${f.over ? ' mk-over' : ''}`}><bdi>{n(f.gross_m2)}</bdi>
                    {f.allowed_m2 !== null ? <> / <bdi>{n(f.allowed_m2)}</bdi></> : null} {b.m2}</span>
                  <span className={`mk-bar${f.over ? ' mk-bar-over' : ''}`} aria-hidden><i style={{width: `${p}%`}} /></span>
                </summary>
                <div className="mk-board-floor-body">
                  {(f.over || f.outside_coverage) && <p className="mk-note">{f.over ? b.overAllowed : b.outside}</p>}
                  {pinnable && <button type="button" className="mk-btn mk-btn-ghost mk-btn-xs" onClick={() => onPin?.('floor', f.key)}><Icon name="chat" size={14} />{b.pinTo} {label(f.label_ar, f.label_en)}</button>}
                  {f.spaces.length > 0 ? (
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
                  ) : f.use ? <p className="mk-muted">{f.use}</p> : null}
                </div>
              </details>
            );
          })}
        </div>
      </Group>

      {c && (
        <Group title={b.groups.cost} id="cost">
          <dl className="mk-board-rows mk-board-money">
            <Row k={b.cost} small={b.buildRate(n(c.build.rate_low), n(c.build.rate_high))}><bdi>{n(c.build.low)}</bdi> {b.to} <bdi>{n(c.build.high)}</bdi> {b.sar}</Row>
            <Row k={b.permit}><bdi>{n(c.permit_fee.value)}</bdi> {b.sar}</Row>
            <Row k={b.occupancy}><bdi>{n(c.occupancy_certificate.value)}</bdi> {b.sar}</Row>
            <Row k={b.designFee}>{c.design_fee ? <><bdi>{n(c.design_fee.low)}</bdi>{c.design_fee.high !== c.design_fee.low && <> {b.to} <bdi>{n(c.design_fee.high)}</bdi></>} {b.sar}</> : b.designFeeUnset}</Row>
          </dl>
          <p className="mk-note mk-board-excl">{lang === 'ar' ? c.excludes_ar : c.excludes_en}</p>
        </Group>
      )}

      {(spec.notes.length > 0 || spec.open_questions.length > 0 || spec.assumptions.length > 0) && (
        <Group title={b.groups.office} id="office">
          <div className="mk-board-notes">
            {spec.notes.length > 0 && <><h4>{b.notes}</h4><ul>{spec.notes.map(x => <li key={x.id} dir="auto">{x.text}</li>)}</ul></>}
            {spec.open_questions.length > 0 && <><h4>{b.open}</h4><ul>{spec.open_questions.map(q => <li key={q.slot}>{lang === 'ar' ? q.text_ar : q.text_en}</li>)}</ul></>}
            {spec.assumptions.length > 0 && <><h4>{b.assumptions}</h4><ul>{spec.assumptions.map(x => <li key={x.id}>{lang === 'ar' ? x.text_ar : x.text_en}</li>)}</ul></>}
          </div>
        </Group>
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
    </div>
  );
}
