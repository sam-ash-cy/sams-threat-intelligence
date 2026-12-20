import { blocksCommercialUse, type SourceTerms } from "../../source-terms.ts";

/**
 * OSV gathers records from many databases, each under its own licence
 * (ADR-0043). The licences are as stated on https://google.github.io/osv.dev/data/
 * (read 2026-12-20); the ID prefixes are OSV's own naming. A prefix not listed
 * here has an unknown upstream.
 */
export interface OsvUpstream {
  readonly name: string;
  readonly licence: string;
  readonly redistribute: SourceTerms["redistribute"];
  readonly commercial: SourceTerms["commercial"];
}

const CC_BY = "CC-BY-4.0";
const open = (name: string, licence: string): OsvUpstream => ({
  name,
  licence,
  redistribute: "allowed",
  commercial: "allowed",
});
const shareAlike = (name: string, licence: string): OsvUpstream => ({
  name,
  licence,
  redistribute: "share-alike",
  commercial: "allowed",
});

const GITHUB = open("GitHub Advisory Database", CC_BY);
const DEBIAN = open("Debian Security Advisories", CC_BY);
const RED_HAT = open("Red Hat Security Data", CC_BY);
const SUSE = open("SUSE / openSUSE", CC_BY);
const UBUNTU = shareAlike("Ubuntu", "CC-BY-SA-4.0");
const ALMA = open("AlmaLinux", "MIT");

/** The part of an OSV ID before its first "-", mapped to the upstream that issues it. */
const UPSTREAM_BY_PREFIX: ReadonlyMap<string, OsvUpstream> = new Map([
  ["GHSA", GITHUB],
  ["PYSEC", open("PyPI Advisory Database", CC_BY)],
  ["GO", open("Go Vulnerability Database", CC_BY)],
  ["RUSTSEC", open("Rust Advisory Database", "CC0-1.0")],
  ["DRUPAL", open("Drupal Advisory Database", "MIT")],
  ["GSD", open("Global Security Database", "CC0-1.0")],
  ["OSV", open("OSS-Fuzz", CC_BY)],
  ["RLSA", open("Rocky Linux", "BSD")],
  ["RXSA", open("Rocky Linux", "BSD")],
  ["ALSA", ALMA],
  ["ALBA", ALMA],
  ["ALEA", ALMA],
  ["HSEC", open("Haskell Security Advisories", "CC0-1.0")],
  ["RSEC", open("RConsortium Advisory Database", "Apache-2.0")],
  ["MAL", open("OpenSSF Malicious Packages", "Apache-2.0")],
  ["BIT", open("Bitnami Vulnerability Database", "Apache-2.0")],
  ["UBUNTU", UBUNTU],
  ["USN", UBUNTU],
  ["EEF", open("Erlang Ecosystem Foundation CNA", CC_BY)],
  ["ASB", open("Android", CC_BY)],
  ["AZL", open("Azure Linux", "MIT")],
  ["BELL", open("BellSoft", "MIT")],
  [
    "CGA",
    {
      name: "Chainguard / Wolfi",
      licence: "CC-BY-NC-ND-4.0",
      redistribute: "not-allowed",
      commercial: "non-commercial",
    },
  ],
  ["CURL", open("Curl", "MIT")],
  ["JLSEC", open("Julia Security Advisories", CC_BY)],
  ["OESA", open("openEuler", CC_BY)],
  ["RHSA", RED_HAT],
  ["RHBA", RED_HAT],
  ["RHEA", RED_HAT],
  ["SUSE", SUSE],
  ["openSUSE", SUSE],
  ["DSA", DEBIAN],
  ["DLA", DEBIAN],
  ["DTSA", DEBIAN],
  ["CVE", open("NVD and CVEListV5 CVEs for open source software", CC_BY)],
]);

/** The upstream that issued this OSV ID, or undefined when its prefix is not in the table. */
export function osvUpstreamFor(osvId: string): OsvUpstream | undefined {
  const dash = osvId.indexOf("-");
  return dash === -1 ? undefined : UPSTREAM_BY_PREFIX.get(osvId.slice(0, dash));
}

/** True for a record the site cannot use while it may be commercial (ADR-0043). */
export function isFromBlockedUpstream(osvId: string): boolean {
  const upstream = osvUpstreamFor(osvId);
  return upstream !== undefined && blocksCommercialUse(upstream);
}
