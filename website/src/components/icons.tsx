type IconProps = { className?: string };

const base = 'h-5 w-5';

/**
 * One stroke weight, one cap style, one 24-grid — a set that looks drawn by the
 * same hand. Arrows are the only directional glyphs here, and every place that
 * uses one flips it under `dir="rtl"` (see the `rtl:` variant in globals.css):
 * an icon is content, and RTL does not mirror content for you.
 */
function Svg({ className, children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className ?? base}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const ArrowRight = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </Svg>
);

export const Check = (p: IconProps) => (
  <Svg {...p}>
    <path d="m4.5 12.5 5 5 10-11" />
  </Svg>
);

export const Chevron = (p: IconProps) => (
  <Svg {...p}>
    <path d="m6 9 6 6 6-6" />
  </Svg>
);

export const Globe = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9S14.5 21.3 12 21c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3Z" />
  </Svg>
);

export const Lock = (p: IconProps) => (
  <Svg {...p}>
    <rect x="4" y="10" width="16" height="10" rx="2.5" />
    <path d="M8 10V7.5a4 4 0 0 1 8 0V10" />
  </Svg>
);

export const Wallet = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="6" width="18" height="13" rx="3" />
    <path d="M3 10h18M16.5 14.5h.01" />
  </Svg>
);

export const Users = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3 19c0-3 2.7-4.8 6-4.8s6 1.8 6 4.8" />
    <path d="M16 5.4a3.2 3.2 0 0 1 0 5.2M17.5 14.6c2 .7 3.5 2.2 3.5 4.4" />
  </Svg>
);

export const Menu = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </Svg>
);

export const Close = (p: IconProps) => (
  <Svg {...p}>
    <path d="m6 6 12 12M18 6 6 18" />
  </Svg>
);

export const Sun = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </Svg>
);

export const Moon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M20 14.2A8.2 8.2 0 0 1 9.8 4 8.2 8.2 0 1 0 20 14.2Z" />
  </Svg>
);

/* Platform glyphs. These are our own line drawings used beside a word, not a
   reproduction of either vendor's badge artwork — see store-badges.tsx. */
export const Apple = (p: IconProps) => (
  <Svg {...p}>
    <path d="M16.2 12.4c0-2.3 1.9-3.4 2-3.4-1.1-1.6-2.8-1.8-3.4-1.9-1.4-.1-2.8.9-3.5.9s-1.8-.8-3-.8c-1.5 0-2.9.9-3.7 2.3-1.6 2.7-.4 6.8 1.1 9 .7 1.1 1.6 2.3 2.8 2.3 1.1 0 1.5-.7 2.9-.7s1.7.7 2.9.7 2-1.1 2.7-2.1c.9-1.2 1.2-2.4 1.2-2.4s-2-.8-2-3.9Z" />
    <path d="M14 5.2c.6-.7 1-1.7.9-2.7-.9 0-2 .6-2.6 1.3-.6.6-1.1 1.7-1 2.6 1 .1 2-.5 2.7-1.2Z" />
  </Svg>
);

export const Search = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4.5 4.5" />
  </Svg>
);

export const Eye = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
    <circle cx="12" cy="12" r="3" />
  </Svg>
);

export const Crown = (p: IconProps) => (
  <Svg {...p}>
    <path d="m4 8 4.5 4L12 5l3.5 7L20 8l-1.5 10h-13L4 8Z" />
  </Svg>
);

export const GooglePlay = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 26" className={className ?? base} aria-hidden="true">
    <path d="M1.5 1.3c-.3.3-.5.8-.5 1.4v20.6c0 .6.2 1.1.5 1.4L13 13.5 1.5 1.3Z" fill="#00d7fe" />
    <path d="m16.8 17.3-3.8-3.8 3.8-3.8 4.4 2.5c1.3.7 1.3 1.9 0 2.6l-4.4 2.5Z" fill="#ffce00" />
    <path d="M13 13.5 1.5 25.7c.4.4 1.1.5 1.9.1l13.4-8.5L13 13.5Z" fill="#ff3a44" />
    <path d="M13 13.5 16.8 9.7 3.4 1.2c-.8-.4-1.5-.3-1.9.1L13 13.5Z" fill="#00f076" />
  </svg>
);

export const Copy = (p: IconProps) => (
  <Svg {...p}>
    <rect x="8.5" y="8.5" width="11" height="11" rx="2.5" />
    <path d="M15.5 8.5V6a2.5 2.5 0 0 0-2.5-2.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5" />
  </Svg>
);

export const Plug = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 3v5M15 3v5M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0V8ZM12 17v4" />
  </Svg>
);

export const Mic = (p: IconProps) => (
  <Svg {...p}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
  </Svg>
);

export const Plane = (p: IconProps) => (
  <Svg {...p}>
    <path d="M10.5 13.5 4 12l1.5-1.5 6 .5 4-4.5a1.6 1.6 0 0 1 2.3 2.2L13.5 13l.5 6-1.5 1.5-1.5-6.5Z" />
  </Svg>
);

export const Mountain = (p: IconProps) => (
  <Svg {...p}>
    <path d="m3 19 6.5-11 4 6.5L16 11l5 8H3Z" />
  </Svg>
);

export const Cup = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 8h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V8ZM16 9.5h1.5a2.5 2.5 0 0 1 0 5H16M8 3.5v2M12 3.5v2" />
  </Svg>
);

export const Github = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 19c-4 1.2-4-2-6-2.5m12 4.5v-3.1a2.7 2.7 0 0 0-.8-2.1c2.7-.3 5.5-1.3 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.3 4.3 0 0 0-.1-3.2s-1-.3-3.3 1.3a11.4 11.4 0 0 0-6 0C6.7 3.7 5.7 4 5.7 4a4.3 4.3 0 0 0-.1 3.2A4.6 4.6 0 0 0 4.3 10.4c0 4.6 2.8 5.7 5.5 6a2.7 2.7 0 0 0-.8 2.1V22" />
  </Svg>
);

export const Suitcase = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3.5" y="7.5" width="17" height="12" rx="2.5" />
    <path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5M8 7.5v12M16 7.5v12" />
  </Svg>
);

export const House = (p: IconProps) => (
  <Svg {...p}>
    <path d="m4 11 8-7 8 7M6 9.5V20h12V9.5M10 20v-5.5h4V20" />
  </Svg>
);

export const Bolt = (p: IconProps) => (
  <Svg {...p}>
    <path d="M13 3 5.5 13.5H11L10 21l7.5-10.5H12L13 3Z" />
  </Svg>
);

export const Basket = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3.5 10h17l-1.6 8.2a2 2 0 0 1-2 1.8H7.1a2 2 0 0 1-2-1.8L3.5 10ZM8 10l3-6M16 10l-3-6M9.5 13.5v3M14.5 13.5v3" />
  </Svg>
);

export const Share = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 15V4M8.5 7.5 12 4l3.5 3.5M7 11H5.5v9h13v-9H17" />
  </Svg>
);
