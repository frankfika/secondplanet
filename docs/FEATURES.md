# SecondPlanet Enterprise — Product Feature Catalog

> **Version**: v1.7.0 · 2026-08-30
> **Positioning**: AI-native learning & knowledge exploration platform — platform courses / AI self-created courses / degrees / hackathons / practice projects / certificates / AI tutor, end-to-end shippable.
> **What this is**: A systematic, per-domain catalog of capabilities. Each feature is described as `name · audience · purpose · capabilities · business rules · entry points`, for product, engineering, QA, sales and customers.
> **English**: [FEATURES.md](../FEATURES.md) ｜ 中文版: [FEATURES.zh-CN.md](../FEATURES.zh-CN.md)

---

## 0. Role Overview

| Role | Permission stance | Primary scenarios |
| --- | --- | --- |
| **Visitor** | not logged in, read-only | browse courses / degrees / hackathons / instructors, search, public certificate verification |
| **Student** | authenticated user | enroll / order / learn / notes / reviews / points / certificates / notifications |
| **Instructor** | student + public instructor wall | appear as an instructor (auto-back-filled + admin-editable) |
| **Admin** | everything + backend | dashboard / content governance / users / audit / CMS / AI config |

---

## 1. Identity & Accounts

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Email sign-up** | visitor→student | email + password + nickname | password ≥8 chars, mixed letters+digits | `/auth/register` · `POST /api/v1/auth/register` |
| **Email login** | student | email + password | Access Token 15 min / Refresh Token 7 days (httpOnly cookie) | `/auth/login` · `POST /api/v1/auth/login` |
| **OAuth login** | student | Google / GitHub third-party | driven by `AUTH_PROVIDERS`; email+OAuth+SAML combinable | `/auth/oauth/callback` · `/api/v1/auth/:providerId/{start,callback}` |
| **SAML SSO** | student (enterprise) | connect to an IdP | requires configured certificate | `/api/v1/auth/sso/saml/*` |
| **Auto token refresh** | student | front-end auto-refreshes Access via Refresh | refresh rotation, replay-safe | front-end interceptor auto |
| **Logout** | student | clear in-memory token + destroy refresh session | multi-device invalidation handled | `/api/v1/auth/logout` |
| **Forgot / reset password** | student | emailed reset link | link valid 30 min | `/auth/forgot` · `/auth/reset` |
| **Change password** | student | self-service | verify old password / admin override | `/dashboard/settings/password` |
| **Soft-delete & recovery** | student / admin | users soft-deleted (`deletedAt`), not physically removed | deleting erases learning data; admin can restore | `/api/v1/users/:id` · admin UI |
| **Role management** | admin | change student / instructor / admin roles | backend-enforced permissions | `/admin/users` |

---

## 2. Public Browsing & Home

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Home 8 sections** | visitor | Hero+metrics / popular courses / degrees / hackathon countdown / AI CTA / instructor wall / Footer / FAB | wall ordered by `orderIndex`; API errors never silently degrade — show error state + retry | `/` |
| **Course listing** | visitor | left multi-condition filter + right sorting | 4 sorts (newest/recent/rating/popular) and filters synced to URL, shareable | `/courses` |
| **Course detail** | visitor | cover / learning points / price card / outline / preview / reviews / similar courses | free/paid/public-good pricing states | `/courses/:id` |
| **Global search (⌘K)** | visitor | command-palette popover, grouped by type (courses/degrees/hackathons/instructors) | 200ms debounce; keyboard nav ↑↓/Enter/⌘Enter/Esc | top search icon · `/search` |

---

## 3. Course Learning Core

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Course content hierarchy** | all | `Course → Chapter(module) → Lesson → Resource` | fixed hierarchy; NanoDegree counts courses+lessons | `/api/v1/courses` |
| **Enrollment** | student | free/public-good enroll directly; paid via order | idempotent, no duplicate | `/api/v1/enrollments` |
| **3-column learning center** | student | left outline / center video+notes+subtitles+resources / right AI tutor | 3 responsive breakpoints | `/dashboard/learning/:courseId` |
| **Lesson completion** | student | "Complete section" + watched video → 100% | completion hook can trigger certificate | `POST /api/v1/progress/lessons/:lessonId/complete` |
| **Cross-device progress sync** | student | progress persisted server-side, consistent across devices | — | `/api/v1/progress` |
| **AI tutor (RAG)** | student | course-aware LLM Q&A with citations (jump back to video timestamps) | AI answers carry citations; without config returns "service unavailable" | learning-center right rail / bottom FAB |

