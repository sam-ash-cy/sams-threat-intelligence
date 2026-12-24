# Just the Admin at first, then a public site with one shared Catalog and no accounts

Status: Accepted. When the site opens to the public is superseded by ADR-0031: last, after every other decision is built, scale phase included. Accounts come after the public MVP, not merely after the scale phase. The Admin area's scope is refined by ADR-0051. ADR-0054's optional accounts before launch were rejected: accounts still come after the public launch. Suggestions are widened by ADR-0067.

The site is first tested by its owner alone, on their own machine, with no login. It then opens to everyone as a public MVP. For that MVP:

- **Anyone can browse everything without an account.** There is one shared Catalog, so a single Sync serves every visitor, however many there are.
- **The Catalog is curated by one Admin.** The Admin adds Products and Categories, approves Suggestions, watches Source health and can start a Sync. The admin area has one login: a password hash in an environment variable and an httpOnly session cookie. There is no public sign-up.
- **Visitors Follow Products in their own browser.** The list is kept in local storage and powers a personal "Following" view. It can be exported and imported as a file, so it can later be moved into an account.
- **Visitors can Suggest a Product.** Suggestions go into a review queue, protected by rate limits and a hidden spam-trap field.
- **The public API is read-only,** rate-limited per IP address, and sent with cache headers. Data only changes at each Sync, so a CDN can serve most requests.

## Considered options

- **A separate Catalog per user.** Rejected: every user's Products would need their own Syncs, so the cost would grow with visitors instead of with Products.
- **Accounts from day one.** Rejected for the MVP: sign-up, password resets and personal data under GDPR are a lot of work before anyone has used the site. Accounts (Following across devices, email alerts) come back after the scale phase.

## Consequences

The server stores no personal data about visitors, which keeps the privacy notice short.

## Security

The Admin login (argon2id hash, session cookie flags, CSRF, lockout), API rate limits and the Suggestion moderation queue are specified in ADR-0022.
