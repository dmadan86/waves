import type { ReactNode } from 'react';

const finite = (value: number) => (Number.isFinite(value) ? value : 0);
export function linePoints(values: number[], width: number, height: number, max: number): string {
  if (!values.length || width <= 0 || height <= 0) return '';
  const scale = max > 0 ? max : 1;
  return values
    .map(
      (value, i) =>
        `${values.length === 1 ? width / 2 : (i * width) / (values.length - 1)},${height - Math.max(0, Math.min(height, (finite(value) / scale) * height))}`,
    )
    .join(' ');
}
export function flowBands(
  values: number[],
  height: number,
  gap: number,
): { y: number; h: number }[] {
  const safe = values.map((v) => Math.max(0, finite(v)));
  const total = safe.reduce((a, b) => a + b, 0);
  const available = Math.max(0, height - Math.max(0, safe.length - 1) * gap);
  let y = 0;
  return safe.map((value) => {
    const h = total > 0 ? Math.max(2, (available * value) / total) : 0;
    const band = { y, h };
    y += h + gap;
    return band;
  });
}

export function LineCompareChart({
  title,
  description,
  current,
  previous,
  yMax,
  xLabels,
  yLabels,
  currentName,
  previousName,
  activeIndex,
  onActiveChange,
  tooltip,
}: {
  title: string;
  description: string;
  current: { x: number; y: number }[];
  previous: { x: number; y: number }[];
  yMax: number;
  xLabels: { x: number; label: string }[];
  yLabels: { y: number; label: string }[];
  currentName: string;
  previousName: string;
  activeIndex?: number;
  onActiveChange?(i: number | null): void;
  tooltip?: ReactNode;
}) {
  const width = 640,
    height = 196;
  const path = (points: { x: number; y: number }[]) =>
    points
      .map(
        (p, i) =>
          `${i ? 'L' : 'M'}${finite(p.x)},${height - (yMax > 0 ? (finite(p.y) / yMax) * height : 0)}`,
      )
      .join(' ');
  const active = current[activeIndex ?? -1];
  return (
    <div className="spending-line-chart" style={{ position: 'relative', width: '100%' }}>
      <h3>{title}</h3>
      <p className="sr-only">{description}</p>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={title}
        style={{ width: '100%', overflow: 'visible' }}
      >
        <desc>{description}</desc>
        {yLabels.map((label) => (
          <g key={label.y}>
            <line
              x1="0"
              x2={width}
              y1={height - label.y}
              y2={height - label.y}
              stroke="var(--w-border, #e3e8f0)"
            />
            <text x="0" y={height - label.y}>
              {label.label}
            </text>
          </g>
        ))}
        {current.length > 0 && (
          <path
            d={`${path(current)} L${current[current.length - 1]?.x ?? 0},${height} L${current[0]?.x ?? 0},${height} Z`}
            fill="var(--w-brand-soft)"
          />
        )}
        <path
          d={path(previous)}
          fill="none"
          stroke="var(--w-text-muted, #5b6577)"
          strokeDasharray="5 4"
        />
        <path d={path(current)} fill="none" stroke="var(--w-brand)" />
        {active && (
          <>
            <line
              x1={active.x}
              x2={active.x}
              y1="0"
              y2={height}
              stroke="var(--w-border, #e3e8f0)"
            />
            <circle
              cx={active.x}
              cy={height - (yMax > 0 ? (active.y / yMax) * height : 0)}
              r="4"
              fill="var(--w-brand)"
            />
          </>
        )}
        {xLabels.map((label) => (
          <text key={label.x} x={label.x} y={height + 18}>
            {label.label}
          </text>
        ))}
      </svg>
      <div
        role="slider"
        aria-label={title}
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={Math.max(0, current.length - 1)}
        aria-valuenow={activeIndex ?? 0}
        style={{ position: 'absolute', inset: 0 }}
        tabIndex={0}
        onKeyDown={(event) => {
          const last = Math.max(0, current.length - 1);
          if (event.key === 'ArrowRight') onActiveChange?.(Math.min(last, (activeIndex ?? 0) + 1));
          else if (event.key === 'ArrowLeft') onActiveChange?.(Math.max(0, (activeIndex ?? 0) - 1));
          else if (event.key === 'Home') onActiveChange?.(0);
          else if (event.key === 'End') onActiveChange?.(last);
          else if (event.key === 'Escape') onActiveChange?.(null);
        }}
        onPointerMove={(event) => {
          if (!current.length) return;
          const rect = event.currentTarget.getBoundingClientRect();
          // Points are plotted across the whole period, so pick the nearest by x, not by index.
          const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * width;
          let nearest = 0;
          current.forEach((p, i) => {
            if (Math.abs(p.x - x) < Math.abs((current[nearest]?.x ?? 0) - x)) nearest = i;
          });
          onActiveChange?.(nearest);
        }}
      />
      {tooltip && (
        <div
          aria-live="polite"
          style={{ position: 'absolute', insetBlockStart: 0, insetInlineStart: '50%' }}
        >
          {tooltip}
        </div>
      )}
      <span className="sr-only">
        {currentName}; {previousName}
      </span>
    </div>
  );
}

