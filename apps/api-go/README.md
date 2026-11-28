# apps/api-go — SecondPlanet API (Go rewrite)

> ## 🧊 FROZEN — reference implementation, NOT a production service
>
> This Go service is a **migration experiment that stopped at Phase 3** (last
> functional change: 2026-08-12). It is kept in the tree as a **frozen reference
> implementation** of the NestJS API, not as a second running backend.
>
> - **The only production API is `apps/api` (NestJS).** Traffic is never routed
>   here: `deploy/nginx.conf` upstreams to `api:8080` only, and
>   `docker-compose.production.yml` has no Go service.
> - **Do not send production traffic to this service.** Do not start new
>   feature development in it. If a change is needed, make it in `apps/api`.
> - **Do not delete this directory.** `go build ./...` runs in the release
>   gate (`.github/workflows/ci.yml` → `scripts/ai-course/run-contracts.mjs`),
>   so removing the module would break the publish pipeline.
>
> The code is still compiled and unit-tested on every CI run, so it must keep
> building green. Maintenance is limited to keeping it compiling and
> documenting drift.

**Status**: Frozen. Experimental migration implementation — **not production-ready
and must not receive production traffic** (frozen 2026-08-12; drift documented
2026-11-27).

The repository contains broad route coverage, but several paths are deliberately
incomplete: AI verification/generation/chat explicitly return `503`, URL import
stops at metadata status `fetched` without claiming a course was created,
production object uploads are not wired, and the full dockertest suite is not a
stable release gate. NestJS in `apps/api/` remains the only production API.

## Known drift vs. `apps/api` (NestJS)

The NestJS service has moved ahead of this frozen Go copy. Do **not** read the
Go implementation as the source of truth for current behaviour — `apps/api` is.

| # | Area | Go (this repo, frozen) | NestJS (`apps/api`, production) |
|---|---|---|---|
| 1 | Rate limiting | In-process Fiber limiter, **single tier, 100 req/min** (`cmd/server/main.go` → `globalLimiterConfig()`) | Redis-backed shared limiter, **dual tier** (1s/30 + 60s/600) (`app.module.ts`) |
| 2 | Hackathon registration | Rejects `cancelled` / `judging` / `finished` and a passed register deadline | Same, **plus** rejects `registrationMode === 'external'` — the Go data layer has no `registrationMode` column (`db/queries/hackathons.sql`, `internal/repo/db/models.go`), so that rule is **not implemented here** |
| 3 | AI modules | **9 NestJS modules are missing entirely**: `ai-budget`, `ai-jobs`, `ai-model-gateway`, `ai-operations`, `learning-home`, `learning-projects`, `personal-learning`, `project-tutor`, `ai-course-generation` | All 9 present and live |
| 4 | Payments | Production mode **always returns `503`** for payment and refund (`internal/handler/orders.go` → `prodBlock`) | Live Stripe checkout / refund |

Item 2's gap is a data-layer gap: adding `registrationMode` means editing
`db/queries/hackathons.sql` and re-running sqlc, which regenerates
`internal/repo/db/`. That chain is intentionally left untouched while frozen.

## What this is

The NestJS/TypeScript backend at `apps/api/` is being migrated to Go. This directory
hosts the new implementation. The migration uses an **OpenAPI-first + Strangler Fig**
path so the public surface (HTTP routes, error envelope) stays 1:1 compatible until
the gateway flips traffic.

## Stack

- **HTTP**: Fiber v2 (Express-style, minimal migration friction from the previous NestJS)
- **Validation**: `go-playground/validator/v10` (replaces `class-validator` + `zod`)
- **Logging**: `go.uber.org/zap` (structured JSON in prod, console in dev)
- **Config**: `viper` + `joho/godotenv` (drop-in `.env` compatibility)
- **Auth**: `golang-jwt/jwt/v5` (phase 1)
- **SAML**: `crewjam/saml` (phase 0 POC, see below)
- **DB**: `sqlc` + `go-migrate` + `ariga/atlas` (phase 0 schema migration)
- **Cache / rate limit**: `redis/go-redis/v9` (phase 1)
- **Object storage**: `aws-sdk-go-v2` (S3 / MinIO compatible)
- **Payments**: `stripe/stripe-go`
- **Metrics**: `prometheus/client_golang` on a separate listener (port 9090)
- **Runtime**: `gcr.io/distroless/static-debian12:nonroot`, target image < 50MB

