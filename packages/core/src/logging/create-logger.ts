/**
 * The app's one logger (ADR-0072). Each entry is a level, a message and fields.
 * In production it writes one JSON object per line to stdout, so Docker and any
 * log collector can read it; in development, one readable line. Error entries
 * also go to `onError`, such as the optional error reporting.
 *
 * Secrets never reach a log line: `Secret` values print as "[redacted]", fields
 * named like a token, password, key, cookie, IP or email are replaced, and
 * emails and URL passwords inside text are masked (ADR-0022).
 *
 * Runtime-neutral (ADR-0019): it writes through `console.log` unless given `write`.
 */

export type LogLevel = "debug" | "info" | "warn" | "error";

/** Fixed or per-entry fields. Put a caught error under `error`. */
export type LogFields = Readonly<Record<string, unknown>>;

export interface LogEntry {
  readonly time: string;
  readonly level: LogLevel;
  readonly message: string;
  /** Redacted; a caught error becomes `{ name, message, stack }`. */
  readonly fields: Readonly<Record<string, unknown>>;
}

export interface Logger {
  debug(message: string, fields?: LogFields): void;
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
  /** A logger that adds `fields`, such as `{ component: "sync" }`, to every entry. */
  child(fields: LogFields): Logger;
}

export interface LoggerOptions {
  /** Entries below this level are dropped. Default "info". */
  readonly level?: LogLevel;
  /** "json" for production, "pretty" for people. Default "json". */
  readonly format?: "json" | "pretty";
  /** Where each line goes. Default `console.log`, which is stdout on the server. */
  readonly write?: (line: string) => void;
  /** Called with each error entry, after it is written. Its own failures are ignored. */
  readonly onError?: (entry: LogEntry) => void;
  /** The clock; tests pass their own. */
  readonly now?: () => Date;
}

const LEVELS: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const REDACTED = "[redacted]";

/** Field names whose values are never logged. */
const SENSITIVE_FIELD =
  /token|password|passwd|secret|authorization|cookie|session|dsn|api_?key|^key$|email|^ip$|ip_?address|client_?ip/i;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const URL_PASSWORD = /(\/\/[^/\s:@]+):[^/\s@]+@/g;
// Drizzle's "Failed query" errors list the bound values, which can hold an IP or a key.
const QUERY_PARAMS = /params: [^\n]*/g;
const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
const MAX_DEPTH = 5;

/** Masks emails, IPv4 addresses, query parameters and the password in `scheme://user:password@host`. */
export function redactLogText(text: string): string {
  return text
    .replace(URL_PASSWORD, `$1:${REDACTED}@`)
    .replace(EMAIL, "[email]")
    .replace(QUERY_PARAMS, `params: ${REDACTED}`)
    .replace(IPV4, "[ip]");
}

/** A copy of `value` that is safe to log: see the file comment. */
export function redactLogValue(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return redactLogText(value);
  if (value === null || typeof value !== "object") return value;
  if (depth >= MAX_DEPTH) return "[too deep]";
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactLogText(value.message),
      ...(value.stack === undefined ? {} : { stack: redactLogText(value.stack) }),
      ...(value.cause === undefined ? {} : { cause: redactLogValue(value.cause, depth + 1) }),
    };
  }
  // Secret and anything else that knows how to print itself safely.
  if ("toJSON" in value && typeof value.toJSON === "function") {
    return redactLogValue(value.toJSON(), depth + 1);
  }
  if (Array.isArray(value)) return value.map((item) => redactLogValue(item, depth + 1));
  const safe: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    safe[key] = SENSITIVE_FIELD.test(key) ? REDACTED : redactLogValue(item, depth + 1);
  }
  return safe;
}

export function createLogger(options: LoggerOptions = {}, fixed: LogFields = {}): Logger {
  const minimum = LEVELS[options.level ?? "info"];
  const write = options.write ?? ((line: string) => console.log(line));
  const format = options.format ?? "json";
  const now = options.now ?? (() => new Date());

  const emit = (level: LogLevel, message: string, fields: LogFields = {}) => {
    if (LEVELS[level] < minimum) return;
    let safeFields: Record<string, unknown>;
    try {
      safeFields = redactLogValue({ ...fixed, ...fields }) as Record<string, unknown>;
    } catch {
      // A field that cannot be read (a getter that throws) never stops the line.
      safeFields = { fieldsNotLogged: true };
    }
    const entry: LogEntry = {
      time: now().toISOString(),
      level,
      message: redactLogText(message),
      fields: safeFields,
    };
    try {
      write(format === "json" ? toJsonLine(entry) : toPrettyLine(entry));
    } catch {
      // A broken stdout must never break a request or a Sync.
    }
    if (level === "error" && options.onError !== undefined) {
      try {
        options.onError(entry);
      } catch {
        // Error reporting is best effort.
      }
    }
  };

  return {
    debug: (message, fields) => emit("debug", message, fields),
    info: (message, fields) => emit("info", message, fields),
    warn: (message, fields) => emit("warn", message, fields),
    error: (message, fields) => emit("error", message, fields),
    child: (fields) => createLogger(options, { ...fixed, ...fields }),
  };
}

/** Logs nothing: the default where a caller passes no logger, as in tests. */
export const silentLogger: Logger = createLogger({ write: () => {}, level: "error" });

function toJsonLine(entry: LogEntry): string {
  return JSON.stringify({
    time: entry.time,
    level: entry.level,
    message: entry.message,
    ...entry.fields,
  });
}

/** `12:00:01 WARN  [sync] message key=value`, then an error's stack on its own lines. */
function toPrettyLine(entry: LogEntry): string {
  const { component, error, ...rest } = entry.fields;
  const parts = [entry.time.slice(11, 19), entry.level.toUpperCase().padEnd(5)];
  if (component !== undefined) parts.push(`[${String(component)}]`);
  parts.push(entry.message);
  for (const [key, value] of Object.entries(rest)) {
    parts.push(`${key}=${typeof value === "string" ? value : JSON.stringify(value)}`);
  }
  const line = parts.join(" ");
  if (error === undefined) return line;
  const e = error as { name?: string; message?: string; stack?: string };
  return `${line}\n  ${e.stack ?? `${e.name}: ${e.message}`}`;
}
