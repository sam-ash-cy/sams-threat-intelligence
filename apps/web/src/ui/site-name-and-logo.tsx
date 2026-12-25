import { useSiteIdentity } from "../api/use-site-identity.ts";
import { SiteLogo } from "./icons.tsx";

/** The logo, then the site name as text; the logo is decorative beside it. */
export function SiteNameAndLogo() {
  const site = useSiteIdentity();
  return (
    <>
      {site.logoUrl === null ? (
        <SiteLogo />
      ) : (
        <img src={site.logoUrl} alt="" width={28} height={28} className="size-7 object-contain" />
      )}
      {site.name}
    </>
  );
}
