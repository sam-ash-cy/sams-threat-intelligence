import { fullPageTitle } from "@sti/core";
import { useEffect } from "react";
import { useSiteIdentity } from "../api/use-site-identity.ts";

/**
 * Names the browser tab after the page, the way the server's `<head>` does for
 * the first page. Pass undefined while the page does not
 * know its title yet: the tab then shows the site name, never the page left
 * behind. `full` uses the title as it is (an Admin-set Category SEO title).
 */
export function usePageTitle(title: string | undefined, full = false) {
  const siteName = useSiteIdentity().name;
  useEffect(() => {
    if (title === undefined) return;
    document.title = full ? title : fullPageTitle(title, siteName);
    return () => {
      document.title = siteName;
    };
  }, [title, full, siteName]);
}
