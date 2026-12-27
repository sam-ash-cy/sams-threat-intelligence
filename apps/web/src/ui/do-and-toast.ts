import { showToast } from "./toast.tsx";

/**
 * Does something that saves in this browser and says so in a toast. When it throws, the
 * toast says why instead, and the message is returned to show beside the control.
 */
export function doAndToast(action: () => void, done: string, failed: string): string | null {
  try {
    action();
    showToast(done);
    return null;
  } catch (error) {
    const message = error instanceof Error ? error.message : failed;
    showToast(message, "error");
    return message;
  }
}
