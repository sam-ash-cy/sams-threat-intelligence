import { useStats } from "../api/api-queries.ts";
import { countText } from "./count-text.ts";
import type { HeroStat } from "./page-hero.tsx";

/** The lists of the last 7 days that `/api/stats` counts, each as the link to it. */
export const LAST_7_DAYS = {
  advisories: { to: "/", search: { published: "7d" } },
  critical: { to: "/", search: { published: "7d", severity: "critical" } },
  /** Added to CISA KEV in the last 7 whole UTC days, as the count is. */
  exploited: { to: "/exploited", search: { added: "7d" } },
  news: { to: "/news", search: { published: "7d" } },
} as const;

/** The hero tiles of this week's counts: the last of the 12 weeks `/api/stats` gives. */
export function useWeekTiles(): Record<keyof typeof LAST_7_DAYS, HeroStat> {
  const stats = useStats().data;
  const newest = (weeks: number[] | undefined) => countText(weeks?.at(-1));
  return {
    advisories: {
      label: "New advisories",
      value: newest(stats?.newAdvisories),
      link: LAST_7_DAYS.advisories,
    },
    critical: {
      label: "New critical",
      value: newest(stats?.critical),
      tone: "red",
      link: LAST_7_DAYS.critical,
    },
    exploited: {
      label: "Newly exploited",
      value: newest(stats?.exploited),
      detail: "added to CISA KEV",
      tone: "red",
      link: LAST_7_DAYS.exploited,
    },
    news: { label: "News items", value: newest(stats?.bulletins), link: LAST_7_DAYS.news },
  };
}