export function AllocationFlow({
  parts,
  sourceLabel,
  ariaLabel,
}: {
  parts: { key: string; label: string; formatted: string; value: number; color: string }[];
  sourceLabel: string;
  ariaLabel: string;
}) {
  const bands = flowBands(
    parts.map((p) => p.value),
    150,
    2,
  );
  const positive = parts.some((p) => p.value > 0);
  return (
    <div>
      <svg viewBox="0 0 360 160" role="img" aria-label={ariaLabel} style={{ width: '100%' }}>
        {positive && (
          <>
            <rect x="8" y="0" width="18" height="150" fill="var(--w-brand-soft)" />
            <text x="0" y="158">
              {sourceLabel}
            </text>
            {parts.map((part, i) => {
              const h = bands[i]?.h ?? 0;
              const ly = bands.slice(0, i).reduce((n, x) => n + x.h, 0);
              const ry = bands.slice(0, i).reduce((n, x) => n + x.h + 2, 0);
              return (
                <path
                  key={part.key}
                  d={`M26 ${ly} C110 ${ly} 145 ${ry} 225 ${ry} L225 ${ry + h} C145 ${ry + h} 110 ${ly + h} 26 ${ly + h}Z`}
                  fill={part.color}
                />
              );
            })}
          </>
        )}
      </svg>
      <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {parts.map((part) => (
          <li key={part.key}>
            <span
              aria-hidden="true"
              style={{
                display: 'inline-block',
                width: 10,
                height: 10,
                background: part.color,
                marginInlineEnd: 8,
              }}
            />
            {part.label}: {part.formatted}
          </li>
        ))}
      </ul>
    </div>
  );
}
export function DayBars({
  days,
  limit,
  ariaLabel,
}: {
  days: { key: string; label: string; formatted: string; value: number; highlight?: boolean }[];
  limit?: { value: number; label: string } | null;
  ariaLabel: string;
}) {
  const max = Math.max(1, ...days.map((d) => finite(d.value)), limit ? finite(limit.value) : 0);
  return (
    <div
      role="list"
      aria-label={ariaLabel}
      style={{
        position: 'relative',
        display: 'grid',
        gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
        alignItems: 'end',
        gap: 4,
      }}
    >
      {limit && (
        <div
          style={{
            position: 'absolute',
            insetInline: 0,
            bottom: `${(limit.value / max) * 100}%`,
            borderTop: '1px dashed var(--w-brand)',
          }}
        >
          {limit.label}
        </div>
      )}
      {days.map((day) => (
        <div
          key={day.key}
          role="listitem"
          title={`${day.label}: ${day.formatted}`}
          aria-label={`${day.label}: ${day.formatted}`}
          style={{
            height: `${Math.max(2, (finite(day.value) / max) * 100)}px`,
            background: day.highlight ? 'var(--w-brand)' : 'var(--w-surface-2, #dfe6f1)',
          }}
        />
      ))}
    </div>
  );
}
export function Heatmap({
  cells,
  ariaLabel,
  rows = 7,
}: {
  cells: { key: string; level: 0 | 1 | 2 | 3; label: string }[];
  ariaLabel: string;
  rows?: number;
}) {
  return (
    <div
      role="img"
      aria-label={ariaLabel}
      style={{
        display: 'grid',
        gridAutoFlow: 'column',
        gridTemplateRows: `repeat(${rows}, 10px)`,
        gap: 3,
      }}
    >
      {cells.map((cell) => (
        <span
          key={cell.key}
          title={cell.label}
          aria-hidden="true"
          style={{
            width: 10,
            height: 10,
            background: [
              'var(--w-surface-2, #dfe6f1)',
              'var(--w-brand-soft)',
              'var(--w-brand)',
              'var(--w-brand)',
            ][cell.level],
            opacity: cell.level === 3 ? 1 : 0.75,
          }}
        />
      ))}
    </div>
  );
}
export function Sparkline({ points, ariaLabel }: { points: number[]; ariaLabel?: string }) {
  return (
    <svg
      viewBox="0 0 110 34"
      role={ariaLabel ? 'img' : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
      width="110"
      height="34"
    >
      <polyline
        points={linePoints(points, 108, 32, Math.max(1, ...points))}
        fill="none"
        stroke="var(--w-brand)"
        strokeWidth="2"
      />
    </svg>
  );
}
