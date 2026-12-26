import { expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EnvError } from "@sti/core";
import { readEnvLogo } from "./read-env-logo.ts";

const dir = await mkdtemp(join(tmpdir(), "sti-logo-"));

test("a good SITE_LOGO_PATH file is read with its type from its bytes", async () => {
  const path = join(dir, "logo.png.svg");
  await writeFile(path, '<svg xmlns="http://www.w3.org/2000/svg"/>');
  expect((await readEnvLogo(path)).type).toBe("image/svg+xml");
});

test("a bad SITE_LOGO_PATH stops the start with an EnvError", async () => {
  const script = join(dir, "bad.svg");
  await writeFile(script, '<svg onload="alert(1)"/>');
  await expect(readEnvLogo(script)).rejects.toThrow(EnvError);
  const big = join(dir, "big.png");
  await writeFile(big, new Uint8Array(256 * 1024 + 1));
  await expect(readEnvLogo(big)).rejects.toThrow("over 256 KB");
  await expect(readEnvLogo(join(dir, "missing.png"))).rejects.toThrow("SITE_LOGO_PATH");
});
