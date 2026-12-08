/** `?test=show` includes the owner's test accounts; anything else hides them. */
export const showTest = (value: string | undefined): boolean => value === 'show';

/** The one "Show test accounts" switch, placed in every affected page's header. */
export function TestSwitch({
  path,
  show,
  query = {},
}: {
  path: string;
  show: boolean;
  /** Other params to keep when toggling (the Users filter). */
  query?: Record<string, string>;
}) {
  const p = new URLSearchParams(query);
  if (!show) p.set('test', 'show');
  else p.delete('test');
  const qs = p.toString();
  return (
    <a className="btn btn-quiet" href={qs ? `${path}?${qs}` : path}>
      {show ? 'Hide test accounts' : 'Show test accounts'}
    </a>
  );
}
