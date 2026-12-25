import { Link } from "@tanstack/react-router";
import {
  MAX_PRODUCTS_PER_REQUEST,
  scopeParams,
  useBulletinList,
  useCategories,
  useSources,
  useStats,
} from "../api/api-queries.ts";
import { topLevelCategories } from "../api/top-level-categories.ts";
import { useFollowed } from "../following/following-store.ts";
import { BulletinRow, BulletinTableHead } from "../ui/bulletin-row.tsx";
import { buttonClass } from "../ui/button.tsx";
import { CategoryLinks } from "../ui/category-links.tsx";
import { FixFirstList } from "../ui/fix-first-list.tsx";
import { FlameIcon, GlyphIcon, HomeRadarArt, StarIcon } from "../ui/icons.tsx";
import { type HeroStat, PageHero } from "../ui/page-hero.tsx";
import { PageSection } from "../ui/page-section.tsx";
import { SiteSearchForm } from "../ui/site-search-form.tsx";

/** How many Advisories of each Fix this first list the overview shows. */
const FIX_FIRST_SHOWN = "5";

/** The Breaking strip shows this many items at most. */
const BREAKING_SHOWN = "5";
const BREAKING_PARAMS = new URLSearchParams({ breaking: "true", limit: BREAKING_SHOWN });

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const lastWeek = (weeks: number[] | undefined) => weeks?.at(-1);

/**
 * This week in one sentence, each number a link to the list it counts. Nothing
 * while the counts load or after they fail: the list below still answers.
 */
function ThisWeekLine() {
  const stats = useStats().data;
  if (stats === undefined) return null;
  const count = (weeks: number[]) => weeks.at(-1) ?? 0;
  // Underlined: links inside a sentence must not rely on colour alone (WCAG 1.4.1).
  const link = "font-semibold text-on-navy underline underline-offset-2";
  return (
    <p>
      <Link to="/this-week" className={link}>
        In the last 7 days
      </Link>
      :{" "}
      <Link to="/" search={{ published: "7d" }} className={link}>
        {plural(count(stats.newAdvisories), "new advisory", "new advisories")}
      </Link>
      ,{" "}
      <Link to="/" search={{ published: "7d", severity: "critical" }} className={link}>
        {count(stats.critical)} critical
      </Link>{" "}
      and {/* The same set the count counts: added to CISA KEV in the last 7 whole UTC days. */}
      <Link to="/exploited" search={{ added: "7d" }} className={link}>
        {count(stats.exploited)} newly known to be exploited
      </Link>
      .
    </p>
  );
}

/** The hero's four tiles: this week's counts, each a link to its list, and how many Sources are current. */
function useHomeStats(): HeroStat[] {
  const stats = useStats().data;
  // As the server's freshness judges it: a Source with no key set, or on its first Sync, never had data to be late with.
  const sources = useSources().data?.items.filter(
    (s) => s.status !== null && s.status !== "needs-key",
  );
  const current = sources?.filter((s) => !s.behind && s.lastSuccessAt !== null).length;
  return [
    {
      label: "New advisories",
      value: lastWeek(stats?.newAdvisories) ?? "–",
      detail: "last 7 days",
      link: { to: "/", search: { published: "7d" } },
    },
    {
      label: "Critical",
      value: lastWeek(stats?.critical) ?? "–",
      detail: "last 7 days",
      tone: "red",
      link: { to: "/", search: { published: "7d", severity: "critical" } },
    },
    {
      label: "Newly exploited",
      value: lastWeek(stats?.exploited) ?? "–",
      detail: "added to CISA KEV, last 7 days",
      tone: "red",
      link: { to: "/exploited", search: { added: "7d" } },
    },
    {
      label: "Data sources up to date",
      value: sources === undefined ? "–" : `${current} / ${sources.length}`,
      detail: "see status",
      tone: sources !== undefined && current === sources.length ? "green" : "amber",
      link: { to: "/status" },
    },
  ];
}

/**
 * The navy top of the home page: what the site is, this week in one sentence and in four
 * tiles, the key actions and the one search box. While the list shows an Advisory search
 * (`?q=`) only the title and box stay, so the results are not pushed down.
 */
