# syntax=docker/dockerfile:1

ARG NODE_VERSION=22

# ---- base: Node + OpenSSL (needed by the Prisma query engine) ----
FROM node:${NODE_VERSION}-bookworm-slim AS base
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# ---- build: all deps, generate Prisma client, compile TypeScript ----
FROM base AS build
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN npm run build

# ---- migrate: one-off job that applies Prisma migrations ----
#   docker build --target migrate -t guest-service-migrate .
#   docker run --rm -e DATABASE_URL=... guest-service-migrate
FROM build AS migrate
CMD ["npx", "prisma", "migrate", "deploy"]

# ---- prod-deps: runtime deps only (prisma CLI is a devDependency) ----
FROM base AS prod-deps
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

# ---- runtime ----
FROM base AS runtime
ENV NODE_ENV=production \
    PORT=3001
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
# Generated Prisma client + query engine from the build stage
COPY --from=build --chown=node:node /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
USER node
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://localhost:'+(process.env.PORT||3001)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]
