/** "A" to "Z" by the name's first letter, accents dropped; anything else is "#". */
export function letterOf(name: string): string {
  const first = name.normalize("NFD").charAt(0).toUpperCase();
  return first >= "A" && first <= "Z" ? first : "#";
}

/** Whether the texts together hold every word of the filter, any case. No words match all. */
export function hasEveryWord(filter: string, ...texts: (string | null | undefined)[]): boolean {
  const text = texts.join(" ").toLowerCase();
  return filter
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

/** Entries whose name or detail holds every word of the filter, any case. */
export function filterEntries<T extends { name: string; detail?: string | null }>(
  items: readonly T[],
  filter: string,
): T[] {
  return items.filter((item) => hasEveryWord(filter, item.name, item.detail));
}

/** The letters some name starts with, A to Z, then "#". */
export function lettersIn(names: readonly string[]): string[] {
  return [...new Set(names.map(letterOf))].sort((a, b) =>
    a === "#" ? 1 : b === "#" ? -1 : a < b ? -1 : 1,
  );
}
