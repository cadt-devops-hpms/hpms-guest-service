# hpms-guest-service

Guest profiles and the loyalty ledger for the HPMS (Hotel Property Management System).
NestJS 11 · Prisma 6 · PostgreSQL 16+.

## Live deployment

Deployed on [Render](https://render.com) (free plan, Singapore) with its own [Neon](https://neon.tech) PostgreSQL database.

| | URL |
|---|---|
| API | https://hpms-guest-service.onrender.com/guests |
| Swagger UI (docs) | https://hpms-guest-service.onrender.com/guests/docs |
| OpenAPI JSON | https://hpms-guest-service.onrender.com/guests/docs-json |
| Health | https://hpms-guest-service.onrender.com/health |

Free Render services sleep after 15 idle minutes, so the first request can take about a minute. Writes (`POST`, `PATCH`) need the `X-Api-Key` header.

## Endpoints

Full reference with request/response examples: **[API_REFERENCE.md](API_REFERENCE.md)**.

Swagger UI: `http://localhost:3001/guests/docs` (OpenAPI JSON at `/guests/docs-json`).
The `x-api-key` header is checked by Caddy under Docker Compose, and by the service itself when
`API_KEY` is set (Render).

| Method | Path | Success | Errors |
|---|---|---|---|
| `POST` | `/guests` | 201 `GuestResponse` | 400, 409 email already registered |
| `GET` | `/guests?search=&page=1&limit=20` | 200 `{ data, page, limit, total }`, newest first | 400 |
| `GET` | `/guests/:id` | 200 `GuestResponse` | 400, 404 |
| `PATCH` | `/guests/:id` | 200 `GuestResponse` | 400 (incl. `tier` / point fields), 404, 409 |
| `GET` | `/guests/:id/loyalty?page=1&limit=50` | 200 balance, tier and ledger page, newest first | 400, 404 |
| `POST` | `/guests/:id/loyalty/redeem` | 200 `{ guestId, redeemed, loyaltyPointsBalance, transactionId }` | 400, 404, 422 `Not enough loyalty points` |
| `GET` | `/health` | 200 terminus result | 503 database down |
| `GET` | `/metrics` | 200 Prometheus text (`http_requests_total`, `http_request_duration_seconds`, process metrics) | — |

`GuestResponse` never contains the raw passport/ID number, only `passportMasked` (`****` + last 4).

Every error has the shape
`{ statusCode, message, error?, correlationId, path, timestamp }`.
`correlationId` is the request's `x-request-id` header (generated if missing) and is echoed
on the response and on every JSON log line.

### Loyalty rules

- **Redemption** is one conditional `UPDATE ... WHERE balance >= points` inside a transaction,
  so concurrent redemptions can't overdraw. A DB `CHECK (loyaltyPointsBalance >= 0)` backs it up.
- **`LoyaltyService.creditStay()`** credits `floor(totalAmount)` points per completed stay,
  is idempotent per `eventId` (`ProcessedEvent` table) and recomputes the tier:
  SILVER ≥ 1,000, GOLD ≥ 5,000, PLATINUM ≥ 15,000 lifetime points.
  `CheckoutConsumer` (`src/loyalty/checkout.consumer.ts`) calls it for every `reservation.checked_out`
  event that reservation-service sends to `POST /events` (`src/loyalty/events.controller.ts`,
  hidden from Swagger). Duplicates (same `eventId` or same reservation) and unknown guests are
  logged and answer 200. DB errors answer 500, and reservation-service retries (3 attempts).
  Under Docker Compose only the other containers can reach `/events` (Caddy has no route for it);
  on Render it needs `X-Api-Key` like every write.
- `PATCH` never changes tier or points; only the ledger does.

## Environment

| Variable | Example | Purpose |
|---|---|---|
| `SERVICE_NAME` | `guest-service` | `service` field on every log line |
| `PORT` | `3001` | HTTP port |
| `DOCS_PREFIX` | `guests` | Swagger served at `/${DOCS_PREFIX}/docs` |
| `DATABASE_URL` | `postgresql://guest_user:change-me@localhost:5435/guest_db` | Postgres connection |
| `TEST_DATABASE_URL` | `postgresql://guest_user:change-me@localhost:5435/guest_db_test` | Optional. If set, integration tests use it instead of `DATABASE_URL` |
| `LOG_LEVEL` | `info` | Optional pino level (tests default to `silent`) |

Copy `.env.example` to `.env`. The app and the tests load `.env` automatically; real
environment variables take precedence.

## Running locally

```bash
docker compose up -d --wait    # Postgres 16 on :5435 (guest_db + guest_db_test)
npm install
npx prisma migrate deploy      # or: npx prisma migrate dev
npm run start:dev              # http://localhost:3001/guests/docs
```

## Tests

```bash
npm test                       # unit tests (Prisma mocked)
npm run test:integration       # integration tests against a real Postgres
npm run lint
npx tsc --noEmit
```

The integration tests **truncate all tables before each test**. Point them at a separate
database:

```bash
createdb -O guest_user guest_db_test   # skip if using docker compose (created automatically)
DATABASE_URL=postgresql://guest_user:change-me@localhost:5435/guest_db_test npx prisma migrate deploy
echo 'TEST_DATABASE_URL=postgresql://guest_user:change-me@localhost:5435/guest_db_test' >> .env
```

If `TEST_DATABASE_URL` is set, the suite refuses to run against any other database.
Without it, the tests use `DATABASE_URL` (fine in CI with a throwaway Postgres).

## Docker and CI

```bash
docker build -t hpms-guest-service .
```

`docker-entrypoint.sh` runs `prisma migrate deploy` and then starts the app, so every deploy
migrates first (guide §3.6). That's why `prisma` is a runtime dependency. The `migrate` build target
still exists if you want to run migrations as a one-off job.

CI (`.github/workflows/ci.yml`) runs lint, tsc, unit tests, migrations and integration tests on every
PR. On `main` it pushes `<DOCKERHUB_NAMESPACE>/hpms-guest-service:<sha>` and `:latest` to Docker Hub
and sends `service-released` to `hpms-infra`, which deploys that SHA (guide §10). Needed: org secrets
`DOCKERHUB_USERNAME`, `DOCKERHUB_TOKEN`, `INFRA_DISPATCH_TOKEN` and org variable `DOCKERHUB_NAMESPACE`.
