import Image from 'next/image';

/**
 * Two real app screens in drawn phone frames, one tucked behind the other.
 * Replaces the flat app-screens.webp, whose light ground showed as a white box
 * on the dark (Orbit) site.
 */
export function PhonePair({
  back = 'table-group',
  front = 'table-card',
  alt,
  eager = false,
  className = '',
}: {
  /** File names under /home/screens, without .webp. */
  back?: string;
  front?: string;
  alt: string;
  /** True when the pair is on screen at load (a hero). */
  eager?: boolean;
  className?: string;
}) {
  return (
    <div
      role="img"
      aria-label={alt}
      className={`relative mx-auto aspect-[5/6] w-full max-w-[26rem] ${className}`}
    >
      <div
        aria-hidden="true"
        className="absolute inset-x-[8%] top-[14%] bottom-[6%] rounded-full bg-accent/20 blur-3xl"
      />
      <Phone
        name={back}
        eager={eager}
        className="absolute top-0 left-[6%] w-[46%] -rotate-6 opacity-95"
      />
      <Phone name={front} eager={eager} className="absolute top-[8%] right-[6%] w-[48%] rotate-3" />
    </div>
  );
}

function Phone({ name, eager, className }: { name: string; eager: boolean; className: string }) {
  return (
    <div
      className={`rounded-[2.2rem] bg-[#0B1B33] p-[0.4rem] shadow-[0_30px_70px_rgb(2_8_24_/_0.55)] ring-1 ring-white/20 ${className}`}
    >
      <div className="overflow-hidden rounded-[1.85rem] bg-[#F6FAFF]">
        <Image
          src={`/home/screens/${name}.webp`}
          width={540}
          height={1200}
          alt=""
          sizes="(max-width: 1024px) 45vw, 14rem"
          loading={eager ? 'eager' : 'lazy'}
          className="block h-auto w-full"
        />
      </div>
    </div>
  );
}
