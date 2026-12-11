# =============================================================================
# StatusGuard — production image
#
# Multi-stage: compile in `builder`, ship a lean runtime image.
# Build:  docker build -t statusguard .
# Run:    docker run -p 3000:3000 -e SESSION_SECRET=... statusguard
# =============================================================================

FROM node:22-slim AS builder

# openssl  -> required by the Prisma engine at runtime
# python3/make/g++ -> fallback if better-sqlite3 has no prebuilt binary
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      openssl ca-certificates python3 make g++ \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Dependencies first so this layer is cached across source changes.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Emit the Prisma client into src/generated/prisma (seed.ts imports it).
RUN npx prisma generate

RUN npm run build

# Never ship local development data.
RUN rm -f prisma/dev.db prisma/dev.db-wal prisma/dev.db-shm


FROM node:22-slim AS runner

RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
# Defaults so a bare `docker run` still boots; override both in production.
ENV DATABASE_URL="file:/data/prisma/dev.db"
ENV SESSION_SECRET="replace-me-override-SESSION_SECRET-in-production-32b"

COPY --from=builder /app/package.json /app/package-lock.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/next.config.ts ./next.config.ts
COPY --from=builder /app/tsconfig.json ./tsconfig.json
COPY --from=builder /app/prisma.config.ts ./prisma.config.ts
COPY --from=builder /app/prisma ./prisma
# Generated client — required only when SEED_ON_START=true.
COPY --from=builder /app/src/generated ./src/generated

COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

EXPOSE 3000

ENTRYPOINT ["docker-entrypoint.sh"]
