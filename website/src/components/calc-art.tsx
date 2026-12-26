/*
 * One small drawing per calculator, for the page banner and the index. Plain SVG in the calculator
 * colours (calc.css), so they follow the theme and need no downloads. All are decorative.
 */

const c = (n: number) => `var(--calc-${n})`;
const card = 'var(--calc-card)';
const line = 'var(--w-line)';
const ink = 'var(--w-ink-2)';

const Sheet = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => (
  <rect x={x} y={y} width={w} height={h} rx="8" fill={card} stroke={line} strokeWidth="2" />
);
const Bar = ({
  x,
  y,
  w,
  n = 6,
  h = 6,
}: {
  x: number;
  y: number;
  w: number;
  n?: number;
  h?: number;
}) => <rect x={x} y={y} width={w} height={h} rx={Math.min(h, w) / 2} fill={c(n)} />;
const Coin = ({ x, y, r = 14, n = 3 }: { x: number; y: number; r?: number; n?: number }) => (
  <g>
    <circle cx={x} cy={y} r={r} fill={c(n)} />
    <circle cx={x} cy={y} r={r * 0.62} fill="none" stroke={card} strokeWidth="2.5" />
  </g>
);
/** Head and shoulders, standing on y. */
const Person = ({ x, y, s = 1, n }: { x: number; y: number; s?: number; n: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} fill={c(n)}>
    <circle cx="0" cy="-42" r="12" />
    <path d="M-20 0v-8a20 20 0 0 1 40 0v8Z" />
  </g>
);
const Home = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M-30 -30h60v34h-60Z" fill={card} stroke={line} strokeWidth="2" />
    <path d="M-38 -28 0 -58l38 30Z" fill={c(1)} />
    <rect x="-8" y="-16" width="16" height="20" rx="2" fill={c(3)} />
  </g>
);
const Arrow = ({ d, n = 1 }: { d: string; n?: number }) => (
  <path
    d={d}
    fill="none"
    stroke={c(n)}
    strokeWidth="5"
    strokeLinecap="round"
    strokeLinejoin="round"
  />
);
const Heart = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <path
    transform={`translate(${x} ${y}) scale(${s})`}
    d="M0 12C-16 0-12-12-5-12c3 0 5 3 5 5 0-2 2-5 5-5 7 0 11 12-5 24Z"
    fill={c(4)}
  />
);

