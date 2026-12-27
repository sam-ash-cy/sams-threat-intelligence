/** What stands in for a secret wherever text is printed. */
export const REDACTED = "[redacted]";

/**
 * Wraps a secret (API key, token, database URL) so it cannot leak by accident
 * into logs, error messages or JSON responses. Call `reveal()` only
 * at the point of use, such as setting a request header.
 */
export class Secret {
  readonly #value: string;

  constructor(value: string) {
    this.#value = value;
  }

  reveal(): string {
    return this.#value;
  }

  toString(): string {
    return REDACTED;
  }

  toJSON(): string {
    return REDACTED;
  }

  [Symbol.for("nodejs.util.inspect.custom")](): string {
    return REDACTED;
  }
}
