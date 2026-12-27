import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Breadcrumbs, type Crumb } from "./breadcrumbs.tsx";
import type { RouteLink } from "./route-link.ts";

export type HeroStat = {
  label: string;
  /** The number, or "–" while it loads or when it is unknown. */
  value: ReactNode;
  /** A short line under the number, such as "in the last 7 days". */
  detail?: ReactNode;
  /** Where the tile goes: the list behind the number. */
  link?: RouteLink;
  /** red for exploited or critical counts, green for fixed or working ones. */
  tone?: "red" | "green" | "amber";
};

const TONE = {
  red: "text-on-navy-critical",
  green: "text-on-navy-fixed",
  amber: "text-on-navy-warning",
} as const;

/**
 * The navy top of a page, the full width of the window: crumbs, an eyebrow, the one `<h1>`,
 * a description, the page's key actions, stat tiles and an artwork on the right. It must be
 * the first child of `PageContainer`'s `<main>`, which it breaks out of.
 */
export function PageHero({
  crumbs,
  eyebrow,
  title,
  titleId,
  description,
  actions,
  stats,
  art,
  children,
}: {
  crumbs?: readonly (Crumb | false | null | undefined)[];
  /** Short parts in a fragment sit apart with a gap, never a dot between them. */
  eyebrow?: ReactNode;
  title: ReactNode;
  titleId?: string;
  description?: ReactNode;
  actions?: ReactNode;
  stats?: readonly HeroStat[];
  /** Decoration only, hidden below 1024 px. */
  art?: ReactNode;
  /** Anything else under the actions, such as a search box. */
  children?: ReactNode;
}) {
  return (
    <header className="relative -mx-4! -mt-6 mb-6 max-w-none! overflow-hidden bg-navy px-4 pt-9 pb-10 text-on-navy lg:-mx-10! lg:px-10">
      {art && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 right-0 hidden lg:block"
        >
          {art}
        </div>
      )}
      <div className="relative mx-auto max-w-page space-y-4">
        {crumbs && (
          <div className="text-on-navy-secondary [&_a]:hover:text-on-navy [&_nav]:text-on-navy-secondary [&_a]:underline [&_a]:underline-offset-4">
            <Breadcrumbs items={crumbs} />
          </div>
        )}
        <div className="max-w-3xl space-y-3">
          {eyebrow && (
            <p className="flex flex-wrap gap-x-4 font-semibold text-[12px] text-on-navy-secondary uppercase tracking-[0.08em]">
              {eyebrow}
            </p>
          )}
          <h1 id={titleId} className="font-bold text-[30px] leading-tight lg:text-hero">
            {title}
          </h1>
          {description && <div className="text-lead text-on-navy-secondary">{description}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-3 pt-1">{actions}</div>}
        {children}
        {stats && stats.length > 0 && (
          <ul className="grid grid-cols-2 gap-3 pt-2 lg:grid-cols-4">
            {stats.map((s) => (
              <li key={s.label}>
                <StatTile stat={s} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </header>
  );
}

/** The box of one tile on the navy hero. */
export const HERO_TILE = "rounded-button border border-[#233149] bg-navy-raised p-4";

function StatTile({ stat }: { stat: HeroStat }) {
  const body = (
    <>
      <span className="block text-dense text-on-navy-secondary">{stat.label}</span>
      <span
        className={`block font-bold font-mono text-[28px] leading-tight tabular-nums ${stat.tone ? TONE[stat.tone] : ""}`}
      >
        {stat.value}
      </span>
      {stat.detail && (
        <span className="block text-dense text-on-navy-secondary">{stat.detail}</span>
      )}
    </>
  );
  const box = `block h-full ${HERO_TILE}`;
  return stat.link ? (
    <Link {...stat.link} className={`${box} hover:border-navy-line hover:bg-navy-control`}>
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  );
}
