# Host on one Hetzner server behind Cloudflare

Status: Accepted. Decides the hosting left open by ADR-0055 and the launch checklist.

## Context

ADR-0055 and `docs/launch-checklist.md` left the host, its TLS and its proxy or CDN to the owner. The site is one Hono server and a Sync that runs for a long time on a schedule, with Postgres, all in `compose.yaml`. Its ports listen only on the machine itself (`127.0.0.1:3000` and `127.0.0.1:5432`). The site is treated as possibly commercial (launch checklist, section 1).

## Decision

- **Server:** one Hetzner Cloud CX22 (2 vCPU, 4 GB RAM, 40 GB disk) in Germany or Finland, running Ubuntu LTS, Docker and the existing `compose.yaml` unchanged. Postgres stays in its compose container. It listens only on loopback and the server has no other users, so its `sti:sti` login stays (launch checklist, section 2).
- **Domain:** registered with Cloudflare Registrar, which sells at cost and hides the owner's details in WHOIS for free.
- **DNS, TLS and CDN:** Cloudflare's free plan, with "Always Use HTTPS" on, HSTS on and the SSL mode Full (strict).
- **Getting traffic in:** a Cloudflare Tunnel. `cloudflared` runs on the server as a systemd service and forwards the site's hostname to `http://127.0.0.1:3000`. The server opens no web ports; its firewall allows only SSH. The hostname's "HTTP Host Header" setting stays empty, so the site gets the visitor's Host for the Admin's Origin check (a fallback for browsers that send no `Sec-Fetch-Site`; Cloudflare's docs do not state the default, so it is checked once after launch).
- **Visitor IP:** `TRUSTED_PROXY_IP_HEADER=CF-Connecting-IP`. The Tunnel is the only way in, so the header can be trusted (ADR-0029).
- **Admin:** a Cloudflare Access application (Zero Trust free plan) in front of `/admin` and `/api/admin`, as a second lock on top of the Admin password. It lists four paths, `admin`, `admin/*`, `api/admin` and `api/admin/*`: Cloudflare's docs say a wildcard path does not cover its parent and are silent on whether a bare path covers its sub-paths. URL normalization stays on with the Cloudflare type (not RFC 3986 only), so Access matches the path after backslashes become slashes, `%2e` and dot segments are resolved and repeated slashes are merged; Bun does the same before the site routes the request, so the site cannot tell those forms apart itself. The site refuses an Admin path reached only by percent-decoding (`/api/%61dmin`) or written in other letter case (`/API/admin`, `/ADMIN`), so with normalization on every path that reaches the Admin is one Access matched.
- **Off-host backups:** a Cloudflare R2 bucket in the EU jurisdiction, written by `rclone copy`, with a lifecycle rule that deletes dumps after 30 days (ADR-0055).
- **Uptime monitor:** a free external monitor (UptimeRobot or Better Stack) on `/health/sync` and `/health` every 5 minutes, alerting the Admin by email.
- **SSH:** keys only, with password login off and root login off or key-only. Optionally reached only over Tailscale, so port 22 is closed too.

## Considered options

- **Vercel.** Rejected: its functions time out, so the long Sync cannot run there. It has no Postgres of its own, it does not run Docker Compose, and its free plan is for non-commercial use only.
- **Cloudflare Workers, Pages or Containers.** Rejected: no long-running process with Postgres beside it. Containers are paid and would still need a database elsewhere.
- **Fly.io, Railway or Render.** Rejected for now: about £15–30 a month with Postgres, and the long Syncs fit less well. Worth another look if running a server becomes a burden.
- **DigitalOcean, Akamai (Linode), Vultr or AWS Lightsail.** Work the same way, at about 4 times Hetzner's price for the same server.
- **Oracle Cloud's free ARM servers.** Rejected: accounts are known to be cut off without warning, and the image would need an arm64 build.
- **A managed Postgres.** Rejected at this size: £15 a month or more, while the compose container and the R2 backups cover it.
- **Opening ports 80 and 443 with a proxy on the server.** Rejected: the Tunnel needs no open ports, and TLS certificates are Cloudflare's job.

## Consequences

The site costs about €4–5 a month for the server, plus the domain each year. Everything else is on free plans. The host is one machine, so a Hetzner outage takes the site down until it is back or restored from R2 onto a new server; the quarterly restore test (ADR-0055) proves that path. Prices were noted from memory on 2026-12-25 and are checked again before buying.
