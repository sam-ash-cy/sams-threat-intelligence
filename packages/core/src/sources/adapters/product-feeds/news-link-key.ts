/**
 * The key that makes one item published by several feeds one Bulletin on
 * screen (ADR-0042): its link without the fragment and without tracking
 * parameters (`utm_*`, `fbclid`). "" for no link or one that is not a URL,
 * which is never matched with another.
 */
export function newsLinkKey(link: string): string {
  if (!URL.canParse(link)) return "";
  const url = new URL(link);
  url.hash = "";
  for (const name of [...url.searchParams.keys()]) {
    if (name.toLowerCase().startsWith("utm_") || name.toLowerCase() === "fbclid") {
      url.searchParams.delete(name);
    }
  }
  return url.href;
}
