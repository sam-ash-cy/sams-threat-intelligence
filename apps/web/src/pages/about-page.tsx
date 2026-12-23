import { useSources } from "../api/api-queries.ts";
import { ExternalLink } from "../ui/external-link.tsx";
import { EmptyState, QueryState, SkeletonRows } from "../ui/page-states.tsx";
import { RelativeTime } from "../ui/relative-time.tsx";
import { SourceStatus } from "../ui/source-status.tsx";

/** `/about`: what the site is, how matching works, and every Source with its terms (ADR-0014). */
export function AboutPage() {
  const sources = useSources();
  return (
    <div className="max-w-3xl space-y-6">
      <section className="space-y-2">
        <h1 className="font-semibold text-2xl">About and sources</h1>
        <p>
          This site collects published vulnerability information for a curated Catalog of Products,
          such as PHP and WordPress, and groups it by Category. Each Advisory is merged from every
          Source that describes it, and lists those Sources.
        </p>
        <p>No account is needed. Products you Follow are kept only in your own browser.</p>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold text-xl">How matching works</h2>
        <p>
          An Advisory is linked to a Product by an <strong>exact</strong> Match when a Source names
          the Product's package, CPE, WordPress slug or GitHub repository; by a{" "}
          <strong>name</strong> Match when it names the vendor and product as written in CVE
          records; and by a <strong>possible</strong> Match when only a keyword fits. Possible
          Matches are hidden unless you ask for them.
        </p>
      </section>
      <section id="sources" className="scroll-mt-16 space-y-2">
        <h2 className="font-semibold text-xl">Sources and their terms</h2>
        <QueryState query={sources} what="the Sources" loading={<SkeletonRows count={4} />}>
          {({ items }) => {
            const named = items.filter((s) => s.terms !== null);
            if (named.length === 0) return <EmptyState>No Sources are set up yet.</EmptyState>;
            return (
              <ul className="space-y-3">
                {named.map((s) => (
                  <li key={s.id} className="rounded-control border border-hairline bg-surface p-3">
                    <p className="flex flex-wrap items-center justify-between gap-2">
                      <ExternalLink href={s.attribution?.homepage ?? ""}>
                        {s.attribution?.name}
                      </ExternalLink>
                      <SourceStatus status={s.status} />
                    </p>
                    <p className="text-text-secondary text-xs">
                      {s.lastSuccessAt === null ? (
                        "Never synced"
                      ) : (
                        <>
                          Last synced <RelativeTime iso={s.lastSuccessAt.toISOString()} />
                        </>
                      )}
                      {s.behind && <strong className="text-text"> · Behind</strong>}
                    </p>
                    <p>{s.terms?.credit}</p>
                    <p className="text-text-secondary">
                      <ExternalLink href={s.attribution?.termsUrl ?? ""}>Terms of use</ExternalLink>{" "}
                      · Licence: {s.attribution?.licence ?? "see the terms"}
                    </p>
                    <p className="text-xs text-text-secondary">
                      Terms: {s.terms?.review === "reviewed" ? "reviewed" : "needs review"} on{" "}
                      {s.terms?.reviewedAt} · Redistribution: {s.terms?.redistribute} · Commercial
                      use: {s.terms?.commercial} · Shown: {s.terms?.display}
                    </p>
                    {s.attribution?.notice && <p className="text-xs">{s.attribution.notice}</p>}
                    {s.terms?.caveats && <p className="text-xs">{s.terms.caveats}</p>}
                  </li>
                ))}
              </ul>
            );
          }}
        </QueryState>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold text-xl">NVD notice</h2>
        <p>This product uses the NVD API but is not endorsed or certified by the NVD.</p>
      </section>
    </div>
  );
}
