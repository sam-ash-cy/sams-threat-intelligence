# The web server image, used by `bun run site:up` to run the site locally in
# Docker, and later for hosting.
#
# Pinned by digest so every build uses the same Bun.
FROM oven/bun:1.5.0-slim@sha256:87bb0c95059d336a4f0eeb75385e4035a6027e7323ac0d91587c2fa83e44123d AS base
WORKDIR /app
COPY package.json bun.lock bunfig.toml tsconfig.base.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY packages/sync/package.json packages/sync/
COPY packages/testing/package.json packages/testing/

# Builds the website with the dev tools (Vite, Tailwind); only its
# output, apps/web/dist, goes into the final image.
FROM base AS website
RUN bun install --frozen-lockfile
COPY packages/core packages/core
COPY apps/web apps/web
RUN bun run web:build

FROM base

# Install dependencies from the manifests only, so Docker reuses this layer
# until a package.json or bun.lock changes. Dev tools are left out.
RUN bun install --frozen-lockfile --production

COPY packages packages
COPY apps/server apps/server
COPY catalog catalog
COPY --from=website /app/apps/web/dist apps/web/dist

# Run as the image's unprivileged user, never root.
USER bun

# Listen on every interface inside the container; compose.yaml publishes the
# port on the host's loopback address only.
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
EXPOSE 3000

# Migrations run before the server listens, so failures in the first 5 minutes do not
# count. Docker (since version 25) checks every 5 seconds until the first success, so
# `bun run site:up` does not wait longer than it must, and every 30 seconds after it.
HEALTHCHECK --interval=30s --timeout=3s --start-period=5m --retries=3 \
  CMD ["bun", "-e", "const r = await fetch('http://127.0.0.1:3000/health'); process.exit(r.ok ? 0 : 1)"]

# Seed every Catalog file into a new database only (applies migrations first):
# after that the database is the Catalog's source of truth. Then serve.
CMD ["sh", "-c", "bun packages/db/src/cli/load-catalog.ts --all --new-only && exec bun apps/server/src/start-server.ts"]
