/** Search and date range over the activity events the viewer already may see (it never adds rows). */
import { localDay, type CompanyActivityEvent } from './activity';

export function filterActivity(
  events: readonly CompanyActivityEvent[],
  o: { query: string; from: string; to: string },
  textOf: (event: CompanyActivityEvent) => string,
): readonly CompanyActivityEvent[] {
  const q = o.query.trim().toLowerCase();
  return events.filter((e) => {
    const day = localDay(e.at);
    return (
      (!o.from || day >= o.from) &&
      (!o.to || day <= o.to) &&
      (!q || textOf(e).toLowerCase().includes(q))
    );
  });
}
