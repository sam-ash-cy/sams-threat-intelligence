import { dirname, join } from "node:path";

const core = dirname(Bun.resolveSync("@sti/core", import.meta.dir));
const db = dirname(Bun.resolveSync("@sti/db", import.meta.dir));

/** Files that decide how records merge and match: a folder, and the files in it. */
export type CodeFiles = readonly [folder: string, glob: string];

const MERGE_CODE: readonly CodeFiles[] = [
  // The readers, the merge and the matcher.
  [core, "**/*.ts"],
  // The database side of the rebuild, and what it imports.
  [join(db, "advisories"), "**/*.ts"],
  [db, "{jsonb-column,schema,split-into-batches}.ts"],
  // The versions of the packages that parse and check records.
  [join(core, "../../.."), "bun.lock"],
];

/**
 * A hash of the code that turns Source Records into Advisories and Matches, and of the
 * Sources with a reader. While it stays the same, records already merged need no second merge.
 */
export async function hashMergeCode(
  readerSourceIds: readonly string[],
  code: readonly CodeFiles[] = MERGE_CODE,
): Promise<string> {
  const hasher = new Bun.CryptoHasher("sha256");
  hasher.update(JSON.stringify([...readerSourceIds].sort()));
  for (const [folder, glob] of code) {
    const files = (await Array.fromAsync(new Bun.Glob(glob).scan(folder)))
      .filter((file) => !file.endsWith(".test.ts"))
      .sort();
    if (files.length === 0) throw new Error(`No merge code found to hash: ${glob}`);
    for (const file of files) {
      hasher.update(JSON.stringify([file, await Bun.file(join(folder, file)).text()]));
    }
  }
  return hasher.digest("hex");
}
