// Mudrik logo: mark + wordmark.
// The mark is the official swirl cut from the team's logo (public/brand/mudrik-logo.jpeg) with its navy
// background made transparent (public/brand/mudrik-mark.png), so it sits on both linen and navy surfaces.
// The wordmark stays as text.

function Mark({size}: {size: number}) {
  return <img src="/brand/mudrik-mark.png" width={size} height={size} alt="" aria-hidden="true" draggable={false} />;
}

export default function Logo({size = 36, compact = false}: {size?: number; compact?: boolean}) {
  return (
    <span className="mk-logo" aria-label="مُدرِك Mudrik">
      <Mark size={size} />
      {!compact && (
        <span className="mk-logo-text" aria-hidden="true">
          <strong>مُدرِك</strong>
        </span>
      )}
    </span>
  );
}
