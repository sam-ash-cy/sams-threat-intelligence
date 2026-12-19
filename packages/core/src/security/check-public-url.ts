/**
 * Static checks for URLs the server will fetch (ADR-0022, SSRF).
 *
 * This is the first of two layers. It rejects anything that is obviously not a
 * public https URL before it is stored. The fetch layer (a later wave) must
 * still resolve the host and refuse private, loopback and link-local addresses,
 * and must re-check every redirect, because DNS can point a public name anywhere.
 */

const BLOCKED_HOST_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa", ".lan"];

function isIpLiteral(hostname: string): boolean {
  if (hostname.startsWith("[")) return true; // IPv6 literal
  // Dotted IPv4 plus the decimal, octal and hex forms that WHATWG URL parsing normalises.
  return /^[0-9.]+$/.test(hostname) || /^0x[0-9a-f]+$/i.test(hostname);
}

export type UrlCheck = { ok: true; url: URL } | { ok: false; reason: string };

export function checkPublicHttpsUrl(raw: string): UrlCheck {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, reason: "is not a valid URL" };
  }
  if (url.protocol !== "https:") return { ok: false, reason: "must use https" };
  if (url.username !== "" || url.password !== "") {
    return { ok: false, reason: "must not contain credentials" };
  }
  if (url.port !== "") return { ok: false, reason: "must use the default https port" };
  // "localhost." and "foo.internal." are the same hosts as without the root dot.
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (isIpLiteral(host)) return { ok: false, reason: "must use a host name, not an IP address" };
  if (!host.includes(".") || host.split(".").some((label) => label === "")) {
    return { ok: false, reason: "must use a fully qualified public host name" };
  }
  if (host === "localhost" || BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s))) {
    return { ok: false, reason: "must not point at a local or internal host" };
  }
  return { ok: true, url };
}
