# The web server image, used by `bun run site:up` to run the site locally in
# Docker, and later for hosting (ADR-0001, ADR-0019).
#
# Pinned by digest so every build uses the same Bun (ADR-0022).
FROM oven/bun:1.5.0-slim@sha256:87bb0c95059d336a4f0eeb75385e4035a6027e7323ac0d91587c2fa83e44123d

WORKDIR /app

# Install dependencies first, from the manifests only, so Docker reuses this
# layer until a package.json or bun.lock changes. Dev tools are left out.
COPY package.json bun.lock bunfig.toml tsconfig.base.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY packages/sync/package.json packages/sync/
COPY packages/testing/package.json packages/testing/
RUN bun install --frozen-lockfile --production

COPY packages packages
COPY apps/server apps/server
COPY catalog catalog

# Run as the image's unprivileged user, never root (ADR-0022).
USER bun

# Listen on every interface inside the container; compose.yaml publishes the
# port on the host's loopback address only.
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
EXPOSE 3000

HEALTHCHECK --interval=5s --timeout=3s --retries=20 \
  CMD ["bun", "-e", "const r = await fetch('http://127.0.0.1:3000/health'); process.exit(r.ok ? 0 : 1)"]

# Load the starter Catalog (applies migrations first; safe to repeat), then serve.
CMD ["sh", "-c", "bun packages/db/src/cli/load-catalog.ts && exec bun apps/server/src/start-server.ts"]
