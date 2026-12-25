import { z } from "zod";
import { siteNameSchema } from "../site/site-identity.ts";
import { Secret } from "./secret.ts";

/**
 * Server configuration from environment variables. Every key is optional: the
 * app runs end to end with none set. Secrets are wrapped in
 * `Secret`, and validation errors name the variable but never echo its value.
 */

/** Treats an empty string (as in `KEY=` in .env.example) as unset. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    schema.optional(),
  );

const secret = (schema: z.ZodString = z.string()) =>
  optional(schema.transform((v) => new Secret(v)));

export const envSchema = z.object({
  NODE_ENV: optional(z.enum(["development", "test", "production"])).default("development"),
  /** Lowest level the logger writes. */
  LOG_LEVEL: optional(z.enum(["debug", "info", "warn", "error"])).default("info"),
  /**
   * A Sentry-compatible DSN, such as `https://key@o1.ingest.sentry.io/123`.
   * When set, error log entries and website errors are sent there.
   */
  ERROR_REPORTING_DSN: secret(
    z
      .string()
      .refine(
        (v) =>
          URL.canParse(v) &&
          /^https?:$/.test(new URL(v).protocol) &&
          new URL(v).username !== "" &&
          /\/\d+$/.test(new URL(v).pathname),
        "must be an http(s) DSN with a key and a project ID",
      ),
  ),
  /** Address the web server listens on. Loopback by default so it is not reachable from the network. */
  HOST: optional(z.string()).default("127.0.0.1"),
  /** Port the web server listens on. */
  PORT: optional(z.coerce.number().int().min(1).max(65535)).default(3000),
  /** When set, the hosted Postgres server is used through Bun.sql; otherwise PGlite. */
  DATABASE_URL: secret(
    z.string().regex(/^postgres(ql)?:\/\//, "must be a postgres:// or postgresql:// URL"),
  ),
  /** PGlite data folder for local runs. */
  PGLITE_DATA_DIR: optional(z.string()).default("./data/pglite"),
  /** Default minutes between scheduled Syncs of each Source; 0 turns the schedule off. */
  SYNC_INTERVAL_MINUTES: optional(z.coerce.number().int().min(0).max(10_080)).default(60), // a week at most
  /**
   * The header the site's own proxy or CDN sets to the visitor's IP, such as
   * `CF-Connecting-IP`, for the API rate limit. Set it only when every request
   * comes through that proxy; unset, the socket address is used.
   */
  TRUSTED_PROXY_IP_HEADER: optional(
    z.string().regex(/^[A-Za-z0-9-]{1,100}$/, "must be a header name"),
  ),
  /**
   * The site's public address, such as `https://example.org`, that canonical
   * URLs and sitemaps start with. Unset, http://localhost and PORT.
   */
  SITE_URL: optional(
    z
      .url({ protocol: /^https?$/, error: "must be an http(s) URL" })
      .transform((v) => v.replace(/\/+$/, "")),
  ),
  /**
   * The launch switch: `on` lets search engines index the
   * site. Off by default, so every page is `noindex` and robots.txt disallows all.
   */
  SITE_INDEXING: optional(z.enum(["on", "off"]).transform((v) => v === "on")).default(false),
  /**
   * The privacy contact the privacy notice and terms give, such as `privacy@example.org`.
   * Unset, `privacy@` the site's domain. Use an address on the site's domain, never a personal one.
   */
  PRIVACY_CONTACT_EMAIL: optional(z.email({ error: "must be an email address" })),
  /** The site's name, over the Admin's setting and the default. */
  SITE_NAME: optional(siteNameSchema),
  /**
   * The logo, over the Admin's setting and the default: an absolute path to a local
   * PNG, WebP or SVG file, never a URL. The server checks the file when it starts.
   */
  SITE_LOGO_PATH: optional(
    z
      .string()
      .refine((v) => v.startsWith("/") && !v.startsWith("//"), "must be an absolute file path"),
  ),
  /** Most /api requests one IP may make per minute. */
  API_REQUESTS_PER_MINUTE: optional(z.coerce.number().int().min(1).max(100_000)).default(300),
  NVD_API_KEY: secret(),
  GITHUB_TOKEN: secret(),
  WORDFENCE_API_KEY: secret(),
  /** argon2id hash of the Admin password, made with Bun.password.hash. */
  ADMIN_PASSWORD_HASH: secret(
    z
      .string()
      .startsWith(
        "$argon2id$",
        "must be an argon2id hash from Bun.password.hash; in a .env file write each $ as \\$, because Bun expands $NAME there",
      ),
  ),
  /**
   * Whether the Admin session cookie is sent only over https.
   * Browsers treat http://localhost as secure, so keep it on unless the site
   * is served over plain http from another host.
   */
  ADMIN_COOKIE_SECURE: optional(z.enum(["true", "false"]).transform((v) => v === "true")).default(
    true,
  ),
});

export type Env = z.output<typeof envSchema>;

export class EnvError extends Error {
  constructor(problems: readonly string[]) {
    super(`Invalid environment configuration:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    this.name = "EnvError";
  }
}

/** Reads and validates configuration. Pass `process.env` (or `Bun.env`) at the edge. */
export function loadEnv(source: Readonly<Record<string, string | undefined>>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    // Only the variable name and the rule, never the received value.
    throw new EnvError(result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`));
  }
  if (result.data.NODE_ENV === "production" && result.data.DATABASE_URL === undefined) {
    throw new EnvError(["DATABASE_URL: is required when NODE_ENV is production"]);
  }
  if (result.data.SITE_INDEXING && result.data.SITE_URL === undefined) {
    throw new EnvError(["SITE_URL: is required when SITE_INDEXING is on"]);
  }
  return Object.freeze(result.data);
}
