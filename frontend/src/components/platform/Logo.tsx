// Mudrik logo: mark + wordmark.
// TODO(design): the mark below is a provisional vector drawn after the approved design image. Replace
// <Mark /> with the official logo file (SVG) once the team shares it; the wordmark stays as text.
import {useId} from 'react';

function Mark({size}: {size: number}) {
  const id = useId().replace(/:/g, '');
  // a swirl: three outer arcs and three inner arcs turning around the centre
  const outer = 'M12 2.6A9.4 9.4 0 0 1 20.9 9';
  const inner = 'M12 6.8A5.2 5.2 0 0 1 16.9 10.3';
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#B8CCFF" />
          <stop offset=".5" stopColor="#7899E8" />
          <stop offset="1" stopColor="#3458B5" />
        </linearGradient>
      </defs>
      <g fill="none" stroke={`url(#g${id})`} strokeLinecap="round">
        {[0, 120, 240].map(r => (
          <g key={r} transform={`rotate(${r} 12 12)`}>
            <path d={outer} strokeWidth={2.8} />
            <path d={inner} strokeWidth={2.2} transform="rotate(60 12 12)" />
          </g>
        ))}
      </g>
      <circle cx="12" cy="12" r="1.5" fill="#F5F7FC" />
    </svg>
  );
}

export default function Logo({size = 36, compact = false}: {size?: number; compact?: boolean}) {
  return (
    <span className="mk-logo" aria-label="مُدرِك Mudrik">
      <Mark size={size} />
      {!compact && (
        <span className="mk-logo-text" aria-hidden="true">
          <strong>مُدرِك</strong>
          <small>MUDRIK</small>
        </span>
      )}
    </span>
  );
}
