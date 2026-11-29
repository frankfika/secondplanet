# SecondPlanet

**第二星球** · **English** | [简体中文](./README.zh-CN.md)

SecondPlanet is an AI-native learning and knowledge-exploration platform: personal AI-generated curricula, courses, nano-degrees, hackathons, practice projects, certificates, and an AI tutor. The production application is a React/Vite frontend, a NestJS API, and an independent BullMQ AI Worker. The Go API in `apps/api-go` is a **frozen** reference implementation: its migration stopped at Phase 3, it has never received production traffic, and it must not receive any.

> **Single-product repository:** this repository holds the full SecondPlanet platform — organization governance, advanced identity, AI cost controls, high-availability operations, white-label delivery, and commercial support. There is no separate Community Edition any more; the former public AGPL-3.0 repository was archived and its history merged here. See [Product Strategy](./docs/PRODUCT_STRATEGY.md).

## Repository

| Item | Value |
| --- | --- |
| Git | `git@github.com:frankfika/secondplanet.git` (private) |
| Branching | `main` is the only long-lived branch; releases are immutable tags `vX.Y.Z` |
| License | Proprietary — all rights reserved, see [LICENSE](./LICENSE) |
| Strategy | [Product Strategy](./docs/PRODUCT_STRATEGY.md) · [Contributing](./CONTRIBUTING.md) · [Security](./SECURITY.md) · [Trademarks](./TRADEMARKS.md) |

## Release status

Current version: **v1.11.0**.

| Check | Current result |
| --- | --- |
| NestJS API unit tests (`@secondplanet/api`) | **84 suites / 771 tests passed** (1 suite / 9 tests skipped) |
| Web unit tests (`@secondplanet/web`) | **70 files / 392 tests passed** (1 file / 9 tests skipped) |
| Playwright E2E suite (`pnpm e2e`) | **46 passed / 0 failed / 6 skipped** |
| Deploy validation tests (`deploy/*.test.mjs`) | **17/17 passed** |
| Go API checks (`pnpm check:go`) | **Passed** (`go vet`, `go build ./...`, 10 test packages ok) |
| Prisma schema & migrations | **70 models / 145 indexes & uniques / 30 MySQL-verified migrations** |
| Lint, TypeScript, design tokens & production builds | **Passed** (0 ESLint errors/warnings, 0 `tsc` errors, 0 token residuals) |
| Documentation link check (`pnpm docs:check`) | **151 Markdown files / 0 broken links** |
| Production API | **NestJS only** |

> Gate numbers are verified automatically by CI; the current values are the ones reported by the latest CI run.

> **AI personal courses:** introduced in v1.7.0 and hardened through v1.11.0, learners can turn a question, keyword, topic, or book into a private editable course with structured lessons, understanding checks, saved explanation variants, and a course-aware tutor. The production capability remains off by default until the target environment passes the real-provider activation gate.

> **Payments:** mock payment and refund operations are development-only (`ENABLE_MOCK_PAYMENTS=true` when `NODE_ENV !== production`). Production mock endpoints return `503`; paid purchase and refund requests are routed to a traceable enterprise inquiry flow until a real payment provider and verified webhooks are released. Paid courses currently lead buyers to the enterprise inquiry channel.

> **Legal content:** the public legal pages now describe only the currently available capabilities. They are product copy, not a substitute for jurisdiction-specific legal review.

## Product Documentation & User Journeys

| Resource | What it covers |
| --- | --- |
| [**Product Manual (产品说明书)**](./docs/PRODUCT_MANUAL.md) | Complete v1.11.0 platform overview: positioning, RBAC matrix, 10 product domains, core journey flows, safeguards, delivery architecture, and honest product boundaries |
| [**Feature-domain specifications (`docs/features/`)**](./docs/features/README.md) | 10 domain specs (`identity-and-sso`, `learning-workspace`, `degrees-and-access`, `hackathon-lifecycle`, `payments-and-orders`, `ai-course-generation`, `ai-operations`, `uploads-and-imports`, `admin-console`, `white-label-cms`) |
| [**User journey documents (`docs/user-journeys/`)**](./docs/user-journeys/README.md) | 10 role-based end-to-end journeys with real breakpoint tracking (`visitor`, `student`, `hackathon-participant`, `instructor`, `admin`, `enterprise`) |
| [**Product Feature Catalog**](./docs/FEATURES.md) · [**中文功能书**](./docs/FEATURES.zh-CN.md) | Complete per-domain catalog (`name / role / purpose / capabilities / rules / entry points`) |
| [**User Manual**](./docs/USER_MANUAL.md) · [**Admin Manual**](./docs/ADMIN_MANUAL.md) | Learner walkthroughs and 12-page administrator operations SOP |
| [**Glossary**](./docs/GLOSSARY.md) | Shared product and technical terminology |
| [**AI Go-Live Runbook**](./deploy/AI_GO_LIVE.md) · [**v1.10 Test Guide**](./docs/TEST-GUIDE-v1.10.zh-CN.md) | AI personal-course activation gates, kill switches, and QA guide |

