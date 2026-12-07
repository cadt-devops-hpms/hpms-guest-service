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

# ---- migrate: optional one-off job (the runtime image also migrates on start) ----
#   docker build --target migrate -t guest-service-migrate .
#   docker run --rm -e DATABASE_URL=... guest-service-migrate
FROM build AS migrate
CMD ["npx", "prisma", "migrate", "deploy"]

# ---- prod-deps: runtime deps only (incl. the prisma CLI: the entrypoint migrates) ----
FROM base AS prod-deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
# Scripts must run: they download Prisma's engines and `postinstall` generates the client.
RUN npm ci --omit=dev && npm cache clean --force

# ---- runtime ----
FROM base AS runtime
ENV NODE_ENV=production \
    PORT=3001
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node prisma ./prisma
COPY --chown=node:node package.json docker-entrypoint.sh ./
USER node
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://localhost:'+(process.env.PORT||3001)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Applies pending migrations, then starts the app (guide §3.6).
ENTRYPOINT ["sh", "./docker-entrypoint.sh"]
