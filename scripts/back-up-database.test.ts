import { expect, test } from "bun:test";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runWithStandInDocker } from "./run-with-stand-in-docker.ts";

/** Runs the backup with a stand-in `docker` that writes half a dump, then exits with this code. */
function backUp(dockerExit: number) {
  const backups = mkdtempSync(join(tmpdir(), "sti-back-up-"));
  try {
    // Another run's file, which this run must leave alone.
    writeFileSync(join(backups, "other.dump.partial"), "");
    const run = runWithStandInDocker("back-up-database.sh", {
      args: [backups],
      prints: ["dump"],
      exit: dockerExit,
    });
    return {
      exitCode: run.exitCode,
      log: run.stderr.toString(),
      files: readdirSync(backups).filter((f) => f !== "other.dump.partial"),
      keptOther: readdirSync(backups).includes("other.dump.partial"),
    };
  } finally {
    rmSync(backups, { recursive: true });
  }
}

test("a failed dump leaves no half-written file, and still says it failed", () => {
  const run = backUp(3);
  expect(run.files).toEqual([]);
  expect(run.keptOther).toBe(true);
  expect(run.exitCode).toBe(3);
  expect(run.log).toContain("FAILED (exit 3)");
});

test("a good dump is kept under its final name", () => {
  const run = backUp(0);
  expect(run.exitCode).toBe(0);
  expect(run.files).toHaveLength(1);
  expect(run.files[0]).toMatch(/^sti-.*Z\.dump$/);
});
