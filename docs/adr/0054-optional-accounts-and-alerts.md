# Optional accounts for alerts, with no-signup Following kept as the default

Status: Rejected for now by the owner on 2026-12-20: accounts and alerts come after the public launch, as ADR-0015 and ADR-0031 say. The design under option 2 is kept as the starting point for that later ADR.

## Context

The brief asks for registration, saved items, follows of vendors, CVEs and actors, and email alerts. Email alerts need an email address, so at least an optional account. ADR-0015 kept the site free of personal data, and competitors all require sign-up, which free no-signup Following avoids (`docs/research/competitors-and-positioning.md`).

## Options

1. **Keep ADR-0015 and ADR-0031:** accounts after the public launch.
2. **Recommended: optional accounts before launch.** Browser Following stays the default and needs nothing; an account adds email digests and "what changed" alerts (an Advisory gained KEV, a fix or a higher EPSS), follows of vendors and CVEs, and webhooks.

## If option 2 is approved

- **Sign-in by passkey or emailed magic link,** so the site never stores passwords for the public.
- **Stored:** email, follows, alert settings. Nothing else.
- **Following moves in** from the browser's export file (ADR-0015).
- **Alerts** run after each Sync from what changed, batched into digests, with an unsubscribe link in every email and a sending limit.
- **Privacy:** a privacy notice, data export and account deletion, and an email provider chosen in its own ADR.
- **Security:** a new section in ADR-0022 for sessions, magic-link expiry, enumeration-safe responses and abuse limits.

## Consequences

Either way the public site stays fully usable without an account. Option 2 brings personal data under GDPR, which is the main cost.
