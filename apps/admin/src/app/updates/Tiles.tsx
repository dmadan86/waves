import { Icon } from '@/components/icons';
import type { totals } from '@/lib/otaUpdates';

const n = (v: number) => v.toLocaleString('en-IN');
const pct = (part: number, whole: number) =>
  whole > 0 ? `${Math.round((part / whole) * 100)}%` : '-';

/** The five adoption figures, in one row. */
export function Tiles({ t }: { t: ReturnType<typeof totals> }) {
  const items = [
    { label: 'Installs (7 days)', icon: Icon.download, value: t.installs7 },
    { label: 'Installs (30 days)', icon: Icon.calendar, value: t.installs30 },
    { label: 'On latest', icon: Icon.smartphone, value: t.onLatest, p: true },
    { label: 'Still built-in', icon: Icon.layers, value: t.onEmbedded, p: true },
    { label: 'On an older update', icon: Icon.history, value: t.onOlder, p: true },
  ];
  return (
    <div className="tiles">
      {items.map((i) => (
        <div className="tile" key={i.label}>
          <span className="tile-icon">{i.icon}</span>
          <span className="tile-label">{i.label}</span>
          <div className="tile-value">{n(i.value)}</div>
          {i.p ? <div className="tile-sub">{pct(i.value, t.installs7)}</div> : null}
        </div>
      ))}
    </div>
  );
}
