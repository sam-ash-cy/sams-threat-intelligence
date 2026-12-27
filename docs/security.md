# Security

The rules every change follows. A pull request that touches one of these areas
says so, and review checks it against this page. To report a vulnerability, see
[SECURITY.md](../SECURITY.md).

## What we protect, and from whom

- **Integrity of the Catalog and Advisories.** Visitors trust what the site shows;
  wrong, injected or hidden Advisories are the worst failure.
- **The Admin session**, which can change the Catalog and start Syncs.
- **API keys** (NVD, GitHub, Wordfence) and the database URL.
- **Availability** of the site, and our standing with each Source.

Threats: anonymous visitors and bots (scraping, flooding, spam, probing the Admin
login), hostile or broken upstream Sources (huge or malformed responses, hostile
XML, scripts in HTML, redirects to internal addresses), and the supply chain
(packages, Actions, Docker images).

## Rules

### Secrets

- Read only from environment variables, through the zod schema in `loadEnv`. Every
  key is optional; a Source without its key is skipped.
- Wrapped in `Secret`, which prints as `[redacted]`. Call `reveal()` only where the
  value is used. Errors name the variable, never its value.
- Never in the repository, the website bundle or logs. Only `.env.example`, with
  empty values, is committed. Gitleaks scans every push.
- Keys stay on the server; the website never sees one.
- If a key leaks: revoke it at the provider, rotate it on the host, then check the
  provider's usage logs. Removing it from git history is not enough.

### Untrusted input

- **Validate at every trust boundary with zod:** Source responses, catalog files,
  and every API query, path parameter and body. Unknown shapes are rejected, not
  half-stored.
- **Limits:** every fetch has a timeout and a maximum size, enforced while
  streaming. Request bodies are capped (Admin 4 KB, catalog 8 KB, Suggestions and
  browser error reports 8 KB).
- **XML** is parsed with entity processing off, so no XXE or entity expansion.
- **HTML from feeds** becomes plain text before it is stored. Raw HTML from a
  Source is never rendered.

### SSRF

- Each Source fetches only from its own allow-list of hosts, over https.
- Feed URLs must be public https URLs with a host name (`checkPublicHttpsUrl`): no
  IP literals, credentials, custom ports, `localhost` or internal suffixes.
- The fetch layer resolves each host and refuses private, loopback, link-local and
  metadata addresses, and checks every redirect again (`fetchWithSsrfGuard`).
- Visitor input never becomes a URL the server fetches.

### Injection and XSS

- **SQL only through Drizzle**, parameterised. Raw fragments use Drizzle's `sql`
  template with bound values; `sql.raw` only for constant identifiers.
- **No `dangerouslySetInnerHTML`** (banned by lint). React escapes output. Every
  link from Source or Catalog data goes through `isWebUrl` (http and https only).
  The server-rendered `<head>`, JSON-LD and Atom feeds are escaped.
- **CSV exports** neutralise formula signs, including after spaces and full-width
  forms.
- **Headers on every response:** a strict Content-Security-Policy
  (`default-src 'none'`, no inline scripts, `frame-ancestors 'none'`), HSTS,
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin` and a
  `Permissions-Policy` that turns off camera, microphone, geolocation and the
  other features the site does not use.
- Errors return fixed text, never a stack trace.

### The Admin

- One Admin. Only the argon2id hash of the password is stored
  (`ADMIN_PASSWORD_HASH`, made with `bun run admin:hash-password`).
- Session in a `__Host-` cookie: `httpOnly`, `Secure`, `SameSite=Strict`, with idle
  and absolute expiry; logout ends it on the server.
- Every Admin write needs a CSRF token and passes a `Sec-Fetch-Site` or Origin check.
- Login locks after five wrong passwords in 15 minutes, and fails closed. At most two
  passwords are checked at once, since each check takes 64 MB; a login beyond that gets
  a 429 and does not count as a wrong password.
- Hosted, Cloudflare Access sits in front of `admin`, `admin/*`, `api/admin` and
  `api/admin/*`. The server refuses Admin paths reached only by percent-decoding
  or written in another letter case.
- Every Admin action is written to the audit log.
- Every sign-in attempt, sign-out and ended session is written to the sign-in log
  (`admin_sign_in`): time, event, client IP (from the trusted proxy header when set),
  browser (512 characters), Accept-Language, Cloudflare country and ray (only behind
  the trusted proxy), method, path, the first 12 characters of the session ID's hash
  and the count of failures in a row. Never the attempted password or any part,
  length or hash of it, and never a cookie or CSRF token. Rows are deleted after 180
  days, by a daily purge and by the session cleanup. The Admin pages show the last sign-in and the failed
  attempts since it, and flag an IP not seen in 30 days.
- **Logo uploads** (Admin or `SITE_LOGO_PATH`): PNG, WebP or SVG only, at most
  256 KB, the type read from the bytes, never from the name or header. An SVG
  with a script, `foreignObject`, a DOCTYPE or entity, an `on*` attribute, a
  `javascript:` link or any reference outside itself (`href`, `url()`,
  `@import`) is refused, not cleaned. The logo is served with its own type,
  `nosniff`, a sandboxing CSP and a URL that changes with its content.
  `SITE_LOGO_PATH` is a local absolute path, never a URL; a bad file stops the
  start. The site name is shown as text only.

### Abuse

- The public API is read-only (its lists also take a POST, for a query too long for a URL),
  rate-limited per IP (counted in Postgres, shared by
  every server instance) and cacheable. Search and Fix this first share a lower limit
  (60 a minute), and CSV exports have their own (5 a minute).
- On Postgres, visitors' requests have their own 10 connections, and a statement that
  runs over 10 seconds is cancelled. Migrations, Syncs, rebuilds and the Admin API use
  other connections, without a time limit.
- The client IP comes only from the configured proxy header
  (`TRUSTED_PROXY_IP_HEADER`), otherwise the socket address.
- Suggestions are rate-limited, size-limited, have a spam trap and wait for the
  Admin; nothing a visitor sends is published without review.
- Pages never start a fetch from a Source.

### Supply chain

- `bun.lock` is committed; CI installs with `--frozen-lockfile`.
- Install scripts are blocked: `trustedDependencies` is empty.
- Dependabot updates packages, Actions and Docker images weekly. Dependency review
  checks pull requests, and CodeQL and Scorecard scan the code. GitHub secret scanning
  and push protection are on.
- Changes reach `main` only from a `release/vX.Y.Z` or `hotfix/` branch ([CONTRIBUTING.md](../CONTRIBUTING.md)).
- **GitHub Actions are pinned by full commit SHA**, workflows default to
  `permissions: contents: read`, and Docker images are pinned by digest.

### Containers

- The site runs as the unprivileged `bun` user, with a read-only filesystem, every
  capability dropped and `no-new-privileges`. Postgres has `no-new-privileges` too.
- Local ports (site 3000, Postgres 5432) listen on 127.0.0.1 only.
- `.dockerignore` keeps `.env*` and keys (in any folder), local data and
  `.git` out of the image.

### Logs and privacy

- No secrets, passwords, cookies or personal data in logs: the logger redacts
  secret fields, emails, IP addresses and URL passwords.
- IP addresses are kept only inside rate-limit counters, for about a minute, and in
  the Admin sign-in log, for 180 days (legitimate interest: securing the service). App
  logs never hold them.
- Following stays in the visitor's browser; the server stores nothing about
  visitors. What personal data exists is listed in
  [privacy-record.md](privacy-record.md).
