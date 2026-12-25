/** "A" to "Z" by the name's first letter, accents dropped; anything else is "#". */
export function letterOf(name: string): string {
  const first = name.normalize("NFD").charAt(0).toUpperCase();
  return first >= "A" && first <= "Z" ? first : "#";
}

/** Entries whose name or detail holds every word of the filter, any case. */
export function filterEntries<T extends { name: string; detail?: string | null }>(
  items: readonly T[],
  filter: string,
): T[] {
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...items];
  return items.filter((item) => {
    const text = `${item.name} ${item.detail ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** The letters some name starts with, A to Z, then "#". */
export function lettersIn(names: readonly string[]): string[] {
  return [...new Set(names.map(letterOf))].sort((a, b) =>
    a === "#" ? 1 : b === "#" ? -1 : a < b ? -1 : 1,
  );
}
