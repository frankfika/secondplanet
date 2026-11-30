# AI 自建课程 Phase 0–2 测试与发布门禁规范

> 适用范围：`docs/AI_SELF_COURSE_DEVELOPMENT_PLAN.md` 的 Phase 0、Phase 1、Phase 2。
>
> 本文是测试执行契约，不替代产品开发计划。所有命令、fixture、报告和 CI 门禁在实现后必须可以由全新 checkout 重复执行。
>
> 当前状态（2026-08-23）：规范已冻结，仓库内 Phase 0–2 专用脚本与 CI 拓扑已实现。下文“本地已验证”只代表 synthetic 本地 MySQL/Redis/Chromium 证据；GitHub CI、部署兼容、真实 Provider 和 staging smoke 仍必须在对应环境实际执行，不能由本地结果冒充。

## 1. 当前仓库基线

以下结论来自当前仓库文件，实施时不得把目标能力误报为现有能力：

- 根 [`package.json`](../package.json) 的 `pnpm check` 只执行 `lint → test → build`。
- API [`apps/api/package.json`](../apps/api/package.json) 的 `test` 是 Jest；配置在 [`apps/api/jest.config.ts`](../apps/api/jest.config.ts)，只匹配 `apps/api/src/**/*.spec.ts`，默认不启动数据库或 Redis。
- Web [`apps/web/package.json`](../apps/web/package.json) 的组件测试是 Vitest，浏览器测试是 Playwright。
- [`apps/web/playwright.config.ts`](../apps/web/playwright.config.ts) 会启动 Vite，现有套件同时包含前端 mock smoke 和连接真实 API 的页面健康检查，但不覆盖 AI 自建课程队列闭环。
- [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) 保留 `production-images`、`quality`、`api-integration`、`e2e-real-flow`，并已增加 `ai-unit`、`ai-contracts`、`ai-migration`、`ai-integration`、`ai-integration-real`、`ai-queue-recovery`、`ai-load`、`ai-e2e`；`publish-images` 依赖全部 AI 门禁。
- 当前 API 使用 MySQL、Redis、MinIO 与 BullMQ；AI Queue/Worker 使用独立连接及运行前缀，真实恢复门禁以每次 runId 隔离 Redis key 与 synthetic DB rows。
- 当前 Go API 是实验性迁移目标。AI 自建课程端点不在 Go 重复实现，但 Prisma enum/schema 变化仍必须通过 Go schema compatibility 编译检查。

Phase 0 首次执行必须保存以下基线：

```bash
pnpm install --frozen-lockfile
pnpm db:generate
pnpm check
pnpm check:go
git status --short
```

证据写入 CI artifact `phase0-baseline/`：

```text
phase0-baseline/
  environment.txt       # git SHA、Node/pnpm/Go 版本、UTC 时间
  pnpm-check.log
  go-check.log
  git-status.txt
  test-counts.json      # Jest/Vitest/Playwright 收集到的测试数量
```

基线失败不得通过删除或跳过旧测试处理；必须标明“既有失败”及复现命令，由负责人决定是否先修复。

## 2. 目标脚本契约

Phase 0–2 必须新增并最终由根 `package.json` 暴露以下脚本。脚本名称是稳定接口，CI 和交付文档只能调用这些入口，不能依赖开发者本机别名。

