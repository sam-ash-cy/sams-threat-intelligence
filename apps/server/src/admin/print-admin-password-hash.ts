// `bun run admin:hash-password`: makes the Admin's password hash for
// ADMIN_PASSWORD_HASH (ADR-0015, ADR-0022). The password is read from stdin,
// never from the command line, where shell history and `ps` would keep it:
// typed twice with echo off at a terminal, or piped in (`... < file`).
// Prints a ready-to-paste .env line; the password itself is never printed.

/** Shorter passwords are refused: the login is on the public internet. */
export const ADMIN_PASSWORD_MIN_LENGTH = 12;

/** The .env line for `hash`. Bun expands `$NAME` in .env values, so each `$` is written `\$`. */
export function envLineForPasswordHash(hash: string): string {
  return `ADMIN_PASSWORD_HASH=${hash.replaceAll("$", "\\$")}`;
}

async function readPassword(): Promise<string> {
  if (!process.stdin.isTTY) return (await Bun.stdin.text()).replace(/\r?\n$/, "");
  const ask = async (question: string) => {
    process.stderr.write(question);
    for await (const line of console) {
      process.stderr.write("\n");
      return line;
    }
    return "";
  };
  Bun.spawnSync(["stty", "-echo"], { stdin: "inherit" });
  try {
    const first = await ask("Admin password: ");
    const again = await ask("Same password again: ");
    if (first !== again) throw new Error("The two passwords differ.");
    return first;
  } finally {
    Bun.spawnSync(["stty", "echo"], { stdin: "inherit" });
  }
}

if (import.meta.main) {
  try {
    const password = await readPassword();
    if (password.length < ADMIN_PASSWORD_MIN_LENGTH) {
      throw new Error(`Use at least ${ADMIN_PASSWORD_MIN_LENGTH} characters.`);
    }
    console.log(envLineForPasswordHash(await Bun.password.hash(password, "argon2id")));
    process.stderr.write(
      "Paste that line into .env. In a host's environment settings, paste the hash without the backslashes.\n",
    );
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : "Failed."}\n`);
    process.exit(1);
  }
}
