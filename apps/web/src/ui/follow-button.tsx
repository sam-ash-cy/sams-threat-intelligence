import { useEffect, useState } from "react";
import {
  followProduct,
  unfollowProduct,
  useFollowedProductSlugs,
} from "../following/following-store.ts";
import { isTyping } from "./move-through-rows.ts";

/** Follow or unfollow a Product in this browser; `f` does the same (ADR-0015, ADR-0016). */
export function FollowButton({ slug, name }: { slug: string; name: string }) {
  const following = useFollowedProductSlugs().includes(slug);
  const [problem, setProblem] = useState<string | null>(null);
  // The store throws a readable message when it cannot save (storage blocked, or the cap).
  const toggle = () => {
    try {
      if (following) unfollowProduct(slug);
      else followProduct(slug);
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
      <button
        type="button"
        aria-pressed={following}
        aria-label={`${following ? "Unfollow" : "Follow"} ${name}`}
        onClick={toggle}
        className="min-h-8 rounded-[6px] border border-border px-3 aria-pressed:bg-text aria-pressed:text-surface"
      >
        {following ? "Following" : "Follow"}
      </button>
      {problem && (
        <span role="status" className="text-text-secondary text-xs">
          {problem}
        </span>
      )}
    </span>
  );
}
