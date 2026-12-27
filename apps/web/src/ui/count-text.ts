/** A number as the site writes it ("12,345"), or a dash while it is not known yet. */
export const countText = (n: number | undefined) =>
  n === undefined ? "–" : n.toLocaleString("en");

/** "1 product", "1,234 products". */
export const countOf = (n: number, one: string, many = `${one}s`) =>
  `${countText(n)} ${n === 1 ? one : many}`;
