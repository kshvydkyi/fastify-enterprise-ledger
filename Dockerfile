# syntax=docker/dockerfile:1

FROM node:24.11.1-alpine AS base
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

FROM deps AS build
COPY prisma.config.ts ./
COPY tsconfig.json ./
COPY scripts ./scripts
COPY src ./src
RUN npx prisma generate \
  && npm run build \
  && npm prune --omit=dev \
  && npm install --no-save prisma@7.8.0

FROM base AS runner
ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
COPY --from=build /app/dist ./dist
COPY --from=build /app/node_modules ./node_modules

EXPOSE 3000

CMD ["sh", "-c", "npx prisma db push && node dist/server.js"]
