import { useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

/** The `md` breakpoint of styles.css, from which the filter sheet has no button. */
export const MD_WIDE = "(min-width: 48rem)";
/** The `lg` breakpoint, from which the header shows its links and the drawer has no button. */
export const LG_WIDE = "(min-width: 64rem)";

/**
 * Open state of a phone-only dialog. It closes when the address changes (Back, a
 * search result) and when the window widens past the phone layout.
 */
export function usePhoneOverlay(wideQuery = MD_WIDE) {
  const [open, setOpen] = useState(false);
  const href = useRouterState({ select: (s) => s.location.href });
  const widened = useRef(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new address is the trigger
  useEffect(() => setOpen(false), [href]);

  useEffect(() => {
    const wide = matchMedia(wideQuery);
    const onChange = () => {
      widened.current = wide.matches;
      if (wide.matches) setOpen(false);
    };
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, [wideQuery]);

  /** The button that opened it is hidden when wide, so focus goes to the page instead. */
  const onCloseAutoFocus = (event: Event) => {
    if (!widened.current) return;
    widened.current = false;
    event.preventDefault();
    document.getElementById("main")?.focus();
  };

  return { open, setOpen, onCloseAutoFocus };
}