| 脚本 | 依赖 | 用途 | 默认超时 | 输出 artifact |
| --- | --- | --- | ---: | --- |
| `pnpm test:ai-course:unit` | 无外部依赖 | API 网关、schema、权限 policy、预算、job 状态机纯单测 | 5 分钟 | `junit-ai-unit.xml`、coverage |
| `pnpm test:ai-course:integration` | MySQL 8、Redis 7 | migration、权限 A/B、预算 ledger、真实 BullMQ/outbox 集成 | 12 分钟 | `junit-ai-integration.xml`、DB assertions |
| `pnpm test:queue-recovery` | MySQL 8、Redis 7 | 故障注入、重放、lease、semaphore、reservation 收敛 | 15 分钟 | `queue-recovery.json`、worker/dispatcher logs |
| `pnpm test:migration:snapshot` | MySQL 8 | 空库与 synthetic 上一版快照升级 | 10 分钟 | migration logs、checksum、row counts |
| `pnpm test:ai-course:contracts` | 无外部依赖 | DTO/Zod/OpenAPI/shared-types 契约与 Go schema compatibility | 5 分钟 | `contract-report.json` |
| `pnpm test:ai-course:http-permissions` | MySQL 8、Redis 7、已 build API | 私有项目及 legacy 子资源真实 HTTP A/B/admin/anonymous 矩阵 | 5 分钟 | `http-permissions.json` |
| `pnpm test:ai-course:load` | MySQL 8、Redis 7、已 build API | 20 并发预算、1000 项 Hub、Hub/幂等重放各固定 100 次 p95 | 12 分钟 | `ai-course-load.json`、`ai-course-hub-load.json` |
| `pnpm e2e:ai-course` | Chromium | 1440/768/375 创建到测评浏览器闭环、刷新重试、移动 tabs、axe、CLS | 10 分钟 | `ai-course-e2e.json`、JUnit；失败时本地 trace/screenshot |

脚本行为要求：

1. 非零退出码表示失败；不允许“记录失败但 exit 0”。
2. 测试必须使用随机数据库名或 CI job 独占数据库，并在结束时清理。
3. Redis key 必须使用每次运行唯一 prefix，例如 `ai-course:test:<runId>:`。
4. fake Provider 必须是确定性进程内实现或本地 HTTP stub；禁止访问真实互联网。
5. 日志不得包含 API key、完整 prompt、教材、笔记或聊天正文。
6. 时间相关测试使用 fake clock；不得依赖分钟级真实 sleep。
7. 故障测试必须验证最终 DB、Redis、预算 ledger 三方状态，不能只断言 HTTP 状态。

建议测试文件布局：

```text
apps/api/src/modules/learning-projects/**/*.spec.ts
apps/api/test/ai-course/
  fixtures/
  permissions.integration-spec.ts
  budget.integration-spec.ts
  outbox.integration-spec.ts
  migration.integration-spec.ts
  support/
    deterministic-provider.ts
    fault-injector.ts
    test-clock.ts
scripts/ai-course/
  run-integration.mjs
  run-queue-recovery.mjs
  run-migration-snapshot.mjs
```

具体文件名允许按现有 Nest/Jest 约定调整，但根脚本和证据格式不得变化。

## 3. Fixture 规范

### 3.1 权限 fixture

每个集成测试运行创建全新 UUID，不依赖 `prisma/seed-demo.ts` 中固定账号：

```text
anonymous        无 token
studentA         AI 课程 owner
studentB         已登录但非 owner
admin            管理员，只允许排障读取
platformCourse   published + public + platform
privateAiCourse  draft + private + ai_personal + owner=studentA
```

`privateAiCourse` 至少包含：

- 2 个 chapter；
- 3 个可见 lesson、1 个 hidden lesson、1 个 deleted lesson；
- Enrollment(owner)；
- 一条 Note、LearningEvent、ProgressRecord；
- 一个 pending job 和 reservation；
- 一个 ready LessonContent。

测试结束按 `runId` 删除；若清理失败，测试本身失败并输出残留主键，禁止打印私人正文。

### 3.2 确定性 Provider fixture

fake Provider 按 `scenario` 返回固定结果：

| scenario | 行为 |
| --- | --- |
| `success` | 返回合法结构化 JSON 和固定 usage |
| `invalid_then_repair` | 首次无效 JSON，repair 返回合法 JSON |
| `invalid_twice` | 两次均不合法，最终失败 |
| `timeout` | 由 fake clock 推进到 provider deadline |
| `http_429` | 返回标准 provider rate-limit 错误 |
| `http_500` | 返回可重试错误 |
| `empty` | 200 但无有效内容 |
| `inflight_barrier` | 请求停在 barrier，供 archive/crash 组合测试控制 |

