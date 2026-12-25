# Privacy notice, terms of use and UK GDPR before launch

Status: Accepted. Adds to ADR-0055's launch checklist; keeps ADR-0015, ADR-0022, ADR-0067 and ADR-0072's rule of storing as little personal data as possible.

## Context

The site will be public, run from the UK, and treated as possibly commercial. UK GDPR, the Data Protection Act 2018 and PECR (cookies and similar storage) apply to it, and visitors may sue or complain over how it uses their data or what it publishes. It already keeps very little personal data:

- **IP addresses:** read for the per-IP rate limits and the Admin login lockout, kept in the `rate_limits` table only until the window ends (about a minute, or 15 minutes for failed Admin logins), and never logged (ADR-0055, ADR-0072).
- **Suggestions:** no name, email, IP or user agent is asked for or stored (ADR-0067). Decided Suggestions are deleted after 180 days (ADR-0072).
- **Logs:** IPs, emails, secrets and cookies are masked (ADR-0072). Browser error reports carry no cookies.
- **The Following list:** kept in the visitor's own browser (`localStorage`), never sent to the server except as the Product IDs in a request.
- **Cookies:** only the Admin's session cookie. Cloudflare may set its own security cookie (such as `__cf_bm`) and an Access cookie on the Admin.
- **Processors** that handle visitors' data on the site's behalf: Hetzner (the server), Cloudflare (DNS, CDN, Tunnel, Access, R2 backups), the uptime monitor (no visitor data), and a Sentry-compatible error service only if `ERROR_REPORTING_DSN` is set.

## Decision

- **A privacy notice at `/privacy`**, linked from every page's footer, in plain words. It says who runs the site and how to reach them; what is collected (the list above); why, and on what lawful basis (legitimate interests: keeping the site safe and working); how long each is kept; who processes it and where (the processors above; the server in Germany or Finland and the backups in R2's EU jurisdiction, under the UK's adequacy regulations for the EEA; Cloudflare's edge anywhere, under its data processing addendum); the visitor's rights (access, erasure, objection and the rest) and the right to complain to the ICO; and that there are no accounts, adverts, tracking or analytics.
- **A contact address on the site's own domain** (such as `privacy@<domain>`), forwarded to the owner by Cloudflare Email Routing, so the owner's personal email stays off the site. Replies also go from that address (a "send mail as" alias or a small mailbox on the domain), never from the owner's personal one.
- **No cookie banner**, because every cookie and stored item is strictly necessary or asked for by the visitor (the Following list). Adding analytics, adverts or any non-essential cookie later needs a consent banner first, or a cookieless tool such as Cloudflare Web Analytics.
- **Terms of use at `/terms`**, linked from the footer. They say the data comes from public Sources with their own terms (ADR-0014, ADR-0043) and is given as it is, with no warranty that it is complete, correct or current; that it is not security advice and visitors act on it at their own risk; that liability is limited as far as the law allows; how to report a mistake; and that English law applies.
- **The ICO data protection fee.** The owner runs the ICO's self-assessment before launch and pays the fee if it says so. The ICO's public register lists the name of whoever pays it.
- **Data processing terms** with each processor: Hetzner's and Cloudflare's data processing agreements are accepted in their dashboards, and the error service's too if one is used.
- **A short record of processing** in `docs/privacy-record.md`: each item of personal data, why it is kept, for how long, and who processes it. It is updated whenever a change adds personal data.
- **Breaches.** A breach that risks visitors' rights is reported to the ICO within 72 hours of being found, and written down even when it is not.
- **Requests from visitors** (access, erasure, objection) are answered within one month. With no accounts there is usually nothing to find; the answer says so.

## Considered options

- **No privacy notice, because almost nothing is kept.** Rejected: IP addresses are personal data under UK GDPR, and a public site still has to say what it does with them.
- **A cookie banner anyway.** Rejected: it is not needed for strictly necessary storage, and it makes the site harder to use.
- **Analytics from the start.** Rejected until it is needed. When it is, use a cookieless tool, add it to the record and the notice, and set it up before turning it on.
- **A lawyer-drafted policy before launch.** Left to the owner. The notice and terms are written from this ADR. A lawyer's review is worth it if the site starts making money or holding accounts (ADR-0054).

## Consequences

Two new static pages and a footer link, a record file, an email route, and a few owner steps in section 7 of the launch checklist. Accounts (ADR-0054), payments or analytics each need this ADR revisited first. This is a record of what was decided, not legal advice.
