// Local illustrations for the prototype: every picture is inline SVG drawn here, nothing is fetched.
// The tile colour follows the app theme; the drawing itself keeps natural colours (coffee is brown).
import type {ReactNode} from 'react';

export type ArtKind = 'cup' | 'iced' | 'croissant' | 'cake' | 'scissors' | 'spa' | 'building' | 'villa' | 'bag' | 'empty';

const BROWN = '#6B4A34', CREAM = '#F4E6D2', FOAM = '#FFF6E8', DARK = '#3E2A1E';

/** Which drawing fits a name (Arabic or English). */
export function artKind(name: string, id = ''): ArtKind {
  const s = `${id} ${name}`.toLowerCase();
  if (/cold|iced|كولد|مثلج|بارد|matcha|ماتشا|frapp/.test(s)) return 'iced';
  if (/croissant|كرواسون|pastry|معجن|bun|سينابون|muffin|مافن|cookie|كوكيز/.test(s)) return 'croissant';
  if (/cake|كيك|cheese|تشيز|brownie|براوني|dessert|حلى|تمر|date/.test(s)) return 'cake';
  if (/latte|لاتيه|cappu|كابتشينو|americano|أمريكانو|espresso|إسبريسو|flat|mocha|موكا|macchiato|ماكياتو|coffee|قهوة|v60|turkish|عربية|cortado|كورتادو|spanish|سبانش|pistachio|فستق|caramel|كراميل/.test(s)) return 'cup';
  if (/hair|cut|قص|beard|لحية|شعر|barber|حلاق|style|تسريح/.test(s)) return 'scissors';
  if (/facial|بشرة|massage|مساج|spa|سبا|nail|أظافر|مانيكير|relax/.test(s)) return 'spa';
  if (/villa|فيلا|house|بيت|منزل|duplex|دوبلكس/.test(s)) return 'villa';
  if (/apt|apartment|شقة|studio|استوديو|room|غرف|flat|مكتب|office/.test(s)) return 'building';
  return 'bag';
}

function Cup() {
  return (
    <>
      <ellipse cx="60" cy="100" rx="38" ry="6" fill="#000" opacity=".12" />
      <circle cx="60" cy="58" r="42" fill={CREAM} />
      <circle cx="60" cy="58" r="42" fill="none" stroke="#000" strokeOpacity=".06" strokeWidth="2" />
      <path d="M100 48c12 0 12 20 0 20" fill="none" stroke={CREAM} strokeWidth="7" strokeLinecap="round" />
      <circle cx="60" cy="58" r="31" fill="#fff" />
      <circle cx="60" cy="58" r="27" fill={BROWN} />
      <path d="M60 36c11 3 17 12 14 21-2 7-8 11-14 15-6-4-12-8-14-15-3-9 3-18 14-21Z" fill={FOAM} />
      <path d="M60 41v26M60 49c-5-2-8-1-10 1M60 49c5-2 8-1 10 1M60 56c-5-2-8-1-10 1M60 56c5-2 8-1 10 1" fill="none" stroke={BROWN} strokeOpacity=".55" strokeWidth="1.6" strokeLinecap="round" />
      <ellipse cx="46" cy="40" rx="5" ry="2.4" fill="#fff" opacity=".55" transform="rotate(-35 46 40)" />
    </>
  );
}

function Iced() {
  return (
    <>
      <ellipse cx="60" cy="108" rx="26" ry="4.5" fill="#000" opacity=".12" />
      <path d="M68 6 62 40" stroke="var(--p-primary)" strokeWidth="5" strokeLinecap="round" />
      <path d="M36 34h48l-5 70a6 6 0 0 1-6 5H47a6 6 0 0 1-6-5l-5-70Z" fill="#fff" fillOpacity=".55" stroke="#000" strokeOpacity=".08" strokeWidth="2" />
      <path d="M38 62h44l-3.4 42a6 6 0 0 1-6 5H47a6 6 0 0 1-6-5L38 62Z" fill={BROWN} />
      <path d="M38 62h44l-.8 10H38.8L38 62Z" fill={CREAM} />
      <rect x="44" y="40" width="14" height="14" rx="3" fill="#fff" opacity=".7" transform="rotate(-10 51 47)" />
      <rect x="62" y="46" width="14" height="14" rx="3" fill="#fff" opacity=".6" transform="rotate(12 69 53)" />
      <rect x="32" y="26" width="56" height="10" rx="5" fill="var(--p-primary)" />
      <path d="M44 80c3 8 3 16 0 22" stroke="#fff" strokeOpacity=".25" strokeWidth="3" strokeLinecap="round" fill="none" />
    </>
  );
}

