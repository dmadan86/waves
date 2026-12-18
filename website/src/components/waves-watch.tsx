import './waves-watch.css';

/**
 * One large watch, drawn here (no photo, no vendor band): a brushed-titanium
 * case with crown and side button on a navy sport band of our own. The face is
 * the shipped watch app (apps/mobile/targets/watch/Views.swift), in its own
 * English: Home → Speak (recording) → "Added Taxi 18" → back to Home.
 *
 * The face loops only while an ancestor carries `data-play` (InView loop, or
 * the story's stage when the watch beat is on screen). Without it — reduced
 * motion, no JS, off screen — the Home face stands still. Decorative: the
 * caller describes it in words.
 */
export function WavesWatch({ className = '' }: { className?: string }) {
  return (
    <div dir="ltr" lang="en" aria-hidden="true" className={`wv ${className}`}>
      <svg viewBox="0 0 200 340" className="wv-hw" focusable="false">
        <defs>
          <linearGradient id="wv-ti" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f3f4f6" />
            <stop offset="0.28" stopColor="#babec6" />
            <stop offset="0.5" stopColor="#e6e8ec" />
            <stop offset="0.78" stopColor="#9da1a9" />
            <stop offset="1" stopColor="#d9dbe0" />
          </linearGradient>
          <linearGradient id="wv-lip" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fbfbfc" />
            <stop offset="0.5" stopColor="#c9ccd2" />
            <stop offset="1" stopColor="#eef0f2" />
          </linearGradient>
          <linearGradient id="wv-band" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#081f3f" />
            <stop offset="0.3" stopColor="#0b3a73" />
            <stop offset="0.55" stopColor="#0c4a8f" />
            <stop offset="1" stopColor="#071a36" />
          </linearGradient>
          <linearGradient id="wv-crown" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#e9ebee" />
            <stop offset="0.5" stopColor="#9ea2aa" />
            <stop offset="1" stopColor="#d2d5da" />
          </linearGradient>
          <pattern id="wv-rib" width="6" height="5" patternUnits="userSpaceOnUse">
            <rect width="6" height="1.2" fill="rgb(255 255 255 / 0.07)" />
          </pattern>
        </defs>

        {/* Band, top strap with a light-blue keeper */}
        <path d="M54 0h92l6 82H48z" fill="url(#wv-band)" />
        <path d="M54 0h92l6 82H48z" fill="url(#wv-rib)" />
        <rect x="51" y="26" width="98" height="11" rx="3" fill="#4d94e3" />
        <rect x="51" y="26" width="98" height="3" rx="1.5" fill="rgb(255 255 255 / 0.35)" />
        {/* Band, bottom strap with pin holes */}
        <path d="M48 258h104l-6 82H54z" fill="url(#wv-band)" />
        <path d="M48 258h104l-6 82H54z" fill="url(#wv-rib)" />
        {[284, 298, 312, 326].map((y) => (
          <circle key={y} cx="100" cy={y} r="2.6" fill="#041127" />
        ))}

        {/* Case */}
        <rect x="26" y="66" width="148" height="208" rx="42" fill="url(#wv-ti)" />
        <rect
          x="26.5"
          y="66.5"
          width="147"
          height="207"
          rx="41.5"
          fill="none"
          stroke="rgb(60 64 72 / 0.45)"
        />
        {/* Crown guard, crown (ridged, a blue cap) and side button */}
        <rect x="166" y="114" width="13" height="66" rx="6" fill="url(#wv-ti)" />
        <rect x="173" y="126" width="14" height="42" rx="4" fill="url(#wv-crown)" />
        {[131, 136, 141, 146, 151, 156, 161].map((y) => (
          <rect key={y} x="174" y={y} width="12" height="1.4" fill="rgb(70 74 82 / 0.5)" />
        ))}
        <rect x="185" y="129" width="3" height="36" rx="1.5" fill="#4d94e3" />
        <rect x="171" y="192" width="8" height="44" rx="4" fill="url(#wv-crown)" />

        {/* Raised rim, black glass */}
        <rect x="32" y="72" width="136" height="196" rx="37" fill="url(#wv-lip)" />
        <rect x="36" y="76" width="128" height="188" rx="33" fill="#060608" />
        <rect
          x="36.5"
          y="76.5"
          width="127"
          height="187"
          rx="32.5"
          fill="none"
          stroke="rgb(255 255 255 / 0.08)"
        />
      </svg>

      {/* The display: x 43–157, y 83–257 of the 200×340 drawing. */}
      <div className="wv-screen">
        <Face className="wv-s1" title="Waves">
          <span className="wv-cta">
            <Mic />
            Speak an expense
          </span>
          <span className="wv-row">
            <PlusCircle />
            Quick add
          </span>
          <span className="wv-row">
            <Clock />
            Recent
          </span>
        </Face>

        <Face className="wv-s2" title="Speak">
          <span className="wv-center">
            <span className="wv-mic">
              <Mic />
            </span>
            <span className="wv-timer">0:02</span>
            <span className="wv-btn wv-btn-brand">
              <Stop />
              Stop
            </span>
          </span>
        </Face>

        <Face className="wv-s3" title="Speak">
          <span className="wv-center">
            <CheckCircle />
            <span className="wv-said">Added Taxi 18</span>
            <span className="wv-btn">Done</span>
          </span>
        </Face>
      </div>
    </div>
  );
}

function Face({
  className,
  title,
  children,
}: {
  className: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <span className={`wv-face ${className}`}>
      <span className="wv-top">
        <span className="wv-title">{title}</span>
        <span className="wv-time">10:09</span>
      </span>
      {children}
    </span>
  );
}

const icon = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2.2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  className: 'wv-ico',
} as const;

const Mic = () => (
  <svg {...icon}>
    <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
    <path d="M6 11a6 6 0 0 0 12 0M12 17v4" />
  </svg>
);
const PlusCircle = () => (
  <svg {...icon} className="wv-ico wv-accent">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v8M8 12h8" />
  </svg>
);
const Clock = () => (
  <svg {...icon} className="wv-ico wv-accent">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);
const Stop = () => (
  <svg {...icon} className="wv-ico wv-ico-sm">
    <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none" />
  </svg>
);
const CheckCircle = () => (
  <svg viewBox="0 0 24 24" className="wv-ok">
    <circle cx="12" cy="12" r="11" fill="currentColor" />
    <path
      d="M7 12.5l3.2 3.2L17 9"
      fill="none"
      stroke="#000"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
