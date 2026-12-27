import { expect, test } from "bun:test";
import { runWithStandInDocker } from "./run-with-stand-in-docker.ts";

const OLD = "sams-threat-intelligence_postgres-data";
const NEW = "sams-threat-intelligence_postgres-19-data";

/** Runs the check with a `docker` that lists these volumes. */
const exitCode = (volumes: string[], exit = 0) =>
  runWithStandInDocker("check-database-volume.sh", { prints: volumes, exit }).exitCode;

test("stops while the Postgres 17 data has not been moved", () => {
  expect(exitCode([OLD])).toBe(1);
  expect(exitCode([OLD, `other_${NEW}`])).toBe(1);
});

test("starts on a new machine, and once the Postgres 19 volume exists", () => {
  expect(exitCode([])).toBe(0);
  expect(exitCode([`other-${OLD}`])).toBe(0);
  expect(exitCode([OLD, NEW])).toBe(0);
});

test("stops when Docker cannot list the volumes", () => {
  expect(exitCode([], 1)).not.toBe(0);
});
