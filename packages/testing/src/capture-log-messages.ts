import { createLogger, type Logger } from "@sti/core";

/** A debug-level logger that keeps each entry's message, for tests to check. */
export function captureLogMessages(): { logger: Logger; messages: string[] } {
  const messages: string[] = [];
  const logger = createLogger({
    level: "debug",
    write: (line) => messages.push(JSON.parse(line).message),
  });
  return { logger, messages };
}
