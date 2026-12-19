import { afterAll, expect, test } from "bun:test";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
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

test("one claim at a time; a released claim can be taken again", async () => {
  const dir = await aDir();
  const release = await claimPgliteDataDir(dir);
  await expect(claimPgliteDataDir(dir)).rejects.toBeInstanceOf(PgliteDataDirInUseError);
  await release();
  expect(await readdir(dir)).toEqual([]);
  await (await claimPgliteDataDir(dir))();
});

test("refuses while another live process holds the folder, and leaves no lock behind", async () => {
  const dir = await aDir();
  // PID 1 always exists (init/launchd).
  await writeFile(`${dir}/sti-process.1.lock`, "");
  await expect(claimPgliteDataDir(dir)).rejects.toThrow(/open in another process \(PID 1\)/);
  expect(await readdir(dir)).toEqual(["sti-process.1.lock"]);
});

test("removes locks left by processes that are gone, and ignores other files", async () => {
  const dir = await aDir();
  await writeFile(`${dir}/sti-process.999999999.lock`, "");
  await writeFile(`${dir}/PG_VERSION`, "17");
  const release = await claimPgliteDataDir(dir);
  expect((await readdir(dir)).sort()).toEqual(["PG_VERSION", `sti-process.${process.pid}.lock`]);
  await release();
});
