# Launch checklist

Every step the owner takes before the site opens to the public (ADR-0031,
ADR-0055), each with its command or setting. Tick each box in the launch PR,
the one that switches indexing on. How backups, monitoring and the proxy
header work is in `docs/operations.md`.

`bun run launch:check` checks the parts a program can check: the settings
below, and every Source that will run whose terms still need review
(ADR-0043) or whose `commercial` value is not `allowed`. It names settings
and Source IDs, never their values, and exits 1 while anything is left. Run it where the site runs, with the site's own
environment:

```sh
docker compose exec site bun run launch:check
```

## 0. Host and domain (ADR-0076)

The site runs on one Hetzner server behind Cloudflare. Check the prices again
before buying.

- [ ] **Domain**: register it with Cloudflare Registrar (dash.cloudflare.com,
      Domain Registration). WHOIS privacy is on by default; leave it on.
- [ ] **Server**: create a Hetzner Cloud CX22 (2 vCPU, 4 GB RAM, 40 GB disk)
      in Germany or Finland, Ubuntu LTS, with your SSH key added at creation.
- [ ] **Lock SSH down**: put `PasswordAuthentication no` and
      `PermitRootLogin prohibit-password` (or make a sudo user and set `no`)
      in `/etc/ssh/sshd_config.d/00-hardening.conf`. Ubuntu reads that folder
      first and the first value wins, so a cloud-init file there cannot turn
      passwords back on. Run `systemctl restart ssh`, then check with
      `sshd -T | grep -E 'passwordauthentication|permitrootlogin'`.
      Optionally install Tailscale and allow SSH only over it.
- [ ] **Firewall**: a Hetzner Cloud Firewall on the server allowing inbound
      TCP 22 only (none at all if SSH goes over Tailscale). No ports 80 or 443:
      the Tunnel reaches out instead.
- [ ] **Updates**: `apt install unattended-upgrades` and turn it on, so
      security updates install themselves.
- [ ] **Docker and the site**: install Docker Engine with its Compose plugin
      (docs.docker.com/engine/install/ubuntu), clone the repository to
      `/srv/sams-threat-intelligence`, write `.env.site` (section 2) and run
      `docker compose up -d --build --wait` (what `bun run site:up` runs; the
      server needs no Bun). Make the Admin password hash on your own machine.
      The ports stay on `127.0.0.1` only.
- [ ] **Cloudflare Tunnel**: in Zero Trust, Networks, Tunnels, create a tunnel,
      run the `cloudflared service install <token>` command it shows on the
      server, and add a public hostname for the domain pointing to
      `http://127.0.0.1:3000`. The token is a secret: never commit or paste it
      anywhere else. Leave the hostname's "HTTP Host Header" setting empty:
      then the site gets the visitor's own Host, which the Admin CSRF check
      compares with Origin for browsers that do not send `Sec-Fetch-Site`.
      Cloudflare's docs do not say what an empty setting sends, so check it
      once after launch: an Admin sign-in and a "Sync now" work.
- [ ] **Visitor IP**: set `TRUSTED_PROXY_IP_HEADER=CF-Connecting-IP` in
      `.env.site` (section 2). The Tunnel is the only way in, so the header is
      safe to trust.
- [ ] **Cloudflare settings** for the domain: SSL/TLS mode Full (strict),
      "Always Use HTTPS" on, minimum TLS 1.2, and HSTS on (SSL/TLS, Edge
      Certificates: max-age 6 months or more, include subdomains). Add no "Cache Everything" rule:
      `/api` and `/admin` answers must not be cached. In Rules, Settings,
      keep URL normalization on for incoming URLs with the type
      "Cloudflare" (not "RFC 3986", which leaves backslashes), so Access sees
      `/api\admin`, `/api/%2e/admin` and `//api/admin` as `/api/admin`. The
      site itself refuses an Admin path that is only reached by
      percent-decoding or written in other letter case, such as
      `/api/%61dmin` or `/API/admin`.
- [ ] **Access on the Admin**: in Zero Trust, Access, Applications, add a
      self-hosted application with four paths: `admin`, `admin/*`,
      `api/admin` and `api/admin/*`, with a policy allowing only your email.
      Cloudflare's docs say a wildcard path does not cover its parent, and do
      not say whether a bare path covers its sub-paths, so list both. The
      Admin password still applies behind it. Check after launch, in a private
      window: `/admin`, `/admin/matches`, `/api/admin/session`,
      `/api/%2e/admin/session` and `curl --path-as-is 'https://<domain>/api\admin/session'`
      each show the Access login, never the Admin; `/API/admin/session` and
      `/ADMIN` are a 404.