---

## 4. Assessments & Certificates

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Lesson assessments** | student | lesson-level assessment; tied to progress | results drive scores / certificate conditions | learning center |
| **Certificate issuance** | student | course / degree / hackathon certificates | auto triggers: `order.pay` / course-completion hook / hackathon judge | `/dashboard/certificates` |
| **Public certificate verification** | visitor | anyone verifies a certificate by serial number | holder name masked; traceable | `/verify/:serial` |
| **Certificate download** | student | PDF / copy verification link | browser print → "Save as PDF" | `/dashboard/certificates/:id` |

---

## 5. Notes & Reviews

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Lesson notes** | student | lesson-level markdown notes | owner-editable; optional `positionSec` (video timestamp) anchor | `/api/v1/notes` |
| **Course ratings & reviews** | student | rate + written review | dedup (one review per course per student); helpful vote dedup | `/api/v1/reviews` · `/admin/reviews` |

---

## 6. Orders & Payments

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Create order** | student | orders for paid courses / degrees / hackathon fees | order state machine `pending → paid → (refunded)` | `/dashboard/orders` |
| **Payment (mockPay)** | student | mock payment in dev; mock endpoint 503 in prod | **before a real gateway is integrated, prod purchases route to enterprise inquiries**; concurrent pay via `updateMany + status guard` | `/api/v1/orders/:id/mockPay` |
| **Cancel order** | student | cancel pending order | — | `/dashboard/orders` |
| **Refund** | student | returns `refundAmount` (after fee) | course: not-started full / started<7d & <20% →95% / else no; degree: any started = no; hackathon: refundable 24h before start | `/api/v1/orders/:id/refund` |
| **Order audit trail** | admin | `order.create` / `order.pay` audit ledger | — | `/admin/audit` |

---

## 7. Degree Paths (NanoDegree)

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Degree management** | admin / visitor | 4-8 course systematic path, independent SKUs | only full completion + capstone issues a degree certificate | `/degrees` · `/api/v1/degrees` |
| **Degree-course links** | admin | link courses, auto-count courses / lessons / hours | can buy a single course but not earn the degree | `/admin/degrees` |
| **Degree progress** | student | staged learning path + progress tracking | — | `/degrees/:id` |

---

## 8. Hackathons

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Event browsing** | visitor | 5 status tabs: all/upcoming/active/judging/finished | state machine `upcoming→active→judging→finished` | `/hackathons` |
| **Register & team up** | student | solo/team (captain confirms), min-max team size | cannot switch teams after start | `/hackathons/:id` |
| **Submission** | student | title / repo URL / demo URL / description | submissions locked after submit, captain final confirm | `/hackathons/:id` |
| **Judging & results** | admin | scores frozen → results published | winners auto-receive "Hackathon Certificate" (participation/top-3) | `/admin/hackathons` |
| **Announcements / sponsors** | admin | committee announcements & sponsor prizes | — | `/api/v1/hackathons` |

---

## 9. Practice Projects

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Practice project CRUD** | admin | configure practice projects | — | `/admin/courses`(practices tab) |
| **Student completion & scoring** | student | start + complete practice projects, scored results | tied to course completion / placement | `/api/v1/practices` |

---

## 10. Points & Badges

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Points system** | student | earn points for lessons/courses/degrees/hackathon wins (own ledger, currently read-only) | own points via `GET /api/v1/points/me` | `/api/v1/points` |
| **Badges** | student / admin | course/degree/hackathon/achievement badges; admin CRUD; **points leaderboard** (with user ranks) | unlock via rules DSL; leaderboard aggregated by badges service | `/admin/badges` · `/api/v1/badges` |

---

## 11. Notifications

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **In-app notifications** | student | system / interaction notifications, unread count | 4-category enum; 30s polling for unread badge | `/dashboard/notifications` |
| **Notification management** | student | mark read / delete | single / all | `/api/v1/notifications` |

---

## 12. Search

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Command-palette search** | visitor | ⌘K popover cross-type search, keyboard nav | 200ms debounce; grouped results | top search icon |
| **Search results page** | visitor | full search page (pagination / all results / filtering) | URL `?q=` shareable | `/search?q=` |

---

