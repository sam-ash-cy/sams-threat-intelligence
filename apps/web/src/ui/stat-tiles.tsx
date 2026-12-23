import { type FollowScope, useStats } from "../api/api-queries.ts";
import { ErrorState, OutdatedNotice } from "./page-states.tsx";

const TILES = [
  ["newAdvisories", "New Advisories"],
  ["critical", "Critical"],
  ["exploited", "Newly Exploited"],
  ["bulletins", "Bulletins"],
] as const;

/**
 * The four stat tiles over the last 7 days, each with the change against the
 * 7 days before and a 12-week sparkline (ADR-0016). If /api/stats fails the
 * tiles stay, marked unavailable, with a retry (ADR-0056, ADR-0058).
 */
export function StatTiles({ scope }: { scope: FollowScope | undefined }) {
  const stats = useStats(scope);
  const unavailable = stats.isError && !stats.data;
  return (
    <section aria-label="Last 7 days" className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {TILES.map(([key, label]) => (
          <StatTile
            key={key}
            label={label}
            weeks={stats.data?.[key]}
            to={stats.data?.to}
            unavailable={unavailable}
          />
        ))}
      </div>
      {unavailable && (
        <ErrorState what="the weekly counts" error={stats.error} onRetry={() => stats.refetch()} />
      )}
      {stats.isError && stats.data && (
        <OutdatedNotice what="the weekly counts" onRetry={stats.refetch} />
      )}
    </section>
  );
}

function StatTile({
  label,
  weeks,
  to,
  unavailable,
}: {
  label: string;
  weeks: number[] | undefined;
  to: Date | undefined;
  unavailable: boolean;
}) {
  const now = weeks?.at(-1);
  const before = weeks?.at(-2);
  return (
    <div className="rounded-control border border-hairline bg-surface p-3">
      <p className="text-sm text-text-secondary">{label}</p>
      <p className="text-display tabular-nums" aria-busy={weeks === undefined && !unavailable}>
        {now ?? "–"}
      </p>
      <p className="text-sm text-text-secondary tabular-nums">
        {unavailable
          ? "Unavailable"
          : now === undefined || before === undefined
            ? "\u00a0"
            : changeText(now - before)}
      </p>
      {weeks && to ? (
        <Sparkline label={label} weeks={weeks} to={to} />
      ) : (
        <div className="mt-2 h-7" />
      )}
    </div>
  );
}

export const changeText = (change: number) =>
  change === 0
    ? "Same as the 7 days before"
    : `${change > 0 ? "+" : "−"}${Math.abs(change)} vs the 7 days before`;

const W = 120;
const H = 28;

/** One 2 px accent line, no axes; each week's slice shows its dates and count on hover. */
function Sparkline({ label, weeks, to }: { label: string; weeks: number[]; to: Date }) {
  const max = Math.max(1, ...weeks);
  const step = W / (weeks.length - 1);
  const points = weeks.map((n, i) => `${i * step},${H - 1 - (n / max) * (H - 2)}`).join(" ");
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="mt-2 h-7 w-full text-accent"
      preserveAspectRatio="none"
      role="img"
      aria-label={`${label} per week, last 12 weeks: ${weeks.join(", ")}`}
    >
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
      />
      {weeks.map((n, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: weeks are fixed positions
        <rect key={i} x={i * step - step / 2} y={0} width={step} height={H} fill="transparent">
          <title>{`${weekText(to, weeks.length - 1 - i)}: ${n}`}</title>
        </rect>
      ))}
    </svg>
  );
}

const DAY = 24 * 3600 * 1000;
const dayText = (d: Date) =>
  d.toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });

/** "Dec 13 – Dec 19" for the week `weeksAgo` weeks before the one ending at `to`. */
export function weekText(to: Date, weeksAgo: number): string {
  const end = new Date(to.getTime() - weeksAgo * 7 * DAY);
  return `${dayText(new Date(end.getTime() - 6 * DAY))} – ${dayText(end)}`;
}
