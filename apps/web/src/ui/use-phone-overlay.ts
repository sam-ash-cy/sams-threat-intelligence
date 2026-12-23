import { useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

/** The `md` breakpoint of styles.css, from which the drawer and sheet have no button. */
const WIDE = "(min-width: 48rem)";

/**
 * Open state of a phone-only dialog. It closes when the address changes (Back, a
 * search result) and when the window widens past the phone layout.
 */
export function usePhoneOverlay() {
  const [open, setOpen] = useState(false);
  const href = useRouterState({ select: (s) => s.location.href });
  const widened = useRef(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new address is the trigger
  useEffect(() => setOpen(false), [href]);

  useEffect(() => {
    const wide = matchMedia(WIDE);
    const onChange = () => {
      widened.current = wide.matches;
      if (wide.matches) setOpen(false);
    };
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, []);

  /** The button that opened it is hidden when wide, so focus goes to the page instead. */
  const onCloseAutoFocus = (event: Event) => {
    if (!widened.current) return;
    widened.current = false;
    event.preventDefault();
    document.getElementById("main")?.focus();
  };

  return { open, setOpen, onCloseAutoFocus };
}