## What is included

### Learners

- Create a private AI course from a question, keyword, topic, or book, then edit and approve its curriculum before lesson generation.
- Learn from structured AI lessons, request simpler/deeper/example-based explanations, complete three-question understanding checks, and continue with a project-aware AI tutor.
- Get AI tutor answers that cite their sources with `src` tags of the form `TYPE:ID:TITLE:URL` (course / degree / hackathon / site / lesson). A citation carries no video timestamp — `positionSec` belongs to lesson notes.
- Resume the last lesson and reading position across refreshes and authenticated sessions.
- Browse published courses, nano-degrees, instructors, and hackathons (internal registration or external link, per event).
- Register for hackathons with an admin-configured custom form (text, multi-line, select, multi-select, number, URL, and private file uploads), then track review status (pending / approved / waitlisted / rejected) inline.
- After approval, submit project work with private attachments before the deadline, and track the review status and score recorded for the submission.
- Filter free, paid, and charity courses without silently hiding a category.
- Enroll in free content and track lesson completion.
- Receive course certificates after completing all lessons.
- Receive degree certificates only after completing every lesson in every course attached to an active degree enrollment.
- Download a certificate as an SVG file from the certificate list, or open the certificate detail page and use the browser print dialog to save it as PDF.
- Review orders, certificates, notifications, account bindings, and AI preferences from the learner dashboard.
- Verify active certificates through the public verification page.

### Instructors and administrators

- Control personal-course availability and platform AI budgets independently, inspect queue/provider/cost metrics, evaluate alerts, and replay eligible DLQ jobs with an audit trail.
- Manage courses, chapters, lessons, degrees, instructors, users, badges, hackathons, enterprise inquiries, reviews, AI settings (5-tab `/admin/ai`), and site configuration (13-tab `/admin/settings`) across the 12-page admin console.
- Run hackathons end to end: keep legacy external-link events or run in-site registration with a custom form builder, screen registrations (approve / waitlist / reject with notes and an audit trail), manage sponsors and judges (`judges` tab), and review/score submissions (`submissions` tab → `POST /api/v1/hackathons/:id/submissions/:submissionId/judge`, which records the score, writes an audit trail, and issues a Hackathon Certificate for a `winner` submission). A public results-publication endpoint and rankings/prize-claim UI are not yet delivered (winners view their certificates in `/dashboard/certificates`). Registration and submission attachments live in a private, non-public bucket with presigned, access-checked downloads.
- Use CMS-backed navigation, page copy, enums, industries, testimonials, search terms, and footer content across 16 CMS tables. CMS admin writes go through an explicit DTO-to-Prisma field mapping, so fields that do not exist in the table are dropped with a warning instead of failing the request.
- Inspect audit logs and operational dashboards based on real stored events.
- Configure email/password (`≥12` chars with upper + lower + digit + symbol) and Google/GitHub OAuth. SAML (`sso.saml`) is not fully delivered yet: its provider is filtered out of the login provider list and `GET /auth/sso.saml/start` returns `400`, so it cannot be used as a browser login method today.
- Note on theme: the web app currently enforces a unified light mode (`apps/web/src/stores/themeStore.ts`); live dark-mode switching is not active.

### Reliability and product safeguards

