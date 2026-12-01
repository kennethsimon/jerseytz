# syntax=docker/dockerfile:1.7

# ==============================================================================
# Stage 1: Base Node 22 LTS + Pinned pnpm
# ==============================================================================
FROM node:22.18-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@12.23.0 --activate
WORKDIR /workspace

# ==============================================================================
# Stage 2: Deterministic Workspace Dependency Installation
# ==============================================================================
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/contracts/package.json ./packages/contracts/package.json
COPY packages/domain/package.json ./packages/domain/package.json
COPY packages/config/package.json ./packages/config/package.json
COPY packages/api-client/package.json ./packages/api-client/package.json
COPY packages/dev-persistence/package.json ./packages/dev-persistence/package.json
COPY apps/storefront/package.json ./apps/storefront/package.json
COPY apps/admin/package.json ./apps/admin/package.json
COPY apps/api/package.json ./apps/api/package.json

RUN pnpm install --frozen-lockfile

# ==============================================================================
# Stage 3: Build Shared Packages, Prisma Client & NestJS Production Bundle
# ==============================================================================
FROM deps AS builder
COPY packages/contracts ./packages/contracts
COPY packages/domain ./packages/domain
COPY packages/config ./packages/config
COPY apps/api ./apps/api

RUN pnpm --filter @jerseytz/contracts build \
  && pnpm --filter @jerseytz/domain build \
  && pnpm --filter @jerseytz/config build \
  && pnpm --filter @jerseytz/api db:generate \
  && pnpm --filter @jerseytz/api build

RUN pnpm --filter @jerseytz/api --prod deploy /opt/jerseytz-api \
  && cp -R /workspace/apps/api/dist /opt/jerseytz-api/dist \
  && cp -R /workspace/apps/api/prisma /opt/jerseytz-api/prisma

# Re-generate Prisma client inside the isolated deployed runtime node_modules
WORKDIR /opt/jerseytz-api
RUN /workspace/node_modules/.bin/prisma generate --schema=./prisma/schema.prisma

# ==============================================================================
# Stage 4: Minimal Non-Root Production Runtime
# Note: Database migrations MUST run as a dedicated pre-deploy release step
# (`npx prisma migrate deploy`), NEVER automatically inside replica startup.
# ==============================================================================
FROM node:22.18-alpine AS runner
RUN apk add --no-cache dumb-init openssl

ENV NODE_ENV=production
ENV API_HOST=0.0.0.0
ENV API_PORT=3002

WORKDIR /app
COPY --from=builder --chown=node:node /opt/jerseytz-api/package.json ./package.json
COPY --from=builder --chown=node:node /opt/jerseytz-api/node_modules ./node_modules
COPY --from=builder --chown=node:node /opt/jerseytz-api/dist ./dist
COPY --from=builder --chown=node:node /opt/jerseytz-api/prisma ./prisma

USER node
EXPOSE 3002

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.API_PORT || 3002) + '/api/v1/health/live').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "dist/main.js"]
