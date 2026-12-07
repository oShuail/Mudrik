'use client';
// Flat drawings of the same house the 3D view shows: the front elevation (option cards, the print) and
// a floor plan per floor (walls, door swings, windows, the stair, room names and net areas). Plain SVG,
// so they print, work without WebGL and look the same every time.
import type {ReactNode} from 'react';
import {FACADE, ZONE_FLOOR, type House, type HouseFloor, type Room} from './types';

const ORDER = ['basement', 'ground', 'first', 'upper_annex'];

/** Front elevation, as seen from the street. */
export function Elevation({house, className}: {house: House; className?: string}) {
  const F = FACADE[house.style];
  const fh = house.floor_height_m;
  const PW = house.plot.w;
  const above = house.floors.filter(f => f.key !== 'basement');
  const top = Math.max(...above.map(f => f.z0 + fh)) + (house.style === 'najdi' ? 1.9 : 1.4);
  const Y = (z: number) => top - z;
  const parts: ReactNode[] = [];
  // back to front: the floor furthest from the street first
  [...above].sort((a, b) => b.rect.y0 - a.rect.y0 || a.z0 - b.z0).forEach(f => {
    const {x0, x1} = f.rect, z1 = f.z0 + fh, k = f.key;
    const ph = house.style === 'najdi' ? 1.2 : 1.0;
    parts.push(<rect key={`${k}w`} x={x0} y={Y(z1 + ph)} width={x1 - x0} height={fh + ph} fill={F.wall} stroke={F.trim} strokeWidth={0.06} />);
    if (house.style === 'modern') parts.push(<rect key={`${k}b`} x={x0 - 0.05} y={Y(z1)} width={x1 - x0 + 0.1} height={0.22} fill={F.trim} />);
    if (house.style === 'classic') {
      parts.push(<rect key={`${k}c`} x={x0 - 0.15} y={Y(z1 + ph + 0.2)} width={x1 - x0 + 0.3} height={0.2} fill={F.trim} />);
      parts.push(<rect key={`${k}s`} x={x0 - 0.06} y={Y(z1)} width={x1 - x0 + 0.12} height={0.32} fill={F.trim} />);
    }
    if (house.style === 'najdi') {
      const n = Math.max(2, Math.floor((x1 - x0) / 0.8));
      const step = (x1 - x0) / n;
      let d = '';
      for (let i = 0; i < n; i++) d += `M${x0 + i * step + step * 0.15},${Y(z1 + ph)} L${x0 + i * step + step / 2},${Y(z1 + ph + 0.55)} L${x0 + (i + 1) * step - step * 0.15},${Y(z1 + ph)} Z `;
      parts.push(<path key={`${k}t`} d={d} fill={F.wall} stroke={F.trim} strokeWidth={0.05} />);
      parts.push(<rect key={`${k}s`} x={x0} y={Y(z1 + 0.1)} width={x1 - x0} height={0.18} fill={F.trim} />);
    }
    f.rooms.flatMap(r => r.windows.filter(w => w.edge === 'front')).forEach((w, i) => {
      const h = w.high ? 0.6 : house.style === 'najdi' ? 1.2 : house.style === 'modern' ? 1.9 : 1.6;
      const z0 = f.z0 + (w.high ? 1.9 : house.style === 'modern' ? 0.6 : 0.9);
      const ww = house.style === 'najdi' ? Math.min(w.w, 1.0) : w.w;
      parts.push(<rect key={`${k}win${i}`} x={w.at - ww / 2} y={Y(z0 + h)} width={ww} height={h} fill="#2E4057" stroke={F.frame} strokeWidth={0.1} />);
      if (house.style === 'classic' && !w.high) parts.push(<rect key={`${k}sill${i}`} x={w.at - ww / 2 - 0.15} y={Y(z0)} width={ww + 0.3} height={0.12} fill={F.trim} />);
    });
    if (f.entrance) {
      const e = f.entrance;
      parts.push(<rect key="door" x={e.x - e.w / 2} y={Y(2.6)} width={e.w} height={2.6} fill={house.style === 'classic' ? '#6B4A2B' : '#8A5A35'} />);
      parts.push(<rect key="canopy" x={e.x - e.w / 2 - 0.8} y={Y(3.1)} width={e.w + 1.6} height={0.2} fill={F.trim} />);
      if (house.style === 'classic') [-1, 1].forEach(s => parts.push(<rect key={`col${s}`} x={e.x + s * (e.w / 2 + 0.6) - 0.16} y={Y(2.9)} width={0.32} height={2.9} fill="#F8F4EA" stroke={F.trim} strokeWidth={0.04} />));
      if (house.style === 'modern') parts.push(<rect key="clad" x={e.x + e.w / 2 + 0.2} y={Y(fh * 0.9)} width={Math.min(3, x1 - e.x - e.w / 2 - 0.2)} height={fh * 0.9} fill={F.accent} opacity={0.9} />);
    }
  });
  // street side: the boundary wall with the gate, two trees at the corners
  const g = house.site.gate;
  const trees = [...house.site.trees].sort((a, b) => a.y - b.y).slice(0, 2);
  return (
    <svg viewBox={`-1 0 ${PW + 2} ${top + 0.6}`} className={className} role="img" direction="ltr" preserveAspectRatio="xMidYMax meet">
      <rect x={-1} y={0} width={PW + 2} height={top} fill="#CFDDEA" />
      {parts}
      {trees.map((t, i) => t.kind === 'palm' ? (
        <g key={i}><rect x={t.x - 0.12} y={Y(5)} width={0.24} height={5} fill="#8A6A45" />
          <path d={`M${t.x},${Y(5)} q-1.4,-.2 -2,.9 M${t.x},${Y(5)} q1.4,-.2 2,.9 M${t.x},${Y(5)} q-.9,-.9 -1.6,-.6 M${t.x},${Y(5)} q.9,-.9 1.6,-.6`} stroke="#5E7D55" strokeWidth={0.32} fill="none" strokeLinecap="round" /></g>
      ) : (
        <g key={i}><rect x={t.x - 0.1} y={Y(1.6)} width={0.2} height={1.6} fill="#7A5A3A" /><circle cx={t.x} cy={Y(2.6)} r={1.25} fill="#6E9257" /></g>
      ))}
      <rect x={0} y={Y(1.5)} width={Math.max(0, g.x0)} height={1.5} fill={F.boundary} />
      <rect x={g.x1} y={Y(1.5)} width={Math.max(0, PW - g.x1)} height={1.5} fill={F.boundary} />
      <rect x={g.x0} y={Y(1.5)} width={g.x1 - g.x0} height={1.5} fill="#3A3A3A" opacity={0.85} />
      <rect x={-1} y={top} width={PW + 2} height={0.6} fill="#BFB6A4" />
    </svg>
  );
}

