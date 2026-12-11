# StatusGuard — Verified Delivery Status

**Eliminating wrong status codes at the source.**

StatusGuard is a delivery-status integrity platform that eliminates wrong
status codes at the source. Instead of trusting an
associate's tap, every status update is pushed through a **validation pipeline
before it is applied**. Updates that fail are not silently written — they are
held for review or blocked outright, raised as an exception, and streamed
instantly to an operations console.

```
Rider taps "Delivered"
        │
        ▼
┌──────────────────────────────────────────────┐
│  Validation pipeline (7 checks, pure fn)     │
│  device · geofence · time · dup · velocity   │
│  · proof-of-delivery · consignee OTP         │
└──────────────────────────────────────────────┘
        │
   ┌────┴─────┬──────────────┐
   ▼          ▼              ▼
ACCEPTED    REVIEW         BLOCKED
 applied    held for      never applied
            supervisor    + exception
   │          │              │
   └──────────┴──────┬───────┘
                     ▼
        Live SSE feed → Ops console
        Customer chatbot confirmation
        Audit trail + analytics
```

---

## Table of contents

- [Why this exists](#why-this-exists)
- [Quick start](#quick-start)
- [Demo credentials](#demo-credentials)
- [The validation pipeline](#the-validation-pipeline)
- [Architecture](#architecture)
- [Routes and roles](#routes-and-roles)
- [API reference](#api-reference)
- [Security model](#security-model)
- [Real-time design](#real-time-design)
- [Data model](#data-model)
- [Deployment](#deployment)
- [Known limitations](#known-limitations)
- [Project structure](#project-structure)

---

## Why this exists

A wrong `DELIVERED` or `UNDELIVERED` code is not a cosmetic bug. It triggers
false COD reconciliation, false "out for delivery" loops, customer distrust and
manual reconciliation work. The root cause is that status codes are **free text
written straight to the database** by whoever holds the device.

StatusGuard changes the contract: a status code is a *claim*, and a claim must
be **evidenced**. Every update carries GPS, a timestamp, a device fingerprint
and proof of delivery, and must survive a deterministic pipeline before it can
become the truth.

| | Before | With StatusGuard |
|---|---|---|
| Status write | Trusted unconditionally | Validated, then applied |
| Far-away scan | Silently recorded as delivered | **BLOCKED** + exception |
| No proof of delivery | Recorded anyway | Held for review |
| Wrong consignee OTP | Recorded anyway | **BLOCKED** |
| Who did what | Unknown | Immutable audit log |
| Finding out | Customer complaint | Live alert in the ops console |

---

## Quick start

**Prerequisites:** Node.js 20+ and npm.

```bash
npm install
npm run db:setup      # apply migrations + seed demo data
npm run dev           # http://localhost:3000
```

Production build:

```bash
npm run build
npm start
```

| Script | Purpose |
|---|---|
| `npm run dev` | Development server (Turbopack) |
| `npm run build` / `npm start` | Production build / serve |
| `npm run db:setup` | `migrate deploy` + seed (idempotent) |
| `npm run db:migrate` | Create/apply a new migration |
| `npm run db:seed` | Reset and reseed demo data |
| `npm run db:studio` | Prisma Studio data browser |
| `npm run lint` | ESLint |

> **Reseeding invalidates demo logins** — admin sessions and rider cookies live
> in the database, so sign in again after `npm run db:seed`.

---

## Demo credentials

| Role | URL | Credentials |
|---|---|---|
| Operations admin | `/login` | `admin` / `StatusGuard@2026` |
| Rider (associate) | `/rider` | `BD-1001` … `BD-1005` / PIN `1234` |
| Customer | `/confirm/<trackingId>` | no login — shareable link |

Suggested demo riders: **BD-1005** (low reliability score, blocked-scan demo)
and **BD-1001** (clean happy-path demo). The OTP for each shipment is shown as
a demo hint inside the rider console.

---

## The validation pipeline

`src/lib/pipeline.ts` is a **pure function** — no I/O, no database, fully
deterministic (server time is injected) so it is trivially unit-testable.

| # | Check | Rule | Severity |
|---|---|---|---|
| 1 | Device authentication | Fingerprint must equal the fingerprint enrolled for the rider | block |
| 2 | Geofence | ≤ 100 m accept · ≤ 500 m review · > 500 m block | info / review / block |
| 3 | Timestamp sanity | Not > 5 min in the future, not > 30 min stale (anti-replay) | block |
| 4 | Duplicate scan | Same status < 60 s and < 30 m after the previous scan | block |
| 5 | Travel velocity | Implied speed ≤ 30 m/s (108 km/h) between scans | block |
| 6 | Proof of delivery | `DELIVERED` requires a photo **or** an OTP | review |
| 7 | Consignee OTP | Mismatch → block · missing → review | block / review |

**Verdicts**

- `ACCEPTED` — every check passed → the status is applied.
- `REVIEW` — nothing dangerous, but evidence is incomplete → **not applied**.
  Raised as an exception and queued for a supervisor.
- `BLOCKED` — a security-relevant check failed → never applied, exception
  raised at severity ≥ 70.

**Anomaly score (0–100)** — failed checks accumulate a weighted score, so
operators can rank the queue:

| Check | Weight |
|---|---|
| Geofence | 35 |
| Device authentication | 30 |
| Consignee OTP | 25 |
| Travel velocity | 20 |
| Timestamp sanity | 15 |
| Duplicate scan | 15 |
| Proof of delivery | 10 |

---

## Architecture

```mermaid
flowchart TB
    subgraph Clients
        R[Rider portal<br/>/rider]
        A[Ops console<br/>/user]
        C[Customer chatbot<br/>/confirm/trackingId]
    end

    subgraph Next["Next.js 16 (App Router)"]
        SR[Server components<br/>streamed via Suspense]
        API[Route handlers]
        SSE["/api/events<br/>Server-Sent Events"]
    end

    subgraph Core["Validation core"]
        P[pipeline.ts<br/>pure function]
        SC[schemas.ts<br/>Zod]
        AU[audit.ts]
    end

    subgraph Data
        DB[(SQLite + Prisma 7)]
        BUS[(in-process<br/>pub/sub bus)]
    end

    R -- "POST /api/status" --> API
    C -- "POST /api/confirm" --> API
    A -- "PATCH /api/exceptions/:id" --> API
    API --> SC --> P
    P -->|verdict| API
    API --> DB
    API --> AU
    API --> BUS
    BUS --> SSE
    SSE -->|live alerts| A
    SR --> DB
    A -.->|router.refresh on event| SR
```

**Stack:** Next.js 16.5.1 (App Router, Turbopack, Cache Components/PPR) ·
React 19.3 · Prisma 7 + `better-sqlite3` · Tailwind CSS 4 · Recharts ·
Leaflet / react-leaflet · Zod 4 · bcryptjs.

---

## Routes and roles

| Route | Role | Notes |
|---|---|---|
| `/` | public | Product overview |
| `/login` | public | User sign-in (operations console) |
| `/user` | admin | Overview: KPIs, live Leaflet map, priority exceptions |
| `/user/exceptions` | admin | Severity-ranked queue — resolve / escalate / note |
| `/user/shipments` | admin | Search, filter, per-shipment status timeline |
| `/user/analytics` | admin | 7-day verdict trend, associate performance, status mix, exception causes |
| `/user/audit` | admin | Immutable audit trail with before/after diffs |
| `/rider` | rider | Portal home — sign-in, route list, assigned/delivered/reliability stats |
| `/rider/scan/[id]` | rider | Doorstep scan — GPS capture, photo/OTP, 7-check verdict |
| `/rider/history` | rider | Personal scan history with verdicts, distance and anomaly |
| `/rider/profile` | rider | Identity, reliability score, enrolled device, sign-out |
| `/confirm/[trackingId]` | customer | WhatsApp-style confirmation chatbot |

Admin routes are protected by a server-side guard (`src/lib/guards.ts`) that
redirects to `/login`; rider access is gated by an HMAC-signed cookie. Legacy
`/admin` URLs redirect to `/user`.

---

## API reference

| Method | Endpoint | Auth | Rate limit | Purpose |
|---|---|---|---|---|
| `POST` | `/api/auth/login` | — | 5 / 5 min / IP | Admin sign-in (bcrypt) |
| `POST` | `/api/auth/logout` | session | — | Revoke session |
| `POST` | `/api/auth/rider-login` | — | 5 / 5 min / IP | Rider sign-in (PIN) |
| `POST` | `/api/status` | rider | 30 / min / rider | Run the pipeline, persist verdict |
| `GET` | `/api/rider/shipments` | rider | — | Assigned shipments for the console |
| `GET` | `/api/rider/events` | rider | — | Rider's own scan history (verdicts) |
| `POST` | `/api/confirm` | — | 10 / 5 min / IP | Customer confirmation + mismatch detection |
| `PATCH` | `/api/exceptions/[id]` | admin | — | resolve / escalate / note (audited) |
| `GET` | `/api/events` | — | — | SSE stream of live events |

Every response carries the verdict, the anomaly score, the per-check breakdown
and — for `/api/status` — the rider's updated `reliabilityScore`.

---

## Security model

- **Passwords / PINs** — bcrypt hashes; never stored or logged in clear text.
- **Admin sessions** — opaque token, **only its hash is stored** in the
  `Session` table; `HttpOnly` + `SameSite=Lax` + `Secure`-in-production cookie,
  with expiry and IP/user-agent binding.
- **Rider sessions** — HMAC-signed cookie verified with `SESSION_SECRET`.
- **Input validation** — every request body passes through a Zod schema
  (`src/lib/schemas.ts`) before touching the database.
- **Rate limiting** — per-IP and per-rider fixed-window buckets on every
  unauthenticated or abuse-prone endpoint.
- **Audit trail** — security-relevant actions write `before`/`after` JSON
  snapshots plus actor, entity and source IP.
- **Security headers** — `Content-Security-Policy` (with `unsafe-eval`
  enabled **only** in development), `X-Frame-Options: DENY`,
  `X-Content-Type-Options: nosniff`, `Referrer-Policy`,
  `Permissions-Policy`, `Strict-Transport-Security`.
- **Least privilege** — the database is a local SQLite file; no credentials in
  the repository (`.env` is gitignored — see `.env.example`).

---

## Real-time design

`src/lib/events.ts` is a tiny in-process pub/sub bus. API routes `publish()`
on every verdict, exception and customer confirmation; `/api/events` exposes it
as Server-Sent Events (with a 25 s keep-alive comment to defeat proxy timeouts).

The ops console's `LiveFeed` component:

1. opens one `EventSource`,
2. raises an **aria-live toast** for new exceptions only, and
3. debounce-calls `router.refresh()` (600 ms) so server-rendered KPIs, queues
   and tables re-render without polling.

**Reliability scoring** — each verdict nudges the associate's standing score,
clamped to 0–100: `ACCEPTED +1` · `REVIEW −2` · `BLOCKED −7`. The score is
returned in the response so the rider sees it drop immediately.

> **Single-node by design.** The bus lives on `globalThis`, so this works for
> one server process (a single-node deployment). For multi-node deployment,
> swap the two functions in `src/lib/events.ts` for Redis pub/sub — the
> interface is intentionally identical. The SSE endpoint also needs a shared
> broker for the same reason.

---

## Data model

| Model | Purpose |
|---|---|
| `User` / `Session` | Admin accounts and hashed session tokens |
| `Rider` | Associates, PIN hash, device fingerprint, **reliability score** |
| `Shipment` | Consignee, address, geofence centre, OTP, status |
| `StatusEvent` | Every attempted update: GPS, distance, verdict, anomaly score, reason |
| `Exception` | Held/blocked updates, severity, status, resolution |
| `CustomerConfirmation` | Chatbot answers + mismatch flag |
| `LocationPing` | Rider GPS trail |
| `AuditLog` | Append-only actor/action/entity/before/after/IP log |

---

## Deployment

### Docker

```bash
docker compose up --build
# app on http://localhost:3000, SQLite persisted in the `statusguard-db` volume
```

The image runs migrations and (optionally) seeds on start; set
`SEED_ON_START=true` for a fresh demo instance. **Set `SESSION_SECRET` to a
long random value in production** — the compose file shows where.

### Plain Node

```bash
npm ci
npm run build
npx prisma migrate deploy     # schema only, no demo data
npm start
```

Environment variables (see `.env.example`):

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | yes | `file:./prisma/dev.db` (or a path on a persistent volume) |
| `SESSION_SECRET` | yes | HMAC/session signing secret, ≥ 32 chars |
| `SEED_ON_START` | no | `true` to seed demo data on container start |

> Docker could not be built in this environment (no Docker daemon available),
> so the Dockerfile is untested here — validate with `docker compose up --build`
> before relying on it.

---

## Known limitations

- **SQLite / single node** — fine for a demo and small deployments; move to
  Postgres and Redis pub/sub for horizontal scale (see above).
- **Device fingerprint is simulated** — a real deployment would use platform
  attestation (Play Integrity / App Attest) instead of a stored string.
- **OTP is generated and stored in clear text** for demo visibility; hash it
  in production.
- **No automated test suite yet** — the pipeline is a pure function by design
  so it can be covered first.
- **`next dev` quirk:** React gates streamed-`Suspense` hydration on
  `requestAnimationFrame`; if the browser tab is backgrounded/occluded the
  streamed content can render but stay inert until the tab is focused. This is
  an upstream Next.js/React behaviour, not an application bug — production
  builds are unaffected.

---

## Project structure

```
prisma/
  schema.prisma          # data model
  migrations/            # SQL migrations
  seed.ts                # demo data + 7-day event history
src/
  app/
    user/                # user portal (overview, exceptions, shipments, analytics, audit)
    api/                 # route handlers (auth, status, confirm, exceptions, events)
    confirm/[id]/        # customer chatbot
    rider/               # rider portal (home, scan, history, profile)
    login/               # console sign-in
  components/            # UI, charts, map, live feed, exception cards, rider portal
  lib/
    pipeline.ts          # ★ the validation pipeline (pure)
    geo.ts               # haversine + geofence bands
    schemas.ts           # Zod request schemas
    auth.ts / guards.ts  # sessions, HMAC rider cookies, route guards
    events.ts            # pub/sub bus feeding the SSE endpoint
    ratelimit.ts         # fixed-window limiter
    audit.ts             # audit writer
docs/DEMO.md             # 5-minute demo script
```