export function HomeHero({ searching }: { searching: boolean }) {
  const stats = useHomeStats();
  if (searching)
    return (
      <PageHero title="Latest security advisories">
        <div className="max-w-2xl">
          <SiteSearchForm />
        </div>
      </PageHero>
    );
  return (
    <PageHero
      eyebrow="Security advisories for the software you run"
      title="Know what’s exploited in the software you run."
      description={
        <div className="space-y-2">
          <p>
            Published vulnerabilities for every tracked product, merged from public data sources and
            marked when they are known to be exploited.
          </p>
          <ThisWeekLine />
        </div>
      }
      actions={
        <>
          <Link to="/fix-first" className={`${buttonClass("primary", "large")} min-h-13`}>
            <GlyphIcon glyph="target" size={18} />
            Fix this first
          </Link>
          <Link to="/exploited" className={`${buttonClass("red", "large")} min-h-13`}>
            <FlameIcon />
            Exploited now
          </Link>
          <Link to="/products" className={`${buttonClass("on-dark", "large")} min-h-13`}>
            <StarIcon />
            Follow your products
          </Link>
        </>
      }
      stats={stats}
      art={<HomeRadarArt />}
    >
      <div className="max-w-2xl">
        <SiteSearchForm />
      </div>
    </PageHero>
  );
}

/**
 * Official and vendor items of the last 24 hours. Shown only when
 * there are some: a quiet day, a slow request or a failed one leaves no strip.
 */
function BreakingStrip() {
  const items = useBulletinList(BREAKING_PARAMS).data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <PageSection title="Official and vendor news, last 24 hours">
      <div className="@container overflow-hidden rounded-button border border-hairline bg-surface">
        <BulletinTableHead />
        {items.map((bulletin) => (
          <BulletinRow
            key={`${bulletin.source.id} ${bulletin.url} ${bulletin.title}`}
            bulletin={bulletin}
          />
        ))}
      </div>
    </PageSection>
  );
}

/**
 * Over the home page's list, a key way in: the featured Categories and a link to them all.
 * Hidden while the list shows an Advisory search.
 */
export function BrowseByCategory({ searching }: { searching: boolean }) {
  const featured = topLevelCategories(useCategories().data?.items ?? []).filter((c) => c.featured);
  if (searching) return null;
  // A failed Categories request leaves the link; the header menu says why.
  return (
    <PageSection title="Browse by category">
      <div className="flex flex-wrap items-center gap-2">
        {featured.length > 0 && <CategoryLinks label="Featured categories" categories={featured} />}
        <Link
          to="/categories"
          className="inline-flex min-h-target items-center font-semibold text-accent"
        >
          All categories
        </Link>
      </div>
    </PageSection>
  );
}

/**
 * Under the home page's list: Fix this first for the Following list,
 * or else every tracked product, and today's official news. Hidden while the list shows an Advisory search.
 */
export function HomeMore({ searching }: { searching: boolean }) {
  if (searching) return null;
  return (
    <div className="space-y-6">
      <FixFirstSection />
      <BreakingStrip />
    </div>
  );
}

function FixFirstSection() {
  const followed = useFollowed();
  const { vendors } = followed;
  const products = followed.products.slice(0, MAX_PRODUCTS_PER_REQUEST);
  const following = products.length > 0 || vendors.length > 0;
  const params = following
    ? scopeParams({ products, vendors })
    : new URLSearchParams({ catalog: "true" });
  params.set("limit", FIX_FIRST_SHOWN);
  return (
    <PageSection title="Fix this first">
      <p className="text-dense text-text-secondary">
        {!following && "Across every tracked product."}
        {following &&
          (followed.products.length > products.length
            ? `Across your vendors and the first ${MAX_PRODUCTS_PER_REQUEST} products you follow.`
            : "Across what you follow.")}{" "}
        <Link to="/fix-first" className="font-semibold text-accent underline underline-offset-2">
          See the full list and how it is ranked
        </Link>
      </p>
      <FixFirstList
        preview
        params={params}
        empty={
          following
            ? "No advisories affect what you follow yet."
            : "No advisories affect a tracked product yet."
        }
      />
    </PageSection>
  );
}