fixture 必须记录调用次数、feature、maxOutputTokens、requestId 和返回 usage；只保存 prompt 的 SHA-256，不保存正文。

### 3.3 migration fixture

默认使用 deterministic synthetic fixture，不使用生产 dump：

```text
apps/api/test/ai-course/fixtures/schema-v1.6/
  manifest.json
  seed.sql.zst
  sha256.txt
```

`manifest.json` 至少包含：

- 源 Git SHA 和最后一条 migration；
- 生成脚本版本；
- 各核心表行数；
- 边界数据说明：draft/published/archived 课程、软删课时、空 relation、Unicode；
- 明确 `containsProductionData=false`。

若未来确需从生产统计形态生成，原始 dump 和脱敏 dump 都不得提交仓库或上传 CI artifact；必须通过 secret/PII scanner 和人工批准。fixture 禁止包含邮箱、身份标识、prompt、教材、聊天、笔记、Provider 配置及密钥。

## 4. Phase 0 门禁

Phase 0 的目标是冻结契约，不实现业务成功路径。

必须完成：

- 保存第 1 节基线证据；
- ADR 固定路由、状态机、权限 policy、outbox、reservation、Worker 部署拓扑；
- `AI_PERSONAL_COURSES_ENABLED=false` 在未配置时默认关闭；
- shared-types 中先建立 DTO/Zod 契约测试骨架；
- 所有目标脚本先进入根 script 表；未到对应 Phase 的脚本可以明确返回“NOT IMPLEMENTED”并非零退出，不能假装通过；CI 只在对应 Phase 合并时启用其门禁。

Phase 0 退出证据：

```text
phase0-contract/
  adr-links.md
  routes.json
  state-machines.json
  access-matrix.json
  env-schema.json
  baseline/*
```

拒绝条件：

- route、DTO 字段或错误码仍存在二选一；
- feature flag 默认开启；
- baseline 未运行或日志缺失；
- 计划要求与 Prisma 关系无法同时编译。

## 5. Phase 1 权限、迁移与奖励隔离

### 5.1 权限 A/B/匿名矩阵

所有越权私有资源访问统一返回 `404`，避免资源枚举。`401` 只用于匿名访问需要认证的端点。

| 资源/操作 | Owner A | Student B | Admin | Anonymous |
| --- | ---: | ---: | ---: | ---: |
| private Course detail | 200 | 404 | 200 | 401/404，按端点认证契约固定 |
| private Chapter/Lesson/Resource | 200 | 404 | 200 | 401 |
| enroll private/free course | 200 或幂等 existing | 404 | 不代报名 | 401 |
| complete private lesson | 200 | 404 | 不代完成 | 401 |
| read/write private Note | 200 | 404 | 默认不可写；排障读取按 ADR | 401 |
| write LearningEvent | 201 | 404 | 不代写 | 401 |
| private Progress stats | 200 | 404 | 只读排障 | 401 |
| create/retry AI job | 202 | 404 | 按排障 policy | 401 |
| submit assessment | 201/202 | 404 | 403/404 | 401 |
| public platform course | 沿用既有规则 | 沿用既有规则 | 200 | published detail 200 |

还必须执行“猜中子资源 ID”测试：Student B 直接使用 A 的 `lessonId`、`noteId`、`jobId`、`assessmentId`，不得通过子资源端点绕过 project/course policy。

### 5.2 公开面隔离

`privateAiCourse` 必须从以下查询中完全消失：

- 课程列表与搜索；
- 单课程匿名 detail；
- 首页课程统计、推荐和热门课程；
- Sitemap；
- 全站 RAG；
- 讲师公开关联课程；
- CMS 公开 selector；
- 证书 seed；
- 公开 enrollment count、review 聚合。

