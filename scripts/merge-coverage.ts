/**
 * Merges lcov files from test shards and enforces coverage thresholds (ADR-0021).
 *
 *   bun scripts/merge-coverage.ts [--out merged.lcov] <lcov.info>...
 *
 * Lines are merged exactly (a line is covered if any shard ran it). Bun's lcov
 * has per-file function totals but no per-function records, so the merged
 * function count takes each file's best shard: a lower bound.
 */
import { appendFile } from "node:fs/promises";

export const THRESHOLDS = { lines: 0.9, functions: 0.8 } as const;

interface FileCoverage {
  lines: Map<number, number>;
  functionsFound: number;
  functionsHit: number;
}

export function mergeLcov(sources: readonly string[]): Map<string, FileCoverage> {
  const files = new Map<string, FileCoverage>();
  for (const source of sources) {
    let current: FileCoverage | undefined;
    for (const raw of source.split("\n")) {
      const line = raw.trim();
      const colon = line.indexOf(":");
      const tag = colon === -1 ? line : line.slice(0, colon);
      const value = colon === -1 ? "" : line.slice(colon + 1);
      if (tag === "SF") {
        current = files.get(value);
        if (current === undefined) {
          current = { lines: new Map(), functionsFound: 0, functionsHit: 0 };
          files.set(value, current);
        }
      } else if (current !== undefined && tag === "DA") {
        const [lineNo, count] = value.split(",").map(Number);
        if (lineNo !== undefined && count !== undefined) {
          current.lines.set(lineNo, (current.lines.get(lineNo) ?? 0) + count);
        }
      } else if (current !== undefined && tag === "FNF") {
        current.functionsFound = Math.max(current.functionsFound, Number(value));
      } else if (current !== undefined && tag === "FNH") {
        current.functionsHit = Math.max(current.functionsHit, Number(value));
      } else if (tag === "end_of_record") {
        current = undefined;
      }
    }
  }
  return files;
}

export function coverageTotals(files: Map<string, FileCoverage>) {
  let linesFound = 0;
  let linesHit = 0;
  let functionsFound = 0;
  let functionsHit = 0;
  for (const file of files.values()) {
    linesFound += file.lines.size;
    linesHit += [...file.lines.values()].filter((n) => n > 0).length;
    functionsFound += file.functionsFound;
    functionsHit += file.functionsHit;
  }
  return {
    lines: linesFound === 0 ? 1 : linesHit / linesFound,
    functions: functionsFound === 0 ? 1 : functionsHit / functionsFound,
  };
}

export function formatLcov(files: Map<string, FileCoverage>): string {
  const out: string[] = [];
  for (const [path, file] of [...files].sort(([a], [b]) => a.localeCompare(b))) {
    out.push("TN:", `SF:${path}`, `FNF:${file.functionsFound}`, `FNH:${file.functionsHit}`);
    for (const [lineNo, count] of [...file.lines].sort(([a], [b]) => a - b)) {
      out.push(`DA:${lineNo},${count}`);
    }
    const hit = [...file.lines.values()].filter((n) => n > 0).length;
    out.push(`LF:${file.lines.size}`, `LH:${hit}`, "end_of_record");
  }
  return `${out.join("\n")}\n`;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const outIndex = args.indexOf("--out");
  const outPath = outIndex === -1 ? undefined : args[outIndex + 1];
  const inputs =
    outIndex === -1 ? args : args.filter((_, i) => i !== outIndex && i !== outIndex + 1);
  if (inputs.length === 0) {
    console.error("usage: bun scripts/merge-coverage.ts [--out merged.lcov] <lcov.info>...");
    process.exit(2);
  }
  const files = mergeLcov(await Promise.all(inputs.map((p) => Bun.file(p).text())));
  if (outPath !== undefined) await Bun.write(outPath, formatLcov(files));

  const result = coverageTotals(files);
  const pct = (n: number) => `${(n * 100).toFixed(2)}%`;
  const rows = (["lines", "functions"] as const).map((metric) => ({
    metric,
    actual: result[metric],
    min: THRESHOLDS[metric],
    ok: result[metric] >= THRESHOLDS[metric],
  }));
  const table = [
    `Coverage over ${files.size} files from ${inputs.length} report(s)`,
    "",
    "| Metric | Covered | Threshold | |",
    "|---|---|---|---|",
    ...rows.map(
      (r) => `| ${r.metric} | ${pct(r.actual)} | ${pct(r.min)} | ${r.ok ? "ok" : "FAIL"} |`,
    ),
  ].join("\n");
  console.log(table);
  const summary = process.env["GITHUB_STEP_SUMMARY"];
  if (summary !== undefined && summary !== "")
    await appendFile(summary, `## Coverage\n\n${table}\n`);
  if (rows.some((r) => !r.ok)) process.exit(1);
}