## Layout

```
apps/api-go/
├── cmd/server/        — main entry, wires config + logger + fiber + middleware
├── internal/
│   ├── config/        — env loading, .env compatibility
│   ├── errs/          — global error handler, NestJS-compatible JSON envelope
│   ├── logger/        — zap setup
│   ├── middleware/    — reserved
│   ├── handler/       — HTTP handlers (phase 1+)
│   ├── service/       — business logic (phase 1+)
│   ├── repo/          — sqlc-generated query layer (phase 0 T4)
│   ├── model/         — domain types (phase 0 T4)
│   └── validator/     — go-playground/validator wrappers (phase 1)
├── db/
│   ├── migrations/    — atlas / go-migrate SQL files (phase 0 T4)
│   └── queries/       — sqlc .sql files (phase 0 T4)
├── api/               — OpenAPI 3.0 spec + ogen-generated code (phase 0 T2)
├── test/              — dockertest-based e2e (phase 0 T5)
├── scripts/           — one-shot scripts (openapi export, schema diff, etc.)
├── Dockerfile         — multi-stage, distroless/static final image
└── README.md
```

## Run locally (Phase 0)

Prereqs: Go 1.23+, the same `.env` from `apps/api/.env` (we load the same vars).

```bash
cd apps/api-go
go run ./cmd/server
# In another terminal:
curl http://127.0.0.1:8080/healthz
curl http://127.0.0.1:8080/readyz
curl http://127.0.0.1:9090/metrics
```

## Endpoints shipped in Phase 0

| Method | Path | Purpose |
|---|---|---|
| GET | `/healthz` | Liveness probe + version + request_id |
| GET | `/readyz` | Readiness (Phase 0: trivially ready) |
| GET | `/metrics` | Prometheus scrape (separate listener, port 9090) |
| ANY | unmatched | 404 with NestJS-shaped envelope |

## Error contract (NestJS parity)

Every error response is JSON with this shape (matches `AllExceptionsFilter`):

```json
{
  "statusCode": 404,
  "message": "Route not found: GET /api/v1/foo",
  "error": "NOT_FOUND",
  "timestamp": "2026-08-10T13:52:47Z",
  "path": "/api/v1/foo",
  "requestId": "7796a26c-9aac-487c-822b-2f60c1e646e8"
}
```

## Phase status (historical)

The migration ran through **Phase 0 → Phase 3** and was then stopped
(2026-08-12). The phases below are the plan as it was written; they are
**complete**, not upcoming:

- **T2** — Export OpenAPI 3.0 spec from NestJS, drop into `api/openapi.yaml`, generate Go server stubs via ogen.
- **T3** — POCs for S3 / Redis / Stripe / SAML using the chosen Go SDKs.
- **T4** — Translate Prisma schema to SQL DDL, run sqlc, validate first 5 models against live MySQL.
- **T5** — Testing harness (testify + dockertest), first e2e on auth/login.

For the phase-by-phase record see [`docs/README.md`](docs/README.md) — those are
historical reports. For the *why* behind the stack choices, see
[`docs/migration-decisions.md`](docs/migration-decisions.md).

## What is allowed to change here

Only maintenance that keeps the frozen module compiling and truthful:

- Keep `go build ./...` green — it is on the release gate.
- Keep the unit tests green.
- Correct documentation when it is wrong (e.g. drift versus `apps/api`).
- **Not** new features, **not** new NestJS parity work, **not** production
  wiring.