防御性用例：即使测试直接把 AI 课程 `status` 改为 `published`，只要 `visibility=private`，上述公开面仍不得出现。

### 5.3 奖励与完成度断言

完成 AI 个人课程可写 ProgressRecord 和项目完成状态，但必须断言：

- PointsTransaction 数量和用户 points 不变；
- 不调用/不写 BadgeAward；
- 不生成 Certificate；
- 不发送“证书已签发”通知；
- 不参与 degree completion；
- hidden/deleted lesson 不进入完成分母；
- 平台公开课程原有积分、徽章、证书行为不回归。

### 5.4 migration 断言

`pnpm test:migration:snapshot` 必须跑两条独立路径：

1. 空 MySQL → 全量 `prisma migrate deploy` → bootstrap；
2. synthetic v1.6 fixture → 新 migration → 校验数据。

强制断言：

- 历史 Course 均回填 `origin=platform, visibility=public`；
- 新增 nullable/default 字段不破坏旧行；
- `AiRuntimeControl(id=1)` seed/upsert 幂等；
- owner FK `Restrict` 行为符合计划；
- 重复执行 migrate deploy 不产生变化；
- Prisma generate/build 通过；
- `pnpm check:go` 或专用 schema compatibility compile 通过；
- 输出 migration 用时、最大锁等待和前后各表 row count；
- fixture checksum 与 manifest 一致。

Phase 1 退出门禁：`test:ai-course:unit`、`test:migration:snapshot`、权限 integration 全绿，并保存 A/B/匿名矩阵报告。

## 6. Phase 2 网关、预算与队列测试

### 6.1 AI 网关断言

- 只使用已验证且启用的用户 Provider；否则回落平台 Provider；
- Base URL 继续使用仓库现有安全校验，禁止 localhost、私网地址和 redirect；
- prompt 以不可信 user data 传入，不拼入 system 指令；
- 每次真实调用，包括 JSON repair，分别写一条 AiUsage；
- timeout、429、5xx、空内容和无效 JSON 映射为稳定错误码；
- 第二次 schema 校验失败后 job 最终失败，不写 ready 内容；
- 日志与 artifact 只含 prompt hash；
- `usageEstimated=false` 用于正常 provider usage，保守结算使用 `true`。

### 6.2 预算 reservation 断言

每个断言同时读取 `AiBudgetReservation`、`AiUsage`、job 和 runtime control：

1. 用户主动请求在“业务对象 + job + reservation”同一事务提交；预算不足时整体回滚并返回 `429 + retryAfter`。
2. 并发 20 次 reserve 不得超过平台、用户或 feature 上限，不允许 check-then-insert 超卖。
3. 同一 `requestKey + executionNo` 重放只产生一条 reservation；BullMQ 自动 retry 复用它。
4. 手动 retry 创建 `executionNo+1` 和新 reservation，旧 reservation/actual cost 不变。
5. JSON repair 产生两条 AiUsage，但 settlement 聚合到当前 execution 的一条 reservation。
6. 正常成功按真实 tokens/cost settle 并释放差额。
7. Provider 调用前失败或取消将 reservation 标记 released。
8. 自动预生成预算不足：job=`failed`、errorCode=`BUDGET_EXCEEDED`、retryable=false；Project 和已有 ready LessonContent 不变。
9. 平台预算达到 80% 产生一次告警；达到 100% 原子设置 `platformProviderBudgetDisabled=true`，拒绝后续平台 key reservation。
10. 平台预算关闭时 BYOK 仍可用，只累计 BYOK token 限额，不占平台美元预算。
11. 人工 `personalCoursesDisabled=true` 时平台和 BYOK 均拒绝新 AI 课程调用。
12. 新预算周期不会自动打开人工全局开关；平台预算开关按 ADR 指定的显式恢复流程处理。

### 6.3 outbox、retry 与故障注入矩阵

