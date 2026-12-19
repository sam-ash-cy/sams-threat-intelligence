/**
 * Decides whether a resolved IP address is safe to fetch from (ADR-0022, SSRF).
 *
 * The second SSRF layer after `checkPublicHttpsUrl`: a public host name can
 * still resolve to a private, loopback, link-local or cloud metadata address,
 * so every address a host resolves to is checked here before a request is sent.
 * Anything that does not parse is refused.
 */

/** [first address, prefix length] of every IPv4 range that is not public. */
const BLOCKED_V4: ReadonlyArray<readonly [string, number]> = [
  ["0.0.0.0", 8], // "this network"
  ["10.0.0.0", 8], // private
  ["100.64.0.0", 10], // carrier-grade NAT, also Alibaba Cloud metadata (100.100.100.200)
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local, also cloud metadata (169.254.169.254)
  ["172.16.0.0", 12], // private
  ["192.0.0.0", 24], // IETF protocol assignments
  ["192.0.2.0", 24], // documentation
  ["192.88.99.0", 24], // 6to4 relay
  ["192.168.0.0", 16], // private
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // documentation
  ["203.0.113.0", 24], // documentation
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved, and 255.255.255.255 broadcast
];

function parseIpv4(text: string): number | undefined {
  const parts = text.split(".");
  if (parts.length !== 4) return undefined;
  let value = 0;
  for (const part of parts) {
    // Strict dotted decimal only: no octal, hex or shortened forms.
    if (!/^(0|[1-9][0-9]{0,2})$/.test(part)) return undefined;
    const n = Number(part);
    if (n > 255) return undefined;
    value = value * 256 + n;
  }
  return value;
}

function isPublicIpv4(value: number): boolean {
  return !BLOCKED_V4.some(([start, prefix]) => {
    const base = parseIpv4(start) ?? 0;
    const size = 2 ** (32 - prefix);
    return value >= base && value < base + size;
  });
}

/** Parses IPv6 text, including `::` and a dotted IPv4 tail, into eight 16-bit groups. */
function parseIpv6(text: string): number[] | undefined {
  let rest = text;
  const zone = rest.indexOf("%");
  if (zone !== -1) rest = rest.slice(0, zone);
  // Rewrite a dotted IPv4 tail ("::ffff:1.2.3.4") as two hex groups.
  const lastColon = rest.lastIndexOf(":");
  const last = rest.slice(lastColon + 1);
  if (last.includes(".")) {
    const v4 = parseIpv4(last);
    if (v4 === undefined) return undefined;
    const high = Math.floor(v4 / 65536).toString(16);
    const low = (v4 % 65536).toString(16);
    rest = `${rest.slice(0, lastColon + 1)}${high}:${low}`;
  }
  const halves = rest.split("::");
  if (halves.length > 2) return undefined;
  const toGroups = (half: string): number[] | undefined => {
    if (half === "") return [];
    const groups: number[] = [];
    for (const group of half.split(":")) {
      if (!/^[0-9a-f]{1,4}$/i.test(group)) return undefined;
      groups.push(Number.parseInt(group, 16));
    }
    return groups;
  };
  const head = toGroups(halves[0] ?? "");
  if (head === undefined) return undefined;
  if (halves.length === 1) return head.length === 8 ? head : undefined;
  const end = toGroups(halves[1] ?? "");
  if (end === undefined || head.length + end.length > 7) return undefined;
  return [...head, ...new Array<number>(8 - head.length - end.length).fill(0), ...end];
}

function isPublicIpv6(groups: readonly number[]): boolean {
  const g = (i: number) => groups[i] ?? 0;
  const embeddedV4 = g(6) * 65536 + g(7);
  const zeroUpTo = (n: number) => groups.slice(0, n).every((x) => x === 0);
  // ::ffff:a.b.c.d (IPv4-mapped) and ::a.b.c.d (IPv4-compatible): judge the IPv4 address.
  if (zeroUpTo(5) && g(5) === 0xffff) return isPublicIpv4(embeddedV4);
  if (zeroUpTo(6)) return false; // ::, ::1 and the deprecated IPv4-compatible range
  // 64:ff9b::/96 NAT64 reaches the IPv4 address it embeds.
  if (g(0) === 0x64 && g(1) === 0xff9b && groups.slice(2, 6).every((x) => x === 0)) {
    return isPublicIpv4(embeddedV4);
  }
  // Only global unicast (2000::/3) is public; that rules out ULA (fc00::/7, which
  // includes AWS metadata fd00:ec2::254), link-local, site-local and multicast.
  if ((g(0) & 0xe000) !== 0x2000) return false;
  if (g(0) === 0x2001 && g(1) < 0x200) return false; // 2001::/23 IETF special use, Teredo
  if (g(0) === 0x2001 && g(1) === 0xdb8) return false; // documentation
  if (g(0) === 0x2002) return false; // 6to4 can tunnel to any IPv4 address
  if (g(0) === 0x3fff && g(1) < 0x1000) return false; // 3fff::/20 documentation
  return true;
}

/** True only for an address on the public internet. Unparseable input is not public. */
export function isPublicIpAddress(address: string): boolean {
  const text = address.trim().replace(/^\[(.*)\]$/, "$1");
  if (text.includes(":")) {
    const groups = parseIpv6(text);
    return groups !== undefined && isPublicIpv6(groups);
  }
  const v4 = parseIpv4(text);
  return v4 !== undefined && isPublicIpv4(v4);
}
