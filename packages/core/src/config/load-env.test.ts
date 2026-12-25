import { describe, expect, test } from "bun:test";
import { EnvError, loadEnv } from "./load-env.ts";
import { Secret } from "./secret.ts";

const HASH = "$argon2id$v=19$m=65536,t=2,p=1$c2FsdA$aGFzaA";

describe("loadEnv", () => {
  test("runs with no keys at all", () => {
    const env = loadEnv({});
    expect(env.NODE_ENV).toBe("development");
    expect(env.PGLITE_DATA_DIR).toBe("./data/pglite");
    expect(env.DATABASE_URL).toBeUndefined();
    expect(env.NVD_API_KEY).toBeUndefined();
    expect(env.HOST).toBe("127.0.0.1");
    expect(env.PORT).toBe(3000);
  });

  test("reads the web server address and rejects a bad port", () => {
    const env = loadEnv({ HOST: "0.0.0.0", PORT: "8080" });
    expect(env.HOST).toBe("0.0.0.0");
    expect(env.PORT).toBe(8080);
    expect(() => loadEnv({ PORT: "99999" })).toThrow(EnvError);
    expect(() => loadEnv({ PORT: "abc" })).toThrow(EnvError);
  });

  test("reads the Sync schedule interval; 0 turns it off", () => {
    expect(loadEnv({}).SYNC_INTERVAL_MINUTES).toBe(60);
    expect(loadEnv({ SYNC_INTERVAL_MINUTES: "0" }).SYNC_INTERVAL_MINUTES).toBe(0);
    expect(() => loadEnv({ SYNC_INTERVAL_MINUTES: "-1" })).toThrow(EnvError);
    expect(() => loadEnv({ SYNC_INTERVAL_MINUTES: "1.5" })).toThrow(EnvError);
  });

  test("reads the API rate limit and the trusted proxy IP header", () => {
    expect(loadEnv({}).API_REQUESTS_PER_MINUTE).toBe(300);
    expect(loadEnv({ API_REQUESTS_PER_MINUTE: "60" }).API_REQUESTS_PER_MINUTE).toBe(60);
    expect(() => loadEnv({ API_REQUESTS_PER_MINUTE: "0" })).toThrow(EnvError);
    expect(() => loadEnv({ API_REQUESTS_PER_MINUTE: "1.5" })).toThrow(EnvError);
    expect(loadEnv({ TRUSTED_PROXY_IP_HEADER: "" }).TRUSTED_PROXY_IP_HEADER).toBeUndefined();
    expect(loadEnv({ TRUSTED_PROXY_IP_HEADER: "CF-Connecting-IP" }).TRUSTED_PROXY_IP_HEADER).toBe(
      "CF-Connecting-IP",
    );
    expect(() => loadEnv({ TRUSTED_PROXY_IP_HEADER: "X Bad: header" })).toThrow(EnvError);
  });

  test("treats empty values, as in .env.example, as unset", () => {
    const env = loadEnv({ NVD_API_KEY: "", GITHUB_TOKEN: "  ", LOG_LEVEL: "" });
    expect(env.NVD_API_KEY).toBeUndefined();
    expect(env.GITHUB_TOKEN).toBeUndefined();
    expect(env.LOG_LEVEL).toBe("info");
  });

  test("wraps keys in Secret", () => {
    const env = loadEnv({ NVD_API_KEY: "nvd-key-123", ADMIN_PASSWORD_HASH: HASH });
    expect(env.NVD_API_KEY).toBeInstanceOf(Secret);
    expect(env.NVD_API_KEY?.reveal()).toBe("nvd-key-123");
    expect(env.ADMIN_PASSWORD_HASH?.reveal()).toBe(HASH);
  });

  test("never echoes a value in its errors", () => {
    const leaked = "postgres-password-should-not-appear";
    let message = "";
    try {
      loadEnv({ DATABASE_URL: `mysql://u:${leaked}@db/x`, ADMIN_PASSWORD_HASH: leaked });
    } catch (error) {
      expect(error).toBeInstanceOf(EnvError);
      message = (error as Error).message;
    }
    expect(message).toContain("DATABASE_URL");
    expect(message).toContain("ADMIN_PASSWORD_HASH");
    expect(message).not.toContain(leaked);
  });

  test("explains the .env $ escaping when a hash arrives mangled", () => {
    // What Bun's .env loader makes of an unescaped "$argon2id$v=19$m=65536,...".
    expect(() => loadEnv({ ADMIN_PASSWORD_HASH: "=19=65536,t=2,p=1" })).toThrow(
      "write each $ as \\$",
    );
  });

  test("sends the Admin cookie only over https unless turned off", () => {
    expect(loadEnv({}).ADMIN_COOKIE_SECURE).toBe(true);
    expect(loadEnv({ ADMIN_COOKIE_SECURE: "false" }).ADMIN_COOKIE_SECURE).toBe(false);
    expect(() => loadEnv({ ADMIN_COOKIE_SECURE: "no" })).toThrow(EnvError);
  });

  test("keeps indexing off until the launch switch, which needs SITE_URL", () => {
    expect(loadEnv({}).SITE_INDEXING).toBe(false);
    expect(loadEnv({ SITE_URL: "https://example.org/" }).SITE_URL).toBe("https://example.org");
    const on = loadEnv({ SITE_INDEXING: "on", SITE_URL: "https://example.org" });
    expect(on.SITE_INDEXING).toBe(true);
    expect(() => loadEnv({ SITE_INDEXING: "on" })).toThrow(EnvError);
    expect(() => loadEnv({ SITE_URL: "javascript:alert(1)" })).toThrow(EnvError);
    expect(() => loadEnv({ SITE_INDEXING: "yes" })).toThrow(EnvError);
  });

  test("requires a Postgres server in production", () => {
    expect(() => loadEnv({ NODE_ENV: "production" })).toThrow(/DATABASE_URL/);
    const env = loadEnv({ NODE_ENV: "production", DATABASE_URL: "postgres://h/db" });
    expect(env.DATABASE_URL?.reveal()).toBe("postgres://h/db");
  });

  test("reads the error reporting DSN as a Secret", () => {
    const dsn = "https://abc123@o1.ingest.example.org/42";
    expect(loadEnv({ ERROR_REPORTING_DSN: dsn }).ERROR_REPORTING_DSN?.reveal()).toBe(dsn);
    expect(() => loadEnv({ ERROR_REPORTING_DSN: "https://example.org/42" })).toThrow(EnvError);
    expect(() => loadEnv({ ERROR_REPORTING_DSN: "not a url" })).toThrow(EnvError);
  });

  test("returns a frozen object", () => {
    expect(Object.isFrozen(loadEnv({}))).toBeTrue();
  });
});

