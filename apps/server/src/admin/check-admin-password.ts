import type { Secret } from "@sti/core";

/** A hash of a random password, so a login with no Admin configured takes as long as one with. */
let standIn: Promise<string> | undefined;

/**
 * True when `password` matches the Admin's argon2id hash (ADR-0022). Bun's
 * verify compares in constant time. With no hash set, the login is off: every
 * password is refused, after the same slow hash, so timing does not tell.
 */
export async function checkAdminPassword(
  password: string,
  passwordHash: Secret | undefined,
): Promise<boolean> {
  if (passwordHash === undefined) {
    standIn ??= Bun.password.hash(crypto.randomUUID(), "argon2id");
    await Bun.password.verify(password, await standIn, "argon2id");
    return false;
  }
  try {
    return await Bun.password.verify(password, passwordHash.reveal(), "argon2id");
  } catch {
    // A malformed hash: refuse, without echoing it.
    return false;
  }
}
