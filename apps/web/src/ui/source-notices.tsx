import { NVD_NOTICE, type SourceListResponse } from "@sti/core";
import { useSources } from "../api/api-queries.ts";
import { ExternalLink } from "./external-link.tsx";

type Attribution = SourceListResponse["items"][number]["attribution"];

/** Each Source's name, from `/api/sources`, or its ID until that loads. */
export function useSourceNames() {
  const sources = useSources();
  return (id: string) => sources.data?.items.find((s) => s.id === id)?.attribution?.name ?? id;
}

/** The licence of a Source's data, linked to its text when there is one. */
export function SourceLicence({ of, unknown }: { of: Attribution; unknown: string }) {
  if (of?.licence == null) return unknown;
  if (of.licenceUrl === null) return of.licence;
  return <ExternalLink href={of.licenceUrl}>{of.licence}</ExternalLink>;
}

/** The notice a Source asks to be shown; NVD's is shown once, on /about and /terms. */
export function OwnNotice({ of, className }: { of: Attribution; className?: string }) {
  if (!of?.notice || of.notice === NVD_NOTICE) return null;
  return <p className={className}>{of.notice}</p>;
}

/** The credit, licence and terms each Source asks for. */
export function SourceNotices({ sourceIds }: { sourceIds: string[] }) {
  const sources = useSources();
  const shown = (sources.data?.items ?? []).filter(
    (s) => sourceIds.includes(s.id) && s.attribution !== null,
  );
  if (shown.length === 0) return null;
  return (
    <section aria-label="Sources and licences" className="space-y-2 text-dense text-text-secondary">
      {shown.map(({ id, attribution: a }) => (
        <p key={id}>
          From <ExternalLink href={a?.homepage ?? ""}>{a?.name}</ExternalLink>. Licence:{" "}
          <SourceLicence of={a} unknown="not recorded, see the terms" />.{" "}
          <ExternalLink href={a?.termsUrl ?? ""}>Terms of use</ExternalLink>.
          {a?.notice && <> {a.notice}</>}
        </p>
      ))}
    </section>
  );
}
