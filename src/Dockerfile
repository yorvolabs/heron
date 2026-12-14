# ─── Stage: deps ──────────────────────────────────────────────────────────────
# Install all npm dependencies (layer-cached separately from source).
FROM node:22-bookworm-slim AS deps

WORKDIR /app

# Copy workspace manifests only — invalidates this layer only when deps change.
COPY package.json package-lock.json* ./
COPY packages/adapters/package.json  packages/adapters/package.json
COPY packages/cli/package.json       packages/cli/package.json
COPY packages/core/package.json      packages/core/package.json
COPY packages/engine/package.json    packages/engine/package.json
COPY packages/recipes/package.json   packages/recipes/package.json
COPY packages/reporter/package.json  packages/reporter/package.json

RUN npm ci

# ─── Stage: browsers ──────────────────────────────────────────────────────────
# Install Playwright system deps + Chromium on top of the deps stage.
FROM deps AS browsers

RUN npx playwright install chromium --with-deps

# ─── Stage: dev ───────────────────────────────────────────────────────────────
# Used by docker-compose for local development.
# Source is mounted as a volume — nothing is copied here.
FROM browsers AS dev

WORKDIR /app
CMD ["bash"]

# ─── Stage: build ─────────────────────────────────────────────────────────────
# Full build used in CI and for the production image.
FROM browsers AS build

COPY . .
RUN npm run build

# ─── Stage: production ────────────────────────────────────────────────────────
# Minimal image for shipping the CLI (npx / global install users).
FROM node:22-bookworm-slim AS production

WORKDIR /app

COPY --from=build /app/packages/recipes/dist   packages/recipes/dist
COPY --from=build /app/packages/adapters/dist  packages/adapters/dist
COPY --from=build /app/packages/engine/dist    packages/engine/dist
COPY --from=build /app/packages/core/dist      packages/core/dist
COPY --from=build /app/packages/reporter/dist  packages/reporter/dist
COPY --from=build /app/packages/cli/dist       packages/cli/dist
COPY --from=build /app/node_modules            node_modules
COPY --from=build /app/package.json            package.json

RUN npx playwright install chromium --with-deps

ENTRYPOINT ["node", "packages/cli/dist/index.js"]
