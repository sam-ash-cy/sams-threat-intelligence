import { useEffect, useState } from "react";
import { type FollowKind, follow, unfollow, useFollowed } from "../following/following-store.ts";
import { Button } from "./button.tsx";
import { doAndToast } from "./do-and-toast.ts";
import { isTyping } from "./move-through-rows.ts";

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
  const toggle = () =>
    setProblem(
      doAndToast(
        () => (following ? unfollow : follow)(kind, slug),
        following ? `Unfollowed ${name}.` : `Following ${name}.`,
        "Could not save your Following list.",
      ),
    );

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
