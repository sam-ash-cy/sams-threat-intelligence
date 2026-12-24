import { Button } from "../ui/button.tsx";

/** What the Admin's last action did: done (with an Undo when it has one) or a problem. */
export type ActionNotice = { done: boolean; text: string; undo?: (() => void) | undefined };

/**
 * One line under a section's heading after each Admin action. A success is a
 * status, a problem an alert, so a screen reader hears both.
 */
export function ActionNoticeLine({ notice }: { notice: ActionNotice | null }) {
  if (notice === null) return null;
  return (
    <div
      role={notice.done ? "status" : "alert"}
      className={`flex flex-wrap items-center gap-3 rounded-control border p-3 ${notice.done ? "border-hairline bg-surface" : "border-border font-medium"}`}
    >
      <p className="min-w-0 flex-1">{notice.text}</p>
      {notice.undo && <Button onClick={notice.undo}>Undo</Button>}
    </div>
  );
}
