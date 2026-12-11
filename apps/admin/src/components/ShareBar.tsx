/** A thin bar showing `pct` of a whole, beside the number it draws. */
export function ShareBar({ pct }: { pct: number }) {
  return (
    <span className="share">
      <span className="share-bar" style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
      <span className="share-n">{pct}%</span>
    </span>
  );
}
