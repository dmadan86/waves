import type { ReactNode } from 'react';

/**
 * Every page's heading, one shape: title, a muted line under it, and at the
 * far end the page's secondary actions. The page's one primary action lives in
 * the top bar, so none is rendered here.
 */
export function PageHeader({
  title,
  sub,
  actions,
}: {
  title: ReactNode;
  sub?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="page-head">
      <div className="page-head-text">
        <h1>{title}</h1>
        {sub ? <div className="sub">{sub}</div> : null}
      </div>
      {actions ? <div className="page-head-actions">{actions}</div> : null}
    </div>
  );
}
