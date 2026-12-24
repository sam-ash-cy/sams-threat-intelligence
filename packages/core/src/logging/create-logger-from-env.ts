import type { Env } from "../config/load-env.ts";
import { createLogger, type LogEntry, type Logger } from "./create-logger.ts";

/** The app's logger as configured: `LOG_LEVEL`, JSON lines in production, readable lines otherwise. */
export function createLoggerFromEnv(
  env: Pick<Env, "LOG_LEVEL" | "NODE_ENV">,
  onError?: (entry: LogEntry) => void,
): Logger {
  return createLogger({
    level: env.LOG_LEVEL,
    format: env.NODE_ENV === "production" ? "json" : "pretty",
    ...(onError === undefined ? {} : { onError }),
  });
}
