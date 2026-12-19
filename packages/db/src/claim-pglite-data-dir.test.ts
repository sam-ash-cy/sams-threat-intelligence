import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { claimPgliteDataDir, PgliteDataDirInUseError } from "./claim-pglite-data-dir.ts";

const dirs: string[] = [];
afterAll(async () => {
  for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});
const aDir = async () => {
  const dir = await mkdtemp(`${tmpdir()}/sti-lock-`);
  dirs.push(dir);
  return dir;
};

test("one claim at a time; released claims can be taken again", async () => {
  const dir = await aDir();
  const release = await claimPgliteDataDir(dir);
  expect(claimPgliteDataDir(dir)).rejects.toBeInstanceOf(PgliteDataDirInUseError);
  await release();
  const again = await claimPgliteDataDir(dir);
  await again();
});

test("refuses while another live process holds the folder", async () => {
  const dir = await aDir();
  // PID 1 always exists (init/launchd).
  await writeFile(`${dir}/sti-process.lock`, "1");
  expect(claimPgliteDataDir(dir)).rejects.toThrow(/open in another process \(PID 1\)/);
});

test("takes over a lock left by a process that is gone", async () => {
  const dir = await aDir();
  await writeFile(`${dir}/sti-process.lock`, "999999999");
  const release = await claimPgliteDataDir(dir);
  await release();
  await writeFile(`${dir}/sti-process.lock`, "not a pid");
  await (await claimPgliteDataDir(dir))();
});
