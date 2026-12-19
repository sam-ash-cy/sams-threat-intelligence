import { lookup } from "node:dns/promises";
import type { ResolveHostAddresses } from "@sti/core";

/**
 * Resolves a host name to every IPv4 and IPv6 address it has, for the SSRF
 * guard to check (ADR-0022). The one Bun/Node-specific piece of the fetch
 * layer, which is why it lives here and not in `@sti/core`.
 */
export const resolveHostAddresses: ResolveHostAddresses = async (hostname) => {
  const results = await lookup(hostname, { all: true, verbatim: true });
  return results.map((r) => r.address);
};
