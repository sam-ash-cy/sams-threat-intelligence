import type { Env, Secret } from "@sti/core";

/**
 * Which environment variable holds each Source's key (ADR-0010). Keys stay in
 * `Secret` until the fetch layer adds them to a request header.
 */
export const SOURCE_KEY_VARIABLES = {
  nvd: "NVD_API_KEY",
  "github-advisories": "GITHUB_TOKEN",
  wordfence: "WORDFENCE_API_KEY",
} as const satisfies Record<string, keyof Env>;

export function sourceKeysFromEnv(env: Env): ReadonlyMap<string, Secret> {
  const keys = new Map<string, Secret>();
  for (const [sourceId, variable] of Object.entries(SOURCE_KEY_VARIABLES)) {
    const secret = env[variable];
    if (secret !== undefined) keys.set(sourceId, secret);
  }
  return keys;
}
