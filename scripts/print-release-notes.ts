/**
 * Prints the CHANGELOG.md section of the version in package.json: the text of
 * its GitHub release. Fails if that version has no section.
 *
 *   bun scripts/print-release-notes.ts
 */

/** The text under `## [version]`, up to the next `## ` heading; empty if there is none. */
export function readReleaseNotes(changelog: string, version: string): string {
  const lines = changelog.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`## [${version}]`));
  if (start === -1) return "";
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith("## "));
  return (end === -1 ? rest : rest.slice(0, end)).join("\n").trim();
}

if (import.meta.main) {
  const { version } = await Bun.file("package.json").json();
  const notes = readReleaseNotes(await Bun.file("CHANGELOG.md").text(), version);
  if (notes === "") {
    console.error(`CHANGELOG.md has no text under "## [${version}]".`);
    process.exit(1);
  }
  console.log(notes);
}
