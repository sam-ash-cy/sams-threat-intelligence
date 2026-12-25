import type { LogoType } from "@sti/core";
import { recordAdminAudit } from "../admin/admin-audit-store.ts";
import type { Database } from "../open-db.ts";
import { siteSettings } from "../schema.ts";

export interface StoredLogo {
  readonly type: LogoType;
  readonly bytes: Uint8Array;
}

export interface StoredSiteSettings {
  readonly name: string | null;
  readonly logo: StoredLogo | null;
}

/** The Admin's site name and logo; null for each one left at its default. */
export async function readSiteSettings(db: Database): Promise<StoredSiteSettings> {
  const [row] = await db.select().from(siteSettings).limit(1);
  return {
    name: row?.name ?? null,
    logo:
      row?.logo == null || row.logoType == null
        ? null
        : { type: row.logoType as LogoType, bytes: Buffer.from(row.logo, "base64") },
  };
}

/** Sets the Admin's site name, or null for the default, with an audit row. */
export async function saveSiteName(db: Database, name: string | null, now: Date): Promise<void> {
  const before = (await readSiteSettings(db)).name;
  await db
    .insert(siteSettings)
    .values({ id: 1, name, updatedAt: now })
    .onConflictDoUpdate({ target: siteSettings.id, set: { name, updatedAt: now } });
  await recordAdminAudit(db, { at: now, action: "site.name", target: "site", before, after: name });
}

/** Sets the Admin's logo, already checked, or null for the default, with an audit row. */
export async function saveSiteLogo(
  db: Database,
  logo: StoredLogo | null,
  now: Date,
): Promise<void> {
  const values = {
    logo: logo === null ? null : Buffer.from(logo.bytes).toString("base64"),
    logoType: logo?.type ?? null,
    updatedAt: now,
  };
  await db
    .insert(siteSettings)
    .values({ id: 1, ...values })
    .onConflictDoUpdate({ target: siteSettings.id, set: values });
  // The type and size only: never the file itself in the log.
  await recordAdminAudit(db, {
    at: now,
    action: "site.logo",
    target: "site",
    before: null,
    after: logo === null ? null : { type: logo.type, bytes: logo.bytes.length },
  });
}