- Anonymous degree APIs expose published content only.
- API failures render explicit retry states instead of pretending that no content exists.
- Missing AI providers and the unfinished AI/URL-import features of the frozen Go implementation return `503` instead of fabricated success data.
- Payment never acts as proof of course or degree completion.
- Revoked certificates remain auditable, and the unique key `(userId, type, refId)` means a revoked certificate still occupies its slot — re-completing the same content does not issue a second certificate for it.
- Enrollment access is granted through the `EnrollmentGrant` ledger: one target can hold `order`, `degree`, and `direct` grants side by side, and a refund revokes only the grant that came from that source instead of overwriting the others.
- A cancelled hackathon resets its registrations to `pending` review status, so a re-registration is reviewed from scratch.
- Notification links are constrained to real dashboard routes.
- Dialogs and drawers include accessible names, Escape handling, focus trapping, and focus restoration.
- Production request-body limits are applied at the reverse proxy before requests reach the API.
- Personal AI courses are owner/admin only, never enter public discovery or degree paths, and never grant platform points, badges, or formal certificates.
- AI generation uses transactional outbox delivery, durable provider checkpoints, per-user concurrency limits, atomic budget reservations, and conservative crash/timeout accounting.

## Architecture

```mermaid
flowchart LR
  Browser["React 19 + Vite + Tailwind"] --> Nginx["Nginx / TLS / routing"]
  Nginx --> API["NestJS API /api/v1"]
  API --> MySQL["MySQL 8 + Prisma"]
  API --> Redis["Redis throttling and runtime state"]
  Redis --> Worker["Independent BullMQ AI Worker"]
  Worker --> MySQL
  Worker --> Providers
  API --> MinIO["MinIO object storage"]
  API --> Providers["Configured OAuth and external providers"]
  Go["Frozen Go API (apps/api-go)"] -. "frozen reference — not in the production path" .-> MySQL
```

The public API prefix is `/api/v1`. Swagger is available at `/api/docs` in environments where API documentation is enabled.

`apps/api-go` is a frozen reference implementation. Its migration stopped at Phase 3 and it has never received production traffic: `deploy/nginx.conf` upstreams to `api:8080` only and `docker-compose.production.yml` has no Go service. The directory must not be deleted — `go build ./...` runs in `scripts/ai-course/run-contracts.mjs`, which CI executes as the `ai-contracts` job, and `publish-images` depends on that job, so removing the module breaks the production image release chain.

Health endpoints:

- `GET /api/v1/health` — liveness.
- `GET /api/v1/health/ready` — MySQL, Redis, and MinIO readiness.

## Repository layout

```text
.
├── apps/
│   ├── api/                 NestJS production API (37 domain modules)
│   ├── api-go/              FROZEN Go reference implementation — migration stopped at Phase 3,
│   │                        never in the production path. Do not delete: `go build ./...` is on the
│   │                        release gate chain (ci.yml ai-contracts → publish-images)
│   └── web/                 React/Vite web app — unified light mode (`themeStore.ts`); colors only via src/styles/tokens.css
│                              (ink surfaces: bg-neutral-950 + text-ink-fg; see apps/web/DESIGN.md)
├── packages/
│   └── shared-types/        shared TypeScript contracts (dist/ is a committed build artifact)
├── prisma/                  canonical schema and migrations (70 models, 145 indexes/uniques, 30 migrations)
├── deploy/                  production validation and entrypoints
├── scripts/                 setup, release gates, secret and license scan, documentation link check
├── docs/                    architecture, product, and roadmap documents,
│                            plus docs/features/ (per-domain specs) and docs/user-journeys/ (journeys)
├── .github/workflows/       CI, Go API, deploy, and the automerge bot
├── docker-compose.yml       local dependencies
└── docker-compose.production.yml
```

## Quick start

### Requirements

- Node.js 20 or newer
- pnpm 11.18.0
- Docker Desktop or a compatible Docker engine

### Automated demo setup

```bash
git clone git@github.com:frankfika/secondplanet.git secondplanet
cd secondplanet
pnpm install
pnpm setup:demo
```

The setup script starts the local dependencies, prepares the database, loads demo data, and starts the application. Open <http://localhost:5500> for the web app and <http://localhost:8080/api/docs> for Swagger.

### Manual setup

```bash
cp .env.example .env
pnpm install
docker compose up -d mysql redis minio
pnpm db:generate
pnpm db:migrate
pnpm db:seed:demo
pnpm dev
```

Do not reuse `.env.example` credentials in production. Production configuration must pass the repository validation script before deployment.

## Common commands