function Croissant() {
  return (
    <>
      <ellipse cx="60" cy="96" rx="40" ry="6" fill="#000" opacity=".12" />
      <path d="M12 76c-2-22 16-44 48-44s50 22 48 44c-4 8-12 12-20 8-6 8-18 8-24 2-6 6-18 6-24-2-8 4-24 4-28-8Z" fill="#D9963F" />
      <path d="M26 52c4 8 6 16 4 26M44 40c4 10 5 22 3 38M60 36c3 11 3 24 0 40M76 40c-4 10-5 22-3 38M94 52c-4 8-6 16-4 26" fill="none" stroke="#B8742A" strokeWidth="3" strokeLinecap="round" />
      <path d="M30 52c10-12 24-16 38-14" fill="none" stroke="#F2C27B" strokeWidth="4" strokeLinecap="round" opacity=".8" />
    </>
  );
}

function Cake() {
  return (
    <>
      <ellipse cx="60" cy="100" rx="42" ry="6" fill="#000" opacity=".12" />
      <path d="M16 62 100 44v36a6 6 0 0 1-5 6l-68 10a6 6 0 0 1-8-6V62Z" fill={CREAM} />
      <path d="M16 62 100 44v10L16 72V62Z" fill="#fff" />
      <path d="M16 72 100 54v8L16 80v-8Z" fill={BROWN} />
      <path d="M16 84 100 66v6L16 90v-6Z" fill={BROWN} opacity=".85" />
      <path d="M16 62 60 40l40 4-84 18Z" fill={FOAM} />
      <path d="M28 55c6-5 12-8 20-10" stroke={BROWN} strokeWidth="4" strokeLinecap="round" fill="none" opacity=".5" />
      <circle cx="62" cy="36" r="9" fill="#C23B4A" />
      <path d="M62 28c0-8 4-12 9-14" stroke="#4E7A3A" strokeWidth="3" strokeLinecap="round" fill="none" />
      <circle cx="59" cy="33" r="2.6" fill="#fff" opacity=".6" />
    </>
  );
}

function Scissors() {
  return (
    <>
      <circle cx="40" cy="86" r="14" fill="none" stroke="var(--p-primary)" strokeWidth="7" />
      <circle cx="80" cy="86" r="14" fill="none" stroke="var(--p-primary)" strokeWidth="7" />
      <path d="M48 76 86 14c2-3 8-1 7 3L66 86 48 76Z" fill="#CBD2D9" />
      <path d="M72 76 34 14c-2-3-8-1-7 3l27 69 18-10Z" fill="#E4E8EC" />
      <circle cx="60" cy="68" r="4.5" fill="var(--p-primary)" />
      <path d="M36 22 56 58" stroke="#fff" strokeOpacity=".7" strokeWidth="2" strokeLinecap="round" />
    </>
  );
}

function Spa() {
  return (
    <>
      <ellipse cx="60" cy="102" rx="38" ry="6" fill="#000" opacity=".12" />
      <ellipse cx="60" cy="92" rx="30" ry="10" fill="#8C8F94" />
      <ellipse cx="60" cy="78" rx="24" ry="8.5" fill="#A5A8AD" />
      <ellipse cx="60" cy="65" rx="17" ry="7" fill="#C2C5C9" />
      <path d="M60 14c8 10 12 20 8 30-3 8-6 12-8 14-2-2-5-6-8-14-4-10 0-20 8-30Z" fill="var(--p-primary)" />
      <path d="M38 34c12 0 20 8 22 24-14 0-22-6-22-24ZM82 34c-12 0-20 8-22 24 14 0 22-6 22-24Z" fill="var(--p-primary)" opacity=".7" />
    </>
  );
}

