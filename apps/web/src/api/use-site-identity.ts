import { DEFAULT_SITE_NAME, type SiteIdentity, siteIdentitySchema } from "@sti/core";
import { useQuery } from "@tanstack/react-query";
import { readApi } from "./read-api.ts";

/** The name and logo the server put in the page's `<head>`, so the first paint shows them. */
function identityInPageHead(): SiteIdentity {
  const name = document.querySelector('meta[property="og:site_name"]')?.getAttribute("content");
  const icon = document.querySelector('link[rel="icon"]')?.getAttribute("href") ?? "";
  return {
    name: name || DEFAULT_SITE_NAME,
    logoUrl: icon.startsWith("/api/site/logo") ? icon : null,
  };
}

/** The site's name and logo: env, then the Admin's setting, then the default. */
export function useSiteIdentity(): SiteIdentity {
  const site = useQuery({
    queryKey: ["site"],
    queryFn: () => readApi("/api/site", siteIdentitySchema),
    staleTime: 60_000,
  });
  return site.data ?? identityInPageHead();
}
