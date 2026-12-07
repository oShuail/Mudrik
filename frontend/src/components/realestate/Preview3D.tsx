'use client';
// RE-R5: the design preview. An isometric drawing of the plot, the street, the allowed envelope (dashed,
// up to the maximum height) and the house as one block per zone per floor. It only draws the blocks the
// backend's layout engine returns (backend/real_estate/layout.py): no walls, doors, windows or facades,
// and no generated images. Plain SVG: the same every time, works on phones and prints into the PDF.
// Projection and draw order ported from docs/real_estate_workflow.html (drawIso).
import type {Block, Preview, PreviewStatus, Zone} from '../../lib/brief';
import {useBriefText} from '../../lib/briefText';

export const ZONE_COLOR: Record<Zone, string> = {
  guest: '#C9A24D', family: '#6B9E78', private: '#C07A7A', service: '#6F7F99', circulation: '#DAD5C8', parking: '#4D5666',
};
const SHADE = [0.62, 0.8, 1];   // right, front, top faces

export default function Preview3D({preview, status, zoneAreas, pinned, onPin}: {
  preview: Preview; status?: PreviewStatus; zoneAreas?: Partial<Record<Zone, number>>;
  pinned?: string | null; onPin?: (blockId: string) => void;
}) {
  const {b, lang} = useBriefText();
  if (!preview.available || !preview.plot || !preview.envelope) {
    return <div className="mk-iso-empty mk-muted">{lang === 'ar' ? 'يظهر التصور بعد ما نعرف أطوال الأرض وعرض الشارع.' : 'The preview appears once the plot dimensions and the street width are known.'}</div>;
  }
  const {w: PW, d: PD} = preview.plot;
  const E = preview.envelope;
  const H = preview.max_height_m;
  const P = (x: number, y: number, z: number): [number, number] => {
    const u = x, v = PD - y;
    return [(u - v) * 0.866, (u + v) * 0.5 - z];
  };
  const pts = (a: [number, number, number][]) => a.map(p => P(...p)).map(q => `${q[0].toFixed(2)},${q[1].toFixed(2)}`).join(' ');
  // fit the drawing: every corner of the street strip, the plot and the envelope at max height
  const corners: [number, number][] = [];
  for (const [x, y, z] of [[0, -6, 0], [PW, -6, 0], [0, PD, 0], [PW, PD, 0], [E.x0, E.y1, H], [E.x1, E.y0, H], [0, 0, -preview.floor_height_m], [PW, 0, -preview.floor_height_m]] as [number, number, number][]) corners.push(P(x, y, z));
  const minX = Math.min(...corners.map(c => c[0])) - 2, maxX = Math.max(...corners.map(c => c[0])) + 2;
  const minY = Math.min(...corners.map(c => c[1])) - 3, maxY = Math.max(...corners.map(c => c[1])) + 2;
  const front = preview.streets?.find(s => s.side === 'front');
  const blocks = [...preview.blocks].sort((a, c) => (a.z - c.z) || (c.y - a.y));
  const box = (k: Block) => {
    const [x0, x1, y0, y1, z0, z1] = [k.x, k.x + k.w, k.y, k.y + k.d, k.z, k.z + k.h];
    const faces: [number, number, number][][] = [
      [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]],
      [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
      [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
    ];
    const ghost = k.floor === 'basement';
    const over = preview.clipped.includes(k.floor);
    return (
      <g key={k.id} data-block={k.id} data-zone={k.zone} className={onPin ? 'mk-iso-pick' : undefined}
        onClick={onPin ? () => onPin(k.id) : undefined} role={onPin ? 'button' : undefined}
        aria-label={`${b.floors[k.floor]} · ${b.zones[k.zone]} ${k.area_m2} ${b.m2}`}>
        {faces.map((f, i) => (
          <polygon key={i} points={pts(f)} fill={ZONE_COLOR[k.zone]} fillOpacity={ghost ? 0.22 : SHADE[i]}
            stroke={pinned === k.id ? '#F2C94C' : over ? '#DC5A5A' : 'var(--mk-iso-ink, #0d1630)'} strokeWidth={pinned === k.id ? 0.35 : 0.08}
            strokeDasharray={ghost ? '0.6 0.4' : undefined} strokeLinejoin="round" />
        ))}
      </g>
    );
  };
  const env: [number, number][] = [[E.x0, E.y0], [E.x1, E.y0], [E.x1, E.y1], [E.x0, E.y1]];
  const st = P(PW / 2, -3, 0);
  const top = P(E.x0, E.y1, H);
  const floorsDrawn = Array.from(new Set(preview.blocks.map(k => k.floor)));
  const labels = floorsDrawn.map(f => {
    const fb = preview.blocks.filter(k => k.floor === f);
    const k = fb.reduce((m, x) => (x.y + x.d > m.y + m.d ? x : m), fb[0]);
    const anchor = P(k.x + k.w, k.y + k.d, k.z + k.h / 2);
    const area = Math.round(fb.reduce((s, x) => s + x.area_m2, 0) * 10) / 10;
    return {f, anchor, text: `${b.floors[f]} ${area.toLocaleString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB')} ${b.m2}`};
  });
  const st_ = status?.status ?? 'draft';
  return (
    <figure className="mk-iso" data-status={st_}>
      <svg viewBox={`${minX} ${minY} ${maxX - minX + 17} ${maxY - minY}`} role="img" className="mk-iso-svg" direction="ltr"
        aria-label={`${b.preview}: ${labels.map(l => l.text).join('، ')}`}>
        <polygon points={pts([[0, -6, 0], [PW, -6, 0], [PW, 0, 0], [0, 0, 0]])} fill="var(--mk-iso-street, #2a3550)" />
        <polygon points={pts([[0, 0, 0], [PW, 0, 0], [PW, PD, 0], [0, PD, 0]])} fill="var(--mk-iso-plot, #1b2742)" stroke="var(--mk-iso-line, #8ea0c8)" strokeWidth={0.08} />
        {env.map((a, i) => {
          const c = env[(i + 1) % 4];
          const l = (p: [number, number, number], q: [number, number, number], k: string) => {
            const [x1, y1] = P(...p), [x2, y2] = P(...q);
            return <line key={k} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#7899E8" strokeWidth={0.1} strokeDasharray="0.5 0.4" opacity={0.85} />;
          };
          return <g key={i}>{l([a[0], a[1], 0], [c[0], c[1], 0], 'b')}{l([a[0], a[1], H], [c[0], c[1], H], 't')}{l([a[0], a[1], 0], [a[0], a[1], H], 'v')}</g>;
        })}
        {blocks.map(box)}
        <text x={st[0]} y={st[1] + 0.6} fontSize={1.6} textAnchor="middle" className="mk-iso-label">{b.streetLabel(String(front?.width_m ?? ''))}</text>
        <text x={top[0]} y={top[1] - 1} fontSize={1.4} textAnchor="middle" className="mk-iso-label" fill="#7899E8">{b.maxH(String(H))}</text>
        {labels.map(l => (
          <g key={l.f}>
            <line x1={l.anchor[0]} y1={l.anchor[1]} x2={maxX + 0.3} y2={l.anchor[1]} stroke="var(--mk-iso-line, #8ea0c8)" strokeWidth={0.06} />
            <text x={maxX + 0.6} y={l.anchor[1] + 0.5} fontSize={1.35} textAnchor="start" className="mk-iso-label" fontWeight={600}>{l.text}</text>
          </g>
        ))}
      </svg>
      <figcaption>
        <ul className="mk-iso-legend">
          {(Object.keys(ZONE_COLOR) as Zone[]).filter(z => (zoneAreas?.[z] ?? (preview.blocks.some(k => k.zone === z) ? 1 : 0)) > 0).map(z => (
            <li key={z}><i style={{background: ZONE_COLOR[z]}} />{b.zones[z]}{zoneAreas?.[z] ? ` ${Math.round(zoneAreas[z]!)} ${b.m2}` : ''}</li>
          ))}
          <li><i className="mk-iso-dash" />{b.maxEnvelope}</li>
        </ul>
        <p className={`mk-iso-state mk-iso-state-${st_}`} data-preview-status={st_}>{b.status[st_]}</p>
        {status?.stamp && (
          <p className="mk-iso-stamp" data-stamp>
            {b.stamp(status.stamp.office, new Date(status.stamp.at).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB'), status.stamp.version)}
          </p>
        )}
        {status?.status === 'draft' && status.approved_version ? <p className="mk-note">{b.wasApproved(status.approved_version)}</p> : null}
        <p className="mk-muted mk-iso-note">{b.previewNote}</p>
      </figcaption>
    </figure>
  );
}
