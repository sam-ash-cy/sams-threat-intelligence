/**
 * A package URL (purl) as a package Identifier, with OSV's ecosystem names,
 * which the Catalog uses (ADR-0005). Only the ecosystems below are read;
 * anything else, distribution packages included, gives null.
 */

const OSV_ECOSYSTEM_BY_PURL_TYPE: Readonly<Record<string, string>> = {
  cargo: "crates.io",
  composer: "Packagist",
  gem: "RubyGems",
  golang: "Go",
  maven: "Maven",
  npm: "npm",
  nuget: "NuGet",
  pypi: "PyPI",
};

/** How the namespace and name join in each ecosystem's package names. */
const JOIN: Readonly<Record<string, string>> = { maven: ":", npm: "/", composer: "/", golang: "/" };

export function packageFromPurl(purl: string): { ecosystem: string; name: string } | null {
  const match = /^pkg:([a-z][a-z0-9.+-]*)\/([^@?#]+)/i.exec(purl.trim());
  if (match === null) return null;
  const type = (match[1] ?? "").toLowerCase();
  if (!Object.hasOwn(OSV_ECOSYSTEM_BY_PURL_TYPE, type)) return null;
  let parts: string[];
  try {
    parts = (match[2] ?? "")
      .split("/")
      .filter((p) => p !== "")
      .map(decodeURIComponent);
  } catch {
    return null;
  }
  const name = parts.pop();
  if (name === undefined || name === "") return null;
  const namespace = parts.join("/");
  const ecosystem = OSV_ECOSYSTEM_BY_PURL_TYPE[type] as string;
  if (namespace === "") return { ecosystem, name };
  return { ecosystem, name: `${namespace}${JOIN[type] ?? "/"}${name}` };
}