```bash
pnpm dev                 # start all workspace development servers
pnpm dev:web             # start the web application only
pnpm dev:api             # start the NestJS API only
pnpm setup:demo          # one-shot local environment: dependencies, schema, demo data
pnpm lint                # TypeScript and lint checks
pnpm test                # deployment, API, and web unit tests
pnpm build               # production builds
pnpm check               # lint + unit tests + production builds
pnpm e2e                 # Playwright browser suite
pnpm e2e:real            # real API + DB + Redis + MinIO business flow
pnpm check:go            # Go formatting, vet, build, and non-Docker tests
pnpm check:full          # complete local release gate
pnpm e2e:ai-course      # AI course browser release gate
pnpm test:queue-recovery # real queue and recovery evidence
pnpm deploy:ai-course:preflight # production AI configuration/contracts
pnpm deploy:validate     # validate production environment configuration
pnpm db:migrate          # apply development database migrations
pnpm --filter @secondplanet/api db:migrate:prod # apply production database migrations (deploy only)
bash scripts/scan.sh     # secret and dependency-license scan (release gate)
pnpm docs:check          # strict documentation link and anchor check (node scripts/check-doc-links.mjs --strict)
```

The Go Docker E2E suite is intentionally excluded from `check:go`: it currently starts many MySQL containers and is not yet a stable release gate. `apps/api-go` is frozen and never receives production traffic, but it must keep compiling because `go build ./...` runs inside the `ai-contracts` release gate.

## Configuration

Copy `.env.example` to `.env` for local development. Important groups include:

| Group | Purpose |
| --- | --- |
| `DATABASE_URL` | MySQL connection used by Prisma |
| `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` | shared throttling, BullMQ queues, and runtime state (optional `REDIS_DB`) |
| `MINIO_*` | object-storage endpoint and credentials |
| `JWT_*` | access and refresh token signing |
| `AUTH_PROVIDERS` | enabled authentication provider list (`email_password`, `oauth.google`, `oauth.github`) |
| `AUTH_OAUTH_*` | OAuth client and callback configuration |
| `ENABLE_MOCK_PAYMENTS` | explicit development-only mock payment switch (`false` in production; endpoints return `503`) |
| `CORS_ORIGIN` | comma-separated allowed production web origins |
| `AI_PERSONAL_COURSES_ENABLED` | deploy-time personal-course capability flag; defaults to `false` |
| `AI_PLATFORM_DAILY_BUDGET_USD` | hard daily platform-provider budget |
| `AI_FEATURE_DAILY_BUDGET_RATIOS` | per-feature budget allocation |
| `AI_JOB_*` / `AI_WORKER_*` | queue leases, concurrency, reconciliation, and Worker heartbeat |
| `AI_OPS_ALERT_WEBHOOK` | HTTPS operations alert destination required when the feature is enabled |

Authentication examples:

```bash
# Email and password only
AUTH_PROVIDERS=email_password

# Email and Google OAuth
AUTH_PROVIDERS=email_password,oauth.google
AUTH_OAUTH_GOOGLE_CLIENT_ID=example.apps.googleusercontent.com
AUTH_OAUTH_GOOGLE_CLIENT_SECRET=replace-me
AUTH_OAUTH_GOOGLE_REDIRECT_URI=https://secondplanet.example.com/auth/oauth/callback
```

Only advertise a provider after its complete start, callback, account-linking, and error paths have been verified.

## Production deployment

Production runs the NestJS API behind Nginx with MySQL, Redis, and MinIO. The deployment workflow is manually dispatched and creates an immutable release directory before switching the `current` symlink.

The live production environment is hosted on Tencent Cloud at `https://www.secondplanet.cc` (GitHub Actions workflow `.github/workflows/deploy-production.yml`, manually dispatched from `main`; images are pulled from the Tencent registry). Verify a deployment with `https://www.secondplanet.cc/healthz` (expected: `ok`). Note that the local `.env.production` targets a local test domain (`academy.test.local`) and is not the production configuration.

Before deployment:

```bash
pnpm check:full
pnpm deploy:ai-course:preflight
docker compose --env-file .env.production -f docker-compose.production.yml config --quiet
```

The production workflow expects configured GitHub environments and deployment secrets. Creating a GitHub release does not automatically deploy production.

### Test environment & demo accounts

The live site doubles as the test environment. Test accounts below are bound in the production database and verified working on 2026-11-29. Swagger UI is available in local development only (`/api/docs`) and is intentionally not exposed in production.

**Full QA guide (step-by-step, with curl smoke scripts and the hackathon registration checklist): [docs/QA_TEST_GUIDE.md](./docs/QA_TEST_GUIDE.md).**

