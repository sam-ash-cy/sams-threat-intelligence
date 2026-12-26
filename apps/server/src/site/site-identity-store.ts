import { createHash } from "node:crypto";
import { DEFAULT_SITE_NAME, type SiteIdentity } from "@sti/core";
import { type Database, readSiteSettings, type StoredLogo, type StoredSiteSettings } from "@sti/db";

/** SITE_NAME and the checked SITE_LOGO_PATH file, which win over the Admin's settings. */
export interface SiteIdentityFromEnv {
  readonly name?: string | undefined;
  readonly logo?: StoredLogo | undefined;
}

export interface ShownSiteIdentity {
  readonly identity: SiteIdentity;
  readonly logo: StoredLogo | null;
  /** Changes with the logo file, for its cache-busting URL. */
  readonly logoVersion: string | null;
  readonly stored: StoredSiteSettings;
}

/**
 * The site name and logo every page shows: env first, then the Admin's setting,
 * then the default. Read from the database once and kept until an Admin write
 * calls `refresh`, so pages cost no extra query.
 */
export function createSiteIdentityStore(db: Database, fromEnv: SiteIdentityFromEnv = {}) {
  let shown: Promise<ShownSiteIdentity> | null = null;
  const load = async (): Promise<ShownSiteIdentity> => {
    const stored = await readSiteSettings(db);
    const logo = fromEnv.logo ?? stored.logo;
    const logoVersion =
      logo === null ? null : createHash("sha256").update(logo.bytes).digest("hex").slice(0, 16);
    return {
      identity: {
        name: fromEnv.name ?? stored.name ?? DEFAULT_SITE_NAME,
        logoUrl: logoVersion === null ? null : `/api/site/logo?v=${logoVersion}`,
      },
      logo,
      logoVersion,
      stored,
    };
  };
  return {
    fromEnv,
    current(): Promise<ShownSiteIdentity> {
      // A failed read is not kept, so the next request tries again.
      shown ??= load().catch((error: unknown) => {
        shown = null;
        throw error;
      });
      return shown;
    },
    refresh() {
      shown = null;
    },
  };
}
export type SiteIdentityStore = ReturnType<typeof createSiteIdentityStore>;
