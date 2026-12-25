/**
 * A publisher's advisory ID as the last part of a link: a short prefix, a two-digit year
 * and a number, such as `icsa-26-349-13` or `FG-IR-26-235`. Strict, so a release slug
 * (`php-8-4-1`) or a dated post (`news-2024-05-12`) is not taken for one.
 */
const POST_ID = /^[a-z]{2,5}(?:-[a-z]{2,5})?-\d{2}-\d{2,}(?:-\d+)?$/i;

/**
 * The title with the post's ID in front when the link ends in one and the title does not
 * already say it, so posts a feed gives the same generic title (one per Fortinet or CISA
 * ICS advisory) read as different posts, not as the same news twice.
 */
export function titleWithPostId(title: string, link: string): string {
  if (!URL.canParse(link)) return title;
  const last = new URL(link).pathname.split("/").filter(Boolean).at(-1) ?? "";
  // Matched undecoded: an ID needs no escapes, and a bad escape must not throw.
  const id = last.replace(/\.html?$/i, "");
  if (!POST_ID.test(id) || title.toUpperCase().includes(id.toUpperCase())) return title;
  return `${id.toUpperCase()}: ${title}`;
}
