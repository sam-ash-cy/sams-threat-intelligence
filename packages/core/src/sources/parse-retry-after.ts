/**
 * Reads an HTTP Retry-After header (RFC 9110): either a number of seconds or
 * an HTTP date. Returns how many milliseconds to wait from `now`, or undefined
 * when the header is missing or unreadable. A date in the past means "now".
 */
export function parseRetryAfter(header: string | null, now: Date): number | undefined {
  if (header === null) return undefined;
  const value = header.trim();
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  // Only accept something that looks like an HTTP date, not any string Date can parse.
  if (!/^[A-Za-z]{3}, \d{2} [A-Za-z]{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(value)) {
    return undefined;
  }
  const at = Date.parse(value);
  if (Number.isNaN(at)) return undefined;
  return Math.max(0, at - now.getTime());
}
