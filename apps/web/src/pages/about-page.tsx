import { useSources } from "../api/api-queries.ts";
import { ExternalLink } from "../ui/external-link.tsx";
import { ErrorState, SkeletonRows } from "../ui/page-states.tsx";
import { SourceStatus } from "../ui/source-status.tsx";

/** `/about`: what the site is, how matching works, and every Source with its terms (ADR-0014). */
export function AboutPage() {
  const sources = useSources();
  const named = sources.data?.items.filter((s) => s.terms !== null) ?? [];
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
      <section className="space-y-2">
        <h2 className="font-semibold text-xl">Sources and their terms</h2>
        {sources.isPending && <SkeletonRows count={4} />}
        {sources.isError && (
          <ErrorState what="the Sources" error={sources.error} onRetry={() => sources.refetch()} />
        )}
        <ul className="space-y-3">
          {named.map((s) => (
            <li key={s.id} className="rounded-[6px] border border-hairline bg-surface p-3">
              <p className="flex flex-wrap items-center justify-between gap-2">
                <ExternalLink href={s.terms?.homeUrl ?? ""}>{s.terms?.publisher}</ExternalLink>
                <SourceStatus status={s.status} />
              </p>
              <p>{s.terms?.attribution}</p>
              <p className="text-text-secondary">
                <ExternalLink href={s.terms?.termsUrl ?? ""}>Terms of use</ExternalLink> · Licence:{" "}
                {s.terms?.licence === "custom" ? "see the terms" : s.terms?.licence}
              </p>
              <p className="text-xs text-text-secondary">
                Terms: {s.terms?.review === "reviewed" ? "reviewed" : "needs review"} on{" "}
                {s.terms?.reviewedAt} · Redistribution: {s.terms?.redistribute} · Commercial use:{" "}
                {s.terms?.commercial} · Shown: {s.terms?.display}
              </p>
              {s.terms?.notices.map((n) => (
                <p key={n} className="text-xs">
                  {n}
                </p>
              ))}
              {s.terms?.caveats && <p className="text-xs">{s.terms.caveats}</p>}
            </li>
          ))}
        </ul>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold text-xl">NVD notice</h2>
        <p>This product uses the NVD API but is not endorsed or certified by the NVD.</p>
      </section>
    </div>
  );
}