## 13. AI Assistant & RAG (WebAssistant)

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **AI sessions** | student | WebAssistant sessions and messages | stored per session | `/api/v1/chat/sessions` |
| **RAG retrieval** | student | course-aware Q&A with citations | Prisma `contains` fallback retrieval; without a Verified+Active provider returns "service unavailable" | learning-center right rail / FAB |

---

## 14. AI Content Generation (course/degree drafts)

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Draft generation** | student/admin | generate course/degree drafts from outlines | driven by admin-configured provider | `/api/v1/ai/*` |
| **Admin AI provider config** | admin | configure any OpenAI-compatible provider (Base URL / Model / Key) | enabled after save + Verify; Key encrypted | `/admin/ai` |
| **Bring-Your-Own-Key** | student | override platform provider with own key | key stored encrypted | `/dashboard/settings/ai` |

---

## 15. AI Self-Created Courses (v1.7.0 focus)

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Create from any question** | student | input question/keyword/topic/book + level/time/language/math-code pref/depth | async job; gated by `AI_PERSONAL_COURSES_ENABLED` + DB switch | `/ai-courses/new` |
| **Blueprint review** | student | preview AI-generated chapters/lessons/concepts/durations | edit titles, reorder, hide lessons before confirming | `/ai-courses/:projectId/plan` |
| **Structured handouts** | student | stable deep links, reading-position restore, on-demand next lesson, safe regeneration | regeneration keeps prior versions | `/ai-courses/:projectId/learn/:lessonId` |
| **Three explain actions** | student | simpler / deeper / another example | generates a variant of the current content version, persisted | within handout |
| **Understanding quiz** | student | fixed 3 questions with per-question feedback + misconceptions + mastery evidence + single next-step | **answer key never sent to the client** | within handout |
| **Course-level AI tutor** | student | per-project sessions, auto-aware of the current lesson | continues context across lessons | `/ai-courses/:projectId/learn` |
| **Strict private isolation** | student | accessible only to creator + admin | excluded from search/recommendation/sitemap/degrees/public certs/points/badges | — |
| **Cost & reliability safeguards** | system | DB Outbox + dedicated Worker + idempotent retries + provider checkpoint + concurrency semaphore + budget reserve/settle + BYOK + admin kill switch | failures return stable error codes (`CONTENT_RESTRICTED` / `AI_BUDGET_EXCEEDED`) and allow retry | `/admin/ai-course-metrics` · `/api/v1/admin/ai-operations/dlq` |

### 15.1 Production go-live checklist (ops / platform team)

[deploy/AI_GO_LIVE.md](../deploy/AI_GO_LIVE.md) is the full runbook. Two gates, three kill switches:

**Two gates (user-visible only when both are open)**
1. **Code gate** — `AI_PERSONAL_COURSES_ENABLED=true`. Production hard check requires an HTTPS `AI_OPS_ALERT_WEBHOOK` to be set alongside it.
2. **DB gate** — `ai_runtime_controls.personal_courses_disabled = false`. False by default; only flip back if an admin explicitly disabled it.

**Three kill switches (smallest blast radius first)**
1. Admin UI `/admin/ai-course-metrics` → Kill switch (leaves an audit trail; fastest)
2. SQL `UPDATE ai_runtime_controls SET personal_courses_disabled=1 WHERE id=1` (bypasses audit; seconds)
3. Env rollback `AI_PERSONAL_COURSES_ENABLED=false` + restart (also stops the Worker enqueueing; 30–90 s)

**Dry-run**: run `deploy/ai-preflight.sh` on the production host. All 7 steps must be OK before restart. The script is read-only — it never modifies files, containers, or the database. Idempotent seed SQL: `deploy/ai-runtime-control.sql`.

---

## 16. Enterprise

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Enterprise training inquiry** | visitor | contact/company/scale/topic/duration/needs form | persisted + email notification (only with `RESEND_API_KEY`); rate-limited 3/min/IP | `/enterprise` |
| **Inquiry tickets** | admin | ticket list + status flow | — | `/admin/enterprise` |

---

