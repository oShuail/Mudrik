// A small drawn front of a villa in one of the three looks, for a work without a photo. Decorative.
import type {VillaStyle} from '../../lib/studio';

const LOOK = {
  modern: {wall: '#EFEBE4', trim: '#2F3A4A', win: '#3D5A80', sky: '#D8DFE9', ground: '#C9BBA3'},
  najdi: {wall: '#D9B98F', trim: '#9C7349', win: '#5A3E2B', sky: '#EADFCB', ground: '#C4A57E'},
  classic: {wall: '#F1E9DA', trim: '#B9A27E', win: '#55606E', sky: '#E2E6DF', ground: '#CDBFA6'},
} as const;

export default function VillaFacade({style, floors, className}: {style: VillaStyle; floors: number; className?: string}) {
  const c = LOOK[style];
  const n = Math.min(Math.max(floors, 1), 3);
  const h = 34;  // floor height
  const top = 118 - n * h;
  const rows = Array.from({length: n}, (_, i) => top + i * h);
  return (
    <svg viewBox="0 0 240 150" className={className} aria-hidden="true" preserveAspectRatio="xMidYMid slice">
      <rect width="240" height="150" fill={c.sky} />
      <rect y="118" width="240" height="32" fill={c.ground} />
      <circle cx="30" cy="106" r="14" fill="#7E9C76" /><rect x="28" y="106" width="4" height="14" fill="#6B5A44" />
      <circle cx="212" cy="104" r="16" fill="#86A37D" /><rect x="210" y="104" width="4" height="16" fill="#6B5A44" />
      {style === 'modern' && <>
        <rect x="56" y={top} width="128" height={118 - top} fill={c.wall} />
        <rect x="150" y={top - 10} width="56" height={118 - top + 10} fill="#DCD5CA" />
        {rows.map(y => <rect key={y} x="56" y={y} width="150" height="3" fill={c.trim} />)}
        {rows.map(y => <rect key={`w${y}`} x="70" y={y + 9} width="60" height="16" fill={c.win} opacity=".85" />)}
        {rows.map(y => <rect key={`v${y}`} x="160" y={y + 7} width="36" height="20" fill={c.win} opacity=".7" />)}
        <rect x="136" y="98" width="12" height="20" fill="#8B5E3C" />
      </>}
      {style === 'najdi' && <>
        <rect x="52" y={top} width="150" height={118 - top} fill={c.wall} />
        {Array.from({length: 12}, (_, i) => <path key={i} d={`M${54 + i * 12.4} ${top} l6 -8 l6 8z`} fill={c.wall} />)}
        {rows.map(y => <rect key={y} x="52" y={y + 30} width="150" height="2" fill={c.trim} opacity=".6" />)}
        {rows.map(y => [74, 112, 150].map(x => <rect key={`${y}-${x}`} x={x} y={y + 10} width="14" height="14" fill={c.win} />))}
        {rows.map(y => [70, 108, 146].map(x => <path key={`t${y}-${x}`} d={`M${x} ${y + 9} l11 -6 l11 6z`} fill={c.trim} opacity=".7" />))}
        <rect x="120" y="96" width="14" height="22" fill="#6E4A2F" />
      </>}
      {style === 'classic' && <>
        <rect x="50" y={top} width="154" height={118 - top} fill={c.wall} />
        <rect x="46" y={top - 6} width="162" height="7" fill={c.trim} />
        {rows.map(y => <rect key={y} x="50" y={y + 31} width="154" height="3" fill={c.trim} opacity=".7" />)}
        {rows.map(y => [64, 98, 142, 176].map(x => <rect key={`${y}-${x}`} x={x} y={y + 8} width="14" height="20" rx="7" fill={c.win} />))}
        <rect x="118" y="92" width="18" height="26" rx="9" fill="#7A5A3A" />
        <rect x="112" y="88" width="30" height="4" fill={c.trim} />
      </>}
    </svg>
  );
}