describe("Secret", () => {
  const secret = new Secret("s3cr3t");

  test("is redacted in strings, JSON and console output", () => {
    expect(String(secret)).toBe("[redacted]");
    expect(`${secret}`).toBe("[redacted]");
    expect(JSON.stringify({ key: secret })).toBe('{"key":"[redacted]"}');
    expect(Bun.inspect({ key: secret })).not.toContain("s3cr3t");
  });

  test("SITE_NAME follows the site-name rules; SITE_LOGO_PATH is a local path, never a URL", () => {
    expect(loadEnv({ SITE_NAME: "  Acme Intel " }).SITE_NAME).toBe("Acme Intel");
    expect(() => loadEnv({ SITE_NAME: "x".repeat(61) })).toThrow(EnvError);
    expect(loadEnv({ SITE_LOGO_PATH: "/config/logo.svg" }).SITE_LOGO_PATH).toBe("/config/logo.svg");
    expect(() => loadEnv({ SITE_LOGO_PATH: "https://evil.example/logo.svg" })).toThrow(EnvError);
    expect(() => loadEnv({ SITE_LOGO_PATH: "//evil.example/logo.svg" })).toThrow(EnvError);
    expect(() => loadEnv({ SITE_LOGO_PATH: "logo.svg" })).toThrow(EnvError);
  });
});
