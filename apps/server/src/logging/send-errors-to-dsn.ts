import type { LogEntry, Secret } from "@sti/core";

/**
 * Sends error log entries to a Sentry-compatible DSN (ADR-0072), as Sentry's
 * envelope format over plain fetch, so no SDK is needed. Best effort: it never
 * waits, never throws, gives up after `timeoutMs`, and drops entries past
 * `maxPerMinute` or while `maxInFlight` sends are open, so a down or slow
 * endpoint cannot slow or break a request.
 *
 * shortcut: the stack goes as text in `extra.stack`, not parsed into Sentry frames;
 * parse it if grouping in Sentry turns out poor.
 */

export interface ErrorSenderOptions {
  readonly dsn: Secret;
  readonly environment: string;
  readonly fetch?: (url: string, init: RequestInit) => Promise<Response>;
  /** Told once per failed send, by error name only. */
  readonly onSendFailure?: (reason: string) => void;
  readonly timeoutMs?: number;
  readonly maxPerMinute?: number;
  readonly maxInFlight?: number;
  readonly now?: () => number;
}

export function createErrorSender(options: ErrorSenderOptions): (entry: LogEntry) => void {
  const dsn = new URL(options.dsn.reveal());
  const project = dsn.pathname.split("/").at(-1);
  const pathPrefix = dsn.pathname.slice(0, dsn.pathname.lastIndexOf("/"));
  const endpoint = `${dsn.protocol}//${dsn.host}${pathPrefix}/api/${project}/envelope/`;
  const auth = `Sentry sentry_version=7, sentry_key=${dsn.username}, sentry_client=sti-logger/1.0`;
  const send = options.fetch ?? ((url, init) => fetch(url, init));
  const now = options.now ?? Date.now;
  const maxPerMinute = options.maxPerMinute ?? 30;
  const maxInFlight = options.maxInFlight ?? 5;
  let inFlight = 0;
  let windowStart = Number.NEGATIVE_INFINITY;
  let sentThisWindow = 0;

  return (entry) => {
    const time = now();
    if (time - windowStart >= 60_000) {
      windowStart = time;
      sentThisWindow = 0;
    }
    if (sentThisWindow >= maxPerMinute || inFlight >= maxInFlight) return;
    sentThisWindow += 1;
    inFlight += 1;

    const eventId = crypto.randomUUID().replaceAll("-", "");
    const { error, component, ...extra } = entry.fields as Record<string, unknown>;
    const e = error as { name?: string; message?: string; stack?: string } | undefined;
    const event = {
      event_id: eventId,
      timestamp: entry.time,
      level: "error",
      platform: "javascript",
      environment: options.environment,
      logger: typeof component === "string" ? component : "server",
      message: { formatted: entry.message },
      ...(e === undefined
        ? {}
        : { exception: { values: [{ type: e.name ?? "Error", value: e.message ?? "" }] } }),
      extra: { ...extra, ...(e?.stack === undefined ? {} : { stack: e.stack }) },
    };
    const body = [
      JSON.stringify({ event_id: eventId, sent_at: new Date(time).toISOString() }),
      JSON.stringify({ type: "event" }),
      JSON.stringify(event),
    ].join("\n");

    void send(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-sentry-envelope", "X-Sentry-Auth": auth },
      body,
      signal: AbortSignal.timeout(options.timeoutMs ?? 5_000),
    })
      .then((response) => {
        if (!response.ok) options.onSendFailure?.(`HTTP ${response.status}`);
      })
      .catch((failure: unknown) => options.onSendFailure?.((failure as Error).name))
      .finally(() => {
        inFlight -= 1;
      });
  };
}
