/**
 * The site's own domain, set once here at launch: the privacy and terms pages
 * give `privacy@` this domain, never anyone's personal email. `.invalid` is a
 * reserved name that never delivers, so `launch:check` flags it until it is set.
 */
export const SITE_DOMAIN = "domain.invalid";

/** Forwarded to the owner by Cloudflare Email Routing (docs/launch-checklist.md). */
export const PRIVACY_EMAIL = `privacy@${SITE_DOMAIN}`;