- [ ] **R2 bucket for backups**: create a bucket (for example
      `sti-backups`) in the EU jurisdiction, add a lifecycle rule deleting
      objects after 30 days, and make an R2 API token limited to that bucket.
      Set up the `rclone` remote (section 4) with `provider = Cloudflare`, the
      bucket's EU endpoint and `no_check_bucket = true`: a token limited to one
      bucket may not check or create buckets, so rclone fails without it.
- [ ] **Uptime monitor**: a free UptimeRobot or Better Stack monitor on
      `https://<domain>/health/sync` and `https://<domain>/health`, every 5
      minutes, emailing you (section 5).

## 1. Source terms and permissions (ADR-0043, ADR-0014)

The launch waits while any Source that runs is `needs-review`. For each one,
read its terms (the `termsUrl` in its adapter), then either set `review:
"reviewed"` with a new `reviewedAt` and the right `store`, `display`,
`redistribute` and `commercial` values, or take it out of
`packages/sync/src/registered-sources.ts`. The site is treated as possibly
commercial, so a `non-commercial` or `permission-required` Source stays out
until its owner agrees in writing.

- [ ] **NVD** (`nvd`): redistribution and commercial use; keep the
      not-endorsed notice.
- [ ] **CVE List** (`cve-list`): commercial use; keep the copyright notice.
- [ ] **EPSS** (`epss`): confirm commercial use and redistribution with FIRST,
      and show FIRST's credit (ADR-0044).
- [ ] **Wordfence** (`wordfence`): re-read the terms for display and
      attribution (ADR-0014). It only runs when `WORDFENCE_API_KEY` is set.
- [ ] **Siemens CSAF** (`csaf-siemens`): whether a public site meets the
      "inform your own organisation, affiliates or customers" purpose.
- [ ] **CISA ICS CSAF** (`csaf-cisa-ics`): vendor text republished verbatim
      stays the vendor's; no implied endorsement.
- [ ] **MSRC** (`msrc`): Microsoft's general terms say personal,
      non-commercial use. Ask Microsoft for commercial use of the Security
      Update Guide API, or take the Source out.
- [ ] **Catalog feeds**: every RSS or Atom feed in the Catalog without its own
      terms is `needs-review` and shown as a link only. `launch:check` lists
      them as `feed:<host and path>`. Read each feed's terms and add its `terms`
      (with `terms-url`) in the Catalog editor or catalog YAML, or remove the
      feed.
- [ ] **Permission requests** (roadmap 13b), for feeds left out until then:
  - CERT/CC: email permission@sei.cmu.edu for commercial use of the
    Vulnerability Notes feed.
  - Microsoft: commercial use of the MSRC RSS feed (and of the API, above).
