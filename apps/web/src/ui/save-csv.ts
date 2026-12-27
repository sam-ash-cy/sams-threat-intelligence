import { isRateLimited, rateLimitedMessage } from "../api/read-api.ts";
import { downloadText } from "./download-text.ts";
import { showToast } from "./toast.tsx";

/** Asks for a CSV and saves it as a file, with a toast that says how it went. */
export async function saveCsv(fileName: string, read: () => Promise<string>) {
  try {
    downloadText(fileName, await read());
    showToast(`Downloaded ${fileName}.`);
  } catch (error) {
    showToast(
      isRateLimited(error) ? rateLimitedMessage(error) : "Could not make the CSV. Try again.",
      "error",
    );
  }
}