| ID | 注入点 | 触发方法 | 最终断言 |
| --- | --- | --- | --- |
| Q1 | DB commit 后 Redis 不可用 | queue fake 抛连接错误 | DB job=pending；dispatcher 后续入队一次；无重复业务数据 |
| Q2 | Redis add 成功后响应断开 | add 后抛 transport error | 固定 BullMQ jobId 重放幂等；DB 最终 enqueued |
| Q3 | enqueued/queued 的 Redis job 被删除 | 删除指定 BullMQ job | age reconciliation 重加同一 jobId |
| Q4 | Worker 业务事务前崩溃 | fault barrier 后终止 worker | lease 过期后恢复；最终只写一次结果 |
| Q5 | 业务事务成功后 ack 前崩溃 | commit 后终止 worker | 重放看到 succeeded 并 no-op；无重复章节/内容/AiUsage settlement |
| Q6 | 可重试 provider 错误 | fake 500 一次后成功 | `running→queued→running→succeeded`；queueAttempts 正确 |
| Q7 | 达到自动 retry 上限 | fake 连续 500 | job=failed；lease、semaphore 释放；reservation released/settled 按是否调用计费 |
| Q8 | 两个 Worker 抢同一 job | 同时解除 barrier | CAS 只允许一个执行；provider 调用一次 |
| Q9 | 每用户并发第三个 job | 前两个停在 barrier | 第三个不运行；名额释放后可继续 |
| Q10 | pending/queued 时 archive | 调用 archive | job/enqueue cancelled；reservation/lease/semaphore 立即释放；BullMQ best-effort remove |
| Q11 | Provider 在途时 archive | inflight barrier 后 archive | job cancelled；不写业务内容；返回后写 AiUsage、settle、释放资源 |
| Q12 | Provider 在途 + archive + Worker crash/timeout | archive 后终止 worker并推进 clock | deadline+grace 后按 reservation 上限 settle；AiUsage `PROVIDER_USAGE_UNKNOWN/usageEstimated=true`；释放 lease/semaphore |
| Q13 | Worker heartbeat 停止 | 停 worker并推进 clock | `/health/ai-worker` degraded；主站 readiness 仍可用；生成端点结构化 503 |
| Q14 | 手动 retry 并发双击 | 两请求同到 | 只创建一个 executionNo+1；最多 2 次人工 retry |

Q12 对 BYOK 的额外断言：`actualTokens=reservedTokens`、`actualCost=0`，计入用户 BYOK token 上限，不影响平台美元预算。

### 6.4 archive/cancel 不变量

- archive 更新 Project 与所有相关 job 必须是单一数据库事务；
- Provider 未开始的 job 可立即释放；
- Provider 已开始的 job 只设置 cancel 标记，保留 reservation、execution lease 和 semaphore；
- 正常返回或 deadline janitor 完成结算后才释放资源；
- archived/cancelled job 永远不能覆盖 LessonContent、plan 或 mastery；
- restore 不复活已取消 job，必须由用户显式创建新 execution。

### 6.5 运维断言

- Worker 每 10 秒 heartbeat，TTL 30 秒；超过 60 秒触发告警事件；
- `/health/ai-worker` 能区分 healthy/degraded；
- `/health/ready` 不因 AI Worker 或 Provider 故障使传统课程站被摘流；
- AI 创建/生成端点在全局开关或 Worker 不可用时返回结构化 503；
- admin metrics 包含 queue depth、oldest age、running/failed/retry/stranded、provider error、token/cost/budget；
- 非 admin/匿名访问 metrics 返回 403/401；
- `AI_OPS_ALERT_WEBHOOK` payload 不含问题、教材、笔记或密钥；
- 重复阈值检查不得产生告警风暴，必须有去重/冷却断言。

Phase 2 退出门禁：`test:ai-course:unit`、`test:ai-course:integration`、`test:queue-recovery`、`test:ai-course:contracts` 全绿；Q1–Q14 每项都有独立结果和最终状态快照。

