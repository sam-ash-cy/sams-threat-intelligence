import { z } from "zod";

/**
 * The site's name and logo: an env variable wins, then the Admin's setting,
 * then the built-in default. Shared by the env loader, the API and the website.
 */

/** The site's name when neither SITE_NAME nor the Admin sets one. */
export const DEFAULT_SITE_NAME = "Threat Intel";

/** A site name: shown as text only, never as HTML. */
export const siteNameSchema = z.string().trim().min(1).max(60);

/** The largest logo file accepted, from the Admin or SITE_LOGO_PATH. */
export const MAX_LOGO_BYTES = 256 * 1024;

export const LOGO_TYPES = ["image/png", "image/webp", "image/svg+xml"] as const;
export type LogoType = (typeof LOGO_TYPES)[number];

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const startsWith = (bytes: Uint8Array, prefix: readonly number[], at = 0) =>
  prefix.every((b, i) => bytes[at + i] === b);
const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

// Anything in an SVG that can run code, load another file or pull in an entity.
const UNSAFE_SVG = [
  // With or without a namespace prefix, such as <s:script>.
  /<([\w.-]+:)?script/i,
  /<([\w.-]+:)?foreignObject/i,
  /<!ENTITY|<!DOCTYPE/i,
  /\son[a-z]+\s*=/i,
  /javascript:/i,
  // Any href or url() that is not a same-file #fragment.
  /\bhref\s*=\s*["']?\s*[^"'#\s]/i,
  /url\(\s*["']?\s*[^"'#\s)]/i,
  /@import/i,
];

/**
 * The logo's type from its first bytes, never its file name: PNG, WebP or an
 * SVG with nothing that runs code or loads another file. Else why it is refused.
 */
export function checkLogo(
  bytes: Uint8Array,
): { ok: true; type: LogoType } | { ok: false; reason: string } {
  if (bytes.length === 0) return { ok: false, reason: "the file is empty" };
  if (bytes.length > MAX_LOGO_BYTES) return { ok: false, reason: "the file is over 256 KB" };
  if (startsWith(bytes, PNG)) return { ok: true, type: "image/png" };
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8)) {
    return { ok: true, type: "image/webp" };
  }
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { ok: false, reason: "the file is not a PNG, WebP or SVG image" };
  }
  // An SVG starts with <svg, after an optional BOM, XML declaration and comments.
  const head = text.replace(/^\uFEFF?\s*(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*/, "");
  if (!/^<svg[\s>]/i.test(head)) {
    return { ok: false, reason: "the file is not a PNG, WebP or SVG image" };
  }
  if (UNSAFE_SVG.some((rule) => rule.test(text))) {
    return { ok: false, reason: "the SVG has scripts, event handlers or links to other files" };
  }
  return { ok: true, type: "image/svg+xml" };
}

/** `GET /api/site`: the name and logo every page shows. */
export const siteIdentitySchema = z.object({
  name: z.string(),
  /** Null: the built-in logo. The URL changes with the file, so it can be cached for good. */
  logoUrl: z.string().nullable(),
});
export type SiteIdentity = z.output<typeof siteIdentitySchema>;

/** `GET /api/admin/site-settings`: what the Admin set, and what an env variable locks. */
export const adminSiteSettingsSchema = z.object({
  /** The Admin's own name, or null for the default. */
  name: z.string().nullable(),
  hasLogo: z.boolean(),
  nameFromEnv: z.boolean(),
  logoFromEnv: z.boolean(),
  shown: siteIdentitySchema,
});
export type AdminSiteSettings = z.output<typeof adminSiteSettingsSchema>;

/** `PUT /api/admin/site-settings/name`: a new name, or null to go back to the default. */
export const adminSiteNameRequestSchema = z.object({ name: siteNameSchema.nullable() });
