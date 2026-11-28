# `apps/api-go/docs/` — historical phase reports

> **These are historical reports, not current documentation.**
>
> The Go migration stopped at **Phase 3** and this service is now **FROZEN**
> (see [`../README.md`](../README.md)). Everything in this directory records
> what was true *at the time each phase was delivered* (Phase 0 / 1 / 2
> milestone reports, POCs, the handover, the final validation run).

## Current status lives in the top-level README

For anything you are deciding today, read [`../README.md`](../README.md). It
carries:

- the **FROZEN** status (this is a reference implementation, not a production
  service — `apps/api` (NestJS) is the only production API),
- the **known drift table** versus `apps/api` (rate limiting, hackathon
  `registrationMode`, the 9 missing AI modules, payments returning `503`),
- and the rules for what may still be changed here (keep it compiling; do not
  add features; do not delete the module — it is on the release gate).

## What is in here

| File / group | What it is |
|---|---|
| `phase-0-*`, `phase-1-*`, `phase-2-*`, `milestone-T*`, `milestones/` | Per-phase / per-task milestone reports from the migration run |
| `FINAL-VALIDATION-2026-08-12.md` | The last full validation pass before the migration was stopped |
| `HANDOVER-2026-08-12.md` | The handover note written when work was paused |
| `migration-decisions.md` | Append-only decision log (stack, ORM, auth, deployment). Still the best source for *why* things were built this way |
| `testing-strategy.md` | The testing approach used during the migration |
| `poc-*.md`, `t*-report.md` | Proof-of-concept and task-level reports |
| `ci-workflow-snippet.yml` | Historical CI snippet captured during the migration |

## Rules for this directory

1. **Do not delete the historical reports.** They are the only record of what
   was built, decided and verified during the migration, and they are cheap to
   keep. Their age is the point.
2. **Do not treat them as current.** A phase report describes the state at
   the end of that phase. Later NestJS changes (there were 21 module changes
   after the Go work stopped on 2026-08-12) are **not** reflected here.
3. **Do not add new reports to this directory** for routine maintenance. The
   service is frozen; there is no new phase to report on.
4. If a fact here is wrong today, fix the **top-level README**, not the
   historical report — leave the historical record intact.
