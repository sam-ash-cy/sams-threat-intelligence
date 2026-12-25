import { useEffect, useState } from "react";
import { type FollowKind, follow, unfollow, useFollowed } from "../following/following-store.ts";
import { Button } from "./button.tsx";
import { isTyping } from "./move-through-rows.ts";
import { showToast } from "./toast.tsx";

/**
 * Follow or unfollow a Product or Vendor in this browser; on a page about one thing,
 * `f` does the same. A list of many turns the key off, or one press would follow them all.
 */
export function FollowButton({
  slug,
  name,
  kind = "products",
  shortcut = true,
}: {
  slug: string;
  name: string;
  kind?: FollowKind;
  shortcut?: boolean;
}) {
  const following = useFollowed()[kind].includes(slug);
  const [problem, setProblem] = useState<string | null>(null);
  // The store throws a readable message when it cannot save (storage blocked, or the cap).
  const toggle = () => {
    try {
      if (following) unfollow(kind, slug);
      else follow(kind, slug);
      setProblem(null);
      showToast(following ? `Unfollowed ${name}.` : `Following ${name}.`);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not save your Following list.";
      setProblem(message);
      showToast(message, "error");
    }
  };

  useEffect(() => {
    if (!shortcut) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "f" || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTyping(event.target)) return;
      toggle();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button
        pressed={following}
        aria-label={`${following ? "Unfollow" : "Follow"} ${name}`}
        onClick={toggle}
      >
        {following ? "Following" : "Follow"}
      </Button>
      {problem && (
        <span role="status" className="text-text-secondary text-dense">
          {problem}
        </span>
      )}
    </span>
  );
}