- [ ] **Cisco** (roadmap 10a): register an openVuln API client
      (https://developer.cisco.com/docs/psirt/) and read its terms. Until then
      Cisco stays out; this does not block the launch.
- [ ] **About page**: open `/about` and check every Source's attribution and
      notices are there (it is generated from `terms`).

## 2. Secrets and settings (ADR-0010, ADR-0022)

Every key and password is set only in the environment: a git-ignored file or
the host's settings, never a committed file, a command line or a log.

- [ ] **Admin password hash.** Make it (the password is asked for, never typed
      on the command line), and put it into the git-ignored `.env.site` next to
      `compose.yaml`. The command prints a `.env` line with each `$` written
      `\$`; Compose wants it unescaped in single quotes, which the `sed` does:

  ```sh
  bun run admin:hash-password | sed -e 's/\\\$/$/g' -e "s/=\(.*\)/='\1'/" >> .env.site
  ```

  In a host's environment settings, paste the hash itself, with no
  backslashes or quotes. Use at least 12 characters; a password manager's
  random password is best.

- [ ] **Source keys only through the environment** (ADR-0010, ADR-0022):
      `NVD_API_KEY`, `GITHUB_TOKEN`, `WORDFENCE_API_KEY` in `.env.site` or the
      host's settings. Never in `compose.yaml`, the Catalog or a commit.
- [ ] **Rotate the GitHub token** used while building and checking the Sync.
      Revoke it at https://github.com/settings/tokens and make a new
      fine-grained token with no repository access and no scopes (it only
      raises the rate limit), then set it as `GITHUB_TOKEN`. Rotate the NVD
      and Wordfence keys the same way if they were ever pasted anywhere else.
- [ ] **Public address**: `SITE_URL=https://<the site's address>` (https, no
      trailing path). With Docker, in `.env` next to `compose.yaml` or the
      shell that runs `bun run site:up`.
- [ ] **Proxy or CDN**: if every request comes through one, set
      `TRUSTED_PROXY_IP_HEADER` to the header it sets to the visitor's IP
      (`CF-Connecting-IP` for Cloudflare) in `.env.site`. Without it, every
      visitor shares the proxy's rate limit and anyone can lock the Admin out.
      Leave it unset when visitors reach the server directly: then anyone
      could forge the header.
- [ ] **Hosted database**: `DATABASE_URL` points at Postgres (never PGlite in
      production) with a strong password. `compose.yaml`'s `sti:sti` login is
      for its loopback-only container; a host using another Postgres sets its
      own `DATABASE_URL`.
- [ ] Keep `ADMIN_COOKIE_SECURE` unset (true) and `NODE_ENV=production` (the
      Docker image sets it).

## 3. Database

- [ ] **Old databases: rebuild once.** A database synced before the current
      readers (typed references, vendor fixes, MSRC's CPE matching) keeps the
      old Advisories until each record is merged again:

  ```sh
  docker compose exec site bun run rebuild-advisories
  ```

- [ ] **`jit` off.** Migration 0026 turns it off when the site's role owns the
      database, and otherwise skips it with a notice. Check, and if it says
      `on`, run the statement once as the database owner:

  ```sh
  docker compose exec postgres psql -U sti -d sti -c 'SHOW jit;'
  # as the owner, if it is on:
  psql "<owner's connection URL>" -c 'ALTER DATABASE sti SET jit = off;'
  ```

## 4. Backups (ADR-0055)

- [ ] **Daily backup with an off-host copy**, kept 30 days. On the host, from
      cron or a systemd timer, for example:

  ```cron
  30 3 * * * cd /srv/sams-threat-intelligence && sh scripts/back-up-database.sh /var/backups/sti && rclone copy /var/backups/sti remote:sti-backups
  ```

  `rclone copy` only adds files, so a lost or emptied backup folder never
  deletes the remote dumps (`rclone sync` would). Expire remote dumps after 30
  days on the remote side, such as a bucket lifecycle rule, or with
  `rclone delete --min-age 30d remote:sti-backups`. With a managed Postgres,
  also turn on the provider's daily backups.

- [ ] **Restore test before launch**, then each quarter (put a reminder in the
      calendar):

  ```sh
  sh scripts/test-backup-restore.sh
  sh scripts/test-backup-restore.sh /var/backups/sti/<a dump copied back from off the host>.dump
  ```

  Test at least one dump fetched back from the off-host copy, not only one
  just made.

## 5. Monitoring (ADR-0055)

- [ ] **Uptime monitor on `https://<site>/health/sync`**, alerting the Admin on
      a non-200 answer (503 means a Source has failed for over a day, or the
      newest Sync is more than twice its interval old). Check it every 5 to 15
      minutes.
- [ ] **Liveness check on `https://<site>/health`** (the host's health check,
      or a second monitor).
- [ ] Open `/admin`, Sources: no Source failing, none `needs-key` that should
      run.

## 6. Security and accessibility

- [ ] **Full security sweep and code-quality audit** (roadmap 21a), once
      every pre-launch PR has merged. One session reviews the whole codebase,
      not a diff, and its fixes land in PRs before the launch:
  - **Code security** against ADR-0022: every untrusted input checked with
    zod; SQL only through Drizzle; secrets only through `loadEnv` and
    `Secret` and never logged; outbound fetches only to public HTTPS
    addresses (`checkPublicHttpsUrl`); Admin sign-in, CSRF, session expiry,
    cookie flags and the lockout; the public writes (Suggestions, browser
    error reports) and their limits.
  - **Secrets in git history**: a gitleaks scan of every commit, not only the
    latest, and no `.env`, `.env.site` or key file ever committed.
  - **Dependencies**: `bun audit` clean, no open Dependabot or CodeQL
    alerts, and every GitHub Action pinned by full commit SHA.
  - **The Docker image**: an image scan (such as
    `docker scout cves` or Trivy) with no high or critical finding left
    unexplained; the site container still read-only and unprivileged.
  - **Response headers**: Content-Security-Policy, `X-Content-Type-Options`,
    `Referrer-Policy`, frame protection, and HSTS from Cloudflare, checked on
    the deployed site (for example with the Mozilla HTTP Observatory).
  - **Code quality**: a whole-repo audit for bugs, what breaks under real
    load, risky code without tests, slow paths, and code to delete, merge or
    split. Each finding is fixed, or written down with why it can wait.

  Its report and the PRs that fix it are linked from the launch PR.

  The security half ran on 2026-12-25 (branch `chore/security-audit`). Left
  for the launch:
  - [ ] Turn on GitHub secret scanning and push protection (Settings,
        Advanced Security): the repository is public and both are off.
  - [ ] `bun audit` lists one moderate advisory, GHSA-67mh-4wv8-2f99, in
        esbuild 0.18 under `drizzle-kit`. It affects esbuild's dev server
        only, which nothing here runs, and drizzle-kit is a dev tool that is
        not in the image. Clear it when drizzle-kit moves to a newer esbuild.
  - [ ] Trivy found no high or critical issue in the app's packages and no
        secret in the image. Its high findings are all in Debian packages of
        the Bun base image (util-linux, glibc, sqlite, ncurses, perl, login),
        most with no Debian fix yet; the server uses none of them and runs
        read-only, unprivileged, with no capabilities. Rebuild on the newest
        `oven/bun` digest (Dependabot opens it) and scan again before launch:
        `docker run --rm -v /var/run/docker.sock:/var/run/docker.sock
        aquasec/trivy image --timeout 40m --severity HIGH,CRITICAL <image>`.
  - [ ] The Cloudflare checks above: Access on all four Admin paths, URL
        normalization on, the Tunnel's Host header left empty.

- [ ] **Security testing** (ADR-0022): run a baseline scan against the
      deployed site before indexing is on, and fix what it finds:

  ```sh
  docker run --rm -t ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t https://<site>
  bun audit
  ```

  Also try the Admin login lockout (five wrong passwords lock that client for
  15 minutes) and the API rate limit through the real proxy.

- [ ] **Full UI and site review** (roadmap I4): every page at phone, tablet and
      desktop widths, keyboard and screen reader (ADR-0016, ADR-0058). The
      site has one light theme (ADR-0074). Its fixes land before the launch.

## 7. Privacy and legal (ADR-0077)

UK GDPR, the Data Protection Act 2018 and PECR apply. What the site keeps is
in `docs/privacy-record.md`. This section is the owner's to-do list, not legal
advice.

- [ ] **Privacy notice at `/privacy`** and **terms of use at `/terms`**, both
      linked from the footer, written from ADR-0077 and
      `docs/privacy-record.md`. Read both pages on the deployed site.
- [ ] **Contact address**: turn on Cloudflare Email Routing for the domain
      and forward `privacy@<domain>` to your own inbox. Email Routing only
      receives, so to reply as `privacy@<domain>` set up a "send mail as"
      alias through an SMTP relay, or use a small mailbox on the domain.
      Never reply from your personal address. The privacy notice and
      terms give `PRIVACY_CONTACT_EMAIL` from `.env.site` (an address on
      the site's domain, such as `privacy@<domain>`, never a personal
      one). Unset, they give `privacy@` the `SITE_DOMAIN` in
      `packages/core/src/site/site-contact.ts`. `launch:check` flags the
      contact until its domain matches `SITE_URL`.
- [ ] **ICO fee**: run the ICO's self-assessment
      (ico.org.uk/for-organisations/data-protection-fee/self-assessment) and
      pay the fee if it says so. The ICO's public register shows the name of
      whoever pays it.
- [ ] **Processor agreements**: accept Hetzner's data processing agreement in
      the Hetzner Console, and check that Cloudflare's data processing addendum
      covers your account. Do the same for the error service if
      `ERROR_REPORTING_DSN` is set.
- [ ] **No non-essential cookies**: in the browser's developer tools on the
      deployed site, check that the only cookies are Cloudflare's security
      cookie and, on the Admin, the session and Access cookies. Anything else
      needs a consent banner first (ADR-0077).
- [ ] **Breach plan**: know how to report to the ICO (ico.org.uk/for-organisations/report-a-breach)
      within 72 hours of finding a breach that risks visitors' rights.
- [ ] **Accessibility statement** (optional, good practice): a line on
      `/about` saying the site aims for WCAG 2.2 AA and how to report a
      problem.

## 8. Launch day

- [ ] `docker compose exec site bun run launch:check` prints only problems you
      have accepted, with the indexing switch still off.
- [ ] Switch indexing on: `SITE_INDEXING=on` next to `SITE_URL` (ADR-0050),
      then `docker compose up -d --build --wait` on the server.
- [ ] `docker compose exec site bun run launch:check` prints "Ready to launch."
- [ ] `https://<site>/robots.txt` allows crawling and names the sitemap; a page's
      source has no `noindex` and its canonical starts with `SITE_URL`.
- [ ] Submit `https://<site>/sitemap.xml` to Google Search Console and Bing
      Webmaster Tools.

## Left for later

Not built for the launch, each its own piece of work:

- **The alert on a failing Source** is the uptime monitor on `/health/sync`
  (section 5); the site sends no email itself.
- **Cisco's openVuln adapter**, once its API client is registered (roadmap 10a).
- **Feeds left out by their terms** (CERT/CC, MSRC RSS), once permission is
  given.
