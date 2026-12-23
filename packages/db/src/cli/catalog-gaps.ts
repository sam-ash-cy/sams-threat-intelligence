// `bun run catalog:gaps [--days N]`: lists recent CVEs from known Vendors that
// matched none of their Products, so the Admin can add the Product or an
// Identifier (ADR-0060). Read-only; the Admin review queue (ADR-0051) replaces it.
import { loadEnv } from "@sti/core";
import { findCatalogGaps } from "../catalog/find-catalog-gaps.ts";
import { dbConfigFromEnv, openDb } from "../open-db.ts";

const args = process.argv.slice(2);
const daysAt = args.indexOf("--days");
const daysText = daysAt === -1 ? "90" : (args[daysAt + 1] ?? "");
const days = /^\d{1,4}$/.test(daysText) ? Number(daysText) : 0;
if (days < 1 || days > 3650) {
  console.error("Usage: bun run catalog:gaps [--days N], N from 1 to 3650 (default 90)");
  process.exit(1);
}
const env = loadEnv(process.env);
// Titles and names come from Source data: drop control characters so they cannot drive the terminal.
// biome-ignore lint/suspicious/noControlCharactersInRegex: matching them is the point
const printable = (text: string) => text.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ");

const handle = await openDb(dbConfigFromEnv(env));
try {
  await handle.migrate();
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const gaps = await findCatalogGaps(handle.db, { since });
  if (gaps.length === 0) {
    console.log(
      `No gaps: every CVE of the last ${days} days from a known Vendor matched one of its Products.`,
    );
  }
  for (const gap of gaps) {
    console.log(`${gap.vendor.name} (${gap.vendor.slug}): ${gap.advisories.length} unmatched CVEs`);
    for (const a of gap.advisories) {
      const date = a.publishedAt?.toISOString().slice(0, 10) ?? "undated";
      console.log(
        printable(`  ${a.displayId}  ${date}  names ${a.products.join(", ")}  ${a.title}`),
      );
    }
  }
} finally {
  await handle.close();
}
