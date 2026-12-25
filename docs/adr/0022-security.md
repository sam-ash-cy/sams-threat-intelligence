# Security: threat model and the rules every part follows

Status: Accepted.

The site will be public (ADR-0015) and republishes data fetched from many outside Sources. This records what we protect, from whom, and the rules that follow. Every other ADR points here for its security notes.

## Threat model

**Assets**

- **Catalog and Advisory integrity.** Visitors trust what the site shows. Wrong, injected or hidden Advisories are the worst failure.
- **The Admin session.** It can change the Catalog and start Syncs.
- **API keys** for NVD, GitHub and Wordfence (ADR-0010), and the database URL.
- **Availability** of the public site and of our standing with each Source (rate limits, terms).

**Actors**

- **Anonymous Visitors**, including bots: scraping, flooding the API, spamming Suggestions, probing the admin login.
- **Malicious or compromised upstream Sources:** oversized or malformed responses, hostile XML, HTML with scripts, redirects to internal addresses.
- **Supply chain:** a compromised npm package, GitHub Action or Docker image.

## Rules

### Secrets

- Read only from environment variables, validated by the zod schema in `@sti/core` (`loadEnv`). Every key is optional (ADR-0010).
- Wrapped in `Secret`, which prints as `[redacted]` in strings, JSON and console output; `reveal()` is called only where the value is used. Validation errors name the variable, never its value.
- Never in the repository, the website bundle or logs. `.env` is gitignored; only `.env.example` with empty values is committed. Gitleaks scans every push and pull request.
- If a key leaks: revoke it at the provider first, then rotate it in the host's environment, then check the provider's usage logs. Removing it from git history is not enough.

### Untrusted input from Sources

- **Validate at the boundary.** Every response is parsed with zod before use; unknown shapes are rejected and logged as a Source failure, not half-stored.
- **Limits.** Each request has a timeout and a maximum response size, enforced while streaming; the shared runner (ADR-0013) owns these, so no adapter forgets.
- **XML.** `fast-xml-parser` with entity processing off (`processEntities: false`, no DOCTYPE entity expansion), which rules out XXE and entity-expansion attacks.
- **HTML from feeds and scraping** is reduced to plain text (or sanitised with an allow-list sanitiser) before it is stored. Raw HTML from a Source is never rendered.
- Catalog files are validated the same way: strict schemas, unknown keys rejected, a size limit, and entries that normalise to the same key reported rather than silently dropped.

### SSRF

- Sources fetch only from a fixed allow-list of hosts per Source, over https. Feed URLs in the Catalog must be public https URLs with a host name (`checkPublicHttpsUrl`): no IP literals, credentials, custom ports, `localhost` or internal suffixes, with a trailing root dot (`localhost.`) treated as the same host.
- The fetch layer also resolves each host and refuses private, loopback, link-local and metadata addresses, and re-checks every redirect (`fetchWithSsrfGuard`, `isPublicIpAddress`; ADR-0023 records the DNS rebinding limit and why the host allow-list covers it).
- Visitor input (Suggestions, search) never becomes a URL the server fetches. Identifier lookups call fixed endpoints with the input as an encoded parameter.

### Injection and XSS

- **SQL:** only through Drizzle, parameterised. No SQL built from strings; the few raw fragments use Drizzle's `sql` template with bound values.
- **XSS:** React escapes output. `dangerouslySetInnerHTML` is banned by lint (Biome `noDangerouslySetInnerHtml`) except behind a reviewed sanitiser.
- **Headers** on every response: a strict Content-Security-Policy (`default-src 'none'` with only what the site loads, no inline scripts, `frame-ancestors 'none'`), HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin` (other sites get no referrer; `no-referrer` would make browsers send `Origin: null` on the Admin's own writes) and a `Permissions-Policy` that turns off camera, microphone, geolocation and the other features the site never uses.

### Admin authentication (ADR-0015)

- One Admin. The password's argon2id hash (`Bun.password.hash`) is in `ADMIN_PASSWORD_HASH`; the password itself is never stored. Bun expands `$NAME` in `.env` files, so there every `$` of the hash is written `\$`; `.env.example` has a command that prints the escaped line.
- Session in an `httpOnly`, `Secure`, `SameSite=Strict` cookie with a random ID, expiring after inactivity and absolutely after a fixed time; logout destroys it server-side.
- CSRF protection on every admin mutation (SameSite plus an origin check or token).
- Login is rate-limited per IP with a lockout after repeated failures; failures are logged without the submitted password.

### Abuse

- The public API is read-only, rate-limited per IP, with request body and query size limits, and cacheable (ADR-0015).
- Suggestions are rate-limited, size-limited, protected by a spam-trap field, and wait in the moderation queue; nothing a Visitor sends is published without the Admin.

### Supply chain

- `bun.lock` is committed and CI installs with `--frozen-lockfile`.
- Dependency install scripts are blocked: `trustedDependencies` in `package.json` is empty, so adding one is a reviewed change.
- Dependabot updates npm packages and GitHub Actions weekly, grouped. Dependency review (or `bun audit` while the repository is private) checks pull requests.
- GitHub Actions are pinned to full commit SHAs, workflows default to `permissions: contents: read`, and Docker images are pinned by digest.
- CodeQL scans the code; OpenSSF Scorecard runs once the repository is public.

### Containers

- The site image runs as the unprivileged `bun` user, with a read-only filesystem, every Linux capability dropped and `no-new-privileges`.
- Local ports (site 3000, Postgres 5432) are published on 127.0.0.1 only, so nothing is reachable from the network. The Postgres password in `compose.yaml` is for that local container only.
- `.dockerignore` keeps `.env`, keys, local data and `.git` out of the image.
- Responses carry a strict Content-Security-Policy and the other `secureHeaders` defaults; errors return a plain message, never a stack trace.

### Logging and privacy

- No secrets, passwords, cookies or personal data in logs. IPs are used for rate limiting in memory, not stored.
- Follows stay in the Visitor's browser (ADR-0015); the server stores nothing about Visitors.

### Vulnerability disclosure

`SECURITY.md` asks reporters to use GitHub's private vulnerability reporting, never a public issue.

## Consequences

- Each rule lands with the wave that needs it. Wave 1 implements: `loadEnv` and `Secret`, the catalog schema and size limit, `checkPublicHttpsUrl` for feed URLs, Drizzle-only queries, the test network guard, and the CI, dependency and secret-scanning workflows.
- Wave 2 implements the Source fetch layer (ADR-0023): SSRF checks on every hop, timeouts, size limits, keys added only as headers, and error summaries that never carry upstream text or secrets.
- A change that touches one of these areas says so in its pull request, and reviews check it against this ADR.