const drawings: Record<string, React.ReactNode> = {
  'restaurant-bill-calculator': (
    <>
      <circle cx="66" cy="66" r="36" fill={card} stroke={line} strokeWidth="2" />
      <circle cx="66" cy="66" r="22" fill={c(2)} opacity="0.35" />
      <circle cx="60" cy="62" r="9" fill={c(3)} />
      <circle cx="75" cy="72" r="7" fill={c(4)} />
      <Arrow d="M16 34v14a6 6 0 0 0 12 0V34M22 54v44" n={6} />
      <Sheet x={104} y={22} w={44} h={72} />
      <Bar x={112} y={34} w={28} />
      <Bar x={112} y={48} w={20} />
      <Bar x={112} y={74} w={28} n={1} h={9} />
    </>
  ),
  'split-bill-calculator': (
    <>
      <Sheet x={28} y={18} w={48} h={84} />
      <Bar x={38} y={32} w={26} />
      <Bar x={38} y={46} w={18} />
      <Bar x={38} y={82} w={28} n={1} h={9} />
      <g transform="translate(6 -6)">
        <Sheet x={82} y={18} w={48} h={84} />
        <Bar x={92} y={32} w={18} />
        <Bar x={92} y={46} w={26} />
        <Bar x={92} y={82} w={28} n={2} h={9} />
      </g>
      <path d="M81 8v104" stroke={ink} strokeWidth="2.5" strokeDasharray="5 6" />
    </>
  ),
  'tools/settle-up': (
    <>
      <Person x={36} y={98} n={1} />
      <Person x={124} y={98} n={2} />
      <Arrow d="M62 48h34m-10-9 10 9-10 9" n={6} />
      <Coin x={80} y={24} />
    </>
  ),
  'tools/splitwise-viewer': (
    <>
      <Sheet x={24} y={16} w={112} h={88} />
      <path d="M24 38h112M62 38v66" stroke={line} strokeWidth="2" />
      <Bar x={34} y={24} w={34} />
      {[50, 66, 82].map((y, i) => (
        <g key={y}>
          <Bar x={34} y={y} w={18} />
          <Bar x={72} y={y - 1} w={[52, 34, 22][i]} n={i + 1} h={9} />
        </g>
      ))}
    </>
  ),
  'trip-expense-calculator': (
    <>
      <path d="M62 34V22h34v12" fill="none" stroke={ink} strokeWidth="5" strokeLinejoin="round" />
      <rect x="32" y="34" width="94" height="64" rx="12" fill={c(1)} />
      <path d="M52 34v64M106 34v64" stroke={card} strokeWidth="5" opacity="0.6" />
      <Coin x={118} y={94} r={17} />
      <Coin x={140} y={78} r={11} n={2} />
    </>
  ),
  'tools/family-trip': (
    <>
      <circle cx="128" cy="26" r="14" fill={c(3)} />
      <Person x={44} y={100} n={1} s={1.1} />
      <Person x={88} y={100} n={2} />
      <Person x={118} y={100} n={4} s={0.62} />
      <Person x={142} y={100} n={5} s={0.5} />
    </>
  ),
  'tools/airbnb-split': (
    <>
      <Home x={62} y={94} s={1.2} />
      <circle cx="118" cy="44" r="14" fill="none" stroke={c(3)} strokeWidth="7" />
      <Arrow d="M118 60v40m0-6h12m-12-14h9" n={3} />
    </>
  ),
  'tools/fuel-cost': (
    <>
      <rect x="42" y="20" width="52" height="82" rx="8" fill={c(1)} />
      <rect x="51" y="30" width="34" height="22" rx="4" fill={card} />
      <Arrow d="M94 60h8a8 8 0 0 1 8 8v16a8 8 0 0 0 16 0V46l-14-14" n={6} />
      <path d="M68 62c8 10 10 14 10 18a10 10 0 0 1-20 0c0-4 2-8 10-18Z" fill={c(3)} />
      <path d="M34 102h68" stroke={ink} strokeWidth="5" strokeLinecap="round" />
    </>
  ),
  'tools/travel-budget': (
    <>
      <Sheet x={26} y={34} w={76} h={68} />
      <path d="M26 52h76" stroke={line} strokeWidth="2" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <rect
          key={i}
          x={36 + (i % 3) * 21}
          y={60 + Math.floor(i / 3) * 18}
          width="14"
          height="11"
          rx="3"
          fill={c(i === 4 ? 1 : 6)}
          opacity={i === 4 ? 1 : 0.45}
        />
      ))}
      <path d="m92 40 50-26-18 46-10-12-10 10 2-13Z" fill={c(2)} />
      <Coin x={122} y={88} />
    </>
  ),
  'tools/currency': (
    <>
      <Coin x={48} y={66} r={26} />
      <Coin x={114} y={54} r={26} n={2} />
      <Arrow d="M62 24h36m-9-8 9 8-9 8" />
      <Arrow d="M98 100H62m9-8-9 8 9 8" />
    </>
  ),
  'tools/trip-wrapped': (
    <>
      <g transform="rotate(-6 80 60)">
        <Sheet x={42} y={16} w={76} h={90} />
        <rect x="50" y="24" width="60" height="52" rx="5" fill={c(1)} opacity="0.3" />
        <path d="m50 76 20-26 14 16 8-9 18 19Z" fill={c(2)} />
        <circle cx="96" cy="38" r="7" fill={c(3)} />
        <Bar x={56} y={86} w={44} n={1} h={8} />
      </g>
      <circle cx="28" cy="30" r="4" fill={c(4)} />
      <circle cx="136" cy="24" r="4" fill={c(5)} />
      <circle cx="140" cy="86" r="5" fill={c(3)} />
      <circle cx="24" cy="84" r="4" fill={c(2)} />
    </>
  ),
  'rent-split-calculator': (
    <>
      <Sheet x={26} y={16} w={108} h={88} />
      <rect x="32" y="22" width="56" height="46" rx="4" fill={c(1)} opacity="0.75" />
      <rect x="93" y="22" width="35" height="32" rx="4" fill={c(2)} opacity="0.75" />
      <rect x="93" y="59" width="35" height="39" rx="4" fill={c(3)} opacity="0.75" />
      <path d="M32 73h34M78 73h10" stroke={ink} strokeWidth="3" strokeLinecap="round" />
    </>
  ),
  'tools/electricity-split': (
    <>
      <circle cx="80" cy="60" r="44" fill={card} stroke={line} strokeWidth="2" />
      <path
        d="M50 82a36 36 0 1 1 60 0"
        fill="none"
        stroke={c(6)}
        strokeWidth="6"
        strokeLinecap="round"
      />
      <path
        d="M50 82A36 36 0 0 1 64 28"
        fill="none"
        stroke={c(1)}
        strokeWidth="6"
        strokeLinecap="round"
      />
      <path d="M86 32 62 66h16l-6 26 26-36H82Z" fill={c(3)} />
    </>
  ),
  'tools/couple-split': (
    <>
      <Person x={50} y={100} n={1} s={1.15} />
      <Person x={110} y={100} n={2} s={1.15} />
      <Heart x={80} y={30} s={1.1} />
    </>
  ),
  'tools/income-split': (
    <>
      <rect x="28" y="38" width="30" height="62" rx="6" fill={c(1)} />
      <rect x="66" y="58" width="30" height="42" rx="6" fill={c(2)} />
      <rect x="104" y="76" width="30" height="24" rx="6" fill={c(3)} />
      <Coin x={43} y={24} r={10} />
      <Coin x={81} y={44} r={10} />
      <Coin x={119} y={62} r={10} />
      <path d="M20 104h122" stroke={ink} strokeWidth="4" strokeLinecap="round" />
    </>
  ),
  'tools/wedding-budget': (
    <>
      <circle cx="62" cy="70" r="28" fill="none" stroke={c(3)} strokeWidth="8" />
      <circle cx="98" cy="70" r="28" fill="none" stroke={c(6)} strokeWidth="8" />
      <path d="M50 28h24l-12 14Z" fill={c(1)} />
      <Heart x={128} y={28} s={0.9} />
    </>
  ),
  'guest-stay-cost-calculator': (
    <>
      <circle cx="126" cy="26" r="12" fill={c(3)} />
      <path d="M14 102c30-14 100-14 132 0Z" fill={c(2)} opacity="0.6" />
      <Home x={66} y={94} s={1.25} />
      <rect x="110" y="74" width="26" height="22" rx="5" fill={c(4)} />
      <path d="M117 74v-6h12v6" fill="none" stroke={ink} strokeWidth="3" />
    </>
  ),
  'used-furniture-price-calculator': (
    <>
      <rect x="30" y="40" width="92" height="40" rx="12" fill={c(1)} opacity="0.7" />
      <rect x="20" y="58" width="112" height="32" rx="10" fill={c(1)} />
      <path d="M34 90v10M118 90v10" stroke={ink} strokeWidth="5" strokeLinecap="round" />
      <path d="m112 14 26 6 4 24-16 14-24-28Z" fill={c(3)} />
      <circle cx="131" cy="28" r="4" fill={card} />
    </>
  ),
  'noisy-neighbour-cost-calculator': (
    <>
      <path d="M66 18a40 40 0 1 0 34 60 34 34 0 0 1-34-60Z" fill={c(5)} />
      <Arrow d="M112 48a18 18 0 0 1 0 26M126 36a36 36 0 0 1 0 50" n={3} />
      <Arrow d="M84 34h12l-12 14h12" n={6} />
    </>
  ),
  'contents-insurance-calculator': (
    <>
      <path d="M80 14v8" stroke={ink} strokeWidth="5" strokeLinecap="round" />
      <path
        d="M22 62a58 42 0 0 1 116 0q-10-9-19 0-10-9-20 0-9-9-19 0-10-9-19 0-10-9-20 0-9-9-19 0"
        transform="translate(0 0)"
        fill={c(1)}
      />
      <path d="M80 60v10" stroke={ink} strokeWidth="5" />
      <rect x="52" y="72" width="56" height="32" rx="6" fill={c(3)} />
      <path d="M80 72v32" stroke={card} strokeWidth="6" opacity="0.7" />
    </>
  ),
};

export function CalcArt({ slug, className = '' }: { slug: string; className?: string }) {
  return (
    <svg viewBox="0 0 160 120" aria-hidden="true" className={`calc-art ${className}`}>
      {drawings[slug]}
    </svg>
  );
}
