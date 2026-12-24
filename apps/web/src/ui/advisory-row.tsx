import type { AdvisorySummary } from "@sti/core";
import { Link } from "@tanstack/react-router";
import { ExploitedBadge } from "./exploited-badge.tsx";
import { RelativeTime } from "./relative-time.tsx";
import { SeverityBadge } from "./severity-badge.tsx";

/** Chips shown before "+N" (ADR-0016). */
const MAX_CHIPS = 2;

/**
 * One Advisory as one line, in the fixed order: severity, ID, title, Product
 * chips, Exploited badge, Bulletins that name it (lists only), time. The
 * whole row is one link (ADR-0016, ADR-0042).
 */
export function AdvisoryRow({
  advisory,
}: {
  advisory: AdvisorySummary & { bulletinCount?: number };
}) {
  const named = advisory.bulletinCount ?? 0;
  const shown = advisory.products.slice(0, MAX_CHIPS);
  const more = advisory.products.length - shown.length;
  return (
    <Link
      to="/advisories/$id"
      params={{ id: advisory.id }}
      data-row=""
      className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1 border-hairline border-b bg-surface px-3 py-2 text-dense hover:bg-page md:flex-nowrap"
    >
      <span className="w-36 shrink-0">
        <SeverityBadge severity={advisory.severity} score={advisory.cvssScore} />
      </span>
      <span className="w-40 shrink-0 truncate font-mono">{advisory.id}</span>
      <span className="min-w-0 flex-1 basis-full truncate md:basis-auto">{advisory.title}</span>
      <span className="flex shrink-0 gap-1">
        {shown.map((p) => (
          <span
            key={p.slug}
            className="rounded-control border border-hairline px-2 text-text-secondary text-xs"
          >
            {p.name}
          </span>
        ))}
        {more > 0 && <span className="text-text-secondary text-xs">+{more}</span>}
      </span>
      {advisory.exploitedAt && <ExploitedBadge />}
      {named > 0 && (
        <span className="shrink-0 text-text-secondary text-xs">
          {named === 1 ? "1 Bulletin" : `${named} Bulletins`}
        </span>
      )}
      <span className="ml-auto shrink-0 text-text-secondary">
        <RelativeTime iso={advisory.publishedAt?.toISOString() ?? null} />
      </span>
    </Link>
  );
}