| Link | Purpose |
|------|---------|
| `https://www.secondplanet.cc` | Site home |
| `https://www.secondplanet.cc/hackathons` | Hackathon list (key launch feature) |
| `https://www.secondplanet.cc/admin` | Admin dashboard (requires admin account) |
| `https://www.secondplanet.cc/api/v1/health/ready` | Readiness probe, expected `{"status":"ok"}` |
| `https://www.secondplanet.cc/healthz` | Liveness probe, expected `ok` |

Demo accounts (live in production; verified login on 2026-11-29):

| Account | Password | Role |
|---------|----------|------|
| `test-admin@secondplanet.cc` | `admin123` | Admin |
| `test-student@secondplanet.cc` | `123456` | Student |

## Release policy

- Versions follow `vMAJOR.MINOR.PATCH`.
- The root package, API, web app, shared types, and displayed footer version must stay aligned.
- Release notes and commit messages are written in English first.
- A release requires green TypeScript checks, unit tests, browser E2E, production builds, `bash scripts/scan.sh`, and the real dependency flow when the required local services are available.
- The Go API is frozen as a reference implementation; it cannot be promoted by version number alone, and no new feature work starts there.
- Pull requests carrying the `automerge` label are merged by `.github/workflows/auto-merge.yml` once every workflow on that commit is green.

See [CHANGELOG.md](./CHANGELOG.md) for release history.

## Documentation

| Document | Audience |
| --- | --- |
| [Chinese README](./README.zh-CN.md) | Chinese-language setup and product guide |
| [Product Manual (产品说明书)](./docs/PRODUCT_MANUAL.md) | complete v1.11.0 product manual (positioning, roles, 10 domains, journeys, safeguards, boundaries) |
| [Product strategy](./docs/PRODUCT_STRATEGY.md) | repository role, licensing boundary, release model |
| [Contributing](./CONTRIBUTING.md) | branch, test, and merge conventions |
| [Security](./SECURITY.md) | private disclosure process |
| [Feature-domain specifications](./docs/features/README.md) | one specification per product domain (10 domains) |
| [User journey documents](./docs/user-journeys/README.md) | end-to-end journeys by role, with the real break points (10 journeys) |
| [Product Feature Catalog](./docs/FEATURES.md) | complete per-domain feature list (name / audience / purpose / capabilities / rules / entry points) |
| [产品功能书（中文）](./docs/FEATURES.zh-CN.md) | the same catalog in Chinese |
| [Changelog](./CHANGELOG.md) | release history and verification notes |
| [v1.7.0 release notes](./docs/releases/v1.7.0.md) | personal AI course release highlights and activation notes |
| [User manual](./docs/USER_MANUAL.md) | learners and product demonstrations |
| [Administrator manual](./docs/ADMIN_MANUAL.md) | administrators and operators |
| [AI personal-course development plan](./docs/AI_SELF_COURSE_DEVELOPMENT_PLAN.md) | product, architecture, APIs, and rollout gates |
| [AI personal-course frontend specification](./docs/AI_SELF_COURSE_FRONTEND_SPEC.md) | routes, components, states, and accessibility |
| [AI personal-course test strategy](./docs/AI_SELF_COURSE_TEST_STRATEGY.md) | fixtures, fault matrix, CI, and release evidence |
| [AI Go-Live Runbook](./deploy/AI_GO_LIVE.md) | production activation gates, preflight dry-run, and kill switches |
| [v1.10 Test Guide](./docs/TEST-GUIDE-v1.10.zh-CN.md) | QA test scope and verification checklist |
| [Glossary](./docs/GLOSSARY.md) | shared product and technical terminology |
| [Go migration assessment](./docs/go-migration-assessment-2026-08-10.md) | migration risks and current readiness |
| [Go migration plan](./docs/go-migration-execution-plan.md) | implementation and cutover gates |
| [Roadmap](./docs/ROADMAP-1.6.md) | planned work and migration gates |
| [Deployment runbook](./deploy/README.md) | container orchestration, Nginx, TLS, backup, rollback |

## Contributing

```bash
git checkout -b feature/short-description
pnpm check
pnpm e2e
```

Keep changes scoped, add regression coverage for behavior changes, and never replace unavailable integrations with fabricated success responses or placeholder data. See [CONTRIBUTING.md](./CONTRIBUTING.md) for branch and merge conventions.

## License

This repository is proprietary and closed source. All rights are reserved. See [LICENSE](./LICENSE) and [TRADEMARKS.md](./TRADEMARKS.md).
