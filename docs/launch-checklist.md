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
  bun run pg:psql -c 'SHOW jit;'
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
  bun run db:test-restore
  bun run db:test-restore /var/backups/sti/<a dump copied back from off the host>.dump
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

- [ ] **Security testing** (ADR-0022): run a baseline scan against the
      deployed site before indexing is on, and fix what it finds:

  ```sh
  docker run --rm -t ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t https://<site>
  bun audit
  ```

  Also try the Admin login lockout (five wrong passwords lock that client for
  15 minutes) and the API rate limit through the real proxy.

- [ ] **Full UI and site review** (roadmap I4): every page at phone, tablet and
      desktop widths, in light and dark modes, keyboard and screen reader
      (ADR-0016, ADR-0058). Its fixes land before the launch.

## 7. Launch day

- [ ] `docker compose exec site bun run launch:check` prints only problems you
      have accepted, with the indexing switch still off.
- [ ] Switch indexing on: `SITE_INDEXING=on` next to `SITE_URL` (ADR-0050),
      then `bun run site:up` (or restart the hosted site).
- [ ] `docker compose exec site bun run launch:check` prints "Ready to launch."
- [ ] `https://<site>/robots.txt` allows crawling and names the sitemap; a page's
      source has no `noindex` and its canonical starts with `SITE_URL`.
- [ ] Submit `https://<site>/sitemap.xml` to Google Search Console and Bing
      Webmaster Tools.

## Left for later

Not built for the launch, each its own piece of work:

- **Hosting.** Which host, its TLS and its proxy or CDN are the owner's
  choice. `compose.yaml` runs the site and Postgres with a restart policy, a
  read-only, unprivileged site container and loopback-only ports; a host in
  front of it adds TLS. A managed Postgres or a host-specific compose override
  (its own Postgres password) is part of that choice.
- **The alert on a failing Source** is the uptime monitor on `/health/sync`
  (section 5); the site sends no email itself.
- **Cisco's openVuln adapter**, once its API client is registered (roadmap 10a).
- **Feeds left out by their terms** (CERT/CC, MSRC RSS), once permission is
  given.
