import type { ProductFixesResponse } from "@sti/core";
import { useProductFixes } from "../api/api-queries.ts";
import { PagedList } from "./advisory-list.tsx";
import { AdvisoryRow } from "./advisory-row.tsx";
import { ExternalLink } from "./external-link.tsx";
import { VendorFixPanel } from "./vendor-fix-panel.tsx";

type FixItem = ProductFixesResponse["items"][number];

/**
 * A Product's Advisories, newest first, each with what its Sources state for
 * this Product: affected versions, the versions they say fix it, and Patch
 * links, each with its Source, and the vendor's own fixes from CSAF and
 * MSRC (ADR-0045, ADR-0046, ADR-0059 section 5). It never says
 * whether a Visitor's version is affected (ADR-0011).
 */
export function ProductFixesList({ slug, name }: { slug: string; name: string }) {
  const query = useProductFixes(slug);
  return (
    <div className="space-y-3">
      <p className="text-text-secondary">
        Versions as each Source states them. The site does not know which version you run, and a
        newer release is never called a fix unless a Source says so.
      </p>
      <PagedList query={query} label="Fixes" empty={`No Advisories for ${name} yet.`}>
        {query.data?.pages.flatMap((page) =>
          page.items.map((item) => (
            <div key={item.id} className="border-hairline border-b bg-surface [&>a]:border-b-0">
              <AdvisoryRow advisory={item} />
              <StatedFixes item={item} />
              {item.remediations.length > 0 && (
                <div className="px-3 pb-2">
                  <VendorFixPanel
                    remediations={item.remediations}
                    sourceName={(id) => item.versions.find((v) => v.sourceId === id)?.source ?? id}
                  />
                </div>
              )}
            </div>
          )),
        )}
      </PagedList>
    </div>
  );
}

function StatedFixes({ item }: { item: FixItem }) {
  const fixed =
    item.versions.some((v) => v.fixed.length > 0) ||
    item.patches.length > 0 ||
    item.remediations.some((r) => r.kind === "vendor-fix");
  return (
    <div className="space-y-0.5 px-3 pb-2 text-dense text-text-secondary">
      {item.versions.map((v) => (
        <p key={v.sourceId}>
          <span className="text-text">{v.source}:</span>{" "}
          {v.affected.length > 0 && <>affected {v.affected.join("; ")}</>}
          {v.affected.length > 0 && v.fixed.length > 0 && ", "}
          {v.fixed.length > 0 && <span className="text-text">fixed in {v.fixed.join(", ")}</span>}
          {v.affected.length === 0 && v.fixed.length === 0 && "no versions stated"}
        </p>
      ))}
      {item.patches.map((p) => (
        <p key={p.url}>
          Patch: <ExternalLink href={p.url} /> <span>({p.source})</span>
        </p>
      ))}
      {!fixed && <p>No Source states a fix yet.</p>}
    </div>
  );
}