/** One floor as a plan: street at the bottom. */
export function FloorPlan({house, floor, labels, highlight, onPick, streetLabel, className}: {
  house: House; floor: HouseFloor; labels: (r: Room) => [string, string]; highlight?: string | null;
  onPick?: (r: Room) => void; streetLabel?: string; className?: string;
}) {
  const r = floor.rect;
  const W = r.x1 - r.x0, D = r.y1 - r.y0;
  const X = (x: number) => x - r.x0, Y = (y: number) => r.y1 - y;
  const pad = 1.2;
  const doors = floor.rooms.flatMap(room => room.doors.map((d, i) => {
    const cx = (room.x0 + room.x1) / 2, cy = (room.y0 + room.y1) / 2;
    let h: [number, number], s: [number, number], e: [number, number];
    if (d.axis === 'v') {
      const dir = cx > (d.x ?? 0) ? 1 : -1;
      h = [d.x!, d.at - d.w / 2]; s = [d.x! + dir * d.w, d.at - d.w / 2]; e = [d.x!, d.at + d.w / 2];
    } else {
      const dir = cy > (d.y ?? 0) ? 1 : -1;
      h = [d.at - d.w / 2, d.y!]; s = [d.at - d.w / 2, d.y! + dir * d.w]; e = [d.at + d.w / 2, d.y!];
    }
    const H = [X(h[0]), Y(h[1])], S = [X(s[0]), Y(s[1])], E = [X(e[0]), Y(e[1])];
    const cross = (S[0] - H[0]) * (E[1] - H[1]) - (S[1] - H[1]) * (E[0] - H[0]);
    return <path key={`${room.id}d${i}`} d={`M${H[0]},${H[1]} L${S[0]},${S[1]} A${d.w},${d.w} 0 0 ${cross > 0 ? 1 : 0} ${E[0]},${E[1]}`} className="mk-plan-door" />;
  }));
  const st = floor.stair;
  return (
    <svg viewBox={`${-pad} ${-pad} ${W + pad * 2} ${D + pad * 2 + (floor.entrance ? 1.4 : 0.6)}`} className={className} role="img" direction="ltr">
      <rect x={-0.4} y={-0.4} width={W + 0.8} height={D + 0.8} className="mk-plan-slab" />
      {floor.corridor && <rect x={X(floor.corridor.x0)} y={Y(floor.corridor.y1)} width={floor.corridor.x1 - floor.corridor.x0} height={floor.corridor.y1 - floor.corridor.y0} fill={ZONE_FLOOR.circulation} />}
      {floor.rooms.map(room => (
        <rect key={room.id} x={X(room.x0)} y={Y(room.y1)} width={room.x1 - room.x0} height={room.y1 - room.y0} fill={ZONE_FLOOR[room.zone]}
          data-space={room.space} data-hl={highlight === room.space || undefined} className={onPick ? 'mk-plan-room mk-plan-pick' : 'mk-plan-room'}
          onClick={onPick ? () => onPick(room) : undefined} />
      ))}
      {(floor.bays ?? []).map((b, i) => (
        <g key={`bay${i}`}><rect x={X(b.x0)} y={Y(b.y1)} width={b.x1 - b.x0} height={b.y1 - b.y0} className="mk-plan-bay" />
          <rect x={X((b.x0 + b.x1) / 2) - 0.9} y={Y((b.y0 + b.y1) / 2) - 2.2} width={1.8} height={4.4} rx={0.5} className="mk-plan-car" /></g>
      ))}
      {st && (
        <g className="mk-plan-stair">
          <rect x={X(st.x0)} y={Y(st.y1)} width={st.x1 - st.x0} height={st.y1 - st.y0} />
          {Array.from({length: 9}, (_, i) => st.y0 + (i + 1) * ((st.y1 - st.y0 - 1) / 9)).map((y, i) => (
            <line key={i} x1={X(st.x0)} x2={X(st.x1)} y1={Y(y)} y2={Y(y)} />
          ))}
          <line x1={X((st.x0 + st.x1) / 2)} x2={X((st.x0 + st.x1) / 2)} y1={Y(st.y0)} y2={Y(st.y1 - 1)} />
        </g>
      )}
      {floor.walls.map((w, i) => {
        const t = w.outer ? 0.26 : 0.14;
        return w.axis === 'h'
          ? <rect key={i} x={X(w.a)} y={Y(w.c) - t / 2} width={w.b - w.a} height={t} className="mk-plan-wall" />
          : <rect key={i} x={X(w.c) - t / 2} y={Y(w.b)} width={t} height={w.b - w.a} className="mk-plan-wall" />;
      })}
      {floor.rooms.flatMap(room => room.windows.map((w, i) => {
        const t = 0.3;
        if (w.edge === 'front' || w.edge === 'back') {
          const y = w.edge === 'front' ? r.y0 : r.y1;
          return <rect key={`${room.id}w${i}`} x={X(w.at - w.w / 2)} y={Y(y) - t / 2} width={w.w} height={t} className="mk-plan-win" />;
        }
        const x = w.edge === 'left' ? r.x0 : r.x1;
        return <rect key={`${room.id}w${i}`} x={X(x) - t / 2} y={Y(w.at + w.w / 2)} width={t} height={w.w} className="mk-plan-win" />;
      }))}
      {doors}
      {floor.rooms.map(room => {
        const w = room.x1 - room.x0, d = room.y1 - room.y0;
        const [name, area] = labels(room);
        const fs = Math.max(0.22, Math.min(0.55, Math.min(w, d) * 0.17, (w - 0.35) / (name.length * 0.52)));
        const cx = X((room.x0 + room.x1) / 2), cy = Y((room.y0 + room.y1) / 2);
        return (
          <g key={`${room.id}t`} className="mk-plan-text" pointerEvents="none">
            <text x={cx} y={cy - fs * 0.1} fontSize={fs} textAnchor="middle">{name}</text>
            <text x={cx} y={cy + fs * 1.05} fontSize={fs * 0.82} textAnchor="middle" className="mk-plan-area">{area}</text>
          </g>
        );
      })}
      {floor.entrance && (
        <g className="mk-plan-street">
          <path d={`M${X(floor.entrance.x)},${D + 1.15} l0,-0.75 m-0.3,0.3 l0.3,-0.3 l0.3,0.3`} />
          {streetLabel && <text x={W / 2} y={D + 1.5} fontSize={0.5} textAnchor="middle">{streetLabel}</text>}
        </g>
      )}
    </svg>
  );
}

export const floorOrder = (h: House) => [...h.floors].sort((a, b) => {
  const o = (k: string) => (k === 'basement' ? 9 : ORDER.indexOf(k));
  return o(a.key) - o(b.key);
});
