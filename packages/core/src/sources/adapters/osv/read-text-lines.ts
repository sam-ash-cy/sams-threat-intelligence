/**
 * Reads a streamed text body line by line, such as OSV's `modified_id.csv`
 * (ADR-0037), so a caller can stop as soon as it has what it needs and the
 * rest of the download is never read. Lines end with "\n" or "\r\n"; the
 * last line may have no ending. A line longer than `maxLineCharacters` is
 * not what the caller expects and throws, so one runaway line cannot fill
 * memory.
 */

export class TextLineError extends Error {
  constructor(problem: string) {
    super(problem);
    this.name = "TextLineError";
  }
}

export async function* readTextLines(
  chunks: AsyncIterable<Uint8Array>,
  maxLineCharacters: number,
): AsyncGenerator<string, void, void> {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let pending = "";
  const lines = function* (text: string, flush: boolean) {
    pending += text;
    let start = 0;
    for (let end = pending.indexOf("\n"); end !== -1; end = pending.indexOf("\n", start)) {
      if (end - start > maxLineCharacters) throw new TextLineError("A line is over the limit");
      const line = pending.slice(start, end);
      start = end + 1;
      yield line.endsWith("\r") ? line.slice(0, -1) : line;
    }
    pending = pending.slice(start);
    if (pending.length > maxLineCharacters) throw new TextLineError("A line is over the limit");
    if (flush && pending.length > 0) yield pending;
  };
  try {
    for await (const chunk of chunks) yield* lines(decoder.decode(chunk, { stream: true }), false);
    yield* lines(decoder.decode(), true);
  } catch (error) {
    if (error instanceof TypeError) throw new TextLineError("The text is not UTF-8");
    throw error;
  }
}
