import { fullPageTitle, SITE_NAME } from "@sti/core";
import { useEffect } from "react";

/**
 * Names the browser tab after the page, the way the server's `<head>` does for
 * the first page (ADR-0050, ADR-0068). Pass undefined while the page does not
 * know its title yet: the tab then shows the site name, never the page left
 * behind. `full` uses the title as it is (an Admin-set Category SEO title).
 */
export function usePageTitle(title: string | undefined, full = false) {
  useEffect(() => {
    if (title === undefined) return;
    document.title = full ? title : fullPageTitle(title);
    return () => {
      document.title = SITE_NAME;
    };
  }, [title, full]);
}