## 17. Admin Console

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Dashboard** | admin | 4 KPI cards + 4 charts + todos + system status | — | `/admin/dashboard` |
| **Course management** | admin | 5 tabs: info/chapters/practices/pricing/publish; import from URL | publish workflow; physical delete | `/admin/courses` |
| **Degree management** | admin | degree CRUD + linked courses | — | `/admin/degrees` |
| **User management** | admin | 6-section Drawer: base/learning/orders/certs/points/activity; role/banned/grant/reset-password/delete | soft delete | `/admin/users` |
| **Badge management** | admin | badge CRUD + unlock rules DSL | — | `/admin/badges` |
| **Hackathon management** | admin | events/registrations/teams/submissions/judging/publish | — | `/admin/hackathons` |
| **Review moderation** | admin | review list + helpful stats | — | `/admin/reviews` |
| **Audit log** | admin | who did what, when | all admin actions recorded | `/admin/audit` · `/api/v1/audit` |
| **AI configuration** | admin | provider config + Verify + metrics + DLQ replay | keys encrypted; kill switch | `/admin/ai` |
| **Settings** | admin | platform settings | — | `/admin/settings` |

---

## 18. CMS White-label

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Config-driven white-label** | admin | 16 config tables: enum translations / site settings / page settings / industries / testimonials / nav… | **zero hard-coded config in source**; rebrand/recatalog without code changes | `/api/v1/cms` |
| **Config CRUD** | admin | edit copy/enums/nav/brand colors in the backend | — | `/admin/settings` · `/api/v1/cms` |

---

## 19. Common Infrastructure

| Feature | Audience | Purpose / capabilities | Business rules | Entry points |
| --- | --- | --- | --- | --- |
| **Object storage upload** | student | presigned upload to S3/MinIO | — | `/api/v1/uploads` |
| **URL content import** | admin | parse a URL for course content import | — | `/admin/courses`(import) · `/api/v1/url-import` |
| **Learning event reporting** | student | client learning-behavior telemetry (analytics) | event body must not contain handouts/answers/prompts/keys | `/api/v1/learning-events` |
| **Health checks** | ops | liveness + readiness (mysql/redis/minio trio) | `health` = alive; `health/ready` probes the three infra pieces | `/api/v1/health` · `/api/v1/health/ready` |

---

## Appendix A: Role × Feature Matrix

| Domain | Visitor | Student | Instructor | Admin |
| --- | :-: | :-: | :-: | :-: |
| Browse courses/degrees/hackathons | ✅ | ✅ | ✅ | ✅ |
| Register / login / reset password | ✅ | ✅ | ✅ | ✅ |
| Enroll / order / pay(mock) / refund | | ✅ | ✅ | ✅ |
| Learn / progress / notes / reviews | | ✅ | ✅ | ✅ |
| AI tutor / AI self-created courses | | ✅ | ✅ | ✅ |
| Points / badges / certificates / notifications | | ✅ | ✅ | ✅ |
| Public cert verification `/verify/:serial` | ✅ | ✅ | ✅ | ✅ |
| Enterprise training inquiry form | ✅ | ✅ | ✅ | ✅ |
| Instructor-wall visibility | view | view | ✅(back-filled+editable) | view |
| Backend content/users/audit/badges/hackathons/AI/CMS | | | | ✅ |

*(✅ = available; blank = not available. Instructor-wall display/edit rights see §2 / §17.)*

---

## Appendix B: Domain ↔ Data Models (PRISMA 70 models)

| Domain | Core models |
| --- | --- |
| Identity & accounts | `User` / `RefreshSession` / `UserAiProviderConfig` |
| Course learning | `Course` / `Chapter` / `Lesson` / `Resource` / `Enrollment` / `Progress` / `Order` |
| Assessments & certificates | `Certificate` (course/degree/hackathon subtype) |
| Interaction | `Note` / `Review` / `ReviewHelpful` |
| Degrees | `NanoDegree` / `DegreeCourse` |
| Hackathons | `Hackathon` / `HackathonRegistration` / `Team` / `TeamMember` / `Submission` / `Judge` / `Sponsor` |
| Practice projects | `PracticeProject` / `PracticeCompletion` |
| Points & badges | `PointTransaction` / `Badge` / `UserBadge` |
| Notifications | `Notification` |
| AI assistant/generation/self-courses | `ChatSession` / `ChatMessage` / AI-job & budget models |
| CMS white-label | 16 config tables (`EnumTranslation` / `SiteSetting` / `PageSetting` / `Industry` / `Testimonial`…) |
| Infrastructure | `AuditLog` / `LearningEvent` / upload records |

> Full definitions in [prisma/schema.prisma](../prisma/schema.prisma) (70 models / 119 indexes / 26 migrations).

---

**Document version**: v1.7.0 · 2026-08-30
**Sources**: [README](../README.md) / [README.zh-CN](../README.zh-CN.md) / [User Manual](USER_MANUAL.md) / [Admin Manual](ADMIN_MANUAL.md)