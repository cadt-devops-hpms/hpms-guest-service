# Guest Service API

REST API for guest profiles and the loyalty points ledger in HPMS.

- **Base URL (local):** `http://localhost:3001`
- **Interactive docs:** `http://localhost:3001/guests/docs` (Swagger UI)
- **OpenAPI JSON:** `http://localhost:3001/guests/docs-json`
- **Format:** JSON in, JSON out (`Content-Type: application/json`)

All examples below are real responses captured from the running service.

## Quick start

```bash
# Register a guest
curl -X POST http://localhost:3001/guests \
  -H 'Content-Type: application/json' \
  -d '{"fullName":"Ada Lovelace","email":"ada@example.com"}'

# Look them up
curl http://localhost:3001/guests/<id>
```

## Endpoints at a glance

| Method | Path | Purpose | Success |
|---|---|---|---|
| `POST` | [`/guests`](#create-a-guest) | Register a guest | `201` |
| `GET` | [`/guests`](#list-guests) | List / search guests | `200` |
| `GET` | [`/guests/{id}`](#get-a-guest) | Get one guest | `200` |
| `PATCH` | [`/guests/{id}`](#update-a-guest) | Update profile fields | `200` |
| `GET` | [`/guests/{id}/loyalty`](#get-loyalty-ledger) | Balance, tier and transaction history | `200` |
| `POST` | [`/guests/{id}/loyalty/redeem`](#redeem-points) | Spend loyalty points | `200` |
| `GET` | [`/health`](#health-check) | Liveness + database check | `200` |

---

## Conventions

### Authentication

Swagger declares an `x-api-key` header, but **this service does not check it**. The
API gateway in front of it enforces the key. When you call the service directly (e.g. locally),
no key is needed.

### Correlation ID

Send an `x-request-id` header to trace a request across services. If you don't send one,
the service generates a UUID. Either way it is:

- echoed back in the `x-request-id` response header,
- included as `correlationId` in every error body,
- attached to every log line for that request.

### Validation

- Unknown fields in a body **or** query string are rejected with `400`
  (e.g. sending `tier` in a `PATCH`).
- String fields are trimmed. `email` is also lowercased before it is stored or compared.
- Path `{id}` must be a UUID, otherwise `400 Validation failed (uuid is expected)`.

### Pagination

List endpoints take `page` (1-based) and `limit`, and return them along with `total`
(the total number of matching items). Results are ordered **newest first**.

```json
{ "data": [ ... ], "page": 1, "limit": 20, "total": 57 }
```

### Errors

Every error uses the same shape:

```json
{
  "statusCode": 404,
  "message": "Guest 00000000-0000-4000-8000-000000000000 not found",
  "error": "Not Found",
  "correlationId": "demo-123",
  "path": "/guests/00000000-0000-4000-8000-000000000000",
  "timestamp": "2026-12-02T08:56:48.992Z"
}
```

`message` is a **string**, or an **array of strings** for validation errors:

```json
{
  "statusCode": 400,
  "message": [
    "property tier should not exist",
    "fullName must be longer than or equal to 2 characters",
    "email must be an email"
  ],
  "error": "Bad Request",
  "correlationId": "demo-123",
  "path": "/guests",
  "timestamp": "2026-12-02T08:56:48.947Z"
}
```

| Status | When |
|---|---|
| `400` | Validation failed: bad body, query, or non-UUID `id` |
| `404` | Guest does not exist |
| `409` | Email already registered to another guest |
| `422` | Not enough loyalty points to redeem |
| `500` | Unexpected server error (`"Internal server error"`, details only in logs) |
| `503` | `/health` only: database unreachable |

### Rate limits

None at the service level; apply them at the gateway.

---

## Guests

### Create a guest

`POST /guests` registers a new guest. New guests start at tier `BRONZE` with 0 points.

**Body**

| Field | Type | Required | Rules |
|---|---|---|---|
| `fullName` | string | yes | 2–100 chars |
| `email` | string | yes | Valid email; stored lowercase; must be unique |
| `phone` | string | no | 7–20 digits/spaces, optional leading `+` |
| `passportOrIdNumber` | string | no | Max 30 chars. Stored, but **never returned** (see `passportMasked`) |

```bash
curl -X POST http://localhost:3001/guests \
  -H 'Content-Type: application/json' \
  -d '{
    "fullName": "Ada Lovelace",
    "email": "Ada@Example.com",
    "phone": "+40 712 345 678",
    "passportOrIdNumber": "X1234567"
  }'
```

**`201 Created`**: a [Guest](#guest)

```json
{
  "id": "0308d529-8e6c-46d5-b9af-5ce122a80005",
  "fullName": "Ada Lovelace",
  "email": "ada@example.com",
  "phone": "+40 712 345 678",
  "passportMasked": "****4567",
  "tier": "BRONZE",
  "loyaltyPointsBalance": 0,
  "lifetimePoints": 0,
  "createdAt": "2026-12-02T08:56:48.893Z",
  "updatedAt": "2026-12-02T08:56:48.893Z"
}
```

**Errors:** `400` validation · `409` `"Email already registered"`

---

### List guests

`GET /guests` returns a page of guests, newest first, with an optional search.

**Query**

| Param | Type | Default | Rules |
|---|---|---|---|
| `search` | string | none | Case-insensitive substring match on `fullName` **or** `email`; max 100 chars |
| `page` | integer | `1` | ≥ 1 |
| `limit` | integer | `20` | 1–100 |

```bash
curl 'http://localhost:3001/guests?search=ada&page=1&limit=20'
```

**`200 OK`**

```json
{
  "data": [
    {
      "id": "0308d529-8e6c-46d5-b9af-5ce122a80005",
      "fullName": "Ada Lovelace",
      "email": "ada@example.com",
      "phone": "+40 712 345 678",
      "passportMasked": "****4567",
      "tier": "BRONZE",
      "loyaltyPointsBalance": 0,
      "lifetimePoints": 0,
      "createdAt": "2026-12-02T08:56:48.893Z",
      "updatedAt": "2026-12-02T08:56:48.893Z"
    }
  ],
  "page": 1,
  "limit": 20,
  "total": 1
}
```

**Errors:** `400` validation

---

### Get a guest

`GET /guests/{id}`

```bash
curl http://localhost:3001/guests/0308d529-8e6c-46d5-b9af-5ce122a80005
```

**`200 OK`**: a [Guest](#guest)

**Errors:** `400` non-UUID id · `404` `"Guest {id} not found"`

---

### Update a guest

`PATCH /guests/{id}` changes only the fields you send.

**Body:** any subset of the [create](#create-a-guest) fields, with the same rules.

- `phone` and `passportOrIdNumber` can be cleared by sending `null`.
- `fullName` and `email` cannot be cleared; `null` is ignored.
- `tier`, `loyaltyPointsBalance` and `lifetimePoints` **cannot** be set here (`400`).
  Only the loyalty ledger changes them.

```bash
curl -X PATCH http://localhost:3001/guests/0308d529-8e6c-46d5-b9af-5ce122a80005 \
  -H 'Content-Type: application/json' \
  -d '{"phone":"+40 700 000 000"}'
```

**`200 OK`**: the updated [Guest](#guest)

```json
{
  "id": "0308d529-8e6c-46d5-b9af-5ce122a80005",
  "fullName": "Ada Lovelace",
  "email": "ada@example.com",
  "phone": "+40 700 000 000",
  "passportMasked": "****4567",
  "tier": "BRONZE",
  "loyaltyPointsBalance": 0,
  "lifetimePoints": 0,
  "createdAt": "2026-12-02T08:56:48.893Z",
  "updatedAt": "2026-12-02T08:56:49.015Z"
}
```

**Errors:** `400` validation · `404` guest not found · `409` `"Email already registered"`

---

## Loyalty

### Get loyalty ledger

`GET /guests/{id}/loyalty` returns the guest's current balance and tier, plus a page of
their points transactions, newest first.

**Query**

| Param | Type | Default | Rules |
|---|---|---|---|
| `page` | integer | `1` | ≥ 1 |
| `limit` | integer | `50` | 1–100 |

```bash
curl 'http://localhost:3001/guests/0308d529-8e6c-46d5-b9af-5ce122a80005/loyalty?page=1&limit=50'
```

**`200 OK`**

```json
{
  "guestId": "0308d529-8e6c-46d5-b9af-5ce122a80005",
  "tier": "SILVER",
  "loyaltyPointsBalance": 700,
  "lifetimePoints": 1200,
  "transactions": [
    {
      "id": "f68112a8-0665-4731-a405-dea42ad7f4c0",
      "pointsDelta": -500,
      "reason": "REDEEMED",
      "reservationId": null,
      "createdAt": "2026-12-02T08:56:49.082Z"
    },
    {
      "id": "b7bd07bc-5953-4c06-9295-d494be883ec2",
      "pointsDelta": 1200,
      "reason": "STAY_COMPLETED",
      "reservationId": "3f1c2a9e-8b7d-4e6f-9a01-2b3c4d5e6f70",
      "createdAt": "2026-12-02T08:56:49.058Z"
    }
  ],
  "page": 1,
  "limit": 50,
  "total": 2
}
```

**Errors:** `400` validation · `404` guest not found

---

### Redeem points

`POST /guests/{id}/loyalty/redeem` spends points from the guest's balance and records a
`REDEEMED` transaction.

Redemption is atomic: the balance check and the deduction happen in one database update,
so two concurrent redemptions can never take the balance below zero. Redeeming does **not**
lower `lifetimePoints` or the tier.

**Body**

| Field | Type | Required | Rules |
|---|---|---|---|
| `points` | integer | yes | 1–100,000 |
| `reservationId` | string (UUID) | no | Reservation the points are spent on |

```bash
curl -X POST http://localhost:3001/guests/0308d529-8e6c-46d5-b9af-5ce122a80005/loyalty/redeem \
  -H 'Content-Type: application/json' \
  -H 'x-request-id: demo-123' \
  -d '{"points":500}'
```

**`200 OK`**

```json
{
  "guestId": "0308d529-8e6c-46d5-b9af-5ce122a80005",
  "redeemed": 500,
  "loyaltyPointsBalance": 700,
  "transactionId": "f68112a8-0665-4731-a405-dea42ad7f4c0"
}
```

**Errors:** `400` validation · `404` guest not found · `422` not enough points:

```json
{
  "statusCode": 422,
  "message": "Not enough loyalty points",
  "error": "Unprocessable Entity",
  "correlationId": "demo-123",
  "path": "/guests/0308d529-8e6c-46d5-b9af-5ce122a80005/loyalty/redeem",
  "timestamp": "2026-12-02T08:56:49.039Z"
}
```

---

## Health

### Health check

`GET /health` checks that the service is up and can reach Postgres. Requests to it are
not logged.

```bash
curl http://localhost:3001/health
```

**`200 OK`**

```json
{
  "status": "ok",
  "info": { "database": { "status": "up" } },
  "error": {},
  "details": { "database": { "status": "up" } }
}
```

**`503 Service Unavailable`**: the database is unreachable. Same shape, `"status": "error"`,
with the failing check under `error`.

---

## Data models

### Guest

| Field | Type | Notes |
|---|---|---|
| `id` | string (UUID) | Generated by the service |
| `fullName` | string | |
| `email` | string | Lowercase, unique |
| `phone` | string \| null | |
| `passportMasked` | string \| null | `****` + last 4 chars. The full number is never returned |
| `tier` | [Tier](#tier) | Derived from `lifetimePoints`; read-only |
| `loyaltyPointsBalance` | integer | Points available to spend; never negative |
| `lifetimePoints` | integer | Total points ever earned; never decreases |
| `createdAt` | string (ISO 8601) | |
| `updatedAt` | string (ISO 8601) | |

### LoyaltyTransaction

| Field | Type | Notes |
|---|---|---|
| `id` | string (UUID) | |
| `pointsDelta` | integer | Positive = earned, negative = spent |
| `reason` | [LoyaltyReason](#loyaltyreason) | |
| `reservationId` | string (UUID) \| null | |
| `createdAt` | string (ISO 8601) | |

### Tier

Based on `lifetimePoints`, so redeeming points never drops a guest's tier.

| Tier | Lifetime points |
|---|---|
| `BRONZE` | 0 – 999 |
| `SILVER` | 1,000 – 4,999 |
| `GOLD` | 5,000 – 14,999 |
| `PLATINUM` | 15,000+ |

### LoyaltyReason

| Value | Meaning |
|---|---|
| `STAY_COMPLETED` | Earned from a completed stay: `floor(totalAmount)` points |
| `REDEEMED` | Spent via [`/loyalty/redeem`](#redeem-points) |
| `BONUS` | Reserved for promotional credits |
| `ADJUSTMENT` | Reserved for manual corrections |

> **How points are earned:** stay points are credited when a guest checks out, via the
> `reservation.checked_out` event (sent by reservation-service to `POST /events`): 1 point per 1 USD of
> `totalAmount`, rounded down. There is no HTTP endpoint for crediting points. Each event, and
> each reservation, is credited at most once.