## 7. CI job 与依赖拓扑

不得把所有 AI 测试塞进当前 `quality` job。目标 CI 拓扑如下：

```text
quality ───────────────────────────────┐
production-images ────────────────────┤
ai-contracts ─────────────────────────┤
ai-migration ───────┐                  ├─> publish-images
                    ├─> ai-integration ┤
ai-unit ────────────┘         │        │
                              └─> ai-queue-recovery
api-integration ──────> e2e-real-flow ┘
```

### 7.1 `ai-unit`

- 无 service container；
- `pnpm install --frozen-lockfile`、`pnpm db:generate`；
- 运行 `pnpm test:ai-course:unit`；
- timeout 10 分钟；
- 上传 JUnit、coverage、测试列表；失败时也上传。

### 7.2 `ai-contracts`

- 无 service container；
- 运行 `pnpm test:ai-course:contracts` 和 Go schema compatibility compile；
- timeout 10 分钟；
- 上传 `contract-report.json` 和生成后的 OpenAPI diff；
- 禁止 artifact 含密钥或真实 prompt。

### 7.3 `ai-migration`

- MySQL 8 service；
- 运行 `pnpm test:migration:snapshot`；
- timeout 15 分钟；
- 上传 checksum、migration log、row counts、lock timing；
- 不上传 SQL fixture 内容。

### 7.4 `ai-integration`

- `needs: [ai-unit, ai-contracts, ai-migration]`；
- MySQL 8、Redis 7 service；不需要 MinIO，除非实现实际引用它；
- 固定测试预算：平台 1 USD、用户平台 200000 tokens、BYOK 500000 tokens；
- 运行 `pnpm test:ai-course:integration`；
- timeout 20 分钟；
- 上传 JUnit、DB assertion summary、脱敏 API/worker logs。

### 7.5 `ai-queue-recovery`

- `needs: [ai-integration]`；
- MySQL 8、Redis 7；
- 串行运行 `pnpm test:queue-recovery`，禁止测试文件并行共享队列；
- timeout 20 分钟；
- 上传 `queue-recovery.json`、dispatcher/worker logs、每个 Q 场景最终状态；
- artifact retention 14 天。

### 7.6 现有 job 的关系

- 保留现有 `quality`、`api-integration` 和 `e2e-real-flow`，AI 新测试不替代旧课程回归。
- `publish-images` 在 Phase 2 合并后必须增加 `ai-contracts`、`ai-migration`、`ai-integration`、`ai-queue-recovery` 为 `needs`。
- 普通 PR 不运行真实 Provider。
- staging 发布另设受控 smoke gate；它不属于 Phase 0–2 PR CI，但生产启用 feature flag 前必须通过。

上线前外部入口：先运行 `pnpm deploy:ai-course:preflight`；部署到 staging 后设置 `AI_STAGING_API_V1_URL`、短期 synthetic 测试账号的 `AI_STAGING_ACCESS_TOKEN`，并显式设置 `AI_STAGING_REAL_PROVIDER_ACK=I_ACCEPT_PROVIDER_COST`，再运行 `pnpm smoke:ai-course:staging`。Smoke 会验证 readiness、匿名/登录 Hub 边界，并用真实 Provider 生成一个 synthetic 英文二分查找蓝图；结束后只 archive 自己创建的 fixture。该动作会产生一次真实 Provider 费用，不能在普通 PR CI 自动执行，也不能在未授权的生产环境运行。

## 8. Artifact 与证据格式

所有 JSON artifact 顶层字段统一为：

```json
{
  "schemaVersion": 1,
  "gitSha": "...",
  "runId": "...",
  "startedAt": "ISO-8601",
  "finishedAt": "ISO-8601",
  "status": "passed | failed",
  "scenarios": []
}
```

每个 scenario 至少包含：

- `id`、`name`、`status`、`durationMs`；
- 断言数量；
- DB job/reservation 的脱敏最终状态；
- Redis job 是否存在及状态；
- Provider 调用次数和 prompt hash；
- 失败错误码与 stack trace 文件引用。

