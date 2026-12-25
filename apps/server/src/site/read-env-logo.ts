import { checkLogo, EnvError, MAX_LOGO_BYTES } from "@sti/core";
import type { StoredLogo } from "@sti/db";

/**
 * Reads and checks the SITE_LOGO_PATH file at startup with the upload rules.
 * Throws an EnvError, so a bad file stops the server, never falls back silently.
 */
export async function readEnvLogo(path: string): Promise<StoredLogo> {
  const file = Bun.file(path);
  if (!(await file.exists())) throw new EnvError(["SITE_LOGO_PATH: no file at that path"]);
  if (file.size > MAX_LOGO_BYTES) throw new EnvError(["SITE_LOGO_PATH: the file is over 256 KB"]);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const checked = checkLogo(bytes);
  if (!checked.ok) throw new EnvError([`SITE_LOGO_PATH: ${checked.reason}`]);
  return { type: checked.type, bytes };
}
