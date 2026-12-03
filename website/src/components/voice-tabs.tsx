'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';

/** Two tabs: speaking in the app, or asking your AI assistant. `#agents` in the URL opens the second. */
export function VoiceTabs({
  label,
  tabs,
}: {
  label: string;
  tabs: [{ label: string; panel: ReactNode }, { label: string; panel: ReactNode }];
}) {
  const [i, setI] = useState(0);
  const id = useId();

  useEffect(() => {
    const fromHash = () => {
      if (window.location.hash === '#agents') setI(1);
      else if (window.location.hash === '#voice') setI(0);
    };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
  }, []);

  const onKey = (e: React.KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? 1 : 1 - i;
    setI(next);
    document.getElementById(`${id}-tab-${next}`)?.focus();
  };

  return (
    <div>
      <div
        role="tablist"
        aria-label={label}
        onKeyDown={onKey}
        className="flex max-w-full gap-1 rounded-full bg-chip p-1 sm:inline-flex"
      >
        {tabs.map((tab, n) => (
          <button
            key={tab.label}
            id={`${id}-tab-${n}`}
            role="tab"
            type="button"
            aria-selected={n === i}
            aria-controls={`${id}-panel`}
            tabIndex={n === i ? 0 : -1}
            onClick={() => setI(n)}
            className={`h-10 flex-1 rounded-full px-3 text-[0.86rem] font-semibold whitespace-nowrap transition-colors sm:flex-none sm:px-4 ${
              n === i ? 'bg-accent text-accent-ink' : 'text-ink-2 hover:text-ink'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div
        id={`${id}-panel`}
        role="tabpanel"
        aria-labelledby={`${id}-tab-${i}`}
        tabIndex={0}
        className="mt-4"
      >
        {tabs[i].panel}
      </div>
    </div>
  );
}
