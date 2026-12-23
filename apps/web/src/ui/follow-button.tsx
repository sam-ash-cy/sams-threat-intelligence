import { useEffect, useState } from "react";
import { type FollowKind, follow, unfollow, useFollowed } from "../following/following-store.ts";
import { Button } from "./button.tsx";
import { isTyping } from "./move-through-rows.ts";

/** Follow or unfollow a Product or Vendor in this browser; `f` does the same (ADR-0015, ADR-0016, ADR-0060). */
export function FollowButton({
  slug,
  name,
  kind = "products",
}: {
  slug: string;
  name: string;
  kind?: FollowKind;
}) {
  const following = useFollowed()[kind].includes(slug);
  const [problem, setProblem] = useState<string | null>(null);
  // The store throws a readable message when it cannot save (storage blocked, or the cap).
  const toggle = () => {
    try {
      if (following) unfollow(kind, slug);
      else follow(kind, slug);
      setProblem(null);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not save your Following list.");
    }
  };

  useEffect(() => {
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
        <span role="status" className="text-text-secondary text-xs">
          {problem}
        </span>
      )}
    </span>
  );
}
