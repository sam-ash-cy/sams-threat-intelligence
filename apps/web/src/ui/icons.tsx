import type { ReactNode } from "react";

/**
 * The site's own line icons, one hand-drawn family. Each is decoration
 * (`aria-hidden`) in `currentColor`, so its colour follows the text beside it.
 */
function Svg({ size, box, children }: { size: number; box: number; children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${box} ${box}`}
      aria-hidden="true"
      focusable="false"
      className="shrink-0"
    >
      {children}
    </svg>
  );
}

type IconProps = { size?: number };
const line = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

export const FlameIcon = ({ size = 18 }: IconProps) => (
  <Svg size={size} box={18}>
    <path
      d="M9 1.5c1 3 4.5 4.5 4.5 8.5a4.5 4.5 0 0 1-9 0c0-2 1-3 2-4 0 2 1 3 2 3C8.5 7 7.5 4.5 9 1.5Z"
      fill="currentColor"
    />
  </Svg>
);
export const FlagIcon = ({ size = 18 }: IconProps) => (
  <Svg size={size} box={18}>
    <path d="M3 15V3h10l-2 3.5L13 10H3" {...line} />
  </Svg>
);
export const PlusIcon = ({ size = 18 }: IconProps) => (
  <Svg size={size} box={18}>
    <path d="M9 2v14M2 9h14" {...line} />
  </Svg>
);
export const StarIcon = ({ size = 18, filled = false }: IconProps & { filled?: boolean }) => (
  <Svg size={size} box={18}>
    <path
      d="m9 1.8 2.2 4.6 5 .7-3.6 3.5.9 5L9 13.2l-4.5 2.4.9-5L1.8 7.1l5-.7Z"
      {...line}
      strokeWidth={1.6}
      fill={filled ? "currentColor" : "none"}
    />
  </Svg>
);
export const CheckIcon = ({ size = 12 }: IconProps) => (
  <Svg size={size} box={12}>
    <path d="m2 6.5 2.5 2.5L10 3.5" {...line} strokeWidth={2} />
  </Svg>
);
export const DownloadIcon = ({ size = 16 }: IconProps) => (
  <Svg size={size} box={16}>
    <path d="M8 2v8m-3.5-3.5L8 10l3.5-3.5M2.5 13.5h11" {...line} strokeWidth={1.7} />
  </Svg>
);
export const ExternalIcon = ({ size = 16 }: IconProps) => (
  <Svg size={size} box={16}>
    <path
      d="M9 2.5h4.5V7M13.5 2.5 7 9M11.5 9.5v3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3"
      {...line}
      strokeWidth={1.6}
    />
  </Svg>
);
export const SearchIcon = ({ size = 16 }: IconProps) => (
  <Svg size={size} box={16}>
    <circle cx="7" cy="7" r="5" {...line} strokeWidth={1.6} />
    <path d="m11 11 3.5 3.5" {...line} strokeWidth={1.6} />
  </Svg>
);
export const RssIcon = ({ size = 18 }: IconProps) => (
  <Svg size={size} box={18}>
    <path d="M3 3a12 12 0 0 1 12 12M3 8a7 7 0 0 1 7 7" {...line} />
    <circle cx="4" cy="14" r="1.6" fill="currentColor" />
  </Svg>
);
export const RefreshIcon = ({ size = 18 }: IconProps) => (
  <Svg size={size} box={18}>
    <path d="M15 9a6 6 0 1 1-1.8-4.3M15 2.5v3.5h-3.5" {...line} />
  </Svg>
);
export const LockIcon = ({ size = 18 }: IconProps) => (
  <Svg size={size} box={18}>
    <rect x="3.5" y="8" width="11" height="8" rx="2" {...line} />
    <path d="M6 8V5.5a3 3 0 0 1 6 0V8" {...line} />
  </Svg>
);
export const HomeIcon = ({ size = 18 }: IconProps) => (
  <Svg size={size} box={18}>
    <path
      d="M2.5 8.5 9 3l6.5 5.5V15a1 1 0 0 1-1 1H11v-4.5H7V16H3.5a1 1 0 0 1-1-1Z"
      {...line}
      strokeWidth={1.7}
    />
  </Svg>
);
export const BoxIcon = ({ size = 18 }: IconProps) => <GlyphIcon glyph="box" size={size} />;

/** The page glyphs: drawn on an 80 px grid, for the hero artwork and for tile icons. */
export const HERO_GLYPHS = {
  flame: (
    <path
      d="M40 4c5 14 22 21 22 40a22 22 0 0 1-44 0c0-10 5-15 10-20 0 10 5 15 10 15C36 25 32 14 40 4Z"
      fill="currentColor"
      fillOpacity=".25"
    />
  ),
  target: (
    <>
      <circle cx="40" cy="40" r="34" />
      <circle cx="40" cy="40" r="20" />
      <circle cx="40" cy="40" r="5" fill="currentColor" />
      <path d="M40 0v12M40 68v12M0 40h12M68 40h12" />
    </>
  ),
  calendar: (
    <>
      <rect x="6" y="12" width="68" height="60" rx="10" />
      <path d="M6 30h68M24 4v14M56 4v14" />
      <rect x="20" y="42" width="12" height="12" rx="2" fill="currentColor" />
    </>
  ),
  star: <path d="m40 6 10 21 23 3-17 16 4 23-20-11-20 11 4-23L7 30l23-3Z" />,
  box: (
    <>
      <path d="M40 6 72 22v36L40 74 8 58V22Z" />
      <path d="M8 22l32 16 32-16M40 38v36" />
    </>
  ),
  building: (
    <>
      <path d="M10 74V14l30-10v70M40 24h30v50M2 74h76" />
      <path d="M20 28h8M20 42h8M20 56h8M50 38h10M50 52h10" />
    </>
  ),
  grid: (
    <>
      <rect x="6" y="6" width="28" height="28" rx="6" />
      <rect x="46" y="6" width="28" height="28" rx="6" />
      <rect x="6" y="46" width="28" height="28" rx="6" />
      <rect x="46" y="46" width="28" height="28" rx="14" />
    </>
  ),
  package: (
    <>
      <path d="M10 24 40 8l30 16v32L40 72 10 56Z" />
      <path d="m25 16 30 16v14" />
    </>
  ),
  mask: (
    <>
      <circle cx="40" cy="34" r="26" />
      <path d="M26 30h10M44 30h10M30 50c6 4 14 4 20 0M24 62l-6 14M56 62l6 14" />
    </>
  ),
  news: (
    <>
      <rect x="4" y="10" width="62" height="62" rx="8" />
      <path d="M66 26h8v38a8 8 0 0 1-8 8M16 26h38M16 40h38M16 54h24" />
    </>
  ),
  search: (
    <>
      <circle cx="34" cy="34" r="26" />
      <path d="m54 54 20 20" />
      <path d="M22 34h24" />
    </>
  ),
  bubble: (
    <>
      <path d="M8 12h64v44H34L18 72V56H8Z" />
      <path d="M40 24v20M30 34h20" />
    </>
  ),
  pulse: <path d="M2 42h18l8-22 14 44 10-30 6 8h20" />,
  info: (
    <>
      <circle cx="40" cy="40" r="34" />
      <path d="M40 36v22" />
      <circle cx="40" cy="24" r="3" fill="currentColor" />
    </>
  ),
  gear: (
    <>
      <circle cx="40" cy="40" r="12" />
      <path d="M40 4v12M40 64v12M4 40h12M64 40h12M14.5 14.5l8.5 8.5M57 57l8.5 8.5M14.5 65.5l8.5-8.5M57 23l8.5-8.5" />
    </>
  ),
  compass: (
    <>
      <circle cx="40" cy="40" r="34" />
      <path d="m54 26-9 19-19 9 9-19Z" fill="currentColor" fillOpacity=".3" />
    </>
  ),
} as const;
export type HeroGlyph = keyof typeof HERO_GLYPHS;

/** One page glyph at icon size, e.g. in a tile. */
export function GlyphIcon({ glyph, size = 24 }: { glyph: HeroGlyph; size?: number }) {
  return (
    <Svg size={size} box={80}>
      <g {...line} strokeWidth={7}>
        {HERO_GLYPHS[glyph]}
      </g>
    </Svg>
  );
}

/** A page's hero artwork: three rings round its glyph, in the accent. */
export function HeroArt({ glyph }: { glyph: HeroGlyph }) {
  return (
    <svg
      width="230"
      height="230"
      viewBox="0 0 230 230"
      aria-hidden="true"
      focusable="false"
      className="text-accent"
    >
      <g fill="none" stroke="currentColor">
        <circle cx="115" cy="115" r="110" strokeOpacity=".12" />
        <circle cx="115" cy="115" r="82" strokeOpacity=".22" />
        <circle cx="115" cy="115" r="54" strokeOpacity=".35" />
      </g>
      <circle cx="115" cy="115" r="54" fill="currentColor" fillOpacity=".14" />
      <g transform="translate(75 75)" {...line} strokeWidth={5}>
        {HERO_GLYPHS[glyph]}
      </g>
    </svg>
  );
}

/** The site mark: a shield round a crosshair. */
export function SiteLogo() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" focusable="false">
      <path d="M14 2 25 7v7c0 6.5-4.6 11-11 12C7.6 25 3 20.5 3 14V7z" fill="var(--accent)" />
      <circle cx="14" cy="13" r="4.5" fill="none" stroke="#fff" strokeWidth="2" />
      <path d="M14 4.5v4M14 17.5v4M5.5 13h4M18.5 13h4" stroke="#bfd0ff" strokeWidth="1.6" />
    </svg>
  );
}

/** The home page's artwork: a radar sweep over linked products, one of them exploited. */
export function HomeRadarArt() {
  return (
    <svg width="620" height="420" viewBox="0 0 620 420" aria-hidden="true" focusable="false">
      <g fill="none" stroke="var(--accent)" strokeOpacity=".35">
        <circle cx="400" cy="230" r="70" />
        <circle cx="400" cy="230" r="140" />
        <circle cx="400" cy="230" r="210" />
        <circle cx="400" cy="230" r="280" />
      </g>
      <path d="M400 230 L620 90" stroke="#3e7bff" strokeWidth="2" strokeOpacity=".8" />
      <path d="M400 230 L620 90 A280 280 0 0 1 660 230 Z" fill="var(--accent)" fillOpacity=".12" />
      <path
        d="M220 120 L300 170 L400 230 L470 150 L540 190 M300 170 L260 270 L400 230 L500 300"
        fill="none"
        stroke="var(--navy-line)"
      />
      <circle cx="470" cy="150" r="7" fill="var(--on-navy-critical)" />
      <circle
        cx="470"
        cy="150"
        r="16"
        fill="none"
        stroke="var(--on-navy-critical)"
        strokeOpacity=".5"
      />
      <g fill="#7fa4ff">
        <circle cx="540" cy="190" r="5" />
        <circle cx="300" cy="170" r="5" />
        <circle cx="260" cy="270" r="5" />
        <circle cx="220" cy="120" r="4" />
      </g>
      <circle cx="500" cy="300" r="5" fill="var(--on-navy-fixed)" />
      <circle cx="400" cy="230" r="9" fill="#fff" />
    </svg>
  );
}
