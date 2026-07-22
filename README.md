# Fastify Enterprise Ledger

High-throughput event ingestion ledger for CRM activity streams. Accepts validated events over HTTP, buffers them in memory for batch persistence, and guarantees idempotent delivery per tenant.

## Tech Stack

| Layer | Technology |
| --- | --- |
| Runtime | Node.js **24.11.1** |
| HTTP | **Fastify v5** |
| ORM | **Prisma 7** |
| Database | **PostgreSQL 16** |
| Validation | **Zod** + `fastify-type-provider-zod` |
| Containerization | **Docker** / Docker Compose |
| Testing | **Vitest** + `fastify.inject()` |

## Architecture & Key Features

### In-Memory Event Batcher

Events accepted at `POST /v1/events` are queued in an in-process buffer and flushed to PostgreSQL via `createMany` when either the batch size threshold or a debounce timeout is reached. This decouples HTTP response latency from database write throughput.

Configurable via environment variables:

- `EVENT_BATCH_MAX_SIZE` (default `1000`)
- `EVENT_BATCH_TIMEOUT_MS` (default `500`)

### Atomic Idempotency & In-Flight Locking

The idempotency plugin enforces deduplication on the compound key **`[tenantId, idempotencyKey]`**. Concurrent duplicate requests receive `409 Conflict` while the original is in flight; completed duplicates replay the stored response.

### OpenAPI / Swagger Documentation

Interactive API docs are served at **`/documentation`**, generated from Zod route schemas.

### Graceful Shutdown & Memory Drainage

On `SIGINT` / `SIGTERM`, the server closes Fastify hooks, drains the event batcher to PostgreSQL, and exits cleanly—no in-memory events are lost on process termination.

## Prerequisites

- **Node.js 24.11.1** — run `source scripts/use-node-24.sh` before npm commands (uses nvm/fnm when available).
- **Docker** (optional, for Postgres and full stack).
- Copy `.env.example` → `.env` and `.env.test.example` → `.env.test`.

## Quickstart (Docker)

```bash
cp .env.example .env
# Edit POSTGRES_PASSWORD and DATABASE_URL as needed

docker compose up --build
```

Services:

| Service | URL / port |
| --- | --- |
| API | `http://localhost:3000` |
| Swagger UI | `http://localhost:3000/documentation` |
| Postgres (dev) | `localhost:5432` |
| Postgres (test) | `localhost:15433` |

The API container runs `prisma db push` on startup, then serves compiled output from `dist/`.

## Quickstart (Local Development)

```bash
source scripts/use-node-24.sh
npm ci
npx prisma generate
npx prisma migrate dev

docker compose up -d postgres test-db   # databases only
npm run dev                             # tsx watch on src/server.ts
```

## Testing

Ensure the test database is running (`docker compose up -d test-db`), then:

```bash
source scripts/use-node-24.sh
npm test
```

Additional scripts:

```bash
npm run typecheck      # tsc --noEmit (includes tests)
npm run build          # compile to dist/
npm run check:swagger  # build + verify OpenAPI spec
```

## API Overview

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Liveness check |
| `POST` | `/v1/events` | Ingest a CRM ledger event (202 Accepted) |

Required headers for idempotent ingestion: `x-tenant-id`, `x-idempotency-key` (or equivalent body fields as defined in the route schema).

## Project Layout

```
src/
  plugins/     # Global infra (Prisma, Zod/Swagger, batcher, idempotency)
  routes/      # HTTP handlers + Zod schemas
  utils/       # Pure utilities (EventBatcher)
test/          # Vitest integration & unit tests
prisma/        # Schema and migrations
```
