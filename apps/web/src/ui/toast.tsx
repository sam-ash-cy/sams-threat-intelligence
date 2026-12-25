import { X } from "lucide-react";
import { useSyncExternalStore } from "react";

type Toast = { id: number; message: string; tone: "success" | "error" };

const SHOWN_FOR_MS = 4000;
const MOST_AT_ONCE = 3;
let toasts: readonly Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function setToasts(next: readonly Toast[]) {
  toasts = next;
  for (const listener of listeners) listener();
}

export function dismissToast(id: number) {
  setToasts(toasts.filter((t) => t.id !== id));
}

/** Shows a short message at the bottom right for about four seconds. Call it after an action. */
export function showToast(message: string, tone: Toast["tone"] = "success") {
  const id = nextId++;
  setToasts([...toasts, { id, message, tone }].slice(-MOST_AT_ONCE));
  setTimeout(() => dismissToast(id), SHOWN_FOR_MS);
}

/** The stack of toasts, once in the layout. The live region is always there, so each is read out. */
export function ToastStack() {
  const shown = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => toasts,
    () => toasts,
  );
  return (
    <section
      aria-label="Notifications"
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 z-(--z-toast) flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2"
    >
      {shown.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-start gap-2 rounded-control border-l-4 bg-navy py-2.5 pr-1.5 pl-3 text-on-navy shadow-overlay ${t.tone === "error" ? "border-critical" : "border-fixed"}`}
        >
          <p className="flex-1 pt-0.5">{t.message}</p>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => dismissToast(t.id)}
            className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-control text-on-navy-secondary hover:bg-navy-control hover:text-on-navy"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ))}
    </section>
  );
}