function Building() {
  const wins: ReactNode[] = [];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
    wins.push(<rect key={`${r}${c}`} x={36 + c * 17} y={26 + r * 17} width="10" height="11" rx="2" fill={(r + c) % 3 === 0 ? '#FFE9A8' : '#fff'} opacity={(r + c) % 3 === 0 ? 1 : .8} />);
  }
  return (
    <>
      <ellipse cx="60" cy="106" rx="42" ry="5" fill="#000" opacity=".12" />
      <rect x="26" y="14" width="68" height="92" rx="5" fill="var(--p-primary)" />
      <rect x="26" y="14" width="68" height="10" rx="5" fill="#000" opacity=".14" />
      {wins}
      <rect x="51" y="86" width="18" height="20" rx="3" fill="#000" opacity=".28" />
      <rect x="8" y="54" width="22" height="52" rx="4" fill="var(--p-primary)" opacity=".55" />
      <rect x="92" y="62" width="20" height="44" rx="4" fill="var(--p-primary)" opacity=".55" />
    </>
  );
}

function Villa() {
  return (
    <>
      <ellipse cx="60" cy="106" rx="48" ry="5" fill="#000" opacity=".12" />
      <path d="M12 56 60 18l48 38v6H12v-6Z" fill="var(--p-primary)" />
      <rect x="20" y="58" width="80" height="48" rx="3" fill="#F7F1E6" />
      <rect x="20" y="58" width="80" height="6" fill="#000" opacity=".07" />
      <rect x="50" y="74" width="20" height="32" rx="10" fill="var(--p-primary)" opacity=".85" />
      <rect x="27" y="72" width="16" height="16" rx="2" fill="#BFE0F2" />
      <rect x="77" y="72" width="16" height="16" rx="2" fill="#BFE0F2" />
      <path d="M27 80h16M35 72v16M77 80h16M85 72v16" stroke="#fff" strokeWidth="1.6" />
      <rect x="82" y="26" width="8" height="18" fill="var(--p-primary)" opacity=".8" />
      <circle cx="104" cy="86" r="9" fill="#5E8F52" />
      <rect x="102.5" y="90" width="3" height="16" fill="#6B4A34" />
    </>
  );
}

function Bag() {
  return (
    <>
      <ellipse cx="60" cy="104" rx="34" ry="5" fill="#000" opacity=".12" />
      <path d="M26 40h68l-5 62a5 5 0 0 1-5 4H36a5 5 0 0 1-5-4l-5-62Z" fill="var(--p-primary)" />
      <path d="M46 40V32a14 14 0 0 1 28 0v8" fill="none" stroke="var(--p-primary)" strokeWidth="6" strokeLinecap="round" opacity=".7" />
      <path d="M26 40h68l-.7 8H26.7L26 40Z" fill="#000" opacity=".14" />
      <path d="m60 62 4.5 9.4 10.3 1.4-7.5 7.2 1.9 10.2L60 85.2l-9.2 4.9 1.9-10.2-7.5-7.2 10.3-1.4L60 62Z" fill="#fff" opacity=".85" />
    </>
  );
}

function Empty() {
  return (
    <>
      <circle cx="60" cy="60" r="44" fill="var(--p-primary)" opacity=".12" />
      <path d="M32 46h56l-4 46a5 5 0 0 1-5 4H41a5 5 0 0 1-5-4l-4-46Z" fill="var(--p-primary)" opacity=".85" />
      <path d="M46 46v-6a14 14 0 0 1 28 0v6" fill="none" stroke="var(--p-primary)" strokeWidth="5" strokeLinecap="round" />
      <path d="M48 72c4 5 20 5 24 0" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      <circle cx="50" cy="62" r="2.8" fill="#fff" />
      <circle cx="70" cy="62" r="2.8" fill="#fff" />
    </>
  );
}

const DRAW: Record<ArtKind, () => ReactNode> = {
  cup: Cup, iced: Iced, croissant: Croissant, cake: Cake, scissors: Scissors, spa: Spa, building: Building, villa: Villa, bag: Bag, empty: Empty,
};

/** A square illustrated tile. `name` decides the drawing; the tile colour comes from the theme. */
export function Art({name, id = '', kind, label, variant = 0}: {name: string; id?: string; kind?: ArtKind; label?: string; variant?: number}) {
  const k = kind ?? artKind(name, id);
  const Draw = DRAW[k];
  return (
    <div className="p-art" data-kind={k} data-v={variant % 3} role="img" aria-label={label || name}>
      <svg viewBox="0 0 120 120" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><Draw /></svg>
    </div>
  );
}