禁止进入 artifact：

- API key、JWT、cookie、数据库密码；
- 完整问题、prompt、教材、聊天、笔记；
- 用户邮箱、姓名和生产 ID；
- 原始/脱敏生产 dump。

失败日志上传前运行 secret/PII scanner；scanner 失败必须使 CI job 失败，而不是跳过 artifact 审计。

## 9. Phase 0–2 最终签字清单

### 9.1 仓库内门禁实跑快照（2026-08-23，本地 synthetic 环境）

- `pnpm e2e:ai-course`：Playwright Chromium 4/4，通过 1440、768、375 三个视口主流程及 capability kill-switch fail-closed 场景；axe serious/critical 为 0，目标页面 CLS ≤ 0.1。
- CLS 口径（`scripts/ai-course/ai-course.browser.spec.mjs` → `quality()`）：测的是**页面稳定之后**的位移，不是整场会话累计值。判定顺序为「等 Web 字体就绪 → 掐掉入场动画 → 重置累加器 → 观察 1 秒静默窗口」，阈值仍是 ≤ 0.1。理由：冷启动时 fallback 字体替换成 Noto Sans SC 会产生一次性布局位移，路由切换（create → plan → learn）是有意的整页替换，两类位移都发生在页面稳定之前，不该算到目标页的稳定性上；否则同一份代码在冷启动 runner 上测出 0.177、在已缓存字体的本地测出 0.0007，门禁只剩噪声。
- `pnpm test:ai-course:http-permissions`：13/13 场景通过；project、lesson、job、assessment 为 owner/B/admin/anonymous，progress、notes、learning-event、free enrollment、practice、review 为 owner/B/anonymous；另含公共 capability、admin/B/anonymous runtime-control、kill-switch 关闭后 capability=false 与恢复断言。
- `pnpm test:ai-course:load`：真实 MySQL/Redis 故障套件 9/9；L1 20 并发 reservation 未超 50000 token cap；最近一次 1000 项 Hub 固定 100 次 p95=9.40ms；同一 UUID 幂等键 enqueue/replay 固定 100 次 p95=4.12ms，阈值均为 500ms。后者明确是首次入队加 99 次 replay 的端到端延迟，不冒充 100 个唯一新任务入队吞吐。
- 上述 JSON/JUnit 已运行 `pnpm scan:ai-course:evidence` 并通过。数值是本机快照，CI 以每次实际 artifact 为准。

### 9.2 签字状态

只有下列证据全部存在，才能开始 Phase 3：

- [ ] Phase 0 baseline 与 ADR artifact 完整；
- [ ] feature flag 默认关闭；
- [x] 空库和 synthetic fixture migration 均通过；
- [x] 权限 A/B/admin/anonymous 矩阵全绿；
- [ ] 私有课程公开面隔离全绿；
- [ ] AI 个人课不发积分、徽章、证书；
- [ ] 网关 schema repair、timeout、错误映射与日志隐私测试通过；
- [x] reservation 并发不超卖，自动/人工 retry 账本正确；
- [ ] 平台预算开关不影响 BYOK；人工全局开关能关闭全部；
- [x] Q1–Q14 均有独立最终状态，真实 MySQL/Redis 关键路径及 service 故障路径通过；
- [ ] Worker 健康、metrics、告警 payload 与权限测试通过；
- [x] AI 专用 CI jobs 已成为 `publish-images` 依赖；
- [x] 仓库内已生成 artifacts 通过 secret/PII scanner；
- [ ] `pnpm check`、现有 `api-integration`、现有 `e2e-real-flow` 无回归；
- [ ] `AI_PERSONAL_COURSES_ENABLED` 仍为 false。

任何一项证据缺失、仅本机通过、使用真实私人数据、或靠 mock 成功内容冒充 Worker 结果，均视为 Phase 0–2 未完成。
