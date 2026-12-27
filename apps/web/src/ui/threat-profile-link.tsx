import type { ThreatProfileKind } from "@sti/core";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { linkClass } from "./link-class.ts";

export const THREAT_KIND_LABELS: Record<ThreatProfileKind, string> = {
  actor: "Actor",
  malware: "Malware",
  tool: "Tool",
  campaign: "Campaign",
  technique: "Technique",
};

/** A threat profile's name, linked to its page. */
export function ThreatProfileLink({
  profile,
  look = "record",
  children,
}: {
  profile: { sourceId: string; externalId: string; name: string };
  look?: Parameters<typeof linkClass>[0];
  /** Anything after the name, such as its kind. */
  children?: ReactNode;
}) {
  return (
    <Link
      to="/threat-profiles/$sourceId/$externalId"
      params={{ sourceId: profile.sourceId, externalId: profile.externalId }}
      className={linkClass(look)}
    >
      {profile.name}
      {children}
    </Link>
  );
}
